import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from '../server/db.js';
import { importImage, type ImportContext } from '../server/images.js';
import { getVersion } from '../server/settings.js';
import {
  listCollections,
  createCollection,
  renameCollection,
  setCollectionEnabled,
  setAllCollectionsEnabled,
  orphanCountIfDeleted,
  deleteCollection,
  listPhotos,
  getPhoto,
  addToCollection,
  removeFromCollection,
  deletePhoto,
  playlistPhotos,
} from '../server/library.js';
import { makeJpeg } from './helpers/makeImage.js';
import { tmpDataDir } from './helpers/tmp.js';

function ctx(): ImportContext {
  const dataDir = tmpDataDir();
  return { db: openDb(dataDir), dataDir, geocoder: null };
}

describe('library', () => {
  it('creates, renames, toggles and counts collections', async () => {
    const c = ctx();
    const a = createCollection(c.db, 'Família');
    expect(a.enabled).toBe(true);
    renameCollection(c.db, a.id, 'Familia');
    const { photo } = await importImage(c, await makeJpeg(400, 300), 'x.jpg');
    addToCollection(c.db, photo.id, a.id);
    setCollectionEnabled(c.db, a.id, false);
    expect(listCollections(c.db)).toEqual([{ id: a.id, name: 'Familia', enabled: false, photoCount: 1 }]);
    expect(() => createCollection(c.db, '   ')).toThrow();
  });

  it('delete cascade only removes orphaned photos', async () => {
    const c = ctx();
    const A = createCollection(c.db, 'A');
    const B = createCollection(c.db, 'B');
    const { photo: shared } = await importImage(c, await makeJpeg(400, 300, undefined, '#111'), 's.jpg');
    const { photo: onlyB } = await importImage(c, await makeJpeg(400, 300, undefined, '#222'), 'b.jpg');
    addToCollection(c.db, shared.id, A.id);
    addToCollection(c.db, shared.id, B.id);
    addToCollection(c.db, onlyB.id, B.id);

    expect(orphanCountIfDeleted(c.db, A.id)).toBe(0);
    expect(deleteCollection(c.db, c.dataDir, A.id)).toEqual({ deletedPhotos: 0 });
    expect(getPhoto(c.db, shared.id)!.collectionIds).toEqual([B.id]);

    expect(orphanCountIfDeleted(c.db, B.id)).toBe(2);
    expect(deleteCollection(c.db, c.dataDir, B.id)).toEqual({ deletedPhotos: 2 });
    expect(getPhoto(c.db, shared.id)).toBeNull();
    expect(existsSync(join(c.dataDir, 'display', `${shared.id}.jpg`))).toBe(false);
    expect(existsSync(join(c.dataDir, 'originals', `${shared.id}.jpg`))).toBe(false);
  });

  it('playlist dedupes and respects enabled flags', async () => {
    const c = ctx();
    const A = createCollection(c.db, 'A');
    const B = createCollection(c.db, 'B');
    const C = createCollection(c.db, 'C');
    const { photo: p1 } = await importImage(c, await makeJpeg(400, 300, undefined, '#111'), '1.jpg');
    const { photo: p2 } = await importImage(c, await makeJpeg(400, 300, undefined, '#222'), '2.jpg');
    addToCollection(c.db, p1.id, A.id);
    addToCollection(c.db, p1.id, B.id);
    addToCollection(c.db, p2.id, C.id);
    setCollectionEnabled(c.db, C.id, false);
    expect(playlistPhotos(c.db).map((p) => p.id)).toEqual([p1.id]);
    setAllCollectionsEnabled(c.db, false);
    expect(playlistPhotos(c.db)).toEqual([]);
    setAllCollectionsEnabled(c.db, true);
    expect(playlistPhotos(c.db).map((p) => p.id).sort()).toEqual([p1.id, p2.id].sort());
  });

  it('listPhotos orders newest taken first, undated last; remove/delete work', async () => {
    const c = ctx();
    const A = createCollection(c.db, 'A');
    const { photo: old } = await importImage(c, await makeJpeg(400, 300, { dateTimeOriginal: '2001:01:01 00:00:00' }, '#111'), 'o.jpg');
    const { photo: nodate } = await importImage(c, await makeJpeg(400, 300, undefined, '#222'), 'n.jpg');
    const { photo: recent } = await importImage(c, await makeJpeg(400, 300, { dateTimeOriginal: '2024:01:01 00:00:00' }, '#333'), 'r.jpg');
    for (const p of [old, nodate, recent]) addToCollection(c.db, p.id, A.id);
    expect(listPhotos(c.db, A.id).map((p) => p.id)).toEqual([recent.id, old.id, nodate.id]);

    removeFromCollection(c.db, old.id, A.id);
    expect(getPhoto(c.db, old.id)!.collectionIds).toEqual([]);
    deletePhoto(c.db, c.dataDir, recent.id);
    expect(getPhoto(c.db, recent.id)).toBeNull();
    expect(listPhotos(c.db, A.id).map((p) => p.id)).toEqual([nodate.id]);
  });

  it('every mutation bumps the version', async () => {
    const c = ctx();
    let v = getVersion(c.db);
    const bumped = () => {
      const nv = getVersion(c.db);
      const ok = nv > v;
      v = nv;
      return ok;
    };
    const A = createCollection(c.db, 'A');
    expect(bumped()).toBe(true);
    const { photo } = await importImage(c, await makeJpeg(400, 300), 'x.jpg');
    addToCollection(c.db, photo.id, A.id);
    expect(bumped()).toBe(true);
    renameCollection(c.db, A.id, 'B');
    expect(bumped()).toBe(true);
    setCollectionEnabled(c.db, A.id, false);
    expect(bumped()).toBe(true);
    setAllCollectionsEnabled(c.db, true);
    expect(bumped()).toBe(true);
    removeFromCollection(c.db, photo.id, A.id);
    expect(bumped()).toBe(true);
    deletePhoto(c.db, c.dataDir, photo.id);
    expect(bumped()).toBe(true);
    deleteCollection(c.db, c.dataDir, A.id);
    expect(bumped()).toBe(true);
  });
});
