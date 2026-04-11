CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  oauth_provider VARCHAR(64),
  oauth_subject VARCHAR(191),
  username VARCHAR(32) NOT NULL UNIQUE,
  display_name VARCHAR(64) NOT NULL,
  email VARCHAR(255),
  avatar_url TEXT,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  reward_points INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth_provider_subject
ON users(oauth_provider, oauth_subject)
WHERE oauth_provider IS NOT NULL AND oauth_subject IS NOT NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_provider VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_subject VARCHAR(191);
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN;

UPDATE users
SET display_name = COALESCE(display_name, username)
WHERE display_name IS NULL;

UPDATE users
SET is_admin = FALSE
WHERE is_admin IS NULL;

ALTER TABLE users ALTER COLUMN display_name SET NOT NULL;
ALTER TABLE users ALTER COLUMN is_admin SET NOT NULL;
ALTER TABLE users ALTER COLUMN is_admin SET DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS game_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_date DATE NOT NULL,
  round_number INTEGER NOT NULL DEFAULT 1,
  initial_sequence SMALLINT[] NOT NULL,
  solved_sequence SMALLINT[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6,7,8,9,10],
  winner_user_id UUID REFERENCES users(id),
  solved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE game_rounds DROP CONSTRAINT IF EXISTS game_rounds_round_date_key;
ALTER TABLE game_rounds ADD COLUMN IF NOT EXISTS round_number INTEGER;
UPDATE game_rounds SET round_number = 1 WHERE round_number IS NULL;
ALTER TABLE game_rounds ALTER COLUMN round_number SET NOT NULL;
ALTER TABLE game_rounds ALTER COLUMN round_number SET DEFAULT 1;

CREATE TABLE IF NOT EXISTS daily_user_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state_date DATE NOT NULL,
  free_action_used BOOLEAN NOT NULL DEFAULT FALSE,
  free_pair_left SMALLINT,
  free_pair_right SMALLINT,
  pow_usage_count INTEGER NOT NULL DEFAULT 0,
  cooldown_until TIMESTAMPTZ,
  last_action_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, state_date)
);

CREATE TABLE IF NOT EXISTS sequence_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES game_rounds(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type VARCHAR(16) NOT NULL CHECK (action_type IN ('swap', 'skip')),
  index_a SMALLINT NOT NULL,
  index_b SMALLINT NOT NULL,
  before_sequence SMALLINT[] NOT NULL,
  after_sequence SMALLINT[] NOT NULL,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  expected_version BIGINT NOT NULL,
  resulting_version BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE sequence_operations ADD COLUMN IF NOT EXISTS points_awarded INTEGER;
UPDATE sequence_operations SET points_awarded = 0 WHERE points_awarded IS NULL;
ALTER TABLE sequence_operations ALTER COLUMN points_awarded SET NOT NULL;
ALTER TABLE sequence_operations ALTER COLUMN points_awarded SET DEFAULT 0;

CREATE TABLE IF NOT EXISTS prizes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  cost_points INTEGER NOT NULL CHECK (cost_points > 0),
  stock INTEGER CHECK (stock IS NULL OR stock >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  fulfillment_mode VARCHAR(20) NOT NULL DEFAULT 'manual' CHECK (fulfillment_mode IN ('manual', 'auto_card')),
  created_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE prizes ADD COLUMN IF NOT EXISTS fulfillment_mode VARCHAR(20);
UPDATE prizes SET fulfillment_mode = 'manual' WHERE fulfillment_mode IS NULL;
ALTER TABLE prizes ALTER COLUMN fulfillment_mode SET NOT NULL;
ALTER TABLE prizes ALTER COLUMN fulfillment_mode SET DEFAULT 'manual';

CREATE TABLE IF NOT EXISTS prize_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prize_id UUID NOT NULL REFERENCES prizes(id),
  prize_title VARCHAR(80) NOT NULL,
  cost_points INTEGER NOT NULL,
  fulfillment_mode VARCHAR(20) NOT NULL DEFAULT 'manual' CHECK (fulfillment_mode IN ('manual', 'auto_card')),
  fulfillment_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (fulfillment_status IN ('pending', 'delivered')),
  card_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE prize_redemptions ADD COLUMN IF NOT EXISTS fulfillment_mode VARCHAR(20);
ALTER TABLE prize_redemptions ADD COLUMN IF NOT EXISTS fulfillment_status VARCHAR(20);
ALTER TABLE prize_redemptions ADD COLUMN IF NOT EXISTS card_code TEXT;
UPDATE prize_redemptions SET fulfillment_mode = 'manual' WHERE fulfillment_mode IS NULL;
UPDATE prize_redemptions SET fulfillment_status = 'pending' WHERE fulfillment_status IS NULL;
ALTER TABLE prize_redemptions ALTER COLUMN fulfillment_mode SET NOT NULL;
ALTER TABLE prize_redemptions ALTER COLUMN fulfillment_mode SET DEFAULT 'manual';
ALTER TABLE prize_redemptions ALTER COLUMN fulfillment_status SET NOT NULL;
ALTER TABLE prize_redemptions ALTER COLUMN fulfillment_status SET DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS prize_card_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prize_id UUID NOT NULL REFERENCES prizes(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  assigned_redemption_id UUID REFERENCES prize_redemptions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (prize_id, code)
);

CREATE INDEX IF NOT EXISTS idx_prize_card_codes_prize_assigned ON prize_card_codes(prize_id, assigned_redemption_id, created_at);

CREATE TABLE IF NOT EXISTS pow_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_date DATE NOT NULL,
  seed TEXT NOT NULL,
  salt TEXT NOT NULL,
  difficulty INTEGER NOT NULL,
  memory_kib INTEGER NOT NULL,
  time_cost INTEGER NOT NULL,
  parallelism INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  solved_at TIMESTAMPTZ,
  nonce TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_user_state_user_date ON daily_user_state(user_id, state_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_game_rounds_date_number ON game_rounds(round_date, round_number);
CREATE INDEX IF NOT EXISTS idx_sequence_operations_round_created ON sequence_operations(round_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pow_challenges_user_date ON pow_challenges(user_id, challenge_date, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prizes_active_created ON prizes(active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prize_redemptions_user_created ON prize_redemptions(user_id, created_at DESC);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_daily_user_state_updated_at ON daily_user_state;
CREATE TRIGGER trg_daily_user_state_updated_at
BEFORE UPDATE ON daily_user_state
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_prizes_updated_at ON prizes;
CREATE TRIGGER trg_prizes_updated_at
BEFORE UPDATE ON prizes
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
