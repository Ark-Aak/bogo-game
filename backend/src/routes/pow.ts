import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createPowChallenge, resetPowDifficulty, verifyPowChallenge } from '../services/pow-service.js';
import { requireSessionUser } from '../services/auth-service.js';

export async function powRoutes(app: FastifyInstance) {
  app.post('/api/pow/challenge', async (request) => {
    const user = await requireSessionUser(request);
    return createPowChallenge(user.id);
  });

  app.post('/api/pow/verify', async (request) => {
    const body = z.object({
      challengeId: z.string().uuid(),
      nonce: z.string().min(1).max(128)
    }).parse(request.body);

    const user = await requireSessionUser(request);

    return verifyPowChallenge({ ...body, userId: user.id });
  });

  app.post('/api/pow/reset-difficulty', async (request) => {
    const user = await requireSessionUser(request);
    return resetPowDifficulty(user.id);
  });
}
