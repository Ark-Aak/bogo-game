# AGENTS.md

This file is for coding agents working in `D:\workspace\pow-random`.
It documents the current repo layout, the real commands available today,
and the coding conventions already used in the codebase.

## 1. Scope

- Applies to the whole repository.
- This is a Node.js monorepo using npm workspaces.
- Workspaces:
  - `backend` - Fastify + TypeScript API server
  - `frontend` - Vue 3 + Vite + TypeScript client

## 2. Rule Sources

- No root `AGENTS.md` existed before this file.
- No `.cursorrules` file was found.
- No `.cursor/rules/` directory was found.
- No `.github/copilot-instructions.md` file was found.
- Therefore, the guidance here is derived from the actual codebase.

## 3. Repository Layout

- `package.json` - root workspace config and top-level scripts
- `docker-compose.yml` - PostgreSQL + Redis services
- `infra/postgres/init.sql` - schema bootstrap SQL
- `backend/src/` - API server source
- `frontend/src/` - Vue client source
- `README.md` - project overview and setup notes

## 4. Install and Environment

- Install all dependencies from repo root:
  - `npm install`
- Start infrastructure:
  - `docker compose up -d`
- Backend env file:
  - `backend/.env`
- Frontend env file:
  - `frontend/.env`

## 5. Real Build / Run Commands

Run these from the repository root unless stated otherwise.

### Root

- Start backend and frontend dev servers together:
  - `npm run dev`
- Start backend dev server:
  - `npm run dev:backend`
- Start frontend dev server:
  - `npm run dev:frontend`
- Build both apps:
  - `npm run build`
- Start compiled backend:
  - `npm run start`

### Backend

- Dev server with watch mode:
  - `npm run dev --workspace backend`
- TypeScript build:
  - `npm run build --workspace backend`
- Start compiled output:
  - `npm run start --workspace backend`

### Frontend

- Vite dev server:
  - `npm run dev --workspace frontend`
- Production build:
  - `npm run build --workspace frontend`
- Preview built frontend:
  - `npm run preview --workspace frontend`

## 6. Lint / Test Status

- There is currently no lint script in any `package.json`.
- There is currently no automated test script in any `package.json`.
- There is currently no configured test runner such as Vitest, Jest, or Playwright.

### Important implication

- Do not claim that `npm test` exists.
- Do not invent lint commands.
- Current validation is done by building:
  - `npm run build --workspace backend`
  - `npm run build --workspace frontend`

## 7. Running a Single Test

- Not available today.
- No test framework or single-test command is configured in this repo.
- If you add tests in the future, also add package scripts and update this file.

## 8. Useful Manual Smoke Checks

- Check backend auth state:
  - `curl -i "http://localhost:3000/api/auth/me"`
- Check OAuth redirect:
  - `curl -i "http://localhost:3000/api/auth/login"`
- Check leaderboard:
  - `curl -i "http://localhost:3000/api/leaderboard?limit=5"`
- Check frontend dev server:
  - `curl -I "http://localhost:5173"`

## 9. TypeScript and Module Rules

- TypeScript is strict in both workspaces.
- Backend uses ESM with `module: NodeNext`.
- Frontend uses ESM with Vite bundling.
- In backend relative imports, include the `.js` extension:
  - good: `import { config } from './config.js';`
- Use `import type` for type-only imports when possible.

## 10. Formatting Conventions

- Use 2-space indentation.
- Use semicolons.
- Prefer single quotes in TypeScript and JavaScript.
- Keep lines readable; match surrounding style if a file already differs.
- Avoid adding comments unless they explain non-obvious behavior.
- Default to ASCII when editing, except for existing user-facing Chinese copy.

## 11. Naming Conventions

- Variables and functions: `camelCase`
- Types, interfaces, classes, Vue components: `PascalCase`
- Stable constants: `UPPER_SNAKE_CASE` when truly constant
- Backend service filenames: usually `kebab-case` like `auth-service.ts`
- Backend route filenames: short lowercase names like `game.ts`, `pow.ts`
- Vue component filenames: `PascalCase.vue`

## 12. Import Ordering

Follow the existing pattern:

1. Node built-ins
2. Third-party packages
3. Local project imports
4. Type-only imports where appropriate

Keep import groups compact and consistent with nearby files.

## 13. Backend Style Guidelines

- Put environment parsing in `backend/src/config.ts`.
- Do not scatter raw `process.env` reads across the codebase.
- Prefer small helper functions for env normalization like `numberFromEnv`.
- Use `AppError` for expected business errors.
- Let Fastify's global error handler format API errors.
- Validate request params and bodies with `zod` in route handlers.
- Keep auth checks explicit with `requireSessionUser(request)`.
- Keep business logic in `services/`, not in route files.
- Keep DB access parameterized with `$1`, `$2`, etc.
- Never interpolate untrusted values directly into SQL.
- Alias DB columns to `camelCase` in SQL results when returning rows.
- Prefer helper functions for Redis key generation and state parsing.

## 14. Concurrency and State Rules

- Shared game sequence state lives in Redis.
- Sequence updates must go through the Lua optimistic-lock flow.
- PostgreSQL is the durable record for users, sessions, rounds, and logs.
- If you change sequence update logic, preserve version checks.
- Do not bypass the Redis version guard in application code.

## 15. Frontend Style Guidelines

- Use Vue 3 with `<script setup lang="ts">`.
- Use Composition API primitives (`ref`, `computed`, lifecycle hooks).
- Keep HTTP calls in `frontend/src/api.ts` instead of inline fetches.
- Keep heavy CPU work off the main thread; use the existing Web Worker pattern.
- Use typed API responses instead of `any`.
- Preserve `credentials: 'include'` for authenticated requests.
- Prefer derived state via `computed` over ad-hoc recalculation in templates.

## 16. UI and UX Conventions

- Preserve the existing visual direction; do not replace it with generic boilerplate.
- Keep desktop and mobile layouts working.
- User-facing text is currently Chinese; keep new UI copy consistent.
- Use concise, actionable error messages.

## 17. Error Handling Expectations

- Throw `AppError` for expected failures such as auth, validation, conflict, or cooldown states.
- Use appropriate HTTP status codes.
- Keep backend error messages useful for the client.
- In the frontend, catch request failures and surface `error.message` to the UI.
- Do not swallow errors silently.

## 18. OAuth and Session Notes

- OAuth provider defaults are currently wired for CP OAuth.
- Callback handling is server-side at `/api/auth/callback`.
- Session state is stored in PostgreSQL and sent via HttpOnly cookie.
- If you modify auth flow, keep redirect, callback, and cookie behavior aligned.

## 19. When You Change the Tooling

- If you add linting, tests, or new package scripts, update this file.
- If you add Cursor or Copilot rules later, update this file to reference them.
- If you add a test runner, include both full-suite and single-test commands here.

## 20. Minimum Validation Before Finishing

- Build backend: `npm run build --workspace backend`
- Build frontend: `npm run build --workspace frontend`
- If auth or routing changed, smoke-test the relevant endpoints.
- If Docker-related files changed, confirm `docker compose` still parses and starts.
