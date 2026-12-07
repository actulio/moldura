import { describe, it, expect } from 'vitest';
import pt from '../admin/src/locales/pt.json';
import en from '../admin/src/locales/en.json';

describe('admin locales', () => {
  it('pt and en have the same keys and no empty values', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(pt).sort());
    for (const [k, v] of [...Object.entries(pt), ...Object.entries(en)]) {
      expect(typeof v, k).toBe('string');
      expect((v as string).trim().length, k).toBeGreaterThan(0);
    }
  });

  it('placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(pt) as (keyof typeof pt)[]) {
      expect(ph(en[k]), k).toEqual(ph(pt[k]));
    }
  });
});
