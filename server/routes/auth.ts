import type { FastifyInstance, FastifyReply } from 'fastify';
import { needsSetup, setupAdmin, login, logout, validateSession } from '../auth.js';
import { requireAdmin, SESSION_COOKIE } from '../context.js';

const MAX_AGE = 30 * 24 * 60 * 60;

function setSessionCookie(reply: FastifyReply, token: string) {
  reply.setCookie(SESSION_COOKIE, token, { path: '/', httpOnly: true, sameSite: 'strict', maxAge: MAX_AGE });
}

interface Creds {
  username?: string;
  password?: string;
}

export async function authRoutes(app: FastifyInstance) {
  const { db } = app.ctx;

  app.get('/api/auth/status', async (request) => ({
    needsSetup: needsSetup(db),
    loggedIn: validateSession(db, request.cookies[SESSION_COOKIE]),
  }));

  app.post<{ Body: Creds }>('/api/auth/setup', async (request, reply) => {
    if (!needsSetup(db)) return reply.code(409).send({ error: 'already_setup' });
    const { username = '', password = '' } = request.body ?? {};
    try {
      setupAdmin(db, String(username), String(password));
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
    const r = login(db, String(username), String(password));
    if (r.ok) setSessionCookie(reply, r.token);
    return { ok: true };
  });

  app.post<{ Body: Creds }>('/api/auth/login', async (request, reply) => {
    const { username = '', password = '' } = request.body ?? {};
    const r = login(db, String(username), String(password));
    if (!r.ok) return reply.code(r.reason === 'locked' ? 429 : 401).send({ reason: r.reason });
    setSessionCookie(reply, r.token);
    return { ok: true };
  });

  app.post('/api/auth/logout', { preHandler: requireAdmin }, async (request, reply) => {
    logout(db, request.cookies[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
}
