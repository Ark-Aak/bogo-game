#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
WITH_DB=0

for arg in "$@"; do
  case "$arg" in
    --with-db)
      WITH_DB=1
      ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: bash deploy.sh [--with-db]" >&2
      exit 1
      ;;
  esac
done

echo "==> Repo: $REPO_DIR"
cd "$REPO_DIR"

if [ -d "$HOME/.nvm" ]; then
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1090
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
  if command -v nvm >/dev/null 2>&1; then
    nvm use 22 >/dev/null
  fi
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js not found. Please install Node 22 first." >&2
  exit 1
fi

if ! command -v pm2 >/dev/null 2>&1; then
  echo "pm2 not found. Installing globally..."
  npm install -g pm2
fi

echo "==> Pull latest code"
git pull --ff-only

echo "==> Install dependencies"
npm install

if [ "$WITH_DB" -eq 1 ]; then
  echo "==> Apply database schema"
  docker exec -i cp-oauth-db-1 psql -U cpuser -d cpoauth <<'SQL'
CREATE SCHEMA IF NOT EXISTS bogo AUTHORIZATION cpuser;
SET search_path TO bogo, public;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL

  (
    printf 'SET search_path TO bogo, public;\n'
    cat "$REPO_DIR/infra/postgres/init.sql"
  ) | docker exec -i cp-oauth-db-1 psql -U cpuser -d cpoauth
fi

echo "==> Build backend"
npm run build --workspace backend

echo "==> Build frontend"
npm run build --workspace frontend

echo "==> Restart pm2 process"
pm2 describe bogo-game-api >/dev/null 2>&1 \
  && pm2 restart bogo-game-api \
  || pm2 start "$REPO_DIR/backend/dist/index.js" --name bogo-game-api --cwd "$REPO_DIR/backend"

pm2 save

if command -v systemctl >/dev/null 2>&1; then
  echo "==> Reload Caddy"
  systemctl reload caddy
fi

echo "==> Smoke checks"
curl -fsSI https://bogo.luogu.me >/dev/null && echo "Frontend OK"
curl -fsS https://bogo-api.luogu.me/api/auth/me >/dev/null && echo "API OK"

echo "==> Done"
