import { createHash } from 'node:crypto';
import type { DB } from './db.js';
import { getSettings, getVersion, type Settings } from './settings.js';
import { playlistPhotos } from './library.js';
import { formatDate, formatPlace } from './format.js';

/** Written by `npm run ipad:sync` for the app's ⓘ screen. */
export interface IpadSyncInfo {
  adminUrl: string;
  ipadHost: string;
  projectDir: string;
  syncedAt: string;
}

/** What the iPad app reads from /var/mobile/Media/Moldura/state.json (same shape as /api/frame/state). */
export interface IpadState {
  version: string;
  debug: boolean;
  /** For the app's ⓘ screen; not part of the version (a re-sync alone doesn't restart the slideshow). */
  info?: IpadSyncInfo;
  settings: Settings;
  playlist: {
    id: string;
    src: string;
    blur: string;
    orientation: string;
    dateText: string | null;
    placeText: string | null;
  }[];
}

/** Builds state.json for the iPad app. Paths are relative to the Moldura media folder on the iPad. */
export function buildIpadState(db: DB, opts: { debug?: boolean } = {}): IpadState {
  const settings = getSettings(db);
  const lang = settings.frameLang;
  const playlist = playlistPhotos(db).map((p) => ({
    id: p.id,
    src: `display/${p.id}.jpg`,
    blur: `blur/${p.id}.jpg`,
    orientation: p.orientation,
    dateText: p.takenAt ? formatDate(p.takenAt, lang) : null,
    placeText: formatPlace(p.city, p.countryCode, lang),
  }));
  const debug = !!opts.debug;
  // The frame restarts its playlist when the version changes: tie it to the content, not only the DB counter,
  // so toggling --debug (which the DB doesn't know about) also gets picked up.
  const hash = createHash('sha1').update(JSON.stringify({ settings, playlist, debug })).digest('hex').slice(0, 8);
  return { version: `${getVersion(db)}-${hash}`, debug, settings, playlist };
}
