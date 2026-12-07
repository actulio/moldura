import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { getFrameKey, getSettings, getVersion } from '../settings.js';
import { playlistPhotos } from '../library.js';
import { formatDate, formatPlace } from '../format.js';

const FILE_RE = /^[0-9a-f]{16}\.jpg$/;

function keyOk(request: FastifyRequest): boolean {
  const k = (request.query as { k?: unknown }).k;
  if (typeof k !== 'string') return false;
  const expected = Buffer.from(getFrameKey(request.server.ctx.db));
  const actual = Buffer.from(k);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function notFound(reply: FastifyReply) {
  return reply.code(404).send({ error: 'not_found' });
}

export async function frameRoutes(app: FastifyInstance) {
  const { db, dataDir } = app.ctx;

  app.get('/api/frame/state', async (request, reply) => {
    if (!keyOk(request)) return notFound(reply);
    const settings = getSettings(db);
    const lang = settings.frameLang;
    reply.header('Cache-Control', 'no-store');
    return {
      version: getVersion(db),
      settings,
      playlist: playlistPhotos(db).map((p) => ({
        id: p.id,
        src: `/media/display/${p.id}.jpg`,
        blur: `/media/blur/${p.id}.jpg`,
        orientation: p.orientation,
        dateText: p.takenAt ? formatDate(p.takenAt, lang) : null,
        placeText: formatPlace(p.city, p.countryCode, lang),
      })),
    };
  });

  app.get<{ Params: { kind: string; file: string } }>('/media/:kind/:file', async (request, reply) => {
    const { kind, file } = request.params;
    if (!keyOk(request) || (kind !== 'display' && kind !== 'blur') || !FILE_RE.test(file)) return notFound(reply);
    const path = join(dataDir, kind, file);
    if (!existsSync(path)) return notFound(reply);
    return reply
      .type('image/jpeg')
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .send(createReadStream(path));
  });
}
