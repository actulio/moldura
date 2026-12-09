import { randomInt } from 'node:crypto';
import type { DB } from './db.js';

export type Lang = 'pt' | 'en';

export type OverlaySize = 'small' | 'medium' | 'large' | 'xlarge';
const OVERLAY_SIZES: OverlaySize[] = ['small', 'medium', 'large', 'xlarge'];

export interface Settings {
  secondsPerPhoto: number;
  scheduleEnabled: boolean;
  onTime: string;
  offTime: string;
  offScreen: 'black' | 'clock';
  orientationMode: 'all' | 'prefer' | 'only';
  overlay: boolean;
  overlaySize: OverlaySize;
  frameLang: Lang;
  /** Keep the uploaded file as-is (only needed to re-generate the resized copies later). */
  keepOriginals: boolean;
  /** iPad app only: lock the screen to one orientation. */
  lockOrientation: 'none' | 'portrait' | 'landscape';
  /** iPad app only: turn the backlight down outside the hours. */
  dimWhenOff: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  secondsPerPhoto: 30,
  scheduleEnabled: true,
  onTime: '07:30',
  offTime: '22:30',
  offScreen: 'clock',
  orientationMode: 'all',
  overlay: true,
  overlaySize: 'medium',
  frameLang: 'pt',
  keepOriginals: false,
  lockOrientation: 'none',
  dimWhenOff: true,
};

export class ValidationError extends Error {
  constructor(public field: string, message = `invalid ${field}`) {
    super(message);
    this.name = 'ValidationError';
  }
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const validators: { [K in keyof Settings]: (v: unknown) => boolean } = {
  secondsPerPhoto: (v) => typeof v === 'number' && Number.isInteger(v) && v >= 5 && v <= 3600,
  scheduleEnabled: (v) => typeof v === 'boolean',
  onTime: (v) => typeof v === 'string' && TIME_RE.test(v),
  offTime: (v) => typeof v === 'string' && TIME_RE.test(v),
  offScreen: (v) => v === 'black' || v === 'clock',
  orientationMode: (v) => v === 'all' || v === 'prefer' || v === 'only',
  overlay: (v) => typeof v === 'boolean',
  overlaySize: (v) => OVERLAY_SIZES.indexOf(v as OverlaySize) >= 0,
  frameLang: (v) => v === 'pt' || v === 'en',
  keepOriginals: (v) => typeof v === 'boolean',
  lockOrientation: (v) => v === 'none' || v === 'portrait' || v === 'landscape',
  dimWhenOff: (v) => typeof v === 'boolean',
};

function getRaw(db: DB, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

function setRaw(db: DB, key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value,
  );
}

export function getSettings(db: DB): Settings {
  const raw = getRaw(db, 'settings');
  const stored = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
  return { ...DEFAULT_SETTINGS, ...stored };
}

export function updateSettings(db: DB, patch: Partial<Settings>): Settings {
  for (const [k, v] of Object.entries(patch)) {
    const check = validators[k as keyof Settings];
    if (!check || !check(v)) throw new ValidationError(k);
  }
  const next = { ...getSettings(db), ...patch };
  setRaw(db, 'settings', JSON.stringify(next));
  bumpVersion(db);
  return next;
}

export function getFrameKey(db: DB): string {
  const k = getRaw(db, 'frameKey');
  if (k) return k;
  return regenerateFrameKey(db);
}

const FRAME_KEY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const FRAME_KEY_LENGTH = 10;

export function regenerateFrameKey(db: DB): string {
  // Short enough to type on the iPad (no QR scanning in iOS 9), no look-alikes (0/o, 1/l/i).
  // 31^10 ≈ 8e14 keys: plenty for a LAN-only server.
  let k = '';
  for (let i = 0; i < FRAME_KEY_LENGTH; i++) k += FRAME_KEY_ALPHABET[randomInt(FRAME_KEY_ALPHABET.length)];
  setRaw(db, 'frameKey', k);
  return k;
}

export function getVersion(db: DB): number {
  return Number(getRaw(db, 'version') ?? '0');
}

export function bumpVersion(db: DB): void {
  setRaw(db, 'version', String(getVersion(db) + 1));
}
