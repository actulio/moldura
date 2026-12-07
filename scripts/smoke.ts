/**
 * End-to-end smoke test against a running production build.
 * Usage: npm run build && MOLDURA_DATA=/tmp/x PORT=8099 npm start &  then  BASE=http://127.0.0.1:8099 npx tsx scripts/smoke.ts
 */
import { makeJpeg } from '../test/helpers/makeImage.js';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080';
let cookie = '';

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { 'X-Moldura': '1', ...(cookie ? { cookie } : {}), ...(init.headers as Record<string, string>) },
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return res;
}

function check(label: string, ok: boolean, extra = '') {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) process.exitCode = 1;
}

const json = { 'Content-Type': 'application/json' };
check('admin page served', (await call('/admin')).headers.get('content-type')?.includes('text/html') ?? false);
const setup = await call('/api/auth/setup', { method: 'POST', headers: json, body: JSON.stringify({ username: 'ana', password: 'segredo123' }) });
check('setup', setup.ok, String(setup.status));
const col = await (await call('/api/collections', { method: 'POST', headers: json, body: JSON.stringify({ name: 'Família' }) })).json();
check('collection created', !!col.id);

const form = new FormData();
const img = await makeJpeg(3000, 4000, { dateTimeOriginal: '2024:07:14 10:22:00', gps: { lat: 38.7223, lon: -9.1393 } });
form.append('files', new Blob([new Uint8Array(img)], { type: 'image/jpeg' }), 'lisboa.jpg');
form.append('files', new Blob([new Uint8Array(await makeJpeg(4000, 3000, undefined, '#357'))], { type: 'image/jpeg' }), 'land.jpg');
const up = await (await call(`/api/collections/${col.id}/photos`, { method: 'POST', body: form })).json();
check('upload', up.imported === 2, JSON.stringify(up));

const link = await (await call('/api/frame-link')).json();
const k = link.key as string;
check('frame html', (await (await call('/')).text()).includes('frame.js'));
check('frame js', (await call('/frame.js')).ok);
const state = await (await call(`/api/frame/state?k=${k}`)).json();
check('state playlist', state.playlist.length === 2);
const lis = state.playlist.find((p: { dateText: string | null }) => p.dateText);
check('overlay texts', lis?.dateText === '14 de julho de 2024' && lis?.placeText === 'Lisbon, Portugal', JSON.stringify(lis));
check('media with key', (await call(`${lis.src}?k=${k}`)).ok);
check('media without key 404', (await call(lis.src)).status === 404);
check('state without key 404', (await call('/api/frame/state')).status === 404);
console.log('frame link:', link.url);
