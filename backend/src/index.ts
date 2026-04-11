import { buildApp } from './app.js';
import { config } from './config.js';
import { pool } from './lib/db.js';
import { redis } from './lib/redis.js';

const app = buildApp();

const start = async () => {
  try {
    await pool.query('SELECT 1');
    await redis.ping();
    await app.listen({ port: config.port, host: '0.0.0.0' });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

start();
