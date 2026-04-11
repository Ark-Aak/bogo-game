import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { config } from './config.js';
import { AppError } from './lib/errors.js';
import cookiePlugin from './plugins/cookie.js';
import { authRoutes } from './routes/auth.js';
import { gameRoutes } from './routes/game.js';
import { metaRoutes } from './routes/meta.js';
import { powRoutes } from './routes/pow.js';
import { realtimeRoutes } from './routes/realtime.js';
import { shopRoutes } from './routes/shop.js';
import { userRoutes } from './routes/users.js';

export function buildApp() {
  const app = Fastify({
    logger: process.env.NODE_ENV === 'production'
      ? true
      : {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname'
            }
          }
        }
  });

  app.register(cors, { origin: config.corsOrigin, credentials: true });
  app.register(websocket);
  app.register(cookiePlugin);
  app.register(authRoutes);
  app.register(metaRoutes);
  app.register(userRoutes);
  app.register(gameRoutes);
  app.register(powRoutes);
  app.register(realtimeRoutes);
  app.register(shopRoutes);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({ message: error.message });
    }
    if (typeof error === 'object' && error !== null && 'issues' in error) {
      return reply.status(400).send({ message: '请求参数不合法', details: error });
    }
    if (typeof error === 'object' && error !== null && 'statusCode' in error && 'message' in error) {
      const statusCode = typeof error.statusCode === 'number' ? error.statusCode : 500;
      const message = typeof error.message === 'string' ? error.message : '请求失败';
      if (statusCode < 500) {
        return reply.status(statusCode).send({ message });
      }
    }
    request.log?.error?.(error);
    return reply.status(500).send({ message: '服务器内部错误' });
  });

  return app;
}
