import { describe, it, expect, beforeAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'acorn';

const root = join(import.meta.dirname, '..');
let js = '';

describe('frame build', () => {
  beforeAll(() => {
    execFileSync('node', [join(root, 'scripts/build-frame.mjs')], { cwd: root, stdio: 'pipe' });
    js = readFileSync(join(root, 'dist/frame/frame.js'), 'utf8');
  }, 60000);

  it('bundles the entry module and its dependencies', () => {
    for (const m of ['main', 'logic', 'xhr']) expect(js).toContain(`defs["${m}"]`);
  });

  it('is valid ES5', () => {
    expect(() => parse(js, { ecmaVersion: 5 })).not.toThrow();
  });

  it('uses no fetch or Intl (not in Safari 9)', () => {
    expect(js).not.toMatch(/\bfetch\(/);
    expect(js).not.toMatch(/\bIntl\./);
  });

  it('exposes the native-app hook (window.molduraState)', () => {
    expect(js).toContain('molduraState');
    expect(js).toContain('moldura://');
  });

  it('ships html and css', () => {
    const html = readFileSync(join(root, 'dist/frame/index.html'), 'utf8');
    expect(html).toContain('apple-mobile-web-app-capable');
    // relative paths: the iPad app loads the page from file:// inside its bundle
    expect(html).toContain('src="frame.js"');
    expect(html).toContain('href="frame.css"');
    expect(html).toContain('id="debug"');
    readFileSync(join(root, 'dist/frame/frame.css'), 'utf8');
  });
});
