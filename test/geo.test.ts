import { describe, it, expect } from 'vitest';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGeocoder, loadGeocoder, countryName, type City } from '../server/geo.js';
import { tmpDataDir } from './helpers/tmp.js';

const cities = JSON.parse(readFileSync(new URL('./fixtures/cities-mini.json', import.meta.url), 'utf8')) as City[];

describe('geocoder', () => {
  const geo = createGeocoder(cities);

  it('finds the nearest city', () => {
    expect(geo.lookup(38.72, -9.14)).toEqual({ city: 'Lisboa', countryCode: 'PT' });
    expect(geo.lookup(41.1, -8.6)).toEqual({ city: 'Porto', countryCode: 'PT' });
  });

  it('returns only the country when the nearest city is 50–200 km away', () => {
    expect(geo.lookup(41.15, -7.9)).toEqual({ city: null, countryCode: 'PT' });
  });

  it('returns null in the middle of nowhere (> 200 km)', () => {
    expect(geo.lookup(39, -30)).toBeNull();
  });

  it('prefers a big city a few km away over a tiny place next door', () => {
    const g = createGeocoder([
      ['New York City', 'US', 40.71427, -74.00597, 8_800_000],
      ['Weehawken', 'US', 40.76955, -74.02042, 14_000],
    ]);
    expect(g.lookup(40.758, -73.9855)).toEqual({ city: 'New York City', countryCode: 'US' });
    // but a sizeable town you're standing in still wins over a far big city
    const g2 = createGeocoder([
      ['Lisboa', 'PT', 38.71667, -9.13333, 500_000],
      ['Amadora', 'PT', 38.75382, -9.23083, 175_000],
    ]);
    expect(g2.lookup(38.754, -9.231)).toEqual({ city: 'Amadora', countryCode: 'PT' });
  });

  it('loads from data dir, or null when missing', () => {
    const dir = tmpDataDir();
    expect(loadGeocoder(dir)).toBeNull();
    mkdirSync(join(dir, 'geo'), { recursive: true });
    writeFileSync(join(dir, 'geo', 'cities.json'), JSON.stringify(cities));
    expect(loadGeocoder(dir)!.lookup(-23.55, -46.63)).toEqual({ city: 'São Paulo', countryCode: 'BR' });
  });
});

describe('countryName', () => {
  it('localises', () => {
    expect(countryName('PT', 'pt')).toBe('Portugal');
    expect(countryName('BR', 'en')).toBe('Brazil');
    expect(countryName('BR', 'pt')).toBe('Brasil');
    expect(countryName('DE', 'pt')).toBe('Alemanha');
  });
});
