import { getSettings } from './settings.js';
import { createHash, randomBytes } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp, { type Metadata } from 'sharp';
import exifr from 'exifr';
import type { DB } from './db.js';
import type { Geocoder } from './geo.js';

export type Orientation = 'portrait' | 'landscape' | 'square';

export interface Photo {
  id: string;
  sha256: string;
  originalName: string;
  ext: string;
  takenAt: string | null;
  lat: number | null;
  lon: number | null;
  city: string | null;
  countryCode: string | null;
  width: number;
  height: number;
  orientation: Orientation;
  createdAt: string;
}

export interface ImportContext {
  db: DB;
  dataDir: string;
  geocoder: Geocoder | null;
}

export class UnsupportedImageError extends Error {
  constructor(message = 'unsupported image') {
    super(message);
    this.name = 'UnsupportedImageError';
  }
}

const FORMAT_EXT: Record<string, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' };
const DISPLAY_MAX = 1024;
const BLUR_WIDTH = 48;
const THUMB_MAX = 300;

/** EXIF "YYYY:MM:DD HH:MM:SS" → naive ISO "YYYY-MM-DDTHH:MM:SS", or null if missing/bogus. */
export function parseExifDate(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(v.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00'] = m;
  const Y = +y, M = +mo, D = +d, H = +h, MI = +mi, S = +s;
  if (Y < 1900 || M < 1 || M > 12 || D < 1 || D > 31 || H > 23 || MI > 59 || S > 59) return null;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}`;
}

export function classify(width: number, height: number): Orientation {
  if (Math.abs(width / height - 1) <= 0.05) return 'square';
  return width > height ? 'landscape' : 'portrait';
}

export function rowToPhoto(r: Record<string, unknown>): Photo {
  return {
    id: r.id as string,
    sha256: r.sha256 as string,
    originalName: r.original_name as string,
    ext: r.ext as string,
    takenAt: (r.taken_at as string) ?? null,
    lat: (r.lat as number) ?? null,
    lon: (r.lon as number) ?? null,
    city: (r.city as string) ?? null,
    countryCode: (r.country_code as string) ?? null,
    width: r.width as number,
    height: r.height as number,
    orientation: r.orientation as Orientation,
    createdAt: r.created_at as string,
  };
}

async function readMeta(buf: Buffer): Promise<{ takenAt: string | null; lat: number | null; lon: number | null }> {
  let takenAt: string | null = null;
  let lat: number | null = null;
  let lon: number | null = null;
  try {
    const tags = await exifr.parse(buf, { pick: ['DateTimeOriginal', 'CreateDate'], reviveValues: false });
    takenAt = parseExifDate(tags?.DateTimeOriginal) ?? parseExifDate(tags?.CreateDate);
  } catch {
    /* no exif */
  }
  try {
    const gps = await exifr.gps(buf);
    if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
      const isNullIsland = Math.abs(gps.latitude) < 1e-6 && Math.abs(gps.longitude) < 1e-6;
      if (!isNullIsland && Math.abs(gps.latitude) <= 90 && Math.abs(gps.longitude) <= 180) {
        lat = gps.latitude;
        lon = gps.longitude;
      }
    }
  } catch {
    /* no gps */
  }
  return { takenAt, lat, lon };
}

// One import at a time: keeps memory low on the 4 GB server.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export function importImage(
  ctx: ImportContext,
  buf: Buffer,
  originalName: string,
): Promise<{ photo: Photo; duplicate: boolean }> {
  return serial(() => doImport(ctx, buf, originalName));
}

async function doImport(ctx: ImportContext, buf: Buffer, originalName: string) {
  const { db, dataDir, geocoder } = ctx;
  const sha256 = createHash('sha256').update(buf).digest('hex');
  const existing = db.prepare('SELECT * FROM photos WHERE sha256 = ?').get(sha256) as Record<string, unknown> | undefined;
  if (existing) return { photo: rowToPhoto(existing), duplicate: true };

  let meta: Metadata;
  try {
    meta = await sharp(buf).metadata();
  } catch {
    throw new UnsupportedImageError();
  }
  const ext = meta.format ? FORMAT_EXT[meta.format] : undefined;
  if (!ext || !meta.width || !meta.height) throw new UnsupportedImageError();

  const rotated = (meta.orientation ?? 1) >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;

  const id = randomBytes(8).toString('hex');
  const base = () => sharp(buf).rotate().flatten({ background: '#000' });
  try {
    await base()
      .resize(DISPLAY_MAX, DISPLAY_MAX, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toFile(join(dataDir, 'display', `${id}.jpg`));
    await base()
      .resize(BLUR_WIDTH)
      .blur(2)
      .jpeg({ quality: 60 })
      .toFile(join(dataDir, 'blur', `${id}.jpg`));
    await base()
      .resize(THUMB_MAX, THUMB_MAX, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 75 })
      .toFile(join(dataDir, 'thumb', `${id}.jpg`));
    if (getSettings(db).keepOriginals) writeFileSync(join(dataDir, 'originals', `${id}.${ext}`), buf);
  } catch {
    deletePhotoFiles(dataDir, { id, ext });
    throw new UnsupportedImageError('could not process image');
  }

  const { takenAt, lat, lon } = await readMeta(buf);
  const place = lat !== null && lon !== null && geocoder ? geocoder.lookup(lat, lon) : null;

  const photo: Photo = {
    id,
    sha256,
    originalName: String(originalName).slice(0, 255),
    ext,
    takenAt,
    lat,
    lon,
    city: place?.city ?? null,
    countryCode: place?.countryCode ?? null,
    width,
    height,
    orientation: classify(width, height),
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO photos (id, sha256, original_name, ext, taken_at, lat, lon, city, country_code, width, height, orientation, created_at)
     VALUES (@id, @sha256, @originalName, @ext, @takenAt, @lat, @lon, @city, @countryCode, @width, @height, @orientation, @createdAt)`,
  ).run(photo);
  return { photo, duplicate: false };
}

export function deletePhotoFiles(dataDir: string, photo: Pick<Photo, 'id' | 'ext'>): void {
  for (const d of ['display', 'blur', 'thumb']) rmSync(join(dataDir, d, `${photo.id}.jpg`), { force: true });
  rmSync(join(dataDir, 'originals', `${photo.id}.${photo.ext}`), { force: true });
}
