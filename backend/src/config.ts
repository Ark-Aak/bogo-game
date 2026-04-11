import 'dotenv/config';

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function stringFromEnv(name: string, fallback: string): string {
  const raw = process.env[name];
  return raw && raw.trim() ? raw.trim() : fallback;
}

export const config = {
  port: numberFromEnv('PORT', 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://pow_user:pow_password@localhost:5432/pow_random',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  publicApiBase: stringFromEnv('PUBLIC_API_BASE', 'http://localhost:3000'),
  frontendUrl: stringFromEnv('FRONTEND_URL', 'http://localhost:5173'),
  sessionSecret: stringFromEnv('SESSION_SECRET', 'change-me-in-production'),
  sessionCookieName: stringFromEnv('SESSION_COOKIE_NAME', 'pow_random_session'),
  sessionTtlDays: numberFromEnv('SESSION_TTL_DAYS', 30),
  oauthProviderName: stringFromEnv('OAUTH_PROVIDER_NAME', 'cpoauth'),
  oauthClientId: stringFromEnv('OAUTH_CLIENT_ID', ''),
  oauthClientSecret: stringFromEnv('OAUTH_CLIENT_SECRET', ''),
  oauthAuthorizeUrl: stringFromEnv('OAUTH_AUTHORIZE_URL', 'https://www.cpoauth.com/oauth/authorize'),
  oauthTokenUrl: stringFromEnv('OAUTH_TOKEN_URL', 'https://www.cpoauth.com/api/oauth/token'),
  oauthUserinfoUrl: stringFromEnv('OAUTH_USERINFO_URL', 'https://www.cpoauth.com/api/oauth/userinfo'),
  oauthScope: stringFromEnv('OAUTH_SCOPE', 'openid profile'),
  oauthCallbackUrl: stringFromEnv('OAUTH_CALLBACK_URL', 'http://localhost:3000/api/auth/callback'),
  oauthStateTtlSeconds: numberFromEnv('OAUTH_STATE_TTL_SECONDS', 600),
  baseCooldownSeconds: numberFromEnv('BASE_COOLDOWN_SECONDS', 600),
  powChallengeTtlSeconds: numberFromEnv('POW_CHALLENGE_TTL_SECONDS', 300),
  powMemoryKib: numberFromEnv('POW_MEMORY_KIB', 65536),
  powTimeCost: numberFromEnv('POW_TIME_COST', 2),
  powParallelism: numberFromEnv('POW_PARALLELISM', 1),
  powBaseDifficulty: numberFromEnv('POW_BASE_DIFFICULTY', 1),
  powDifficultyStepUses: numberFromEnv('POW_DIFFICULTY_STEP_USES', 2),
  roundResetDelaySeconds: numberFromEnv('ROUND_RESET_DELAY_SECONDS', 3600),
  powRewardCooldownSeconds: numberFromEnv('POW_REWARD_COOLDOWN_SECONDS', 0)
};
