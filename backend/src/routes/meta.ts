import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';

export async function metaRoutes(app: FastifyInstance) {
  app.get('/api/meta/public', async () => {
    return {
      pow: {
        algorithm: 'Argon2id',
        cooldownSeconds: config.baseCooldownSeconds,
        memoryKiB: config.powMemoryKib,
        timeCost: config.powTimeCost,
        parallelism: config.powParallelism,
        baseDifficulty: config.powBaseDifficulty,
        difficultyStepUses: config.powDifficultyStepUses
      }
    };
  });
}
