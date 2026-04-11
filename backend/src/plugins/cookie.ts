import fp from 'fastify-plugin';
import cookie from '@fastify/cookie';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';

async function cookiePlugin(app: FastifyInstance) {
  await app.register(cookie, {
    secret: config.sessionSecret
  });
}

export default fp(cookiePlugin);
