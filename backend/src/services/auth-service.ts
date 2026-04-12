import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { pool } from '../lib/db.js';
import { AppError } from '../lib/errors.js';
import { redis } from '../lib/redis.js';
import type { SessionUser } from '../types.js';

type OAuthProfile = {
  subject: string;
  username: string;
  displayName: string;
  email: string | null;
  emailVerified: boolean;
  avatarUrl: string | null;
};

type SessionRow = SessionUser & {
  sessionId: string;
};

const OAUTH_STATE_PREFIX = 'oauth:state:';

function ensureOAuthConfigured() {
  const missing = [
    ['OAUTH_CLIENT_ID', config.oauthClientId],
    ['OAUTH_CLIENT_SECRET', config.oauthClientSecret],
    ['OAUTH_AUTHORIZE_URL', config.oauthAuthorizeUrl],
    ['OAUTH_TOKEN_URL', config.oauthTokenUrl],
    ['OAUTH_USERINFO_URL', config.oauthUserinfoUrl],
    ['OAUTH_CALLBACK_URL', config.oauthCallbackUrl]
  ].filter((entry) => !entry[1]).map((entry) => entry[0]);

  if (missing.length) {
    throw new AppError(`OAuth 配置缺失：${missing.join(', ')}`, 500);
  }
}

function hashSessionToken(token: string): string {
  return crypto.createHmac('sha256', config.sessionSecret).update(token).digest('hex');
}

function cookieOptions(expiresAt?: Date) {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    expires: expiresAt
  };
}

function firstString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

function normalizeDisplayName(raw: string | null): string {
  return (raw?.trim() || 'Player').slice(0, 64);
}

function normalizeUsername(raw: string | null): string {
  const seed = (raw?.includes('@') ? raw.split('@')[0] : raw) ?? 'player';
  const normalized = seed
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);

  return normalized || 'player';
}

function firstBoolean(record: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
  }
  return null;
}

async function generateUniqueUsername(base: string): Promise<string> {
  for (let index = 0; index < 12; index += 1) {
    const suffix = index === 0 ? '' : `-${crypto.randomBytes(3).toString('hex')}`;
    const candidate = `${base.slice(0, Math.max(1, 32 - suffix.length))}${suffix}`;
    const existing = await pool.query('SELECT 1 FROM users WHERE username = $1', [candidate]);
    if (!existing.rowCount) {
      return candidate;
    }
  }

  return `player-${crypto.randomBytes(4).toString('hex')}`;
}

function mapOAuthProfile(payload: Record<string, unknown>): OAuthProfile {
  const subject = firstString(payload, ['sub', 'id', 'user_id']);
  if (!subject) {
    throw new AppError('OAuth 用户信息缺少主体标识(sub)', 400);
  }

  const preferredUsername = firstString(payload, ['preferred_username', 'login', 'username', 'nickname', 'email', 'name']);
  const displayName = firstString(payload, ['name', 'display_name', 'preferred_username', 'login', 'username', 'nickname']);

  return {
    subject,
    username: normalizeUsername(preferredUsername),
    displayName: normalizeDisplayName(displayName ?? preferredUsername),
    email: firstString(payload, ['email']),
    emailVerified: firstBoolean(payload, ['email_verified']) ?? false,
    avatarUrl: firstString(payload, ['picture', 'avatar_url', 'avatar'])
  };
}

function mapSessionUser(row: {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  rewardPoints: number;
}): SessionUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    isAdmin: row.isAdmin,
    rewardPoints: row.rewardPoints
  };
}

async function exchangeCodeForAccessToken(code: string): Promise<string> {
  const response = await fetch(config.oauthTokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code,
      client_id: config.oauthClientId,
      client_secret: config.oauthClientSecret,
      redirect_uri: config.oauthCallbackUrl
    })
  });

  const raw = await response.text();
  let payload: Record<string, unknown> = {};

  try {
    payload = raw ? JSON.parse(raw) as Record<string, unknown> : {};
  } catch {
    throw new AppError(`OAuth token 响应无法解析: ${raw.slice(0, 200)}`, 502);
  }

  if (!response.ok) {
    throw new AppError(`OAuth token 交换失败: ${String(payload.error_description ?? payload.error ?? response.status)}`, 502);
  }

  const accessToken = typeof payload.access_token === 'string' ? payload.access_token : null;
  if (!accessToken) {
    throw new AppError('OAuth token 响应缺少 access_token', 502);
  }

  return accessToken;
}

async function fetchOAuthUserinfo(accessToken: string): Promise<OAuthProfile> {
  const response = await fetch(config.oauthUserinfoUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  const raw = await response.text();
  let payload: Record<string, unknown> = {};

  try {
    payload = raw ? JSON.parse(raw) as Record<string, unknown> : {};
  } catch {
    throw new AppError(`OAuth userinfo 响应无法解析: ${raw.slice(0, 200)}`, 502);
  }

  if (!response.ok) {
    throw new AppError(`OAuth userinfo 获取失败: ${String(payload.error_description ?? payload.error ?? response.status)}`, 502);
  }

  return mapOAuthProfile(payload);
}

async function upsertOAuthUser(profile: OAuthProfile): Promise<SessionUser> {
  const existing = await pool.query(
    `SELECT id, username, display_name AS "displayName", avatar_url AS "avatarUrl", reward_points AS "rewardPoints"
     FROM users
     WHERE oauth_provider = $1 AND oauth_subject = $2`,
    [config.oauthProviderName, profile.subject]
  );

  if (existing.rowCount) {
    const updated = await pool.query(
      `UPDATE users
       SET display_name = $2,
           email = $3,
           avatar_url = $4
       WHERE id = $1
       RETURNING id, username, display_name AS "displayName", avatar_url AS "avatarUrl", is_admin AS "isAdmin", reward_points AS "rewardPoints"`,
      [existing.rows[0].id, profile.displayName, profile.email, profile.avatarUrl]
    );

    return mapSessionUser(updated.rows[0] as SessionUser);
  }

  const username = await generateUniqueUsername(profile.username);
  const existingUserCount = await pool.query('SELECT COUNT(*)::int AS count FROM users');
  const shouldBeAdmin = Number(existingUserCount.rows[0]?.count ?? 0) === 0;
  const inserted = await pool.query(
    `INSERT INTO users (oauth_provider, oauth_subject, username, display_name, email, avatar_url, is_admin)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, username, display_name AS "displayName", avatar_url AS "avatarUrl", is_admin AS "isAdmin", reward_points AS "rewardPoints"`,
    [config.oauthProviderName, profile.subject, username, profile.displayName, profile.email, profile.avatarUrl, shouldBeAdmin]
  );

  return mapSessionUser(inserted.rows[0] as SessionUser);
}

async function createSession(userId: string) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);

  await pool.query(
    `INSERT INTO auth_sessions (user_id, session_token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, hashSessionToken(token), expiresAt.toISOString()]
  );

  return { token, expiresAt };
}

export async function buildOAuthLoginUrl(): Promise<string> {
  ensureOAuthConfigured();

  const state = crypto.randomBytes(24).toString('hex');
  await redis.setex(`${OAUTH_STATE_PREFIX}${state}`, config.oauthStateTtlSeconds, '1');

  const url = new URL(config.oauthAuthorizeUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.oauthClientId);
  url.searchParams.set('redirect_uri', config.oauthCallbackUrl);
  url.searchParams.set('scope', config.oauthScope);
  url.searchParams.set('state', state);

  return url.toString();
}

function buildFrontendRedirect(errorMessage?: string): string {
  const url = new URL(config.frontendUrl);
  if (errorMessage) {
    url.searchParams.set('authError', errorMessage);
  }
  return url.toString();
}

export async function handleOAuthCallback(params: {
  code?: string;
  state?: string;
  error?: string;
  errorDescription?: string;
}, reply: FastifyReply) {
  ensureOAuthConfigured();

  if (params.error) {
    reply.redirect(buildFrontendRedirect(params.errorDescription ?? params.error));
    return;
  }

  if (!params.code || !params.state) {
    reply.redirect(buildFrontendRedirect('OAuth 回调缺少 code 或 state'));
    return;
  }

  const stateKey = `${OAUTH_STATE_PREFIX}${params.state}`;
  const storedState = await redis.getdel(stateKey);
  if (!storedState) {
    reply.redirect(buildFrontendRedirect('OAuth state 无效或已过期'));
    return;
  }

  try {
    const accessToken = await exchangeCodeForAccessToken(params.code);
    const profile = await fetchOAuthUserinfo(accessToken);

    if (!profile.email || !profile.emailVerified) {
      throw new AppError('请先前往 https://www.cpoauth.com/profile 完成邮箱验证后再登录', 403);
    }

    const user = await upsertOAuthUser(profile);
    const session = await createSession(user.id);

    reply.setCookie(config.sessionCookieName, session.token, cookieOptions(session.expiresAt));
    reply.redirect(buildFrontendRedirect());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'OAuth 登录失败';
    reply.redirect(buildFrontendRedirect(message));
  }
}

export async function getSessionUser(request: FastifyRequest): Promise<SessionUser | null> {
  const token = request.cookies[config.sessionCookieName];
  if (!token) {
    return null;
  }

  const result = await pool.query(
    `SELECT s.id AS "sessionId",
            u.id,
            u.username,
            u.display_name AS "displayName",
            u.avatar_url AS "avatarUrl",
            u.is_admin AS "isAdmin",
            u.reward_points AS "rewardPoints"
     FROM auth_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.session_token_hash = $1
       AND s.expires_at > NOW()`,
    [hashSessionToken(token)]
  );

  if (!result.rowCount) {
    return null;
  }

  const row = result.rows[0] as SessionRow;
  await pool.query('UPDATE auth_sessions SET last_seen_at = NOW() WHERE id = $1', [row.sessionId]);

  return mapSessionUser(row);
}

export async function requireSessionUser(request: FastifyRequest): Promise<SessionUser> {
  const user = await getSessionUser(request);
  if (!user) {
    throw new AppError('请先登录', 401);
  }
  return user;
}

export async function logoutSession(request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[config.sessionCookieName];
  if (token) {
    await pool.query('DELETE FROM auth_sessions WHERE session_token_hash = $1', [hashSessionToken(token)]);
  }

  reply.clearCookie(config.sessionCookieName, cookieOptions());
}
