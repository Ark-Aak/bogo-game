import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { buildOAuthLoginUrl, getSessionUser, handleOAuthCallback, logoutSession } from '../services/auth-service.js';
import { config } from '../config.js';

export async function authRoutes(app: FastifyInstance) {
  app.get('/api/auth/login', async (_request, reply) => {
    const url = await buildOAuthLoginUrl();
    reply.redirect(url);
  });

  app.get('/api/auth/callback', async (request, reply) => {
    const query = z.object({
      code: z.string().optional(),
      state: z.string().optional(),
      error: z.string().optional(),
      error_description: z.string().optional()
    }).parse(request.query);

    await handleOAuthCallback(
      {
        code: query.code,
        state: query.state,
        error: query.error,
        errorDescription: query.error_description
      },
      reply
    );
  });

  app.get('/api/auth/me', async (request) => {
    const user = await getSessionUser(request);
    return {
      providerName: config.oauthProviderName,
      user
    };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    await logoutSession(request, reply);
    return { ok: true };
  });
}
