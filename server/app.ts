import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import cookie from '@fastify/cookie';
import { openDb, type DB } from './db.js';
import { isLanAddress } from './lan.js';
import type { AppContext } from './context.js';
import type { Geocoder } from './geo.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { frameRoutes } from './routes/frame.js';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export interface BuildOptions {
  dataDir: string;
  db?: DB;
  geocoder?: Geocoder | null;
  logger?: boolean;
  /** Built front-ends (dist/frame, dist/admin). Default: ./dist */
  distDir?: string;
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
  // Default 'warn': request logs would otherwise contain the frame key (?k=…).
  const logger = opts.logger === false ? false : { level: process.env.LOG_LEVEL ?? 'warn' };
  const app = Fastify({ logger, bodyLimit: 1024 * 1024 });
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
  await app.register(frameRoutes);

  const distDir = opts.distDir ?? resolve('dist');
  const frameDir = join(distDir, 'frame');
  const adminDir = join(distDir, 'admin');
  if (existsSync(frameDir)) {
    await app.register(fastifyStatic, { root: frameDir, prefix: '/', wildcard: false, index: ['index.html'] });
  }
  if (existsSync(adminDir)) {
    await app.register(fastifyStatic, { root: adminDir, prefix: '/admin/', decorateReply: false, wildcard: false });
    // SPA: /admin and unknown /admin/* paths serve the admin index.html.
    const adminIndex = join(adminDir, 'index.html');
    const sendAdminIndex = async (_req: unknown, reply: FastifyReply) =>
      reply.type('text/html').header('Cache-Control', 'no-cache').send(await readFile(adminIndex));
    app.get('/admin', sendAdminIndex);
    app.setNotFoundHandler(async (request, reply) => {
      if (request.method === 'GET' && request.url.startsWith('/admin/')) return sendAdminIndex(request, reply);
      return reply.code(404).send({ error: 'not_found' });
    });
  }

  app.addHook('onClose', async () => {
    if (!opts.db) ctx.db.close();
  });
  return app;
}
