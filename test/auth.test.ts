import { describe, it, expect } from 'vitest';
import { openDb } from '../server/db.js';
import { needsSetup, setupAdmin, login, validateSession, logout, setPassword } from '../server/auth.js';
import { tmpDataDir } from './helpers/tmp.js';

const DAY = 24 * 60 * 60 * 1000;

function withAdmin() {
  const db = openDb(tmpDataDir());
  setupAdmin(db, 'ana', 'segredo123');
  return db;
}

describe('auth', () => {
  it('setup happens once', () => {
    const db = openDb(tmpDataDir());
    expect(needsSetup(db)).toBe(true);
    setupAdmin(db, 'ana', 'segredo123');
    expect(needsSetup(db)).toBe(false);
    expect(() => setupAdmin(db, 'bob', 'outrasenha')).toThrow();
  });

  it('rejects weak setup input', () => {
    const db = openDb(tmpDataDir());
    expect(() => setupAdmin(db, 'ana', 'short')).toThrow();
    expect(() => setupAdmin(db, '  ', 'segredo123')).toThrow();
  });

  it('does not store the password in plain text', () => {
    const db = withAdmin();
    const row = db.prepare('SELECT password_hash FROM admin').get() as { password_hash: string };
    expect(row.password_hash).not.toContain('segredo123');
  });

  it('logs in and validates the session', () => {
    const db = withAdmin();
    const r = login(db, 'ana', 'segredo123');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(validateSession(db, r.token)).toBe(true);
    expect(validateSession(db, 'nope')).toBe(false);
  });

  it('rejects wrong password and wrong username', () => {
    const db = withAdmin();
    expect(login(db, 'ana', 'errada123')).toEqual({ ok: false, reason: 'invalid' });
    expect(login(db, 'bob', 'segredo123')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('locks out after 5 failures for 60s', () => {
    const db = withAdmin();
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) login(db, 'ana', 'errada123', t0);
    expect(login(db, 'ana', 'segredo123', t0 + 1000)).toEqual({ ok: false, reason: 'locked' });
    expect(login(db, 'ana', 'segredo123', t0 + 61_000).ok).toBe(true);
  });

  it('success resets the failure counter', () => {
    const db = withAdmin();
    for (let i = 0; i < 4; i++) login(db, 'ana', 'errada123', 0);
    expect(login(db, 'ana', 'segredo123', 0).ok).toBe(true);
    for (let i = 0; i < 4; i++) login(db, 'ana', 'errada123', 0);
    expect(login(db, 'ana', 'segredo123', 0).ok).toBe(true);
  });

  it('sessions expire after 30 days', () => {
    const db = withAdmin();
    const r = login(db, 'ana', 'segredo123', 0);
    if (!r.ok) throw new Error('login failed');
    expect(validateSession(db, r.token, 30 * DAY - 1)).toBe(true);
    expect(validateSession(db, r.token, 30 * DAY + 1)).toBe(false);
  });

  it('logout invalidates', () => {
    const db = withAdmin();
    const r = login(db, 'ana', 'segredo123');
    if (!r.ok) throw new Error('login failed');
    logout(db, r.token);
    expect(validateSession(db, r.token)).toBe(false);
  });

  it('setPassword clears sessions and replaces the password', () => {
    const db = withAdmin();
    const r = login(db, 'ana', 'segredo123');
    if (!r.ok) throw new Error('login failed');
    setPassword(db, 'novasenha99');
    expect(validateSession(db, r.token)).toBe(false);
    expect(login(db, 'ana', 'segredo123').ok).toBe(false);
    expect(login(db, 'ana', 'novasenha99').ok).toBe(true);
  });
});
