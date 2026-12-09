import { describe, it, expect } from 'vitest';
import { isOnNow, createPicker, clockPosition, clockFontSize, createHistory, switchOnRotate, type FrameItem } from '../frame/src/logic.js';

function at(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2024, 0, 10, h, m, 0);
}

function seeded(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function item(id: string, orientation: FrameItem['orientation']): FrameItem {
  return { id, src: `/media/display/${id}.jpg`, blur: `/media/blur/${id}.jpg`, orientation, dateText: null, placeText: null };
}

describe('isOnNow', () => {
  const day = { scheduleEnabled: true, onTime: '07:30', offTime: '22:30' };
  it('daytime window', () => {
    expect(isOnNow(day, at('12:00'))).toBe(true);
    expect(isOnNow(day, at('23:00'))).toBe(false);
    expect(isOnNow(day, at('07:30'))).toBe(true);
    expect(isOnNow(day, at('22:30'))).toBe(false);
    expect(isOnNow(day, at('07:29'))).toBe(false);
  });
  it('overnight window', () => {
    const night = { scheduleEnabled: true, onTime: '20:00', offTime: '06:00' };
    expect(isOnNow(night, at('02:00'))).toBe(true);
    expect(isOnNow(night, at('21:00'))).toBe(true);
    expect(isOnNow(night, at('12:00'))).toBe(false);
  });
  it('disabled or equal times → always on', () => {
    expect(isOnNow({ ...day, scheduleEnabled: false }, at('03:00'))).toBe(true);
    expect(isOnNow({ scheduleEnabled: true, onTime: '08:00', offTime: '08:00' }, at('03:00'))).toBe(true);
  });
});

describe('picker', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => item(id, 'landscape'));

  it('shuffle bag: every item once before repeats', () => {
    const p = createPicker(seeded());
    p.setPlaylist(five);
    const first = Array.from({ length: 5 }, () => p.next('landscape', 'all')!.id);
    expect(new Set(first).size).toBe(5);
    const second = Array.from({ length: 5 }, () => p.next('landscape', 'all')!.id);
    expect(new Set(second).size).toBe(5);
    expect(second[0]).not.toBe(first[4]); // no back-to-back repeat across passes
  });

  it('only: matching orientation (squares count as matching)', () => {
    const p = createPicker(seeded());
    p.setPlaylist([item('p1', 'portrait'), item('p2', 'portrait'), item('s', 'square'), item('l1', 'landscape'), item('l2', 'landscape')]);
    const ids = new Set(Array.from({ length: 30 }, () => p.next('portrait', 'only')!.id));
    expect([...ids].sort()).toEqual(['p1', 'p2', 's']);
  });

  it('only: falls back to everything when nothing matches', () => {
    const p = createPicker(seeded());
    p.setPlaylist(five);
    expect(p.next('portrait', 'only')).not.toBeNull();
  });

  it('prefer: mostly matching, some mismatched', () => {
    const p = createPicker(seeded(7));
    const items = [
      ...Array.from({ length: 10 }, (_, i) => item('p' + i, 'portrait')),
      ...Array.from({ length: 10 }, (_, i) => item('l' + i, 'landscape')),
    ];
    p.setPlaylist(items);
    let mismatched = 0;
    for (let i = 0; i < 1000; i++) if (p.next('portrait', 'prefer')!.orientation === 'landscape') mismatched++;
    expect(mismatched / 1000).toBeGreaterThan(0.1);
    expect(mismatched / 1000).toBeLessThan(0.3);
  });

  it('empty playlist → null (review focus 3)', () => {
    const p = createPicker(seeded());
    expect(p.next('landscape', 'all')).toBeNull();
    p.setPlaylist([]);
    expect(p.next('portrait', 'prefer')).toBeNull();
  });

  it('setPlaylist drops removed items and adds new ones', () => {
    const p = createPicker(seeded());
    p.setPlaylist(five);
    p.next('landscape', 'all');
    p.setPlaylist([...five.filter((i) => i.id !== 'c'), item('f', 'landscape')]);
    const seen = new Set(Array.from({ length: 50 }, () => p.next('landscape', 'all')!.id));
    expect(seen.has('c')).toBe(false);
    expect(seen.has('f')).toBe(true);
  });

  it('updated item data (e.g. language change) is used', () => {
    const p = createPicker(seeded());
    p.setPlaylist([item('a', 'landscape')]);
    p.setPlaylist([{ ...item('a', 'landscape'), dateText: 'July 14, 2024' }]);
    expect(p.next('landscape', 'all')!.dateText).toBe('July 14, 2024');
  });
});

describe('clockFontSize', () => {
  it('scales with the narrow side so HH:MM fits in portrait', () => {
    expect(clockFontSize(1024, 768)).toBe(230);
    expect(clockFontSize(768, 1024)).toBe(230);
  });
});

describe('clockPosition', () => {
  it('is stable within a 5-minute slot and stays near the center', () => {
    const a = clockPosition(new Date(2024, 0, 1, 10, 0, 10), 1024, 768);
    const b = clockPosition(new Date(2024, 0, 1, 10, 4, 50), 1024, 768);
    const c = clockPosition(new Date(2024, 0, 1, 10, 5, 1), 1024, 768);
    expect(a).toEqual(b);
    expect(c).not.toEqual(a);
    for (let m = 0; m < 600; m += 5) {
      const p = clockPosition(new Date(2024, 0, 1, 0, m), 1024, 768);
      expect(Math.abs(p.x - 512)).toBeLessThanOrEqual(31);
      expect(Math.abs(p.y - 384)).toBeLessThanOrEqual(23);
    }
  });
});

describe('createHistory', () => {
  const a = item('a', 'portrait');
  const b = item('b', 'portrait');
  const c = item('c', 'portrait');

  it('goes back and forward through shown photos', () => {
    const h = createHistory(10);
    expect(h.back()).toBeNull();
    h.push(a);
    h.push(b);
    h.push(c);
    expect(h.forward()).toBeNull();
    expect(h.back()).toBe(b);
    expect(h.back()).toBe(a);
    expect(h.back()).toBeNull();
    expect(h.forward()).toBe(b);
    expect(h.forward()).toBe(c);
    expect(h.forward()).toBeNull();
  });

  it('drops the forward part when a new photo is pushed after going back', () => {
    const h = createHistory(10);
    h.push(a);
    h.push(b);
    h.back();
    h.push(c);
    expect(h.forward()).toBeNull();
    expect(h.back()).toBe(a);
  });

  it('keeps at most max entries', () => {
    const h = createHistory(2);
    h.push(a);
    h.push(b);
    h.push(c);
    expect(h.back()).toBe(b);
    expect(h.back()).toBeNull();
  });

  it('forgets photos no longer in the playlist', () => {
    const h = createHistory(10);
    h.push(a);
    h.push(b);
    h.push(c);
    h.retain({ a: true, c: true });
    expect(h.back()).toBe(a);
    expect(h.forward()).toBe(c);
  });
});

describe('switchOnRotate', () => {
  it('never switches in "all" mode', () => {
    expect(switchOnRotate('landscape', 'portrait', 'all')).toBe(false);
  });
  it('keeps photos that still fit the screen, and squares', () => {
    expect(switchOnRotate('portrait', 'portrait', 'prefer')).toBe(false);
    expect(switchOnRotate('square', 'landscape', 'only')).toBe(false);
  });
  it('switches a photo that no longer fits in "prefer" and "only"', () => {
    expect(switchOnRotate('landscape', 'portrait', 'prefer')).toBe(true);
    expect(switchOnRotate('portrait', 'landscape', 'only')).toBe(true);
  });
});
