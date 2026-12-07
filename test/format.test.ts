import { describe, it, expect } from 'vitest';
import { formatDate, formatPlace } from '../server/format.js';

describe('formatDate', () => {
  it('formats naive dates in pt and en', () => {
    expect(formatDate('2024-07-14T10:22:00', 'pt')).toBe('14 de julho de 2024');
    expect(formatDate('2024-07-14T10:22:00', 'en')).toBe('July 14, 2024');
    expect(formatDate('2023-12-01T23:59:59', 'pt')).toBe('1 de dezembro de 2023');
    expect(formatDate('2023-03-05T00:00:00', 'en')).toBe('March 5, 2023');
  });
  it('does not shift days across timezones', () => {
    expect(formatDate('2024-01-01T00:30:00', 'en')).toBe('January 1, 2024');
  });
});

describe('formatPlace', () => {
  it('joins city and localised country', () => {
    expect(formatPlace('Lisboa', 'PT', 'en')).toBe('Lisboa, Portugal');
    expect(formatPlace('Gramado', 'BR', 'pt')).toBe('Gramado, Brasil');
  });
  it('country only, or null', () => {
    expect(formatPlace(null, 'BR', 'pt')).toBe('Brasil');
    expect(formatPlace(null, null, 'pt')).toBeNull();
  });
});
