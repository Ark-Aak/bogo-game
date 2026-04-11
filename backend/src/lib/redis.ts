import { Redis } from 'ioredis';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 2
});

const luaCandidates = [
  join(__dirname, '..', 'scripts', 'update-sequence.lua'),
  join(__dirname, '..', '..', 'src', 'scripts', 'update-sequence.lua')
];

const luaPath = luaCandidates.find((candidate) => existsSync(candidate));

if (!luaPath) {
  throw new Error('update-sequence.lua not found in dist or src');
}

export const sequenceUpdateLua = readFileSync(luaPath, 'utf8');
