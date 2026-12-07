import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { setPassword, needsSetup, MIN_PASSWORD } from '../server/auth.js';

const db = openDb(loadConfig().dataDir);
if (needsSetup(db)) {
  console.log('No admin account yet — open /admin in the browser to create one.');
  process.exit(1);
}
const rl = createInterface({ input: stdin, output: stdout });
const a = await rl.question(`New password (min ${MIN_PASSWORD} chars): `);
const b = await rl.question('Repeat: ');
rl.close();
if (a !== b) {
  console.error('Passwords do not match.');
  process.exit(1);
}
try {
  setPassword(db, a);
  console.log('Password changed. All sessions were logged out.');
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
