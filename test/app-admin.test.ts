import { describe, it, expect } from 'vitest';
import { makeApp, req, setupAndLogin } from './helpers/app.js';
import { makeJpeg } from './helpers/makeImage.js';

function multipart(files: { name: string; data: Buffer; type?: string }[]) {
  const boundary = '----moldura' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const f of files) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: ${f.type ?? 'image/jpeg'}\r\n\r\n`,
      ),
      f.data,
      Buffer.from('\r\n'),
    );
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('admin api', () => {
  it('requires a session', async () => {
    const { app } = await makeApp();
    expect((await req(app, { url: '/api/collections' })).statusCode).toBe(401);
    expect((await req(app, { url: '/api/settings' })).statusCode).toBe(401);
    expect((await req(app, { method: 'POST', url: '/api/collections', payload: { name: 'x' } })).statusCode).toBe(401);
  });

  it('requires the X-Moldura header on mutations', async () => {
    const { app } = await makeApp();
    const cookie = await setupAndLogin(app);
    const res = await req(app, { method: 'POST', url: '/api/collections', cookie, headers: { 'x-moldura': '' }, payload: { name: 'x' } });
    expect(res.statusCode).toBe(403);
  });

  it('collections CRUD + upload with mixed files', async () => {
    const { app } = await makeApp();
    const cookie = await setupAndLogin(app);
    const created = await req(app, { method: 'POST', url: '/api/collections', cookie, payload: { name: 'Família' } });
    expect(created.statusCode).toBe(200);
    const col = created.json();

    const mp = multipart([
      { name: 'a.jpg', data: await makeJpeg(600, 400, undefined, '#111') },
      { name: 'b.jpg', data: await makeJpeg(400, 600, undefined, '#222') },
      { name: 'evil.jpg', data: Buffer.from('<?php echo 1; ?>') },
    ]);
    const up = await req(app, { method: 'POST', url: `/api/collections/${col.id}/photos`, cookie, ...mp });
    expect(up.statusCode).toBe(200);
    expect(up.json()).toEqual({ imported: 2, duplicates: 0, rejected: [{ name: 'evil.jpg', reason: 'unsupported' }] });

    const list = await req(app, { url: '/api/collections', cookie });
    expect(list.json()).toEqual([{ id: col.id, name: 'Família', enabled: true, photoCount: 2 }]);

    const photos = (await req(app, { url: `/api/collections/${col.id}/photos`, cookie })).json();
    expect(photos).toHaveLength(2);
    const thumb = await req(app, { url: `/admin/thumb/${photos[0].id}`, cookie });
    expect(thumb.statusCode).toBe(200);
    expect(thumb.headers['content-type']).toContain('image/jpeg');
    expect((await req(app, { url: `/admin/thumb/${photos[0].id}` })).statusCode).toBe(401);

    const preview = await req(app, { url: `/api/collections/${col.id}/delete-preview`, cookie });
    expect(preview.json()).toEqual({ orphans: 2 });
    const del = await req(app, { method: 'DELETE', url: `/api/collections/${col.id}`, cookie });
    expect(del.json()).toEqual({ deletedPhotos: 2 });
  });

  it('rejects oversized files but keeps the rest of the batch', async () => {
    const { app } = await makeApp();
    const cookie = await setupAndLogin(app);
    const col = (await req(app, { method: 'POST', url: '/api/collections', cookie, payload: { name: 'A' } })).json();
    const big = Buffer.alloc(51 * 1024 * 1024, 1);
    const mp = multipart([
      { name: 'big.jpg', data: big },
      { name: 'ok.jpg', data: await makeJpeg(300, 200) },
    ]);
    const up = await req(app, { method: 'POST', url: `/api/collections/${col.id}/photos`, cookie, ...mp });
    expect(up.statusCode).toBe(200);
    expect(up.json()).toEqual({ imported: 1, duplicates: 0, rejected: [{ name: 'big.jpg', reason: 'too_large' }] });
  });

  it('settings validation returns 400 with the field', async () => {
    const { app } = await makeApp();
    const cookie = await setupAndLogin(app);
    const bad = await req(app, { method: 'PATCH', url: '/api/settings', cookie, payload: { onTime: '25:00' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toEqual({ error: 'validation', field: 'onTime' });
    const ok = await req(app, { method: 'PATCH', url: '/api/settings', cookie, payload: { secondsPerPhoto: 15 } });
    expect(ok.json().secondsPerPhoto).toBe(15);
  });

  it('frame link and key regeneration', async () => {
    const { app } = await makeApp();
    const cookie = await setupAndLogin(app);
    const link = (await req(app, { url: '/api/frame-link', cookie, headers: { host: '192.168.1.10:8080' } })).json();
    expect(link.url).toBe(`http://192.168.1.10:8080/?k=${link.key}`);
    const regen = (await req(app, { method: 'POST', url: '/api/frame-key/regenerate', cookie })).json();
    expect(regen.key).not.toBe(link.key);
  });

  it('photo detail, membership and delete', async () => {
    const { app } = await makeApp();
    const cookie = await setupAndLogin(app);
    const A = (await req(app, { method: 'POST', url: '/api/collections', cookie, payload: { name: 'A' } })).json();
    const B = (await req(app, { method: 'POST', url: '/api/collections', cookie, payload: { name: 'B' } })).json();
    await req(app, { method: 'POST', url: `/api/collections/${A.id}/photos`, cookie, ...multipart([{ name: 'p.jpg', data: await makeJpeg(300, 200) }]) });
    const [p] = (await req(app, { url: `/api/collections/${A.id}/photos`, cookie })).json();
    await req(app, { method: 'PUT', url: `/api/photos/${p.id}/collections/${B.id}`, cookie });
    expect((await req(app, { url: `/api/photos/${p.id}`, cookie })).json().collectionIds.sort()).toEqual([A.id, B.id].sort());
    await req(app, { method: 'DELETE', url: `/api/photos/${p.id}/collections/${A.id}`, cookie });
    expect((await req(app, { url: `/api/photos/${p.id}`, cookie })).json().collectionIds).toEqual([B.id]);
    expect((await req(app, { method: 'DELETE', url: `/api/photos/${p.id}`, cookie })).statusCode).toBe(200);
    expect((await req(app, { url: `/api/photos/${p.id}`, cookie })).statusCode).toBe(404);
  });
});
