import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from '../server/db.js';
import { loadConfig } from '../server/config.js';
import { tmpDataDir } from './helpers/tmp.js';

describe('openDb', () => {
  it('creates all tables and media folders', () => {
    const dir = tmpDataDir();
    const db = openDb(dir);
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[])
      .map((r) => r.name)
      .sort();
    expect(tables).toEqual(
      ['admin', 'collections', 'login_failures', 'photo_collections', 'photos', 'sessions', 'settings'].sort(),
    );
    for (const sub of ['originals', 'display', 'blur', 'thumb', 'geo']) {
      expect(existsSync(join(dir, sub))).toBe(true);
    }
    db.close();
  });

  it('is idempotent', () => {
    const dir = tmpDataDir();
    openDb(dir).close();
    expect(() => openDb(dir).close()).not.toThrow();
  });
});

describe('loadConfig', () => {
  it('uses defaults and env', () => {
    expect(loadConfig({}).port).toBe(8080);
    expect(loadConfig({}).dataDir).toMatch(/data$/);
    expect(loadConfig({ MOLDURA_DATA: '/x', PORT: '9000' })).toEqual({ dataDir: '/x', port: 9000 });
  });
});
