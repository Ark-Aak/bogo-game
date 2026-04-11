import { pool } from '../lib/db.js';
import { AppError } from '../lib/errors.js';
import type { LeaderboardEntry } from '../types.js';

export async function createGuestUser(username: string) {
  const normalized = username.trim().slice(0, 32);

  if (!normalized) {
    throw new AppError('用户名不能为空', 400);
  }

  const { rows } = await pool.query(
    `INSERT INTO users (username, display_name)
     VALUES ($1, $1)
     ON CONFLICT (username) DO UPDATE SET username = EXCLUDED.username
     RETURNING id, username, display_name AS "displayName", avatar_url AS "avatarUrl", reward_points AS "rewardPoints", created_at AS "createdAt"`,
    [normalized]
  );

  return rows[0];
}

export async function getLeaderboard(limit = 10): Promise<LeaderboardEntry[]> {
  const result = await pool.query(
    `SELECT u.id AS "userId",
            u.username,
            u.display_name AS "displayName",
            u.avatar_url AS "avatarUrl",
            u.reward_points AS "rewardPoints",
            COUNT(gr.id)::int AS "winCount",
            MAX(gr.solved_at) AS "lastWinAt"
     FROM users u
     LEFT JOIN game_rounds gr ON gr.winner_user_id = u.id
     GROUP BY u.id
     ORDER BY u.reward_points DESC, COUNT(gr.id) DESC, MAX(gr.solved_at) DESC NULLS LAST, u.created_at ASC
     LIMIT $1`,
    [limit]
  );

  return result.rows.map((row, index) => ({
    rank: index + 1,
    userId: row.userId as string,
    username: row.username as string,
    displayName: row.displayName as string,
    avatarUrl: (row.avatarUrl as string | null) ?? null,
    rewardPoints: Number(row.rewardPoints ?? 0),
    winCount: Number(row.winCount ?? 0),
    lastWinAt: (row.lastWinAt as string | null) ?? null
  }));
}
