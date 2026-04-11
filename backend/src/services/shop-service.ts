import crypto from 'node:crypto';
import { pool } from '../lib/db.js';
import { AppError } from '../lib/errors.js';
import type { Prize, PrizeRedemption } from '../types.js';

function mapPrize(row: Record<string, unknown>): Prize {
  return {
    id: row.id as string,
    title: row.title as string,
    description: row.description as string,
    costPoints: Number(row.costPoints),
    stock: row.stock === null ? null : Number(row.stock),
    active: Boolean(row.active),
    fulfillmentMode: row.fulfillmentMode as 'manual' | 'auto_card',
    availableCardCount: row.availableCardCount === undefined || row.availableCardCount === null ? undefined : Number(row.availableCardCount),
    createdAt: row.createdAt as string
  };
}

export async function listPrizes(includeInactive = false): Promise<Prize[]> {
  const result = await pool.query(
    `SELECT id,
            title,
            description,
            cost_points AS "costPoints",
            stock,
            active,
            fulfillment_mode AS "fulfillmentMode",
            (SELECT COUNT(*)::int FROM prize_card_codes pcc WHERE pcc.prize_id = prizes.id AND pcc.assigned_redemption_id IS NULL) AS "availableCardCount",
            created_at AS "createdAt"
     FROM prizes
     WHERE $1::boolean = TRUE OR active = TRUE
     ORDER BY active DESC, created_at DESC`,
    [includeInactive]
  );

  return result.rows.map((row) => mapPrize(row as Record<string, unknown>));
}

export async function createPrize(input: {
  title: string;
  description: string;
  costPoints: number;
  stock: number | null;
  active: boolean;
  fulfillmentMode: 'manual' | 'auto_card';
  createdByUserId: string;
}): Promise<Prize> {
  const result = await pool.query(
    `INSERT INTO prizes (title, description, cost_points, stock, active, fulfillment_mode, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id,
               title,
               description,
               cost_points AS "costPoints",
               stock,
               active,
               fulfillment_mode AS "fulfillmentMode",
               0 AS "availableCardCount",
               created_at AS "createdAt"`,
    [input.title, input.description, input.costPoints, input.stock, input.active, input.fulfillmentMode, input.createdByUserId]
  );

  return mapPrize(result.rows[0] as Record<string, unknown>);
}

export async function updatePrize(input: {
  prizeId: string;
  title: string;
  description: string;
  costPoints: number;
  stock: number | null;
  active: boolean;
  fulfillmentMode: 'manual' | 'auto_card';
}): Promise<Prize> {
  const result = await pool.query(
    `UPDATE prizes
     SET title = $2,
         description = $3,
         cost_points = $4,
         stock = $5,
         active = $6,
         fulfillment_mode = $7
     WHERE id = $1
     RETURNING id,
               title,
               description,
               cost_points AS "costPoints",
               stock,
               active,
               fulfillment_mode AS "fulfillmentMode",
               (SELECT COUNT(*)::int FROM prize_card_codes pcc WHERE pcc.prize_id = prizes.id AND pcc.assigned_redemption_id IS NULL) AS "availableCardCount",
               created_at AS "createdAt"`,
    [input.prizeId, input.title, input.description, input.costPoints, input.stock, input.active, input.fulfillmentMode]
  );

  if (!result.rowCount) {
    throw new AppError('奖品不存在', 404);
  }

  return mapPrize(result.rows[0] as Record<string, unknown>);
}

export async function redeemPrize(userId: string, prizeId: string): Promise<{ redemption: PrizeRedemption; rewardPoints: number }> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const prizeResult = await client.query(
      `SELECT id,
              title,
              description,
              cost_points AS "costPoints",
              stock,
              active,
              fulfillment_mode AS "fulfillmentMode",
              created_at AS "createdAt"
       FROM prizes
       WHERE id = $1
       FOR UPDATE`,
      [prizeId]
    );

    if (!prizeResult.rowCount) {
      throw new AppError('奖品不存在', 404);
    }

    const prize = mapPrize(prizeResult.rows[0] as Record<string, unknown>);
    if (!prize.active) {
      throw new AppError('奖品当前不可兑换', 409);
    }
    if (prize.stock !== null && prize.stock <= 0) {
      throw new AppError('奖品库存不足', 409);
    }
    if (prize.fulfillmentMode === 'auto_card') {
      const cardAvailability = await client.query(
        `SELECT COUNT(*)::int AS count
         FROM prize_card_codes
         WHERE prize_id = $1 AND assigned_redemption_id IS NULL`,
        [prize.id]
      );

      if (Number(cardAvailability.rows[0]?.count ?? 0) <= 0) {
        throw new AppError('自动发卡库存为空，请联系管理员补充卡密', 409);
      }
    }

    const userResult = await client.query(
      `SELECT reward_points AS "rewardPoints"
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [userId]
    );

    const rewardPoints = Number(userResult.rows[0]?.rewardPoints ?? 0);
    if (rewardPoints < prize.costPoints) {
      throw new AppError('积分不足', 409);
    }

    await client.query('UPDATE users SET reward_points = reward_points - $2 WHERE id = $1', [userId, prize.costPoints]);
    if (prize.stock !== null) {
      await client.query('UPDATE prizes SET stock = stock - 1 WHERE id = $1', [prize.id]);
    }

    let cardCode: string | null = null;

    if (prize.fulfillmentMode === 'auto_card') {
      const cardResult = await client.query(
        `SELECT id, code
         FROM prize_card_codes
         WHERE prize_id = $1 AND assigned_redemption_id IS NULL
         ORDER BY created_at ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
        [prize.id]
      );

      const cardRow = cardResult.rows[0] as { id: string; code: string } | undefined;
      if (!cardRow) {
        throw new AppError('自动发卡库存为空，请联系管理员补充卡密', 409);
      }
      cardCode = cardRow.code;
    }

    const redemptionResult = await client.query(
      `INSERT INTO prize_redemptions (user_id, prize_id, prize_title, cost_points, fulfillment_mode, fulfillment_status, card_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id,
                 prize_id AS "prizeId",
                 prize_title AS "prizeTitle",
                 cost_points AS "costPoints",
                 fulfillment_mode AS "fulfillmentMode",
                 fulfillment_status AS "fulfillmentStatus",
                 card_code AS "cardCode",
                 created_at AS "createdAt"`,
      [
        userId,
        prize.id,
        prize.title,
        prize.costPoints,
        prize.fulfillmentMode,
        prize.fulfillmentMode === 'auto_card' ? 'delivered' : 'pending',
        cardCode
      ]
    );

    if (prize.fulfillmentMode === 'auto_card' && cardCode) {
      await client.query(
        `UPDATE prize_card_codes
         SET assigned_redemption_id = $2
         WHERE prize_id = $1 AND code = $3`,
        [prize.id, redemptionResult.rows[0].id, cardCode]
      );
    }

    await client.query('COMMIT');

    return {
      redemption: redemptionResult.rows[0] as PrizeRedemption,
      rewardPoints: rewardPoints - prize.costPoints
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function addPrizeCardCodes(prizeId: string, codes: string[]) {
  if (!codes.length) {
    return { added: 0 };
  }

  const values: string[] = [];
  const params: Array<string> = [];
  codes.forEach((code, index) => {
    values.push(`($1, $${index + 2})`);
    params.push(code);
  });

  const result = await pool.query(
    `INSERT INTO prize_card_codes (prize_id, code)
     VALUES ${values.join(', ')}
     ON CONFLICT (prize_id, code) DO NOTHING`,
    [prizeId, ...params]
  );

  return { added: result.rowCount ?? 0 };
}

export async function listUserRedemptions(userId: string): Promise<PrizeRedemption[]> {
  const result = await pool.query(
    `SELECT id,
            prize_id AS "prizeId",
            prize_title AS "prizeTitle",
            cost_points AS "costPoints",
            fulfillment_mode AS "fulfillmentMode",
            fulfillment_status AS "fulfillmentStatus",
            card_code AS "cardCode",
            created_at AS "createdAt"
     FROM prize_redemptions
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [userId]
  );

  return result.rows as PrizeRedemption[];
}
