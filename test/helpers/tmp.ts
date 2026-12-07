import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function tmpDataDir(): string {
  return mkdtempSync(join(tmpdir(), 'moldura-test-'));
}
