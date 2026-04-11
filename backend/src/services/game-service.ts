import crypto from 'node:crypto';
import { inversionDelta } from '../lib/sequence-metrics.js';
import { pool } from '../lib/db.js';
import { AppError } from '../lib/errors.js';
import { redis, sequenceUpdateLua } from '../lib/redis.js';
import type { DailyUserState, GameEventPayload, RoundStatus, SequenceState } from '../types.js';
import { config } from '../config.js';
import { broadcastGameEvent } from './realtime-service.js';
import { getLeaderboard } from './user-service.js';

type RecentOperation = {
  id: string;
  roundNumber: number;
  displayName: string;
  username: string;
  actionType: 'swap' | 'skip' | 'refresh' | 'win';
  indexA: number | null;
  indexB: number | null;
  inversionDelta: number;
  expectedVersion: number;
  resultingVersion: number;
  createdAt: string;
};

type RoundRecord = {
  id: string;
  roundNumber: number;
  initialSequence: number[];
  winnerUserId: string | null;
  solvedAt: string | null;
  createdAt: string;
};

function todayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function getRoundRedisKey(date: string, roundNumber: number): string {
  return `game:round:${date}:${roundNumber}`;
}

function shuffleOneToTen(): number[] {
  const numbers = Array.from({ length: 10 }, (_, index) => index + 1);
  for (let i = numbers.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
  }
  return numbers;
}

function randomPair(): [number, number] {
  const left = crypto.randomInt(0, 10);
  let right = crypto.randomInt(0, 10);
  while (right === left) {
    right = crypto.randomInt(0, 10);
  }
  return left < right ? [left, right] : [right, left];
}

function isSorted(sequence: number[]): boolean {
  return sequence.every((value, index) => value === index + 1);
}

function rewardPointsForDelta(delta: number): number {
  if (delta === 0) {
    return 0;
  }

  const points = Math.ceil(Math.abs(delta) / 2);
  return delta < 0 ? points : -points;
}

function nextRoundAtFromSolvedAt(solvedAt: string | null): string | null {
  if (!solvedAt) {
    return null;
  }

  return new Date(new Date(solvedAt).getTime() + config.roundResetDelaySeconds * 1000).toISOString();
}

function parseSequenceState(raw: Record<string, string>): SequenceState {
  return {
    sequence: JSON.parse(raw.sequence ?? '[]'),
    version: Number(raw.version ?? '0'),
    updatedAt: raw.updatedAt ?? new Date(0).toISOString(),
    winnerUserId: raw.winnerUserId || null,
    solvedAt: raw.solvedAt || null,
    roundNumber: Number(raw.roundNumber ?? '1')
  };
}

async function getLatestRound(date: string): Promise<RoundRecord | null> {
  const result = await pool.query(
    `SELECT id,
            round_number AS "roundNumber",
            initial_sequence AS "initialSequence",
            winner_user_id AS "winnerUserId",
            solved_at AS "solvedAt",
            created_at AS "createdAt"
     FROM game_rounds
     WHERE round_date = $1
     ORDER BY round_number DESC
     LIMIT 1`,
    [date]
  );

  return (result.rows[0] as RoundRecord | undefined) ?? null;
}

async function loadRoundStateFromDb(round: RoundRecord, date: string): Promise<{ roundId: string; state: SequenceState }> {
  const operationResult = await pool.query(
    `SELECT after_sequence AS "afterSequence",
            resulting_version AS "resultingVersion",
            created_at AS "createdAt"
     FROM sequence_operations
     WHERE round_id = $1
     ORDER BY resulting_version DESC
     LIMIT 1`,
    [round.id]
  );

  const state: SequenceState = operationResult.rowCount
    ? {
        sequence: operationResult.rows[0].afterSequence as number[],
        version: Number(operationResult.rows[0].resultingVersion),
        updatedAt: operationResult.rows[0].createdAt as string,
        winnerUserId: round.winnerUserId,
        solvedAt: round.solvedAt,
        roundNumber: round.roundNumber
      }
    : {
        sequence: round.initialSequence,
        version: 1,
        updatedAt: round.createdAt,
        winnerUserId: round.winnerUserId,
        solvedAt: round.solvedAt,
        roundNumber: round.roundNumber
      };

  await redis.hset(getRoundRedisKey(date, round.roundNumber), {
    sequence: JSON.stringify(state.sequence),
    version: String(state.version),
    updatedAt: state.updatedAt,
    winnerUserId: state.winnerUserId ?? '',
    solvedAt: state.solvedAt ?? '',
    roundNumber: String(state.roundNumber)
  });

  return { roundId: round.id, state };
}

async function createRound(date: string, roundNumber: number): Promise<{ roundId: string; state: SequenceState }> {
  const initialSequence = shuffleOneToTen();
  const inserted = await pool.query(
    `INSERT INTO game_rounds (round_date, round_number, initial_sequence)
     VALUES ($1, $2, $3)
     ON CONFLICT (round_date, round_number) DO UPDATE SET round_number = EXCLUDED.round_number
     RETURNING id,
               round_number AS "roundNumber",
               initial_sequence AS "initialSequence",
               winner_user_id AS "winnerUserId",
               solved_at AS "solvedAt",
               created_at AS "createdAt"`,
    [date, roundNumber, initialSequence]
  );

  const row = inserted.rows[0] as RoundRecord;
  const state: SequenceState = {
    sequence: row.initialSequence,
    version: 1,
    updatedAt: row.createdAt,
    winnerUserId: row.winnerUserId,
    solvedAt: row.solvedAt,
    roundNumber: row.roundNumber
  };

  await redis.hset(getRoundRedisKey(date, row.roundNumber), {
    sequence: JSON.stringify(state.sequence),
    version: String(state.version),
    updatedAt: state.updatedAt,
    winnerUserId: state.winnerUserId ?? '',
    solvedAt: state.solvedAt ?? '',
    roundNumber: String(state.roundNumber)
  });

  return { roundId: row.id, state };
}

export async function ensureTodayRound(date = todayKey()): Promise<{ roundId: string; state: SequenceState }> {
  const latestRound = await getLatestRound(date);

  if (!latestRound) {
    return createRound(date, 1);
  }

  const nextRoundAt = nextRoundAtFromSolvedAt(latestRound.solvedAt);
  if (nextRoundAt && new Date(nextRoundAt).getTime() <= Date.now()) {
    return createRound(date, latestRound.roundNumber + 1);
  }

  const redisState = await redis.hgetall(getRoundRedisKey(date, latestRound.roundNumber));
  if (redisState.sequence) {
    return {
      roundId: latestRound.id,
      state: parseSequenceState(redisState)
    };
  }

  return loadRoundStateFromDb(latestRound, date);
}

export async function ensureDailyUserState(userId: string, date = todayKey()): Promise<DailyUserState> {
  const existing = await pool.query(
    `SELECT user_id AS "userId", state_date::text AS "stateDate", free_action_used AS "freeActionUsed",
            free_pair_left AS "freePairLeft", free_pair_right AS "freePairRight", pow_usage_count AS "powUsageCount",
            cooldown_until AS "cooldownUntil"
     FROM daily_user_state
     WHERE user_id = $1 AND state_date = $2`,
    [userId, date]
  );

  if (existing.rowCount) {
    return existing.rows[0] as DailyUserState;
  }

  const [left, right] = randomPair();
  const inserted = await pool.query(
    `INSERT INTO daily_user_state (user_id, state_date, free_pair_left, free_pair_right)
     VALUES ($1, $2, $3, $4)
     RETURNING user_id AS "userId", state_date::text AS "stateDate", free_action_used AS "freeActionUsed",
               free_pair_left AS "freePairLeft", free_pair_right AS "freePairRight", pow_usage_count AS "powUsageCount",
               cooldown_until AS "cooldownUntil"`,
    [userId, date, left, right]
  );

  return inserted.rows[0] as DailyUserState;
}

async function getRoundStatus(roundId: string): Promise<RoundStatus> {
  const result = await pool.query(
    `SELECT gr.round_number AS "roundNumber",
            u.display_name AS "winnerDisplayName",
            gr.solved_at AS "solvedAt",
            COUNT(so.id)::int AS "operationCount"
     FROM game_rounds gr
     LEFT JOIN users u ON u.id = gr.winner_user_id
     LEFT JOIN sequence_operations so ON so.round_id = gr.id
     WHERE gr.id = $1
     GROUP BY gr.id, u.display_name`,
    [roundId]
  );

  const row = result.rows[0] as {
    roundNumber: number;
    winnerDisplayName: string | null;
    solvedAt: string | null;
    operationCount: number;
  };

  return {
    roundNumber: Number(row.roundNumber),
    winnerDisplayName: row.winnerDisplayName,
    solvedAt: row.solvedAt,
    nextRoundAt: nextRoundAtFromSolvedAt(row.solvedAt),
    operationCount: Number(row.operationCount ?? 0)
  };
}

async function getRecentOperations(roundId: string, limit = 12): Promise<RecentOperation[]> {
  const roundResult = await pool.query(
    `SELECT round_number AS "roundNumber", created_at AS "createdAt"
     FROM game_rounds
     WHERE id = $1`,
    [roundId]
  );

  const round = roundResult.rows[0] as { roundNumber: number; createdAt: string };
  const actionLimit = Math.max(1, limit - 2);
  const result = await pool.query(
    `SELECT so.id,
            gr.round_number AS "roundNumber",
            u.display_name AS "displayName",
            u.username,
            so.action_type AS "actionType",
            so.index_a AS "indexA",
            so.index_b AS "indexB",
            so.before_sequence AS "beforeSequence",
            so.after_sequence AS "afterSequence",
            so.expected_version AS "expectedVersion",
            so.resulting_version AS "resultingVersion",
            so.created_at AS "createdAt"
     FROM sequence_operations so
     INNER JOIN game_rounds gr ON gr.id = so.round_id
     INNER JOIN users u ON u.id = so.user_id
     WHERE so.round_id = $1
     ORDER BY so.created_at DESC
     LIMIT $2`,
    [roundId, actionLimit]
  );

  const items = result.rows.map((row) => ({
    id: row.id as string,
    roundNumber: Number(row.roundNumber),
    displayName: row.displayName as string,
    username: row.username as string,
    actionType: row.actionType as 'swap' | 'skip',
    indexA: Number(row.indexA),
    indexB: Number(row.indexB),
    inversionDelta: inversionDelta(row.beforeSequence as number[], row.afterSequence as number[]),
    expectedVersion: Number(row.expectedVersion),
    resultingVersion: Number(row.resultingVersion),
    createdAt: row.createdAt as string
  })) as RecentOperation[];

  const refreshEvent: RecentOperation = {
    id: `refresh-${roundId}`,
    roundNumber: Number(round.roundNumber),
    displayName: '',
    username: '',
    actionType: 'refresh',
    indexA: null,
    indexB: null,
    inversionDelta: 0,
    expectedVersion: 1,
    resultingVersion: 1,
    createdAt: round.createdAt
  };

  const status = await getRoundStatus(roundId);
  const orderedItems: RecentOperation[] = [...items];

  if (status.winnerDisplayName && status.solvedAt) {
    const winEvent: RecentOperation = {
      id: `win-${roundId}`,
      roundNumber: Number(round.roundNumber),
      displayName: status.winnerDisplayName,
      username: '',
      actionType: 'win',
      indexA: null,
      indexB: null,
      inversionDelta: 0,
      expectedVersion: 0,
      resultingVersion: 0,
      createdAt: status.solvedAt
    };

    if (orderedItems.length > 0) {
      orderedItems.splice(1, 0, winEvent);
    } else {
      orderedItems.push(winEvent);
    }
  }

  orderedItems.push(refreshEvent);

  return orderedItems.slice(0, limit);
}

export async function getGameSnapshot(userId: string) {
  const date = todayKey();
  const [{ roundId, state }, userState] = await Promise.all([
    ensureTodayRound(date),
    ensureDailyUserState(userId, date)
  ]);

  const [recentOperations, leaderboard, roundStatus] = await Promise.all([
    getRecentOperations(roundId),
    getLeaderboard(8),
    getRoundStatus(roundId)
  ]);

  return {
    date,
    roundId,
    state,
    userState,
    cooldownActive: Boolean(userState.cooldownUntil && new Date(userState.cooldownUntil).getTime() > Date.now()),
    recentOperations,
    leaderboard,
    roundStatus
  };
}

function swap(sequence: number[], left: number, right: number): number[] {
  const next = [...sequence];
  [next[left], next[right]] = [next[right], next[left]];
  return next;
}

export async function submitDailyAction(input: {
  userId: string;
  expectedVersion: number;
  action: 'swap' | 'skip';
  left: number;
  right: number;
}) {
  const date = todayKey();
  const { roundId, state } = await ensureTodayRound(date);
  const userState = await ensureDailyUserState(input.userId, date);

  if (state.solvedAt) {
    throw new AppError('本轮已结束，等待新序列刷新', 409);
  }

  if (userState.cooldownUntil && new Date(userState.cooldownUntil).getTime() > Date.now()) {
    throw new AppError('冷却中，请先完成 PoW 或等待冷却结束', 429);
  }

  if (userState.freePairLeft !== input.left || userState.freePairRight !== input.right) {
    throw new AppError('下标不匹配，请刷新后重试', 409);
  }

  const beforeSequence = state.sequence;
  const nextSequence = input.action === 'swap'
    ? swap(beforeSequence, input.left, input.right)
    : [...beforeSequence];

  const now = new Date().toISOString();
  const solved = isSorted(nextSequence);
  const nextVersion = input.expectedVersion + 1;
  const [nextLeft, nextRight] = randomPair();
  const operationDelta = inversionDelta(beforeSequence, nextSequence);
  const operationPoints = rewardPointsForDelta(operationDelta);

  const redisReply = await redis.eval(
    sequenceUpdateLua,
    1,
    getRoundRedisKey(date, state.roundNumber),
    String(input.expectedVersion),
    JSON.stringify(nextSequence),
    String(nextVersion),
    now,
    solved ? input.userId : '',
    solved ? now : ''
  );

  if (Array.isArray(redisReply) && redisReply[0] === 'VERSION_MISMATCH') {
    throw new AppError(`手慢了，序列已更新到版本 ${redisReply[1]}`, 409);
  }

  if (Array.isArray(redisReply) && redisReply[0] === 'ROUND_NOT_FOUND') {
    throw new AppError('当前序列状态丢失，请刷新后重试', 409);
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const userResult = await client.query(
      `SELECT reward_points AS "rewardPoints"
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [input.userId]
    );

    const currentRewardPoints = Number(userResult.rows[0]?.rewardPoints ?? 0);
    let totalPointsDelta = operationPoints;
    let winnerBonus = 0;

    if (solved) {
      const winnerUpdate = await client.query(
        `UPDATE game_rounds
         SET winner_user_id = $2,
             solved_at = NOW()
         WHERE id = $1 AND winner_user_id IS NULL
         RETURNING id`,
        [roundId, input.userId]
      );

      if (winnerUpdate.rowCount) {
        winnerBonus = 100;
      }
    }

    totalPointsDelta += winnerBonus;
    const nextRewardPoints = currentRewardPoints + totalPointsDelta;
    const cooldownSeconds = config.baseCooldownSeconds * (nextRewardPoints < 0 ? 10 : 1);
    const cooldownUntil = new Date(Date.now() + cooldownSeconds * 1000).toISOString();

    await client.query(
      `UPDATE daily_user_state
       SET free_action_used = TRUE,
           last_action_at = NOW(),
           cooldown_until = $3,
           free_pair_left = $4,
           free_pair_right = $5
       WHERE user_id = $1 AND state_date = $2`,
      [input.userId, date, cooldownUntil, nextLeft, nextRight]
    );

    await client.query(
      `INSERT INTO sequence_operations
       (round_id, user_id, action_type, index_a, index_b, before_sequence, after_sequence, points_awarded, expected_version, resulting_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        roundId,
        input.userId,
        input.action,
        input.left,
        input.right,
        beforeSequence,
        nextSequence,
        totalPointsDelta,
        input.expectedVersion,
        nextVersion
      ]
    );

    if (totalPointsDelta !== 0) {
      await client.query('UPDATE users SET reward_points = $2 WHERE id = $1', [input.userId, nextRewardPoints]);
    }

    await client.query('COMMIT');

    const [leaderboard, recentOperations, roundStatus] = await Promise.all([
      getLeaderboard(8),
      getRecentOperations(roundId),
      getRoundStatus(roundId)
    ]);

    const eventPayload: GameEventPayload & { roundStatus: RoundStatus } = {
      type: 'round_state',
      date,
      roundId,
      state: {
        sequence: nextSequence,
        version: nextVersion,
        updatedAt: now,
        winnerUserId: solved && winnerBonus > 0 ? input.userId : null,
        solvedAt: solved && winnerBonus > 0 ? now : null,
        roundNumber: state.roundNumber
      },
      transition: {
        actionType: input.action,
        indexA: input.left,
        indexB: input.right,
        actorUserId: input.userId
      },
      leaderboard,
      recentOperations,
      roundStatus
    };

    await broadcastGameEvent(eventPayload as GameEventPayload);

    return {
      sequence: nextSequence,
      version: nextVersion,
      solved,
      cooldownUntil,
      pointsAwarded: totalPointsDelta,
      roundStatus
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function clearCooldown(userId: string, date = todayKey()) {
  await pool.query(
    `UPDATE daily_user_state
     SET cooldown_until = NOW() + ($3 || ' seconds')::interval
     WHERE user_id = $1 AND state_date = $2`,
    [userId, date, config.powRewardCooldownSeconds]
  );
}

export function computePowDifficulty(usageCount: number): number {
  return config.powBaseDifficulty + Math.floor(usageCount / Math.max(1, config.powDifficultyStepUses));
}
