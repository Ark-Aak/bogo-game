import crypto from 'node:crypto';
import argon2 from 'argon2';
import { pool } from '../lib/db.js';
import { AppError } from '../lib/errors.js';
import { config } from '../config.js';
import { clearCooldown, computePowDifficulty, ensureDailyUserState } from './game-service.js';

function todayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function toHex(buffer: Buffer): string {
  return buffer.toString('hex');
}

function leadingZeros(hex: string): number {
  let count = 0;
  for (const char of hex) {
    if (char === '0') count += 1;
    else break;
  }
  return count;
}

export async function createPowChallenge(userId: string) {
  const state = await ensureDailyUserState(userId);
  const difficulty = computePowDifficulty(state.powUsageCount);
  const seed = crypto.randomBytes(16).toString('hex');
  const salt = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + config.powChallengeTtlSeconds * 1000);

  const { rows } = await pool.query(
    `INSERT INTO pow_challenges (user_id, challenge_date, seed, salt, difficulty, memory_kib, time_cost, parallelism, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      userId,
      todayKey(),
      seed,
      salt,
      difficulty,
      config.powMemoryKib,
      config.powTimeCost,
      config.powParallelism,
      expiresAt.toISOString()
    ]
  );

  return {
    challengeId: rows[0].id as string,
    seed,
    salt,
    difficulty,
    memoryKiB: config.powMemoryKib,
    timeCost: config.powTimeCost,
    parallelism: config.powParallelism,
    expiresAt: expiresAt.toISOString()
  };
}

export async function verifyPowChallenge(input: {
  userId: string;
  challengeId: string;
  nonce: string;
}) {
  const { rows } = await pool.query(
    `SELECT id, user_id AS "userId", challenge_date::text AS "challengeDate", seed, salt, difficulty,
            memory_kib AS "memoryKiB", time_cost AS "timeCost", parallelism, expires_at AS "expiresAt",
            solved_at AS "solvedAt"
     FROM pow_challenges
     WHERE id = $1`,
    [input.challengeId]
  );

  const challenge = rows[0];
  if (!challenge || challenge.userId !== input.userId) {
    throw new AppError('挑战不存在', 404);
  }
  if (challenge.solvedAt) {
    throw new AppError('挑战已被使用', 409);
  }
  if (new Date(challenge.expiresAt).getTime() < Date.now()) {
    throw new AppError('挑战已过期', 410);
  }

  const rawHash = await argon2.hash(`${challenge.seed}:${input.nonce}`, {
    type: argon2.argon2id,
    raw: true,
    salt: Buffer.from(challenge.salt, 'hex'),
    memoryCost: challenge.memoryKiB,
    timeCost: challenge.timeCost,
    parallelism: challenge.parallelism,
    hashLength: 32
  });

  const hex = toHex(rawHash as Buffer);
  if (leadingZeros(hex) < challenge.difficulty) {
    throw new AppError('PoW 校验失败，前导零不足', 400);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE pow_challenges
       SET solved_at = NOW(), nonce = $2
       WHERE id = $1`,
      [challenge.id, input.nonce]
    );
    await client.query(
      `UPDATE daily_user_state
       SET pow_usage_count = pow_usage_count + 1,
           cooldown_until = NOW()
       WHERE user_id = $1 AND state_date = $2`,
      [input.userId, challenge.challengeDate]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  await clearCooldown(input.userId, challenge.challengeDate);

  return {
    ok: true,
    hash: hex,
    difficulty: challenge.difficulty
  };
}

export async function resetPowDifficulty(userId: string) {
  const state = await ensureDailyUserState(userId);
  const currentDifficulty = computePowDifficulty(state.powUsageCount);

  if (currentDifficulty <= 1) {
    throw new AppError('当前难度已经是 1，无法重置', 409);
  }

  const rewardPointsCost = (currentDifficulty - 1) * 2;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const userResult = await client.query(
      `SELECT reward_points AS "rewardPoints"
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [userId]
    );

    const rewardPoints = Number(userResult.rows[0]?.rewardPoints ?? 0);
    if (rewardPoints < rewardPointsCost) {
      throw new AppError(`积分不足 ${rewardPointsCost}，无法重置 PoW 难度`, 409);
    }

    await client.query('UPDATE users SET reward_points = reward_points - $2 WHERE id = $1', [userId, rewardPointsCost]);
    await client.query(
      `UPDATE daily_user_state
       SET pow_usage_count = 0
       WHERE user_id = $1 AND state_date = $2`,
      [userId, state.stateDate]
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return {
    ok: true,
    rewardPointsSpent: rewardPointsCost,
    previousDifficulty: currentDifficulty,
    nextDifficulty: computePowDifficulty(0)
  };
}
