import { randomBytes } from 'node:crypto';
import type { DB } from './db.js';
import { bumpVersion } from './settings.js';
import { deletePhotoFiles, rowToPhoto, type Photo } from './images.js';

export interface Collection {
  id: string;
  name: string;
  enabled: boolean;
  photoCount: number;
}

export class NotFoundError extends Error {}

function cleanName(name: unknown): string {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n || n.length > 100) throw new Error('invalid name');
  return n;
}

export function listCollections(db: DB): Collection[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.enabled, COUNT(pc.photo_id) AS photoCount
       FROM collections c LEFT JOIN photo_collections pc ON pc.collection_id = c.id
       GROUP BY c.id ORDER BY c.created_at, c.rowid`,
    )
    .all() as { id: string; name: string; enabled: number; photoCount: number }[];
  return rows.map((r) => ({ id: r.id, name: r.name, enabled: !!r.enabled, photoCount: r.photoCount }));
}

function requireCollection(db: DB, id: string): void {
  if (!db.prepare('SELECT 1 FROM collections WHERE id = ?').get(id)) throw new NotFoundError('collection');
}

export function createCollection(db: DB, name: string): Collection {
  const id = randomBytes(8).toString('hex');
  const n = cleanName(name);
  db.prepare('INSERT INTO collections (id, name, enabled, created_at) VALUES (?, ?, 1, ?)').run(
    id,
    n,
    new Date().toISOString(),
  );
  bumpVersion(db);
  return { id, name: n, enabled: true, photoCount: 0 };
}

export function renameCollection(db: DB, id: string, name: string): void {
  requireCollection(db, id);
  db.prepare('UPDATE collections SET name = ? WHERE id = ?').run(cleanName(name), id);
  bumpVersion(db);
}

export function setCollectionEnabled(db: DB, id: string, enabled: boolean): void {
  requireCollection(db, id);
  db.prepare('UPDATE collections SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  bumpVersion(db);
}

export function setAllCollectionsEnabled(db: DB, enabled: boolean): void {
  db.prepare('UPDATE collections SET enabled = ?').run(enabled ? 1 : 0);
  bumpVersion(db);
}

const ORPHANS_SQL = `
  SELECT p.id, p.ext FROM photos p
  JOIN photo_collections pc ON pc.photo_id = p.id AND pc.collection_id = ?
  WHERE NOT EXISTS (
    SELECT 1 FROM photo_collections o WHERE o.photo_id = p.id AND o.collection_id <> pc.collection_id
  )`;

export function orphanCountIfDeleted(db: DB, id: string): number {
  requireCollection(db, id);
  return (db.prepare(ORPHANS_SQL).all(id) as unknown[]).length;
}

export function deleteCollection(db: DB, dataDir: string, id: string): { deletedPhotos: number } {
  requireCollection(db, id);
  const orphans = db.prepare(ORPHANS_SQL).all(id) as { id: string; ext: string }[];
  db.transaction(() => {
    for (const o of orphans) db.prepare('DELETE FROM photos WHERE id = ?').run(o.id);
    db.prepare('DELETE FROM collections WHERE id = ?').run(id);
  })();
  for (const o of orphans) deletePhotoFiles(dataDir, o);
  bumpVersion(db);
  return { deletedPhotos: orphans.length };
}

export function listPhotos(db: DB, collectionId: string): Photo[] {
  requireCollection(db, collectionId);
  return (
    db
      .prepare(
        `SELECT p.* FROM photos p JOIN photo_collections pc ON pc.photo_id = p.id
         WHERE pc.collection_id = ?
         ORDER BY p.taken_at IS NULL, p.taken_at DESC, p.created_at DESC`,
      )
      .all(collectionId) as Record<string, unknown>[]
  ).map(rowToPhoto);
}

export function getPhoto(db: DB, id: string): (Photo & { collectionIds: string[] }) | null {
  const row = db.prepare('SELECT * FROM photos WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const collectionIds = (
    db.prepare('SELECT collection_id FROM photo_collections WHERE photo_id = ? ORDER BY collection_id').all(id) as {
      collection_id: string;
    }[]
  ).map((r) => r.collection_id);
  return { ...rowToPhoto(row), collectionIds };
}

function requirePhoto(db: DB, id: string): void {
  if (!db.prepare('SELECT 1 FROM photos WHERE id = ?').get(id)) throw new NotFoundError('photo');
}

export function addToCollection(db: DB, photoId: string, collectionId: string): void {
  requirePhoto(db, photoId);
  requireCollection(db, collectionId);
  db.prepare('INSERT OR IGNORE INTO photo_collections (photo_id, collection_id) VALUES (?, ?)').run(
    photoId,
    collectionId,
  );
  bumpVersion(db);
}

export function removeFromCollection(db: DB, photoId: string, collectionId: string): void {
  db.prepare('DELETE FROM photo_collections WHERE photo_id = ? AND collection_id = ?').run(photoId, collectionId);
  bumpVersion(db);
}

export function deletePhoto(db: DB, dataDir: string, id: string): void {
  const row = db.prepare('SELECT id, ext FROM photos WHERE id = ?').get(id) as { id: string; ext: string } | undefined;
  if (!row) throw new NotFoundError('photo');
  db.prepare('DELETE FROM photos WHERE id = ?').run(id);
  deletePhotoFiles(dataDir, row);
  bumpVersion(db);
}

export function playlistPhotos(db: DB): Photo[] {
  return (
    db
      .prepare(
        `SELECT DISTINCT p.* FROM photos p
         JOIN photo_collections pc ON pc.photo_id = p.id
         JOIN collections c ON c.id = pc.collection_id
         WHERE c.enabled = 1
         ORDER BY p.created_at`,
      )
      .all() as Record<string, unknown>[]
  ).map(rowToPhoto);
}
