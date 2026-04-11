import crypto from 'node:crypto';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyInstance } from 'fastify';
import { requireSessionUser } from '../services/auth-service.js';
import { ensureTodayRound } from '../services/game-service.js';
import { registerRealtimeClient } from '../services/realtime-service.js';

export async function realtimeRoutes(app: FastifyInstance) {
  app.get('/api/game/ws', { websocket: true }, async (socket: WebSocket, request) => {
    try {
      await requireSessionUser(request);
      const clientId = crypto.randomUUID();
      registerRealtimeClient(clientId, socket);

      const { roundId, state } = await ensureTodayRound();
      socket.send(JSON.stringify({ type: 'round_state', date: new Date().toISOString().slice(0, 10), roundId, state }));
    } catch (error) {
      socket.close(1008, error instanceof Error ? error.message : 'Unauthorized');
    }
  });
}
