import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { requireAdmin } from '../context.js';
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
  NotFoundError,
} from '../library.js';
import { importImage, UnsupportedImageError } from '../images.js';
import { getSettings, updateSettings, getFrameKey, regenerateFrameKey, ValidationError, type Settings } from '../settings.js';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILES = 50;
const ID_RE = /^[0-9a-f]{16}$/;

type IdParams = { id: string };

export async function adminRoutes(app: FastifyInstance) {
  const { db, dataDir } = app.ctx;

  // throwFileSizeLimit: false → oversized parts arrive truncated; we flag them instead of failing the batch.
  await app.register(multipart, {
    throwFileSizeLimit: false,
    limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES, fields: 10 },
  });
  app.addHook('preHandler', requireAdmin);

  app.setErrorHandler((err: Error & { code?: string; statusCode?: number }, _request, reply) => {
    if (err instanceof ValidationError) return reply.code(400).send({ error: 'validation', field: err.field });
    if (err instanceof NotFoundError) return reply.code(404).send({ error: 'not_found' });
    if ((err as { code?: string }).code === 'FST_FILES_LIMIT') return reply.code(413).send({ error: 'too_many_files' });
    if (err.message === 'invalid name') return reply.code(400).send({ error: 'validation', field: 'name' });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) app.log.error(err);
    return reply.code(status).send({ error: status >= 500 ? 'internal' : err.message });
  });

  // Collections
  app.get('/api/collections', async () => listCollections(db));
  app.post<{ Body: { name?: string } }>('/api/collections', async (req) => createCollection(db, req.body?.name ?? ''));
  app.patch<{ Params: IdParams; Body: { name?: string; enabled?: boolean } }>('/api/collections/:id', async (req) => {
    const { name, enabled } = req.body ?? {};
    if (name !== undefined) renameCollection(db, req.params.id, name);
    if (enabled !== undefined) setCollectionEnabled(db, req.params.id, !!enabled);
    return { ok: true };
  });
  app.post<{ Body: { enabled?: boolean } }>('/api/collections/all', async (req) => {
    setAllCollectionsEnabled(db, !!req.body?.enabled);
    return { ok: true };
  });
  app.get<{ Params: IdParams }>('/api/collections/:id/delete-preview', async (req) => ({
    orphans: orphanCountIfDeleted(db, req.params.id),
  }));
  app.delete<{ Params: IdParams }>('/api/collections/:id', async (req) => deleteCollection(db, dataDir, req.params.id));
  app.get<{ Params: IdParams }>('/api/collections/:id/photos', async (req) => listPhotos(db, req.params.id));

  // Upload: one bad file never fails the batch.
  app.post<{ Params: IdParams }>('/api/collections/:id/photos', async (req) => {
    listPhotos(db, req.params.id); // 404 if the collection doesn't exist
    let imported = 0;
    let duplicates = 0;
    const rejected: { name: string; reason: 'unsupported' | 'too_large' }[] = [];
    for await (const part of req.parts()) {
      if (part.type !== 'file') continue;
      const name = part.filename || 'file';
      const buf = await part.toBuffer();
      if (part.file.truncated) {
        rejected.push({ name, reason: 'too_large' });
        continue;
      }
      try {
        const r = await importImage(app.ctx, buf, name);
        addToCollection(db, r.photo.id, req.params.id);
        if (r.duplicate) duplicates++;
        else imported++;
      } catch (e) {
        if (e instanceof UnsupportedImageError) rejected.push({ name, reason: 'unsupported' });
        else throw e;
      }
    }
    return { imported, duplicates, rejected };
  });

  // Photos
  app.get<{ Params: IdParams }>('/api/photos/:id', async (req, reply) => {
    const p = getPhoto(db, req.params.id);
    return p ?? reply.code(404).send({ error: 'not_found' });
  });
  app.delete<{ Params: IdParams }>('/api/photos/:id', async (req) => {
    deletePhoto(db, dataDir, req.params.id);
    return { ok: true };
  });
  app.put<{ Params: { id: string; cid: string } }>('/api/photos/:id/collections/:cid', async (req) => {
    addToCollection(db, req.params.id, req.params.cid);
    return { ok: true };
  });
  app.delete<{ Params: { id: string; cid: string } }>('/api/photos/:id/collections/:cid', async (req) => {
    removeFromCollection(db, req.params.id, req.params.cid);
    return { ok: true };
  });

  // Settings & frame link
  app.get('/api/settings', async () => getSettings(db));
  app.patch<{ Body: Partial<Settings> }>('/api/settings', async (req) => updateSettings(db, req.body ?? {}));
  app.get('/api/frame-link', async (req) => {
    const key = getFrameKey(db);
    return { key, url: `http://${req.headers.host}/?k=${key}` };
  });
  app.post('/api/frame-key/regenerate', async () => ({ key: regenerateFrameKey(db) }));

  // Thumbnails for the admin grid (session-protected).
  app.get<{ Params: IdParams }>('/admin/thumb/:id', async (req, reply) => {
    const file = join(dataDir, 'thumb', `${req.params.id}.jpg`);
    if (!ID_RE.test(req.params.id) || !existsSync(file)) return reply.code(404).send({ error: 'not_found' });
    return reply.type('image/jpeg').header('Cache-Control', 'private, max-age=86400').send(createReadStream(file));
  });
}
