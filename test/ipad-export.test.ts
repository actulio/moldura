import { describe, it, expect } from 'vitest';
import { makeApp } from './helpers/app.js';
import { makeJpeg } from './helpers/makeImage.js';
import { importImage } from '../server/images.js';
import { createCollection, addToCollection, setCollectionEnabled } from '../server/library.js';
import { updateSettings, ValidationError } from '../server/settings.js';
import { createGeocoder } from '../server/geo.js';
import { buildIpadState } from '../server/ipad-export.js';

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
  return { db: app.ctx.db, photo, col };
}

describe('iPad export (state.json)', () => {
  it('lists enabled photos with relative paths and formatted texts', async () => {
    const { db, photo } = await seeded();
    const s = buildIpadState(db);
    expect(s.playlist).toEqual([
      {
        id: photo.id,
        src: `display/${photo.id}.jpg`,
        blur: `blur/${photo.id}.jpg`,
        orientation: 'portrait',
        dateText: '14 de julho de 2024',
        placeText: 'Lisboa, Portugal',
      },
    ]);
    expect(s.debug).toBe(false);
    expect(s.settings.lockOrientation).toBe('none');
  });

  it('changes version when content, settings or debug change', async () => {
    const { db, col } = await seeded();
    const v1 = buildIpadState(db).version;
    expect(buildIpadState(db).version).toBe(v1);
    expect(buildIpadState(db, { debug: true }).version).not.toBe(v1);
    updateSettings(db, { lockOrientation: 'landscape', dimWhenOff: false });
    const v2 = buildIpadState(db).version;
    expect(v2).not.toBe(v1);
    setCollectionEnabled(db, col.id, false);
    const s = buildIpadState(db);
    expect(s.playlist).toEqual([]);
    expect(s.version).not.toBe(v2);
  });

  it('validates the iPad settings', async () => {
    const { db } = await seeded();
    expect(() => updateSettings(db, { lockOrientation: 'sideways' as never })).toThrow(ValidationError);
    expect(() => updateSettings(db, { dimWhenOff: 'yes' as never })).toThrow(ValidationError);
  });
});
