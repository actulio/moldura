import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { openDb } from '../server/db.js';
import { createGeocoder, type City } from '../server/geo.js';
import { importImage, parseExifDate, deletePhotoFiles, UnsupportedImageError, type ImportContext } from '../server/images.js';
import { makeJpeg, makePng, makeGif } from './helpers/makeImage.js';
import { tmpDataDir } from './helpers/tmp.js';
import { updateSettings } from '../server/settings.js';

const cities = JSON.parse(readFileSync(new URL('./fixtures/cities-mini.json', import.meta.url), 'utf8')) as City[];

function ctx(): ImportContext {
  const dataDir = tmpDataDir();
  return { db: openDb(dataDir), dataDir, geocoder: createGeocoder(cities) };
}

async function dims(file: string) {
  const m = await sharp(file).metadata();
  return { w: m.width!, h: m.height! };
}

describe('parseExifDate', () => {
  it('parses EXIF strings and rejects junk', () => {
    expect(parseExifDate('2024:07:14 10:22:00')).toBe('2024-07-14T10:22:00');
    expect(parseExifDate('0000:00:00 00:00:00')).toBeNull();
    expect(parseExifDate('')).toBeNull();
    expect(parseExifDate('garbage')).toBeNull();
    expect(parseExifDate(undefined)).toBeNull();
    expect(parseExifDate('2024:13:40 10:22:00')).toBeNull();
  });
});

describe('importImage', () => {
  let c: ImportContext;
  beforeAll(() => {
    c = ctx();
  });

  it('imports a portrait JPEG with date and place', async () => {
    const buf = await makeJpeg(3000, 4000, {
      dateTimeOriginal: '2024:07:14 10:22:00',
      gps: { lat: 38.72, lon: -9.14 },
    });
    const { photo, duplicate } = await importImage(c, buf, 'IMG_1.jpg');
    expect(duplicate).toBe(false);
    expect(photo.takenAt).toBe('2024-07-14T10:22:00');
    expect(photo.orientation).toBe('portrait');
    expect(photo.city).toBe('Lisboa');
    expect(photo.countryCode).toBe('PT');
    expect(photo.width).toBe(3000);
    expect(photo.height).toBe(4000);
    const d = await dims(join(c.dataDir, 'display', `${photo.id}.jpg`));
    expect(d.w).toBeLessThanOrEqual(1024);
    expect(d.h).toBe(1024);
    expect(existsSync(join(c.dataDir, 'blur', `${photo.id}.jpg`))).toBe(true);
    expect(existsSync(join(c.dataDir, 'thumb', `${photo.id}.jpg`))).toBe(true);
    // default: originals are not kept (the frame and admin only use the resized copies)
    expect(existsSync(join(c.dataDir, 'originals', `${photo.id}.jpg`))).toBe(false);
  });

  it('keeps the original when keepOriginals is on', async () => {
    const k = ctx();
    updateSettings(k.db, { keepOriginals: true });
    const { photo } = await importImage(k, await makeJpeg(400, 300), 'keep.jpg');
    expect(existsSync(join(k.dataDir, 'originals', `${photo.id}.jpg`))).toBe(true);
  });

  it('applies EXIF orientation (rotated sensor image becomes portrait)', async () => {
    const buf = await makeJpeg(4000, 3000, { orientation: 6 });
    const { photo } = await importImage(c, buf, 'rot.jpg');
    expect(photo.orientation).toBe('portrait');
    expect(photo.width).toBe(3000);
    const d = await dims(join(c.dataDir, 'display', `${photo.id}.jpg`));
    expect(d.h).toBeGreaterThan(d.w);
  });

  it('dedupes identical files', async () => {
    const buf = await makeJpeg(800, 600, undefined, '#123456');
    const a = await importImage(c, buf, 'a.jpg');
    const b = await importImage(c, buf, 'b.jpg');
    expect(b.duplicate).toBe(true);
    expect(b.photo.id).toBe(a.photo.id);
    const n = c.db.prepare('SELECT COUNT(*) n FROM photos WHERE sha256 = ?').get(a.photo.sha256) as { n: number };
    expect(n.n).toBe(1);
  });

  it('rejects non-images and unsupported formats', async () => {
    await expect(importImage(c, Buffer.from('not an image at all'), 'x.jpg')).rejects.toBeInstanceOf(
      UnsupportedImageError,
    );
    await expect(importImage(c, await makeGif(), 'x.gif')).rejects.toBeInstanceOf(UnsupportedImageError);
  });

  it('treats a zeroed EXIF date as no date (review focus 1)', async () => {
    const buf = await makeJpeg(600, 400, { dateTimeOriginal: '0000:00:00 00:00:00' });
    const { photo } = await importImage(c, buf, 'z.jpg');
    expect(photo.takenAt).toBeNull();
  });

  it('treats GPS 0,0 as no location (review focus 2)', async () => {
    const buf = await makeJpeg(600, 401, { gps: { lat: 0, lon: 0 } });
    const { photo } = await importImage(c, buf, 'g.jpg');
    expect(photo.lat).toBeNull();
    expect(photo.lon).toBeNull();
    expect(photo.city).toBeNull();
    expect(photo.countryCode).toBeNull();
  });

  it('handles a large panorama PNG (review focus 5)', async () => {
    const buf = await makePng(12000, 2000);
    const { photo } = await importImage(c, buf, 'pano.png');
    expect(photo.orientation).toBe('landscape');
    const d = await dims(join(c.dataDir, 'display', `${photo.id}.jpg`));
    expect(d.w).toBe(1024);
    expect(Math.abs(d.h - 171)).toBeLessThanOrEqual(1);
  });

  it('no EXIF → no date, no place; square detection', async () => {
    const { photo } = await importImage(c, await makeJpeg(1000, 1030), 's.jpg');
    expect(photo.takenAt).toBeNull();
    expect(photo.city).toBeNull();
    expect(photo.orientation).toBe('square');
  });

  it('deletePhotoFiles removes all four files', async () => {
    const { photo } = await importImage(c, await makeJpeg(500, 300, undefined, '#abcdef'), 'd.jpg');
    deletePhotoFiles(c.dataDir, photo);
    for (const d of ['display', 'blur', 'thumb']) expect(existsSync(join(c.dataDir, d, `${photo.id}.jpg`))).toBe(false);
    expect(existsSync(join(c.dataDir, 'originals', `${photo.id}.jpg`))).toBe(false);
  });
});
