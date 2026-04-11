import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getGameSnapshot, submitDailyAction } from '../services/game-service.js';
import { requireSessionUser } from '../services/auth-service.js';

export async function gameRoutes(app: FastifyInstance) {
  app.get('/api/game/state', async (request) => {
    const user = await requireSessionUser(request);
    return getGameSnapshot(user.id);
  });

  app.post('/api/game/action', async (request) => {
    const body = z.object({
      expectedVersion: z.number().int().positive(),
      action: z.enum(['swap', 'skip']),
      left: z.number().int().min(0).max(9),
      right: z.number().int().min(0).max(9)
    }).parse(request.body);

    const user = await requireSessionUser(request);

    return submitDailyAction({ ...body, userId: user.id });
  });
}
