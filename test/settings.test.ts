import { describe, it, expect } from 'vitest';
import { openDb } from '../server/db.js';
import {
  getSettings,
  updateSettings,
  getFrameKey,
  regenerateFrameKey,
  getVersion,
  ValidationError,
} from '../server/settings.js';
import { tmpDataDir } from './helpers/tmp.js';

const fresh = () => openDb(tmpDataDir());

describe('settings', () => {
  it('returns defaults on a fresh db', () => {
    expect(getSettings(fresh())).toEqual({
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
    });
  });

  it('persists updates and bumps version', () => {
    const db = fresh();
    const v = getVersion(db);
    updateSettings(db, { secondsPerPhoto: 10, offScreen: 'black' });
    expect(getSettings(db).secondsPerPhoto).toBe(10);
    expect(getSettings(db).offScreen).toBe('black');
    expect(getVersion(db)).toBeGreaterThan(v);
  });

  it('validates fields', () => {
    const db = fresh();
    expect(() => updateSettings(db, { onTime: '24:00' })).toThrow(ValidationError);
    try {
      updateSettings(db, { onTime: '24:00' });
    } catch (e) {
      expect((e as ValidationError).field).toBe('onTime');
    }
    expect(() => updateSettings(db, { secondsPerPhoto: 2 })).toThrow(ValidationError);
    expect(() => updateSettings(db, { secondsPerPhoto: 10.5 })).toThrow(ValidationError);
    expect(() => updateSettings(db, { orientationMode: 'x' as never })).toThrow(ValidationError);
    expect(() => updateSettings(db, { overlay: 'yes' as never })).toThrow(ValidationError);
    expect(() => updateSettings(db, { overlaySize: 'huge' as never })).toThrow(ValidationError);
    expect(updateSettings(db, { overlaySize: 'xlarge' }).overlaySize).toBe('xlarge');
    expect(() => updateSettings(db, { bogus: 1 } as never)).toThrow(ValidationError);
  });

  it('frame key is stable and regenerable', () => {
    const db = fresh();
    const k = getFrameKey(db);
    expect(k).toMatch(/^[a-hjkmnp-z2-9]{10}$/);
    expect(getFrameKey(db)).toBe(k);
    const k2 = regenerateFrameKey(db);
    expect(k2).not.toBe(k);
    expect(getFrameKey(db)).toBe(k2);
  });
});
