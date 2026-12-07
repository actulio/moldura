// iPad frame controller. Safari 9 / ES5: XHR, setTimeout, CSS transitions on two stacked layers.
import { createPicker, createHistory, switchOnRotate, isOnNow, clockPosition, type FrameItem, type ScreenOrientation, type OrientationMode } from './logic';
import { getJSON } from './xhr';

interface FrameSettings {
  secondsPerPhoto: number;
  scheduleEnabled: boolean;
  onTime: string;
  offTime: string;
  offScreen: 'black' | 'clock';
  orientationMode: OrientationMode;
  overlay: boolean;
  overlaySize: 'small' | 'medium' | 'large' | 'xlarge';
  frameLang: 'pt' | 'en';
}

interface FrameState {
  version: number;
  settings: FrameSettings;
  playlist: FrameItem[];
}

var POLL_MS = 60000;
var OFF_CHECK_MS = 30000;
var RELOAD_AFTER_MS = 20 * 60 * 60 * 1000;

var MESSAGES = {
  pt: { noKey: 'Abra o link da moldura mostrado no painel de administração.', badKey: 'Link inválido. Abra o link atual mostrado no painel de administração.' },
  en: { noKey: 'Open the frame link shown in the admin page.', badKey: 'Invalid link. Open the current link shown in the admin page.' },
};

function $(id: string): HTMLElement {
  return document.getElementById(id) as HTMLElement;
}

function param(name: string): string | null {
  var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(window.location.search);
  return m ? decodeURIComponent(m[1]) : null;
}

var key = param('k');
var picker = createPicker();
var history = createHistory(50);
var paused = false;
var current: FrameItem | null = null; // photo on screen
var loadToken = 0;
var settings: FrameSettings | null = null;
var version = -1;
var hasItems = false;
var timer: number | null = null;
var front = 0; // index of the visible layer
var mode: 'photos' | 'off' | 'idle' = 'idle';
var loadedAt = new Date().getTime();
var lastPollOk = 0;
var consecutiveErrors = 0;
var clockTimer: number | null = null;

var layers = [$('layer0'), $('layer1')];
var overlay = $('overlay');
var dateEl = $('date');
var placeEl = $('place');
var offEl = $('off');
var clockEl = $('clock');
var messageEl = $('message');
var controlsEl = $('controls');
var badgeEl = $('paused-badge');
var CONTROLS_HIDE_MS = 5000;
var controlsTimer: number | null = null;

// ---- ?debug=1 status panel ----

var debug = param('debug') === '1';
var debugEl = $('debug');
var playlistCount = 0;
var dbg = { poll: 'pending', polls: 0, imgOk: 0, imgFail: 0, lastFail: '' };
var debugErrors = '';

function debugDraw(): void {
  if (!debug) return;
  var now = new Date();
  var lines = [
    'JS ok · ' + navigator.userAgent.replace(/^.*?\(([^)]*)\).*$/, '$1'),
    'hora do iPad: ' + now.toString(),
    'tela: ' + window.innerWidth + 'x' + window.innerHeight + ' (' + screenOrientation() + ')',
    'poll: ' + dbg.poll + ' (x' + dbg.polls + ') · versão ' + version,
    'fotos na lista: ' + playlistCount + ' · modo: ' + mode + (paused ? ' (pausado)' : ''),
    'agenda: ' + (settings ? (settings.scheduleEnabled ? settings.onTime + '–' + settings.offTime + ' → ' + (isOnNow(settings, now) ? 'ligada' : 'desligada') : 'sem agenda') : '?') +
      ' · orientação: ' + (settings ? settings.orientationMode : '?'),
    'imagens ok: ' + dbg.imgOk + ' · falhas: ' + dbg.imgFail + (dbg.lastFail ? ' (' + dbg.lastFail + ')' : ''),
  ];
  debugEl.style.display = 'block';
  debugEl.textContent = lines.join('\n') + (debugErrors ? '\n' + debugErrors : '');
}

if (debug) {
  // keep errors caught by the inline handler in index.html
  debugErrors = debugEl.textContent || '';
  setInterval(debugDraw, 2000);
}

function lang(): 'pt' | 'en' {
  if (settings) return settings.frameLang;
  return /^en/i.test(navigator.language || '') ? 'en' : 'pt';
}

function showMessage(text: string | null): void {
  messageEl.textContent = text || '';
  messageEl.className = text ? 'visible' : '';
}

function screenOrientation(): ScreenOrientation {
  return window.innerHeight > window.innerWidth ? 'portrait' : 'landscape';
}

function withKey(url: string): string {
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'k=' + encodeURIComponent(key || '');
}

function schedule(fn: () => void, ms: number): void {
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(function () {
    timer = null;
    fn();
  }, ms) as unknown as number;
}

// ---- off-hours screen ----

function pad(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

function drawClock(): void {
  var now = new Date();
  clockEl.textContent = pad(now.getHours()) + ':' + pad(now.getMinutes());
  var p = clockPosition(now, window.innerWidth, window.innerHeight);
  clockEl.style.left = p.x + 'px';
  clockEl.style.top = p.y + 'px';
}

function enterOff(): void {
  if (mode !== 'off') {
    mode = 'off';
    paused = false;
    hideControls();
    for (var i = 0; i < layers.length; i++) clearLayer(i);
    overlay.className = '';
  }
  offEl.className = 'visible';
  var showClock = !settings || settings.offScreen === 'clock';
  clockEl.style.display = showClock ? 'block' : 'none';
  if (showClock) {
    drawClock();
    if (clockTimer === null) clockTimer = setInterval(drawClock, 30000) as unknown as number;
  } else if (clockTimer !== null) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
  maybeDailyReload();
}

function leaveOff(): void {
  offEl.className = '';
  if (clockTimer !== null) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

/** Reload once a day while dark, to give Safari's memory a fresh start — only if the server is reachable. */
function maybeDailyReload(): void {
  var now = new Date().getTime();
  if (now - loadedAt > RELOAD_AFTER_MS && now - lastPollOk < 2 * POLL_MS) window.location.reload();
}

// ---- photos ----

function clearLayer(i: number): void {
  var l = layers[i];
  l.className = 'layer';
  (l.children[0] as HTMLElement).style.backgroundImage = 'none';
  (l.children[1] as HTMLElement).style.backgroundImage = 'none';
}

function showOverlay(it: FrameItem): void {
  if (!settings || !settings.overlay || (!it.dateText && !it.placeText)) {
    overlay.className = '';
    return;
  }
  dateEl.textContent = it.dateText || '';
  dateEl.style.display = it.dateText ? 'block' : 'none';
  placeEl.textContent = it.placeText || '';
  placeEl.style.display = it.placeText ? 'block' : 'none';
  overlay.className = 'visible size-' + (settings.overlaySize || 'medium');
}

function step(): void {
  if (!settings) return schedule(step, 5000);
  if (!isOnNow(settings, new Date()) || !hasItems) {
    enterOff();
    return schedule(step, OFF_CHECK_MS);
  }
  // No dark hours when the schedule is off: do the daily refresh around 03:00 instead.
  if (!settings.scheduleEnabled && new Date().getHours() === 3) maybeDailyReload();
  // Paused: keep the photo, but still check the schedule now and then.
  if (paused && mode === 'photos') return schedule(step, OFF_CHECK_MS);
  showNext();
}

function showNext(): void {
  var it = history.forward();
  if (it) return load(it, false);
  it = settings ? picker.next(screenOrientation(), settings.orientationMode) : null;
  if (!it) {
    enterOff();
    return schedule(step, OFF_CHECK_MS);
  }
  load(it, true);
}

function showPrev(): void {
  var it = history.back();
  if (it) load(it, false);
}

function load(it: FrameItem, isNew: boolean): void {
  var token = ++loadToken;
  var photoUrl = withKey(it.src);
  var blurUrl = withKey(it.blur);
  var img = new Image();
  img.onload = function () {
    img.onload = img.onerror = null;
    if (token !== loadToken) return; // a newer prev/next tap won
    consecutiveErrors = 0;
    dbg.imgOk++;
    if (isNew) history.push(it);
    current = it;
    swapTo(it, photoUrl, blurUrl);
    schedule(step, paused ? OFF_CHECK_MS : (settings ? settings.secondsPerPhoto : 30) * 1000);
  };
  img.onerror = function () {
    img.onload = img.onerror = null;
    if (token !== loadToken) return;
    // Deleted photo or server down: skip, but back off if everything fails.
    consecutiveErrors++;
    dbg.imgFail++;
    dbg.lastFail = it.src;
    schedule(step, consecutiveErrors > 5 ? OFF_CHECK_MS : 1000);
  };
  img.src = photoUrl;
}

// ---- tap controls: prev / pause-play / next ----

function hideControls(): void {
  controlsEl.className = paused ? 'paused' : '';
  badgeEl.className = paused && mode === 'photos' ? 'visible' : '';
  if (controlsTimer !== null) {
    clearTimeout(controlsTimer);
    controlsTimer = null;
  }
}

function showControls(): void {
  controlsEl.className = 'visible' + (paused ? ' paused' : '');
  badgeEl.className = '';
  if (controlsTimer !== null) clearTimeout(controlsTimer);
  controlsTimer = setTimeout(hideControls, CONTROLS_HIDE_MS) as unknown as number;
}

function actionOf(el: Node | null): string | null {
  while (el && el !== document.body) {
    var a = (el as Element).getAttribute ? (el as Element).getAttribute('data-action') : null;
    if (a) return a;
    el = el.parentNode;
  }
  return null;
}

function onTap(e: Event): void {
  if (e.type === 'touchend') e.preventDefault(); // no extra synthetic click
  if (mode !== 'photos') return;
  var visible = controlsEl.className.indexOf('visible') >= 0;
  var action = visible ? actionOf(e.target as Node) : null;
  if (!action) {
    if (visible) hideControls();
    else showControls();
    return;
  }
  if (action === 'toggle') {
    paused = !paused;
    // Resuming: next photo after the normal interval.
    schedule(step, paused ? OFF_CHECK_MS : (settings ? settings.secondsPerPhoto : 30) * 1000);
  } else if (action === 'next') {
    showNext();
  } else if (action === 'prev') {
    showPrev();
  }
  showControls();
}

function swapTo(it: FrameItem, photoUrl: string, blurUrl: string): void {
  if (mode !== 'photos') {
    mode = 'photos';
    leaveOff();
  }
  var back = 1 - front;
  var l = layers[back];
  (l.children[0] as HTMLElement).style.backgroundImage = 'url("' + blurUrl + '")';
  (l.children[1] as HTMLElement).style.backgroundImage = 'url("' + photoUrl + '")';
  l.className = 'layer visible';
  layers[front].className = 'layer';
  var old = front;
  front = back;
  showOverlay(it);
  // Free the old layer's images once the fade is over.
  setTimeout(function () {
    if (front !== old) clearLayer(old);
  }, 2000);
}

// ---- sync with server ----

function poll(): void {
  getJSON(withKey('/api/frame/state'), function (err, data?: FrameState) {
    dbg.polls++;
    dbg.poll = err ? 'ERRO ' + err.status : 'ok';
    debugDraw();
    if (err) {
      if (err.status === 404) showMessage(MESSAGES[lang()].badKey);
      return; // keep going with what we have
    }
    lastPollOk = new Date().getTime();
    showMessage(null);
    if (!data || data.version === version) return;
    var first = settings === null;
    var hadItems = hasItems;
    version = data.version;
    settings = data.settings;
    picker.setPlaylist(data.playlist);
    var ids: { [id: string]: boolean } = {};
    for (var i = 0; i < data.playlist.length; i++) ids[data.playlist[i].id] = true;
    history.retain(ids);
    hasItems = data.playlist.length > 0;
    playlistCount = data.playlist.length;
    // Start right away on first load, or when photos/settings changed while dark.
    if (first || (!hadItems && hasItems) || mode !== 'photos') step();
  });
}

function start(): void {
  if (!key) {
    showMessage(MESSAGES[lang()].noKey);
    return;
  }
  enterOff(); // black/clock until the first photo is ready
  poll();
  setInterval(poll, POLL_MS);
  document.addEventListener('touchend', onTap, false);
  document.addEventListener('click', onTap, false);
  window.addEventListener('orientationchange', function () {
    // Only replace the photo if it no longer fits the chosen orientation mode (and never while paused).
    // Safari 9 may still report the old size when the event fires: check a moment later.
    setTimeout(function () {
      if (mode !== 'photos' || paused || !current || !settings) return;
      if (switchOnRotate(current.orientation, screenOrientation(), settings.orientationMode)) showNext();
    }, 600);
  });
}

start();
