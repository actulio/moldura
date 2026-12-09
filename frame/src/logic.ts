// Pure slideshow logic. Runs on Safari 9 (compiled to ES5) — no ES2015+ runtime APIs.

export type Orientation = 'portrait' | 'landscape' | 'square';
export type ScreenOrientation = 'portrait' | 'landscape';
export type OrientationMode = 'all' | 'prefer' | 'only';

export interface FrameItem {
  id: string;
  src: string;
  blur: string;
  orientation: Orientation;
  dateText: string | null;
  placeText: string | null;
}

export interface ScheduleSettings {
  scheduleEnabled: boolean;
  onTime: string;
  offTime: string;
}

function minutes(hhmm: string): number {
  var parts = hhmm.split(':');
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

export function isOnNow(s: ScheduleSettings, d: Date): boolean {
  if (!s.scheduleEnabled) return true;
  var on = minutes(s.onTime);
  var off = minutes(s.offTime);
  if (on === off) return true;
  var t = d.getHours() * 60 + d.getMinutes();
  if (on < off) return t >= on && t < off;
  return t >= on || t < off; // overnight
}

function matches(o: Orientation, screen: ScreenOrientation): boolean {
  return o === 'square' || o === screen;
}

export interface Picker {
  setPlaylist(items: FrameItem[]): void;
  next(screen: ScreenOrientation, mode: OrientationMode): FrameItem | null;
}

/** Chance of showing a mismatched photo in "prefer" mode. */
export var PREFER_MISMATCH = 0.2;

export function createPicker(rand?: () => number): Picker {
  var random = rand || Math.random;
  var items: { [id: string]: FrameItem } = {};
  var ids: string[] = [];
  var bag: string[] = [];
  var lastId: string | null = null;

  function shuffle(a: string[]): string[] {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function refill(): void {
    bag = shuffle(ids.slice());
    // Avoid showing the same photo twice in a row across passes.
    if (bag.length > 1 && bag[0] === lastId) {
      var t = bag[0];
      bag[0] = bag[1];
      bag[1] = t;
    }
  }

  /** Takes the first bag entry accepted by `ok`; refills once if the bag has none. */
  function take(ok: (it: FrameItem) => boolean): FrameItem | null {
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < bag.length; i++) {
        var it = items[bag[i]];
        if (it && ok(it)) {
          bag.splice(i, 1);
          return it;
        }
      }
      refill();
    }
    return null;
  }

  return {
    setPlaylist: function (list: FrameItem[]) {
      var next: { [id: string]: FrameItem } = {};
      var nextIds: string[] = [];
      for (var i = 0; i < list.length; i++) {
        next[list[i].id] = list[i];
        nextIds.push(list[i].id);
      }
      var kept: string[] = [];
      for (var b = 0; b < bag.length; b++) if (next[bag[b]]) kept.push(bag[b]);
      for (var n = 0; n < nextIds.length; n++) {
        if (!items[nextIds[n]]) kept.splice(Math.floor(random() * (kept.length + 1)), 0, nextIds[n]);
      }
      items = next;
      ids = nextIds;
      bag = kept;
    },

    next: function (screen: ScreenOrientation, mode: OrientationMode) {
      if (!ids.length) return null;
      var anyMatch = false;
      var anyMismatch = false;
      for (var i = 0; i < ids.length; i++) {
        if (matches(items[ids[i]].orientation, screen)) anyMatch = true;
        else anyMismatch = true;
      }
      var picked: FrameItem | null;
      if (mode === 'only' && anyMatch) {
        picked = take(function (it) {
          return matches(it.orientation, screen);
        });
      } else if (mode === 'prefer' && anyMatch && anyMismatch) {
        var wantMatch = random() >= PREFER_MISMATCH;
        picked = take(function (it) {
          return matches(it.orientation, screen) === wantMatch;
        });
      } else {
        picked = take(function () {
          return true;
        });
      }
      if (picked) lastId = picked.id;
      return picked;
    },
  };
}

/** Where to draw the off-hours clock: centered, nudged by up to 3% every 5 minutes (LCD image retention). */
export function clockPosition(d: Date, w: number, h: number): { x: number; y: number } {
  var slot = Math.floor(d.getTime() / 300000);
  var r1 = frac(Math.sin(slot * 12.9898) * 43758.5453);
  var r2 = frac(Math.sin(slot * 78.233) * 12345.6789);
  return {
    x: Math.round(w * (0.5 + (r1 - 0.5) * 0.06)),
    y: Math.round(h * (0.5 + (r2 - 0.5) * 0.06)),
  };
}

/** Clock font size: big, but HH:MM must still fit the narrow side of the screen. */
export function clockFontSize(w: number, h: number): number {
  return Math.round(Math.min(w, h) * 0.3);
}

function frac(v: number): number {
  return v - Math.floor(v);
}

export interface History {
  /** Records a newly shown photo; anything "forward" of the current position is dropped. */
  push(it: FrameItem): void;
  back(): FrameItem | null;
  forward(): FrameItem | null;
  /** Drops photos that left the playlist (keeps the current position on the nearest survivor). */
  retain(ids: { [id: string]: boolean }): void;
}

export function createHistory(max: number): History {
  var items: FrameItem[] = [];
  var pos = -1;
  return {
    push: function (it) {
      items = items.slice(0, pos + 1);
      items.push(it);
      if (items.length > max) items = items.slice(items.length - max);
      pos = items.length - 1;
    },
    back: function () {
      if (pos <= 0) return null;
      pos--;
      return items[pos];
    },
    forward: function () {
      if (pos >= items.length - 1) return null;
      pos++;
      return items[pos];
    },
    retain: function (ids) {
      var kept: FrameItem[] = [];
      var newPos = -1;
      for (var i = 0; i < items.length; i++) {
        if (ids[items[i].id]) {
          kept.push(items[i]);
          if (i <= pos) newPos = kept.length - 1;
        }
      }
      items = kept;
      pos = newPos;
    },
  };
}

/** After the iPad rotates: replace the current photo only if it no longer fits the orientation mode. */
export function switchOnRotate(photo: Orientation, screen: ScreenOrientation, mode: OrientationMode): boolean {
  if (mode === 'all') return false;
  return !matches(photo, screen);
}
