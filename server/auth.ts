import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DB } from './db.js';

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILURES = 5;
const LOCK_MS = 60_000;
export const MIN_PASSWORD = 8;

interface AdminRow {
  username: string;
  password_hash: string;
  salt: string;
}

function hash(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function getAdmin(db: DB): AdminRow | undefined {
  return db.prepare('SELECT username, password_hash, salt FROM admin WHERE id = 1').get() as AdminRow | undefined;
}

function checkPassword(password: string): void {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new Error('password too short');
}

export function needsSetup(db: DB): boolean {
  return !getAdmin(db);
}

export function setupAdmin(db: DB, username: string, password: string): void {
  if (getAdmin(db)) throw new Error('admin already exists');
  if (typeof username !== 'string' || !username.trim()) throw new Error('username required');
  checkPassword(password);
  const salt = randomBytes(16).toString('hex');
  db.prepare('INSERT INTO admin (id, username, password_hash, salt) VALUES (1, ?, ?, ?)').run(
    username.trim(),
    hash(password, salt),
    salt,
  );
}

export function setPassword(db: DB, password: string): void {
  checkPassword(password);
  const salt = randomBytes(16).toString('hex');
  const res = db.prepare('UPDATE admin SET password_hash = ?, salt = ? WHERE id = 1').run(hash(password, salt), salt);
  if (res.changes === 0) throw new Error('no admin account yet');
  db.prepare('DELETE FROM sessions').run();
  db.prepare('DELETE FROM login_failures').run();
}

function getFailures(db: DB): { count: number; locked_until: number } {
  return (
    (db.prepare('SELECT count, locked_until FROM login_failures WHERE id = 1').get() as
      | { count: number; locked_until: number }
      | undefined) ?? { count: 0, locked_until: 0 }
  );
}

function setFailures(db: DB, count: number, lockedUntil: number): void {
  db.prepare(
    `INSERT INTO login_failures (id, count, locked_until) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET count = excluded.count, locked_until = excluded.locked_until`,
  ).run(count, lockedUntil);
}

export type LoginResult = { ok: true; token: string } | { ok: false; reason: 'invalid' | 'locked' };

export function login(db: DB, username: string, password: string, now = Date.now()): LoginResult {
  const f = getFailures(db);
  if (f.locked_until > now) return { ok: false, reason: 'locked' };

  const admin = getAdmin(db);
  let valid = false;
  if (admin && typeof password === 'string') {
    const expected = Buffer.from(admin.password_hash, 'hex');
    const actual = Buffer.from(hash(password, admin.salt), 'hex');
    valid = timingSafeEqual(expected, actual) && admin.username === String(username ?? '').trim();
  }

  if (!valid) {
    const count = f.count + 1;
    if (count >= MAX_FAILURES) setFailures(db, 0, now + LOCK_MS);
    else setFailures(db, count, 0);
    return { ok: false, reason: 'invalid' };
  }

  setFailures(db, 0, 0);
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, expires_at) VALUES (?, ?)').run(token, now + SESSION_MS);
  return { ok: true, token };
}

export function validateSession(db: DB, token: string | undefined, now = Date.now()): boolean {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  if (!token) return false;
  return !!db.prepare('SELECT 1 FROM sessions WHERE token = ?').get(token);
}

export function logout(db: DB, token: string | undefined): void {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}
