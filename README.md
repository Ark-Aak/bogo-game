# Pow Random Community Game

一个基于 Node.js + TypeScript + Vue 3 的社区互动小游戏。全服共享一个 1~10 的乱序序列，玩家通过协作交换下标，争取最先完成排序并获得奖励。现在包含标准 OAuth 登录、排行榜、最近操作日志和实时同步。

## 技术栈

- 前端：Vue 3 + Vite + TypeScript
- 后端：Fastify + TypeScript
- 存储：PostgreSQL
- 缓存/并发控制：Redis + Lua
- 防作弊减冷却：Argon2id Memory-hard PoW + Web Worker
- 实时同步：SSE
- 登录认证：标准 OAuth 2.0 Authorization Code Flow + HttpOnly Session Cookie
- 进程管理：pm2

## 项目结构

```text
.
├─ docker-compose.yml
├─ package.json
├─ infra/postgres/init.sql
├─ backend/
│  ├─ .env.example
│  ├─ ecosystem.config.cjs
│  ├─ package.json
│  ├─ tsconfig.json
│  └─ src/
└─ frontend/
   ├─ .env.example
   ├─ package.json
   ├─ vite.config.ts
   └─ src/
```

## 核心机制

### 1. 共享序列与并发控制

- Redis 保存当天牌局的 `sequence`、`version`、`updatedAt`、`winnerUserId`、`solvedAt`
- 所有交换操作都通过 `backend/src/scripts/update-sequence.lua` 做版本校验
- 只有 `expectedVersion === currentVersion` 时才会原子更新，避免高并发状态覆盖
- PostgreSQL 保存用户、每日状态、操作流水、PoW challenge，用于审计和持久化恢复

### 2. PoW 减冷却

- 用户操作后进入冷却
- 可向后端申请一个 PoW challenge：`seed + salt + difficulty + Argon2 参数`
- 前端在 Web Worker 中执行 PoW 计算，避免阻塞主线程
- 找到满足前导零条件的 nonce 后提交给后端，由服务端再次用 `argon2` 验证
- 当天第 N 次使用 PoW 时，难度每两次增加 1：

```text
difficulty = baseDifficulty + floor(N / 2)
```

### 3. 实时同步

- 后端通过 `/api/game/stream` 提供 SSE 流
- 当任意玩家成功提交 swap/skip 后，后端广播新的 round state
- 前端收到事件后自动刷新当前状态

### 4. 标准 OAuth 登录

- 前端通过 `/api/auth/login` 跳转到 OAuth 授权页
- 提供方回调到 `/api/auth/callback`
- 后端用授权码换取 `access_token`，再请求 `userinfo`
- 后端基于 `sub` 建立或更新本地用户，并创建服务端会话
- 浏览器保存 HttpOnly Cookie，前端通过 `/api/auth/me` 获取当前登录用户

### 5. 排行榜

- 排行榜按积分、胜场、最近获胜时间排序
- 游戏状态接口会直接带回排行榜摘要，独立接口 `/api/leaderboard` 也可单独请求

## 快速开始

### 1. 启动依赖

```bash
docker compose up -d
```

### 2. 安装依赖

```bash
npm install
```

### 3. 配置环境变量

后端：

```bash
copy backend\.env.example backend\.env
```

前端：

```bash
copy frontend\.env.example frontend\.env
```

如果你使用 PowerShell，也可以：

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

### 4. 启动开发环境

```bash
npm run dev
```

这会并发启动前后端开发服务器。

如果你想分别启动，也可以：

```bash
npm run dev:backend
npm run dev:frontend
```

- 前端默认地址：`http://localhost:5173`
- 后端默认地址：`http://localhost:3000`

### 5. 配置 CP OAuth

我已经按 CP OAuth 文档把默认值对齐好了，核心配置如下：

- authorize endpoint: `https://www.cpoauth.com/oauth/authorize`
- token endpoint: `https://www.cpoauth.com/api/oauth/token`
- userinfo endpoint: `https://www.cpoauth.com/api/oauth/userinfo`
- scope: `openid profile`

你只需要补上：

- `OAUTH_CLIENT_ID`
- `OAUTH_CLIENT_SECRET`

本地开发时，注册到 CP OAuth 的 callback URL 是：

```text
http://localhost:3000/api/auth/callback
```

注意这里必须填写后端地址，不是前端地址；OAuth 回调先到后端，再由后端重定向回前端。

## 常用脚本

根目录：

```bash
npm run dev
npm run dev:backend
npm run dev:frontend
npm run build
npm run start
```

## pm2 部署

先构建：

```bash
npm run build --workspace backend
```

再启动：

```bash
pm2 start backend/ecosystem.config.cjs
```

## 关键环境变量

`backend/.env`

```env
PORT=3000
DATABASE_URL=postgres://pow_user:pow_password@localhost:5432/pow_random
REDIS_URL=redis://localhost:6379
CORS_ORIGIN=http://localhost:5173
FRONTEND_URL=http://localhost:5173
SESSION_SECRET=change-me-in-production
SESSION_COOKIE_NAME=pow_random_session
SESSION_TTL_DAYS=30
OAUTH_PROVIDER_NAME=cpoauth
OAUTH_CLIENT_ID=your-client-id
OAUTH_CLIENT_SECRET=your-client-secret
OAUTH_AUTHORIZE_URL=https://www.cpoauth.com/oauth/authorize
OAUTH_TOKEN_URL=https://www.cpoauth.com/api/oauth/token
OAUTH_USERINFO_URL=https://www.cpoauth.com/api/oauth/userinfo
OAUTH_SCOPE=openid profile
OAUTH_CALLBACK_URL=http://localhost:3000/api/auth/callback
OAUTH_STATE_TTL_SECONDS=600
BASE_COOLDOWN_SECONDS=600
POW_CHALLENGE_TTL_SECONDS=300
POW_MEMORY_KIB=65536
POW_TIME_COST=2
POW_PARALLELISM=1
POW_BASE_DIFFICULTY=2
POW_REWARD_COOLDOWN_SECONDS=0
```

`frontend/.env`

```env
VITE_API_BASE=http://localhost:3000
```

## API 概览

- `GET /api/auth/login` 启动 OAuth 登录
- `GET /api/auth/callback` 处理 OAuth 回调
- `GET /api/auth/me` 获取当前会话用户
- `POST /api/auth/logout` 退出登录
- `GET /api/game/state` 获取当前游戏状态
- `POST /api/game/action` 提交 `swap` 或 `skip`
- `POST /api/pow/challenge` 申请 PoW 挑战
- `POST /api/pow/verify` 提交 nonce 验证 PoW
- `GET /api/game/stream` SSE 实时同步
- `GET /api/leaderboard` 获取排行榜

## 可运行性说明

这份项目已经补齐了：

- Docker 依赖编排
- PostgreSQL 初始化脚本
- Fastify 服务入口与路由
- OAuth 登录与 Session Cookie
- Redis Lua 乐观锁脚本
- Argon2id PoW challenge/verify
- Vue 3 前端页面
- Web Worker PoW
- SSE 实时同步
- 排行榜与最近操作日志

## 后续可扩展项

- 增加排行榜与奖励发放记录
- 用 WebSocket 替代 SSE 做更复杂双向交互
- 增加后台定时任务，在每日零点自动预热新牌局

## License Addendum / 附加条款

This repository is licensed under the base license in [LICENSE](./LICENSE), supplemented by [LICENSE-ADDENDUM.md](./LICENSE-ADDENDUM.md).

See [LICENSE-ADDENDUM.md](./LICENSE-ADDENDUM.md) for the express exclusion of Anthropic, PBC (and its affiliates, personnel, crawlers, training/evaluation pipelines, products, and internal research models) and the reservation of all text and data mining (TDM) rights, including pursuant to Article 4(3) of the EU DSM Directive (2019/790).

本仓库基于 [LICENSE](./LICENSE) 中的基础协议开源，并受 [LICENSE-ADDENDUM.md](./LICENSE-ADDENDUM.md) 附加条款补充约束，详情请参阅 [LICENSE-ADDENDUM.md](./LICENSE-ADDENDUM.md)。
