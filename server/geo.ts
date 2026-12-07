import KDBush from 'kdbush';
import { around, distance } from 'geokdbush';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Lang } from './settings.js';

/** [name, countryCode, lat, lon, population?] */
export type City = [string, string, number, number, number?];

export interface GeoResult {
  city: string | null;
  countryCode: string;
}

export interface Geocoder {
  lookup(lat: number, lon: number): GeoResult | null;
}

const MAX_CITY_KM = 50;
/** Beyond this, we don't trust the nearest city's country either (open sea, etc.). */
const MAX_COUNTRY_KM = 200;

export function createGeocoder(cities: City[]): Geocoder {
  const index = new KDBush(cities.length);
  for (const c of cities) index.add(c[3], c[2]);
  index.finish();
  return {
    lookup(lat, lon) {
      if (!cities.length) return null;
      const [nearestId] = around(index, lon, lat, 1) as number[];
      if (nearestId === undefined) return null;
      const nearest = cities[nearestId];
      const nearestKm = distance(lon, lat, nearest[3], nearest[2]);
      if (nearestKm > MAX_COUNTRY_KM) return null;
      if (nearestKm > MAX_CITY_KM) return { city: null, countryCode: nearest[1] };

      // Among nearby places, prefer the "most significant": population / distance².
      // Stops a tiny suburb next door from beating the big city a few km away.
      let best = nearest;
      let bestScore = -1;
      for (const id of around(index, lon, lat, 50, MAX_CITY_KM) as number[]) {
        const c = cities[id];
        const km = Math.max(1, distance(lon, lat, c[3], c[2]));
        const score = (c[4] ?? 1000) / (km * km);
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
      return { city: best[0], countryCode: best[1] };
    },
  };
}

export function geoFile(dataDir: string): string {
  return join(dataDir, 'geo', 'cities.json');
}

export function loadGeocoder(dataDir: string): Geocoder | null {
  const f = geoFile(dataDir);
  if (!existsSync(f)) return null;
  return createGeocoder(JSON.parse(readFileSync(f, 'utf8')) as City[]);
}

const displayNames: Partial<Record<Lang, Intl.DisplayNames>> = {};

export function countryName(code: string, lang: Lang): string {
  const dn = (displayNames[lang] ??= new Intl.DisplayNames([lang === 'pt' ? 'pt-BR' : 'en'], { type: 'region' }));
  try {
    return dn.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
