// Sends the frame's photos and settings to the iPad app over SSH.
//
//   npm run ipad:sync                     # host "moldura-ipad" from ~/.ssh/config
//   npm run ipad:sync -- --host 192.168.1.50 --debug
//   npm run ipad:sync -- --dry-run        # only build the folder, print where it is
//
// Reads data/moldura.db directly (the server doesn't need to be running). Copies the resized
// display + blur JPEGs of the enabled collections and a state.json into /var/mobile/Media/Moldura
// on the iPad: tar piped through ssh into a staging folder, then swapped in with mv.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { buildIpadState } from '../server/ipad-export.js';

const REMOTE_DIR = '/var/mobile/Media/Moldura';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const host = arg('--host') ?? process.env.MOLDURA_IPAD ?? 'moldura-ipad';
const debug = process.argv.includes('--debug');
const dryRun = process.argv.includes('--dry-run');

const { dataDir, port } = loadConfig();
const db = openDb(dataDir);
const state = buildIpadState(db, { debug });
db.close();

/** This Mac's LAN address, for the admin link shown on the iPad's ⓘ screen. */
function lanIp(): string {
  const nets = networkInterfaces();
  for (const name of ['en0', 'en1', ...Object.keys(nets)]) {
    const v4 = (nets[name] ?? []).find((n) => n.family === 'IPv4' && !n.internal);
    if (v4) return v4.address;
  }
  return '<ip-do-mac>';
}

/** What `host` resolves to through ~/.ssh/config (the iPad's IP). */
function sshHostName(h: string): string {
  try {
    const m = /^hostname (.+)$/m.exec(execFileSync('ssh', ['-G', h], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    return m ? m[1] : h;
  } catch {
    return h;
  }
}

const cwd = process.cwd();
state.info = {
  adminUrl: `http://${lanIp()}:${port}/admin`,
  ipadHost: sshHostName(host),
  projectDir: cwd.startsWith(homedir()) ? '~' + cwd.slice(homedir().length) : cwd,
  syncedAt: new Date().toISOString(),
};

const staging = mkdtempSync(join(tmpdir(), 'moldura-ipad-'));
mkdirSync(join(staging, 'display'));
mkdirSync(join(staging, 'blur'));
let bytes = 0;
const missing: string[] = [];
state.playlist = state.playlist.filter((p) => {
  const files = [p.src, p.blur];
  if (!files.every((f) => existsSync(join(dataDir, f)))) {
    missing.push(p.id);
    return false;
  }
  for (const f of files) {
    copyFileSync(join(dataDir, f), join(staging, f));
    bytes += statSync(join(staging, f)).size;
  }
  return true;
});
writeFileSync(join(staging, 'state.json'), JSON.stringify(state));

const summary = `${state.playlist.length} fotos/photos, ${(bytes / 1e6).toFixed(1)} MB${debug ? ', debug on' : ''}`;
if (missing.length) console.warn(`aviso/warning: ${missing.length} sem arquivo/without files, skipped: ${missing.join(', ')}`);

if (dryRun) {
  console.log(`${summary}\n→ ${staging}`);
  process.exit(0);
}

// Swap in atomically-ish: the app keeps its last state if it reads in between.
const remote = [
  'set -e',
  `D=${REMOTE_DIR}`,
  'rm -rf "$D.new" "$D.old"',
  'mkdir -p "$D.new"',
  'tar -xf - -C "$D.new"',
  'chown -R mobile:mobile "$D.new"',
  'if [ -d "$D" ]; then mv "$D" "$D.old"; fi',
  'mv "$D.new" "$D"',
  'rm -rf "$D.old"',
].join('; ');

console.log(`→ ${host}:${REMOTE_DIR} (${summary})`);
// COPYFILE_DISABLE: no macOS ._ resource-fork files in the archive.
const tar = spawn('tar', ['--no-xattrs', '--no-mac-metadata', '--no-acls', '-C', staging, '-cf', '-', '.'], { env: { ...process.env, COPYFILE_DISABLE: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
const ssh = spawn('ssh', ['-T', host, remote], { stdio: ['pipe', 'inherit', 'inherit'] });
tar.stdout.pipe(ssh.stdin);

ssh.on('close', (code) => {
  rmSync(staging, { recursive: true, force: true });
  if (code === 0) {
    console.log('ok — o iPad mostra as mudanças em até 1 minuto / the iPad picks it up within a minute');
  } else {
    console.error(`ssh falhou/failed (exit ${code}). Veja/see docs/SETUP.md → "App do iPad".`);
    process.exit(code ?? 1);
  }
});
