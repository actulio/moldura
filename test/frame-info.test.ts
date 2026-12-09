import { describe, it, expect } from 'vitest';
import { infoSections } from '../frame/src/info.js';

const info = { adminUrl: 'http://192.168.1.5:8080/admin', ipadHost: '192.168.1.9', projectDir: '~/moldura', syncedAt: '2026-12-09T10:05:00' };

describe('ⓘ info screen', () => {
  it('shows the real admin link, sync time and photo count', () => {
    const all = JSON.stringify(infoSections(info, 11, 'pt'));
    expect(all).toContain('http://192.168.1.5:8080/admin');
    expect(all).toContain('cd ~/moldura && npm run ipad:sync');
    expect(all).toContain('09/12/2026 10:05 · 11 fotos');
    expect(all).toContain('192.168.1.9');
    expect(all).toContain('nada expira');
    expect(all).toContain('npm run reset-password');
  });

  it('has the same sections in English, and works before the first sync', () => {
    expect(infoSections(info, 3, 'en').map((s) => s.title)).toHaveLength(infoSections(info, 3, 'pt').length);
    expect(JSON.stringify(infoSections(null, 0, 'en'))).toContain('Last sync: ?');
  });
});
