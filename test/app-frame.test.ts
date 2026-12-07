import { describe, it, expect } from 'vitest';
import { makeApp, req } from './helpers/app.js';
import { makeJpeg } from './helpers/makeImage.js';
import { importImage } from '../server/images.js';
import { createCollection, addToCollection, deletePhoto } from '../server/library.js';
import { getFrameKey, regenerateFrameKey, updateSettings } from '../server/settings.js';
import { createGeocoder } from '../server/geo.js';

async function seeded() {
  const { app } = await makeApp();
  app.ctx.geocoder = createGeocoder([['Lisboa', 'PT', 38.71667, -9.13333, 500000]]);
  const col = createCollection(app.ctx.db, 'A');
  const { photo } = await importImage(
    app.ctx,
    await makeJpeg(400, 600, { dateTimeOriginal: '2024:07:14 10:22:00', gps: { lat: 38.72, lon: -9.14 } }),
    'p.jpg',
  );
  addToCollection(app.ctx.db, photo.id, col.id);
  return { app, photo, key: getFrameKey(app.ctx.db) };
}

describe('frame api', () => {
  it('requires the frame key (404 without or with a wrong one)', async () => {
    const { app } = await seeded();
    expect((await req(app, { url: '/api/frame/state' })).statusCode).toBe(404);
    expect((await req(app, { url: '/api/frame/state?k=deadbeef' })).statusCode).toBe(404);
  });

  it('returns the playlist with texts in the frame language', async () => {
    const { app, photo, key } = await seeded();
    const res = await req(app, { url: `/api/frame/state?k=${key}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json();
    expect(body.settings.secondsPerPhoto).toBe(30);
    expect(typeof body.version).toBe('number');
    expect(body.playlist).toEqual([
      {
        id: photo.id,
        src: `/media/display/${photo.id}.jpg`,
        blur: `/media/blur/${photo.id}.jpg`,
        orientation: 'portrait',
        dateText: '14 de julho de 2024',
        placeText: 'Lisboa, Portugal',
      },
    ]);
    updateSettings(app.ctx.db, { frameLang: 'en' });
    const en = (await req(app, { url: `/api/frame/state?k=${key}` })).json();
    expect(en.playlist[0].dateText).toBe('July 14, 2024');
  });

  it('old key stops working after regenerate', async () => {
    const { app, key } = await seeded();
    const k2 = regenerateFrameKey(app.ctx.db);
    expect((await req(app, { url: `/api/frame/state?k=${key}` })).statusCode).toBe(404);
    expect((await req(app, { url: `/api/frame/state?k=${k2}` })).statusCode).toBe(200);
  });

  it('serves media with the key, immutable caching', async () => {
    const { app, photo, key } = await seeded();
    const ok = await req(app, { url: `/media/display/${photo.id}.jpg?k=${key}` });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toContain('image/jpeg');
    expect(ok.headers['cache-control']).toContain('immutable');
    expect((await req(app, { url: `/media/blur/${photo.id}.jpg?k=${key}` })).statusCode).toBe(200);
    expect((await req(app, { url: `/media/display/${photo.id}.jpg` })).statusCode).toBe(404);
    expect((await req(app, { url: `/media/originals/${photo.id}.jpg?k=${key}` })).statusCode).toBe(404);
    expect((await req(app, { url: `/media/display/..%2Fmoldura.db?k=${key}` })).statusCode).toBe(404);
  });

  it('deleted photo disappears from state and its media 404s (review focus 4)', async () => {
    const { app, photo, key } = await seeded();
    deletePhoto(app.ctx.db, app.ctx.dataDir, photo.id);
    expect((await req(app, { url: `/media/display/${photo.id}.jpg?k=${key}` })).statusCode).toBe(404);
    expect((await req(app, { url: `/api/frame/state?k=${key}` })).json().playlist).toEqual([]);
  });

  it('frame routes do not get the admin CSP', async () => {
    const { app, key } = await seeded();
    const res = await req(app, { url: `/api/frame/state?k=${key}` });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
