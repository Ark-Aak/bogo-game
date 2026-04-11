import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createGuestUser, getLeaderboard } from '../services/user-service.js';

export async function userRoutes(app: FastifyInstance) {
  app.post('/api/users/guest', async (request) => {
    const body = z.object({ username: z.string().min(1).max(32) }).parse(request.body);
    return createGuestUser(body.username);
  });

  app.get('/api/leaderboard', async (request) => {
    const query = z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) }).parse(request.query);
    return {
      items: await getLeaderboard(query.limit)
    };
  });
}
