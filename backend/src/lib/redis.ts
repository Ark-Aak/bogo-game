import { Redis } from 'ioredis';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 2
});

export const sequenceUpdateLua = readFileSync(
  join(__dirname, '..', 'scripts', 'update-sequence.lua'),
  'utf8'
);
