import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { openDb, type DB } from './db.js';
import { isLanAddress } from './lan.js';
import type { AppContext } from './context.js';
import type { Geocoder } from './geo.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';

export interface BuildOptions {
  dataDir: string;
  db?: DB;
  geocoder?: Geocoder | null;
  logger?: boolean;
}

const ADMIN_CSP = [
  "default-src 'self'",
  "img-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export async function buildApp(opts: BuildOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? true, bodyLimit: 1024 * 1024 });
  const ctx: AppContext = {
    db: opts.db ?? openDb(opts.dataDir),
    dataDir: opts.dataDir,
    geocoder: opts.geocoder ?? null,
  };
  app.decorate('ctx', ctx);

  // 1. LAN only. No proxy in front, so request.ip is the socket address.
  app.addHook('onRequest', async (request, reply) => {
    if (!isLanAddress(request.ip)) return reply.code(403).send({ error: 'forbidden' });
  });

  // 2. CSRF belt-and-braces on top of SameSite=Strict: custom header on every mutating API call.
  app.addHook('onRequest', async (request, reply) => {
    const m = request.method;
    if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS' && request.url.startsWith('/api/')) {
      if (request.headers['x-moldura'] !== '1') return reply.code(403).send({ error: 'forbidden' });
    }
  });

  // 3. Security headers. Frame page (Safari 9) gets only the simple ones.
  app.addHook('onSend', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    if (request.url.startsWith('/admin') || request.url.startsWith('/api/')) {
      reply.header('Content-Security-Policy', ADMIN_CSP);
      reply.header('X-Frame-Options', 'DENY');
    }
  });

  await app.register(cookie);
  await app.register(authRoutes);
  await app.register(adminRoutes);

  app.addHook('onClose', async () => {
    if (!opts.db) ctx.db.close();
  });
  return app;
}
