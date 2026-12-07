import { describe, it, expect } from 'vitest';
import { makeApp, req, setupAndLogin } from './helpers/app.js';

describe('app: lan filter, headers, auth routes', () => {
  it('rejects non-LAN clients with 403', async () => {
    const { app } = await makeApp();
    const res = await app.inject({ url: '/api/auth/status', remoteAddress: '8.8.8.8' });
    expect(res.statusCode).toBe(403);
    const res2 = await app.inject({ url: '/', remoteAddress: '2001:4860::1' });
    expect(res2.statusCode).toBe(403);
  });

  it('status reports setup, then setup sets a strict httpOnly cookie', async () => {
    const { app } = await makeApp();
    const s1 = await req(app, { url: '/api/auth/status' });
    expect(s1.json()).toEqual({ needsSetup: true, loggedIn: false });
    const res = await req(app, { method: 'POST', url: '/api/auth/setup', payload: { username: 'ana', password: 'segredo123' } });
    expect(res.statusCode).toBe(200);
    const c = res.cookies.find((c) => c.name === 'moldura_session')!;
    expect(c.httpOnly).toBe(true);
    expect(String(c.sameSite).toLowerCase()).toBe('strict');
    expect(c.maxAge).toBe(30 * 24 * 60 * 60);
    const s2 = await req(app, { url: '/api/auth/status', cookie: c.value });
    expect(s2.json()).toEqual({ needsSetup: false, loggedIn: true });
  });

  it('setup twice is refused; short password is 400', async () => {
    const { app } = await makeApp();
    const bad = await req(app, { method: 'POST', url: '/api/auth/setup', payload: { username: 'ana', password: 'x' } });
    expect(bad.statusCode).toBe(400);
    await setupAndLogin(app);
    const again = await req(app, { method: 'POST', url: '/api/auth/setup', payload: { username: 'b', password: 'segredo123' } });
    expect(again.statusCode).toBe(409);
  });

  it('login: wrong → 401, right → cookie; logout requires session', async () => {
    const { app } = await makeApp();
    await setupAndLogin(app);
    const wrong = await req(app, { method: 'POST', url: '/api/auth/login', payload: { username: 'ana', password: 'errada123' } });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toEqual({ reason: 'invalid' });
    const ok = await req(app, { method: 'POST', url: '/api/auth/login', payload: { username: 'ana', password: 'segredo123' } });
    expect(ok.statusCode).toBe(200);
    const token = ok.cookies.find((c) => c.name === 'moldura_session')!.value;

    const noCookie = await req(app, { method: 'POST', url: '/api/auth/logout' });
    expect(noCookie.statusCode).toBe(401);
    const out = await req(app, { method: 'POST', url: '/api/auth/logout', cookie: token });
    expect(out.statusCode).toBe(200);
    const s = await req(app, { url: '/api/auth/status', cookie: token });
    expect(s.json().loggedIn).toBe(false);
  });

  it('non-GET api calls without X-Moldura header are 403', async () => {
    const { app } = await makeApp();
    const res = await req(app, {
      method: 'POST',
      url: '/api/auth/setup',
      headers: { 'x-moldura': '' },
      payload: { username: 'ana', password: 'segredo123' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('sends security headers on api', async () => {
    const { app } = await makeApp();
    const res = await req(app, { url: '/api/auth/status' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(String(res.headers['content-security-policy'])).toContain("default-src 'self'");
    expect(String(res.headers['content-security-policy'])).toContain("frame-ancestors 'none'");
  });
});
