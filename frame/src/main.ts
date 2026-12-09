// iPad frame controller. Safari 9 / ES5: XHR, setTimeout, CSS transitions on two stacked layers.
// Two modes: web (polls the server, ?k=<key>) and native (?native=1: the iPad app's UIWebView
// pushes state.json through window.molduraState and receives commands via moldura:// URLs).
import { createPicker, createHistory, switchOnRotate, isOnNow, clockPosition, clockFontSize, type FrameItem, type ScreenOrientation, type OrientationMode } from './logic';
import { getJSON } from './xhr';
import { infoSections, type SyncInfo } from './info';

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
  dimWhenOff?: boolean;
}

interface FrameState {
  version: number | string;
  debug?: boolean;
  info?: SyncInfo;
  settings: FrameSettings;
  playlist: FrameItem[];
}

var POLL_MS = 60000;
var NATIVE_MESSAGES = {
  pt: { empty: 'Nenhuma foto ainda. No computador, rode: npm run ipad:sync' },
  en: { empty: 'No photos yet. On the computer, run: npm run ipad:sync' },
};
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

var isNative = param('native') === '1';
var key = param('k');
var mediaBase = ''; // native: file:// folder holding display/ and blur/
var picker = createPicker();
var history = createHistory(50);
var paused = false;
var current: FrameItem | null = null; // photo on screen
var loadToken = 0;
var settings: FrameSettings | null = null;
var version: number | string = -1;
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
var debugTimer: number | null = null;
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

function setDebug(on: boolean): void {
  debug = on;
  if (on && debugTimer === null) {
    // keep errors caught by the inline handler in index.html
    debugErrors = debugEl.textContent || '';
    debugTimer = setInterval(debugDraw, 2000) as unknown as number;
    debugDraw();
  } else if (!on && debugTimer !== null) {
    clearInterval(debugTimer);
    debugTimer = null;
    debugEl.style.display = 'none';
  }
}

if (debug) setDebug(true);

// ---- native bridge (iPad app): fire-and-forget moldura://<cmd> URLs, caught by the UIWebView delegate ----

function nativeCall(cmd: string): void {
  if (!isNative) return;
  var f = document.createElement('iframe');
  f.style.display = 'none';
  f.src = 'moldura://' + cmd;
  document.body.appendChild(f);
  setTimeout(function () {
    document.body.removeChild(f);
  }, 0);
}

var dimmed = false;
/** Backlight down only while really off-hours with photos waiting, and not while the controls or ⓘ screen are up. */
function refreshDim(force?: boolean): void {
  var want = mode === 'off' && !uiOpen() && !!settings && settings.dimWhenOff !== false && hasItems && !isOnNow(settings, new Date());
  setDimmed(want, force);
}

function setDimmed(on: boolean, force?: boolean): void {
  if (!isNative || (on === dimmed && !force)) return;
  dimmed = on;
  // black screen: backlight as low as it goes; dim clock: low but readable
  nativeCall(on ? 'brightness?level=' + (settings && settings.offScreen === 'black' ? '0' : '0.1') : 'brightness?level=restore');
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
  if (isNative) return mediaBase + url;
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
  clockEl.style.fontSize = clockFontSize(window.innerWidth, window.innerHeight) + 'px';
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
  refreshDim();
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
  setDimmed(false);
  if (clockTimer !== null) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

/** Reload once a day while dark, to give Safari's memory a fresh start — only if the server is reachable. */
function maybeDailyReload(): void {
  var now = new Date().getTime();
  if (now - loadedAt > RELOAD_AFTER_MS && (isNative || now - lastPollOk < 2 * POLL_MS)) window.location.reload();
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
  refreshDim();
}

function showControls(): void {
  // Off-hours (app only): just the ⓘ button.
  controlsEl.className = 'visible' + (paused ? ' paused' : '') + (mode !== 'photos' ? ' off' : '');
  badgeEl.className = '';
  if (controlsTimer !== null) clearTimeout(controlsTimer);
  controlsTimer = setTimeout(hideControls, CONTROLS_HIDE_MS) as unknown as number;
  refreshDim();
}

function uiOpen(): boolean {
  return controlsEl.className.indexOf('visible') >= 0 || infoEl.className === 'visible';
}

// ---- ⓘ "how to use" screen (app only) ----

var infoEl = $('info');
var infoBody = $('info-body');
var syncInfo: SyncInfo | null = null;
var INFO_HIDE_MS = 3 * 60 * 1000;
var infoTimer: number | null = null;

function el(tag: string, cls: string, text?: string): HTMLElement {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function openInfo(): void {
  hideControls();
  infoBody.innerHTML = '';
  infoBody.appendChild(el('h1', '', lang() === 'pt' ? 'Moldura — como usar' : 'Moldura — how to use'));
  var sections = infoSections(syncInfo, playlistCount, lang());
  for (var i = 0; i < sections.length; i++) {
    infoBody.appendChild(el('h2', '', sections[i].title));
    for (var j = 0; j < sections[i].lines.length; j++) {
      var line = sections[i].lines[j];
      infoBody.appendChild(el('p', '', line.text));
      if (line.code) infoBody.appendChild(el('div', 'code', line.code));
    }
  }
  infoEl.className = 'visible';
  if (infoTimer !== null) clearTimeout(infoTimer);
  infoTimer = setTimeout(closeInfo, INFO_HIDE_MS) as unknown as number;
  refreshDim();
}

function closeInfo(): void {
  infoEl.className = '';
  if (infoTimer !== null) {
    clearTimeout(infoTimer);
    infoTimer = null;
  }
  refreshDim();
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
  if (infoEl.className === 'visible') {
    // close with ✕ or a tap outside the box
    var t = e.target as Node;
    if (actionOf(t) === 'info-close' || !infoBody.parentNode || !(infoBody.parentNode as Node).contains(t)) closeInfo();
    return;
  }
  if (mode !== 'photos' && !isNative) return;
  var visible = controlsEl.className.indexOf('visible') >= 0;
  var action = visible ? actionOf(e.target as Node) : null;
  if (!action) {
    if (visible) hideControls();
    else showControls();
    return;
  }
  if (action === 'info') return openInfo();
  if (mode !== 'photos') return hideControls();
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
    if (data) applyState(data);
  });
}

function applyState(data: FrameState): void {
  if (data.version === version) return;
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
  if (isNative) {
    setDebug(!!data.debug);
    showMessage(hasItems ? null : NATIVE_MESSAGES[lang()].empty);
    // settings may have changed while dark (e.g. black ↔ clock): re-apply the brightness
    // (only while really off-hours: at startup the page sits in 'off' until the first photo loads)
    if (mode === 'off') refreshDim(true);
  }
  // Start right away on first load, or when photos/settings changed while dark.
  if (first || (!hadItems && hasItems) || mode !== 'photos') step();
}

/** Native mode: the app calls this with the parsed state.json (or null if missing) on load, every minute and on foreground. */
(window as any).molduraState = function (data: FrameState | null, base: string): void {
  mediaBase = base;
  if (data && data.info) syncInfo = data.info;
  lastPollOk = new Date().getTime();
  if (!data) {
    if (!hasItems) showMessage(NATIVE_MESSAGES[lang()].empty);
    return;
  }
  applyState(data);
};

function startNative(): void {
  document.body.className = 'native';
  enterOff();
  document.addEventListener('touchend', onTap, false);
  window.addEventListener('orientationchange', onRotate);
  nativeCall('ready');
}

function onRotate(): void {
  if (mode === 'off') setTimeout(drawClock, 600);
  // Only replace the photo if it no longer fits the chosen orientation mode (and never while paused).
  // Safari 9 may still report the old size when the event fires: check a moment later.
  setTimeout(function () {
    if (mode !== 'photos' || paused || !current || !settings) return;
    if (switchOnRotate(current.orientation, screenOrientation(), settings.orientationMode)) showNext();
  }, 600);
}

function start(): void {
  if (isNative) return startNative();
  if (!key) {
    showMessage(MESSAGES[lang()].noKey);
    return;
  }
  enterOff(); // black/clock until the first photo is ready
  poll();
  setInterval(poll, POLL_MS);
  document.addEventListener('touchend', onTap, false);
  document.addEventListener('click', onTap, false);
  window.addEventListener('orientationchange', onRotate);
}

start();
