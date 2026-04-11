import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireSessionUser } from '../services/auth-service.js';
import { addPrizeCardCodes, createPrize, listPrizes, listUserRedemptions, redeemPrize, updatePrize } from '../services/shop-service.js';
import { AppError } from '../lib/errors.js';

function requireAdmin(isAdmin: boolean) {
  if (!isAdmin) {
    throw new AppError('仅管理员可执行此操作', 403);
  }
}

export async function shopRoutes(app: FastifyInstance) {
  app.get('/api/shop/prizes', async (request) => {
    const user = await requireSessionUser(request);
    return {
      items: await listPrizes(user.isAdmin)
    };
  });

  app.get('/api/shop/redemptions', async (request) => {
    const user = await requireSessionUser(request);
    return {
      items: await listUserRedemptions(user.id)
    };
  });

  app.post('/api/shop/prizes', async (request) => {
    const user = await requireSessionUser(request);
    requireAdmin(user.isAdmin);

    const body = z.object({
      title: z.string().min(1).max(80),
      description: z.string().min(1).max(500),
      costPoints: z.number().int().min(1),
      stock: z.number().int().min(0).nullable(),
      active: z.boolean().default(true),
      fulfillmentMode: z.enum(['manual', 'auto_card']).default('manual')
    }).parse(request.body);

    return createPrize({ ...body, createdByUserId: user.id });
  });

  app.put('/api/shop/prizes/:prizeId', async (request) => {
    const user = await requireSessionUser(request);
    requireAdmin(user.isAdmin);

    const params = z.object({ prizeId: z.string().uuid() }).parse(request.params);
    const body = z.object({
      title: z.string().min(1).max(80),
      description: z.string().min(1).max(500),
      costPoints: z.number().int().min(1),
      stock: z.number().int().min(0).nullable(),
      active: z.boolean(),
      fulfillmentMode: z.enum(['manual', 'auto_card'])
    }).parse(request.body);

    return updatePrize({ prizeId: params.prizeId, ...body });
  });

  app.post('/api/shop/prizes/:prizeId/cards', async (request) => {
    const user = await requireSessionUser(request);
    requireAdmin(user.isAdmin);

    const params = z.object({ prizeId: z.string().uuid() }).parse(request.params);
    const body = z.object({
      codes: z.array(z.string().min(1).max(200)).min(1)
    }).parse(request.body);

    return addPrizeCardCodes(
      params.prizeId,
      body.codes.map((code) => code.trim()).filter(Boolean)
    );
  });

  app.post('/api/shop/redeem', async (request) => {
    const user = await requireSessionUser(request);
    const body = z.object({ prizeId: z.string().uuid() }).parse(request.body);
    return redeemPrize(user.id, body.prizeId);
  });
}
