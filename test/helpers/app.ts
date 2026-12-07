import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../../server/app.js';
import { tmpDataDir } from './tmp.js';

export const LAN = '192.168.1.20';

export async function makeApp(): Promise<{ app: FastifyInstance; dataDir: string }> {
  const dataDir = tmpDataDir();
  const app = await buildApp({ dataDir, logger: false });
  return { app, dataDir };
}

export function req(app: FastifyInstance, opts: InjectOptions & { cookie?: string }) {
  const headers: Record<string, string> = { ...(opts.headers as Record<string, string>) };
  if (opts.cookie) headers.cookie = `moldura_session=${opts.cookie}`;
  if (opts.method && opts.method !== 'GET' && headers['x-moldura'] === undefined) headers['x-moldura'] = '1';
  return app.inject({ remoteAddress: LAN, ...opts, headers });
}

export async function setupAndLogin(app: FastifyInstance): Promise<string> {
  const res = await req(app, {
    method: 'POST',
    url: '/api/auth/setup',
    payload: { username: 'ana', password: 'segredo123' },
  });
  const c = res.cookies.find((c) => c.name === 'moldura_session');
  if (!c) throw new Error('no session cookie: ' + res.body);
  return c.value;
}
