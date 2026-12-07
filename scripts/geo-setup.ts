/**
 * One-time download of GeoNames cities1000 (cities with population ≥ 1000, CC-BY 4.0)
 * into <dataDir>/geo/cities.json as [name, countryCode, lat, lon, population][].
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import yauzl from 'yauzl';
import { loadConfig } from '../server/config.js';
import { geoFile } from '../server/geo.js';

const SKIP_CODES = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH']);
const URL_ZIP ='https://download.geonames.org/export/dump/cities1000.zip';

function unzipEntry(buf: Buffer, name: string): Promise<string> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      zip.on('entry', (entry: yauzl.Entry) => {
        if (entry.fileName !== name) return zip.readEntry();
        zip.openReadStream(entry, (e, stream) => {
          if (e || !stream) return reject(e);
          const chunks: Buffer[] = [];
          stream.on('data', (c: Buffer) => chunks.push(c));
          stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
          stream.on('error', reject);
        });
      });
      zip.on('end', () => reject(new Error(`${name} not found in zip`)));
      zip.readEntry();
    });
  });
}

const out = geoFile(loadConfig().dataDir);
console.log(`Downloading ${URL_ZIP} …`);
const res = await fetch(URL_ZIP);
if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
const tsv = await unzipEntry(Buffer.from(await res.arrayBuffer()), 'cities1000.txt');

const cities: [string, string, number, number, number][] = [];
for (const line of tsv.split('\n')) {
  if (!line) continue;
  const f = line.split('\t');
  const lat = Number(f[4]);
  const lon = Number(f[5]);
  if (!f[1] || !f[8] || Number.isNaN(lat) || Number.isNaN(lon)) continue;
  // Skip neighbourhoods/sections (PPLX) and historical/abandoned/destroyed places.
  if (SKIP_CODES.has(f[7])) continue;
  cities.push([f[1], f[8], Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, Number(f[14]) || 0]);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(cities));
console.log(`Wrote ${cities.length} cities to ${out}`);
