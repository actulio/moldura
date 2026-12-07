import type { FastifyReply, FastifyRequest } from 'fastify';
import type { DB } from './db.js';
import type { Geocoder } from './geo.js';
import { validateSession } from './auth.js';

export interface AppContext {
  db: DB;
  dataDir: string;
  geocoder: Geocoder | null;
}

declare module 'fastify' {
  interface FastifyInstance {
    ctx: AppContext;
  }
}

export const SESSION_COOKIE = 'moldura_session';

/** preHandler: 401 unless the request carries a valid admin session cookie. */
export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = request.cookies[SESSION_COOKIE];
  if (!validateSession(request.server.ctx.db, token)) {
    await reply.code(401).send({ error: 'unauthorized' });
  }
}
