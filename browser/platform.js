// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// What the browser version adds to the desktop control panel
// (instrument/web/static): the camera picture, the sounds, a way to save and
// load settings, and an API that asks the worker instead of a web server.
(() => {
'use strict';

const SETTINGS_KEY = 'chromesthesia-settings';
const SOUND_KEY = 'chromesthesia-sound';
const BEFORE_FILE = 'chromesthesia-before-file';

// notKept says so when the browser won't store what's been made here.
function notKept() {
  const p = document.getElementById('problem');
  if (p) p.textContent = 'This browser’s storage is full or switched off, so what you change now won’t be here after a reload. Save under Code, at the top of the page, keeps it as a file.';
}

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { notKept(); } },
};

let settings = null; // the latest from the worker
const EFFECTS = ['echo', 'space', 'wear', 'shape'];
const sound = { room: 'Dusk', echo: 1, space: 1, wear: 1, shape: 1, scan: 16, cameraScan: 0, kit: '', boxes: {}, levels: {}, volume: 1, lock: false, keepTempo: false, keepWires: false, output: 'builtin', muted: false, colors: {} };
const FRESH_SOUND = structuredClone({ ...sound, lastLine: 16 });
try { Object.assign(sound, JSON.parse(store.get(SOUND_KEY))); } catch { /* unreadable: keep the defaults */ }
if (!Object.hasOwn(ROOMS, sound.room)) sound.room = 'Dusk';
sound.colors = Object.fromEntries(Object.entries(sound.colors || {}).filter(([, v]) => Object.hasOwn(INSTRUMENTS, v)));
for (const k of EFFECTS) if (!Number.isFinite(sound[k])) sound[k] = 1;
if (![0, 8, 16, 32].includes(sound.scan)) sound.scan = 16;
if (![0, 8, 16, 32].includes(sound.cameraScan)) sound.cameraScan = 0;
const KITS = Object.fromEntries(FAMILIES.Drums.sounds.map((id) => [id, SOUND_NAMES[id].replace(/^Drums: /, '').replace(/^./, (c) => c.toUpperCase())]));
if (!Object.hasOwn(KITS, sound.kit)) sound.kit = '';
const GLITCHES = { mix: 'A mix', stutter: 'Stutter', roll: 'Speeding up', reverse: 'Backwards', stop: 'Tape stop', crush: 'Crushed', chop: 'Chopped' };
// Where the boxes in the patch bay are: { 'in red': [percent across, pixels down] }.
// None is two columns. It can come from a link, so only what makes sense stays.
const cleanBoxes = (b) => Object.fromEntries(Object.entries(b && typeof b === 'object' ? b : {})
  .filter(([k, v]) => /^(in|out) [\p{L}\p{N}_]{1,40}$/u.test(k) && Array.isArray(v) && v.length === 2 && v.every(Number.isFinite))
  .slice(0, 100).sort(([a], [b2]) => (a < b2 ? -1 : 1))
  .map(([k, [x, y]]) => [k, [Math.round(Math.max(0, Math.min(100, x))), Math.round(Math.max(0, Math.min(3000, y)))]]));
sound.boxes = cleanBoxes(sound.boxes);
// The mixer: how loud each color is, 0 to 2, leaving out those at 1.
const cleanLevels = (l) => Object.fromEntries(Object.entries(l && typeof l === 'object' ? l : {})
  .filter(([k, v]) => k.length <= 40 && Number.isFinite(v)).slice(0, 100)
  .map(([k, v]) => [k, Math.max(0, Math.min(2, v))]).filter(([, v]) => v !== 1).sort(([a], [b]) => (a < b ? -1 : 1)));
sound.levels = cleanLevels(sound.levels);
sound.volume = Number.isFinite(sound.volume) ? Math.max(0, Math.min(1, sound.volume)) : 1;
// cleanSound is what a layer keeps of sound, from outside: only what makes sense.
function cleanSound(from) {
  const s = { ...structuredClone(FRESH_SOUND), ...(from && typeof from === 'object' ? from : {}) };
  if (!Object.hasOwn(ROOMS, s.room)) s.room = 'Dusk';
  for (const k of EFFECTS) s[k] = Number.isFinite(s[k]) ? Math.max(0, Math.min(2, s[k])) : 1;
  for (const k of ['scan', 'cameraScan', 'lastLine']) if (![0, 8, 16, 32].includes(Number(s[k]))) s[k] = FRESH_SOUND[k]; else s[k] = Number(s[k]);
  s.colors = Object.fromEntries(Object.entries(s.colors || {}).filter(([, v]) => Object.hasOwn(INSTRUMENTS, v)));
  if (!Object.hasOwn(KITS, s.kit)) s.kit = '';
  return { ...Object.fromEntries(OWN.map((k) => [k, s[k]])), boxes: cleanBoxes(s.boxes), levels: cleanLevels(s.levels), lock: s.lock === true };
}
const loudness = () => (sound.muted ? 0 : 0.9 * sound.volume ** 2);
const saveSound = () => { store.set(SOUND_KEY, JSON.stringify(sound)); keepStack(); };

// ---- worker ----

const worker = new Worker('worker.js');
const waiting = new Map();
let nextId = 0;
let crashed = '';

const askSong = (method, url, body) => ask(method, url, body, 'song');
function ask(method, url, body, type = 'api', more = {}) {
  if (crashed) return Promise.reject(new Error(crashed));
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ type, id, method, url, body: body && JSON.stringify(body), ...more });
  });
}

const waitingFor = new Map(); // what to do when each later is up
const handlers = {
  later({ id }) {
    const fn = waitingFor.get(id);
    waitingFor.delete(id);
    fn();
  },
  reply({ id, body, error }) {
    const w = waiting.get(id);
    waiting.delete(id);
    if (error) w.reject(new Error(error));
    else w.resolve(body);
  },
  midi(m) {
    const back = m.layer !== front.id && everyone().find((l) => l.id === m.layer);
    if (m.layer !== front.id && !back) return; // it's been removed
    if (back) {
      if (sound.output === 'midi') sendMidi(m, back);
      else if (back.synth) {
        back.synth.root = back.settings.arrangement === 'band' ? 0 : back.settings.harmony.root;
        back.synth.midi(m.port, soundFor(m.port, back), m.status, m.a, m.b, m.object);
      }
    } else if (sound.output === 'midi') sendMidi(m, front);
    else if (synth && settings) {
      synth.root = settings.arrangement === 'band' ? 0 : settings.harmony.root;
      synth.midi(m.port, soundFor(m.port), m.status, m.a, m.b, m.object);
    }
  },
  objects(m) {
    if (m.layer === 0) {
      if (!song) return;
      song.live = m.live;
      if (song.synth) song.synth.tempo = m.bpm;
      if (song.open) window.wires?.glow(m.wires || []);
      return;
    }
    if (m.layer !== front.id || m.behind) {
      const back = m.layer !== front.id && layers.find((l) => l.id === m.layer);
      if (back?.synth) { back.synth.tempo = m.bpm; back.synth.outlines(back.now = filled(back, m.objects)); }
      return;
    }
    busy = false;
    deck.clock = { beat: m.beat, at: performance.now(), bpm: m.bpm };
    if (m.camera) {
      const took = frontTook = performance.now() - sentAt;
      if (small.width > 640) slow += (took - slow) * 0.1; // at 640 there's nothing left to lower
    }
    answeredAt = performance.now();
    if (m.bpm) deck.bpm = m.bpm;
    if (synth && m.bpm) synth.tempo = m.bpm;
    const known = shapes;
    shapes = new Map(m.objects.map((o) => [o.id, o.shape || known.get(o.id)])); // each is only sent when it changes
    for (const o of m.objects) o.shape = shapes.get(o.id);
    synth?.outlines(m.objects);
    if (!song?.open) window.wires?.glow(m.wires || []);
    window.desk?.live(song ? { ...song.live, echo: m.live?.echo, loudness: m.live?.loudness, bpm: m.bpm } : { ...m.live, bpm: m.bpm });
    if (!!m.camera === !!photo) return; // from before a switch between camera and photo
    if (running) draw(paused && !photo ? m.objects.map((o) => ({ ...o, sounding: false })) : m.objects);
  },
  load(m) { layerLoad = m; },
  seen(m) { const l = layers.find((x) => x.id === m.layer); if (!l) return;
    if (l.asked) behindTook += (performance.now() - l.asked - behindTook) * 0.2;
    l.asked = 0;
  },
  peek(m) {
    if (m.layer !== front.id) return;
    if (m.at < 0) { photoColors = byName(m.objects); photoObjects = m.objects; songColors(); window.wires?.refresh(); if (m.isNew) window.scenes?.pictureChanged(); } else if (photo && paused) draw(m.objects);
  },
  crash(m) {
    crashed = m.error;
    for (const w of waiting.values()) w.reject(new Error(crashed));
    waiting.clear();
    stopCamera();
    closeCamera();
    for (const l of [{ synth }, ...everyone()]) l.synth?.silence();
    fail(`${m.error} Reload the page to try again.`);
  },
};
// filled gives a layer's objects their outlines, which are only sent when they change.
const filled = (layer, objects) => {
  const known = layer.shapes;
  layer.shapes = new Map(objects.map((o) => [o.id, o.shape || known.get(o.id)]));
  for (const o of objects) o.shape = layer.shapes.get(o.id);
  return objects;
};
let layerLoad = null; // how hard the layers behind make the worker work
worker.onmessage = ({ data }) => handlers[data.type](data);
worker.onerror = () => handlers.crash({ error: "The instrument couldn't load." });
// Black, white and grays used to start out off. Settings from then that never
// touched them get them once; after that they're the player's to turn off.
const isPlain = (c) => !c.taught && Math.max(...c.rgb) - Math.min(...c.rgb) < 40;
function withGrays(saved) {
  if (store.get('synesthesia-grays')) return saved;
  store.set('synesthesia-grays', '1');
  try {
    const s = JSON.parse(saved);
    const grays = s.colors.filter(isPlain);
    if (grays.some((c) => c.enabled)) return saved;
    for (const c of grays) c.enabled = true;
    return JSON.stringify(s);
  } catch { return saved; }
}
worker.postMessage({ type: 'start', saved: withGrays(store.get(SETTINGS_KEY) || '') });

// later is a timer the browser leaves alone. It slows a page's own to one a
// second when the page is hidden or covered, as it is behind a DAW, but not a
// worker's.
let laters = 0;
const later = (fn, ms) => {
  waitingFor.set(++laters, fn);
  worker.postMessage({ type: 'later', id: laters, ms });
};

const cameraNote = (text) => worker.postMessage({ type: 'cameraNote', text });

// took is what to do with a layer's settings from the worker. Another layer may
// have been opened since they were asked for.
function took(res, method, on) {
  if (on !== front) { on.settings = res; return shown(); }
  settings = res;
  if (method !== 'GET') keepSettings();
  synth?.setRoom(sound.room, settings.tempo.bpm, sound.wear);
  shareSong();
  renderSounds();
  if (method !== 'GET') { window.desk?.draw(); window.scenes?.draw(); showTools(); }
  return shown();
}

// alone is the open layer's settings as they'd be without the others, with what
// Master has for it. That's what's kept, saved and shared. If it has no part in
// the beat, tempo or chords, another layer's part is better than none.
function alone(strict) {
  if (!song) return settings;
  const only = (l) => fromSong(l, layers.filter((x) => x !== l).reduce((text, x) => without(x, text), song.wires));
  const names = (set) => set.colors.map((c) => c.name).join();
  let wires = only(front);
  if (!strict && !splitWires(wires)[1]) {
    const other = layers.filter((l) => l !== front && names(l.settings) === names(settings)).map((l) => splitWires(only(l))[1]).find(Boolean);
    wires = [wires, other].filter(Boolean).join('\n');
  }
  return { ...settings, wires: [settings.wires, wires].filter((t) => t?.trim()).join('\n') };
}
const keepSettings = () => { store.set(SETTINGS_KEY, JSON.stringify(alone())); keepStack(); };

window.platform = {
  async api(method, url, body) {
    if (url === '/api/live') return { status: { connected: false } }; // the page can't reach Ableton's track list
    if (song?.open) { // Master is open, so its wires are the ones on the page
      if (url === '/api/wires') return askSong(method, url, body);
      if (url === '/api/settings' && method === 'PATCH' && body.wires !== undefined) {
        const { wires, ...rest } = body;
        song.wires = (await askSong('PATCH', url, { wires })).wires;
        keepSettings();
        await songColors();
        if (!Object.keys(rest).length) { window.layers?.draw(); return shown(); }
        body = rest;
        delete body.colors; // Master's are the layers' own, not this one's
        if (!Object.keys(body).length) return shown();
      }
    }
    const on = front;
    const res = await ask(method, url, body);
    if (url === '/api/status') {
      status = res.engine;
      if (song?.open) status.wires = (await askSong(method, url)).engine.wires;
    }
    return url === '/api/settings' ? took(res, method, on) : res;
  },
  // For scenes.js and wires.js.
  notKept,
  photo: () => !!photo,
  lowered: () => lowered && !photo && !onBoard() && small.width,
  tryDetail() { detail = null; },
  line: () => deck.on, // one crosses the picture
  still: () => !!photo || deck.on, // played as things are met, not as they move
  moving: () => [...motion].filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).map(([name]) => name), // on camera, most first
  inView() { // colors to suggest: everything in the photo, or lately on camera
    if (song?.open) return song.colors.filter((c) => c.enabled).map((c) => c.name);
    if (photo) return photoColors;
    const now = performance.now();
    // In the palette's order, so the same things in view give the same scene.
    return settings.colors.map((c) => c.name).filter((name) => now - lastSeen.get(name) < (deck.on ? 66000 / deck.bpm * deck.beats : 5000)); // with a line, once across
  },
  state: () => ({ settings, sound, scan: sound.scan }),
  wiresAlone: (strict) => alone(strict).wires,
  // ofSong is the rest of it.
  ofSong: (text) => (layers.length > 1 ? splitWires(text)[1] : ''),
  // ofLayer is a text's wires that a layer can have: with several, not the song's.
  ofLayer: (text) => (layers.length > 1 ? splitWires(text)[0] : text),
  shown: () => shown(), // as state's, but with Master's wires while it's open
  status: () => status,
  rooms: Object.keys(ROOMS),
  roomAbout: (room) => ROOMS[room].about,
  setEffects(fx) {
    for (const k of EFFECTS) if (Number.isFinite(fx[k])) sound[k] = Math.max(0, Math.min(2, fx[k]));
    synth?.setEffects(sound.echo, sound.space);
    if (synth) synth.shapely = sound.shape;
    synth?.setRoom(sound.room, settings.tempo.bpm, sound.wear);
    saveSound();
  },
  setLock(on) { sound.lock = on === true; saveSound(); showTools(); },
  // The beat's drums; '' goes with the sound.
  kits: KITS,
  glitches: GLITCHES,
  soundTab: (id) => soundTab(id),
  setKit(kit) { sound.kit = Object.hasOwn(KITS, kit) ? kit : ''; for (const l of everyone()) if (l.sound) l.sound.kit = sound.kit; saveSound(); },
  boxes: () => (song?.open ? song.boxes : sound.boxes),
  setBoxes(b) { if (song?.open) { song.boxes = cleanBoxes(b); keepStack(); return; } sound.boxes = cleanBoxes(b); saveSound(); window.sheet?.refresh(); },
  setLevels(l) { sound.levels = cleanLevels(l); saveSound(); mix(); },
  // pickRoom is the player choosing; held notes start again in the new sound.
  async pickRoom(room) {
    this.setRoom(room);
    window.desk.flash([{ id: 'sound' }, { id: 'colors' }]);
    await ask('POST', '/api/panic');
  },
  setRoom(room) {
    if (!Object.hasOwn(ROOMS, room)) return;
    sound.room = room;
    saveSound();
    synth?.setRoom(room, settings.tempo.bpm, sound.wear);
    renderSounds();
  },
  stack: { now: snapshot, plainly: () => plainly(snapshot()), put: (stack, quietly) => settled().then(() => queue(() => putStack(stack, quietly))), restore: restoreStack, freshSound: () => cleanSound({}), changed: keepStack,
    putNow: (stack, quietly) => queue(() => putStack(stack, quietly)) }, // for the code, which settled waits for
  applyScene(scene) { return queue(() => this.putScene(scene)); },
  async putScene({ settings: { ...next }, room, colors, scan, cameraScan, echo = 1, space = 1, wear = 1, shape = 1, kit = '', boxes, levels = {}, lock = false, off, taught }) {
    document.activeElement?.blur(); // a control being held keeps its own value otherwise
    await window.panel.flush();
    if (Array.isArray(off)) next.colors = withTaught(settings.colors, taught).map((c) => ({ ...c, enabled: !off.includes(c.name) }));
    await ask('POST', '/api/panic');
    if (sound.keepTempo) delete next.tempo;
    next.beat = { glitch: 0, glitch_kind: 'mix', ...(next.beat || { style: 'off' }) }; // from before there were glitches, or beats
    if (layers.length > 1) { // the song's stay, for the other layers
      for (const k of ['tempo', 'harmony', 'compose', 'beat']) delete next[k];
      kit = sound.kit;
      if (next.wires) next.wires = splitWires(next.wires)[0];
    }
    if (next.play) next.play = { repeat_sync: false, ...next.play }; // scenes saved before it existed
    const res = took(await ask('PATCH', '/api/settings', next), 'PATCH', front); // the layer's, even with Master open
    sound.colors = Object.fromEntries(Object.entries(colors || {}).filter(([, v]) => Object.hasOwn(INSTRUMENTS, v)));
    this.setRoom(room);
    this.setEffects({ echo, space, wear, shape });
    this.setKit(kit);
    this.setLevels(levels);
    if (boxes) sound.boxes = cleanBoxes(boxes);
    setSolo([]);
    this.setLock(lock);
    setLine({ scan, cameraScan });
    saveSound();
    window.wires?.forget(); // its Undo was for the wires this replaced
    window.panel.use(res);
  },
  // For the Code view (sheet.js): everything a player can set, and a way to
  // put it all back at once.
  sounds: SOUND_NAMES,
  shapes: { kinds: Object.keys(Board.KINDS), paints: Object.keys(Board.PAINTS), most: Board.MOST },
  // l is another layer than the one on the page, or its like.
  everything(l) {
    if (l && !l.settings) { // Master
      const base = this.everything(layers.length > 1 ? { ...front, ...inFront() } : undefined);
      return { ...base, master: true, boxes: l.boxes, settings: { ...base.settings, wires: l.wires, colors: song?.colors || base.settings.colors }, shapes: [] };
    }
    if (l) return structuredClone({ settings: l.settings, ...cleanSound(l.sound), master: false, scan: String(l.sound.scan ?? 16), cameraScan: String(l.sound.cameraScan ?? 0), shapes: Board.clean(l.drawing) || [] });
    const { room, colors, kit, boxes, levels, echo, space, wear, shape, lock, scan, cameraScan } = sound;
    return structuredClone({ settings: shown(), master: !!song?.open, room, colors, kit, boxes, levels, echo, space, wear, shape, lock: !!lock, ...(song?.open && { boxes: song.boxes }), scan: String(scan), cameraScan: String(cameraScan), shapes: board.shapes });
  },
  change(next) { return queue(() => this.putAll(next)); },
  async putAll(next) {
    await window.panel.flush();
    const was = this.everything();
    const other = (k) => JSON.stringify(next[k]) !== JSON.stringify(was[k]);
    const patch = Object.fromEntries(Object.keys(next.settings).filter((k) => JSON.stringify(next.settings[k]) !== JSON.stringify(was.settings[k])).map((k) => [k, next.settings[k]]));
    if (song?.open) delete patch.colors;
    const res = Object.keys(patch).length ? await this.api('PATCH', '/api/settings', patch) : settings;
    if (other('room') || other('colors')) {
      sound.colors = { ...next.colors };
      this.setRoom(next.room);
      await ask('POST', '/api/panic'); // play what's held again, in the new sound
    }
    if (EFFECTS.some(other)) this.setEffects(next);
    if (other('kit')) this.setKit(next.kit);
    if (other('boxes')) this.setBoxes(next.boxes);
    if (other('levels')) this.setLevels(next.levels);
    if (other('lock')) this.setLock(next.lock);
    if (other('scan') || other('cameraScan')) setLine(next);
    if (other('shapes')) {
      board.replace(Board.clean(next.shapes));
      if (!onBoard()) $('draw').onclick();
    }
    saveSound();
    window.panel.use(res);
  },
  play: () => setPaused(false),
  // For record.js: the sound's way out, and the picture as it's shown, without
  // the marks for moving shapes.
  sound() { wakeSynth(); return { ctx: synth.ctx, out: master.out }; },
  pictureSize() {
    if (song?.open) { const t = tiles(layers.length, 1600, 900); return [t.across * 640, t.down * 360]; }
    const p = photo ? $('photo') : video;
    return p.width && photo ? [p.width, p.height] : [video.videoWidth || 1280, video.videoHeight || 720];
  },
  paint(g, w, h) {
    if (song?.open) { together(g, w, h, 0); return; }
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    if (!photo && !video.videoWidth) return; // the camera's still starting
    const [pw, ph] = this.pictureSize();
    const scale = Math.min(w / pw, h / ph); // it may have changed shape since the video began
    const [iw, ih] = [pw * scale, ph * scale];
    g.save();
    g.translate((w - iw) / 2, (h - ih) / 2);
    g.beginPath();
    g.rect(0, 0, iw, ih);
    g.clip();
    g.save();
    if (!photo && mirrored) { g.translate(iw, 0); g.scale(-1, 1); }
    g.drawImage(photo ? $('photo') : video, 0, 0, iw, ih);
    g.restore();
    outline(g, iw, ih, iw / (overlay.clientWidth || iw), drawn || []);
    g.restore();
  },
  // source is what the open layer plays, and toSource goes there.
  source: () => ({ from: onBoard() ? 'canvas' : photo ? 'photo' : 'camera', picture: onBoard() ? null : photo }),
  toSource({ from, picture }) {
    if (from === 'camera') { if (!onCamera() && !isOpening()) start(); return; }
    if (isOpening()) { cameraTurn++; showTools(); }
    if (from === 'canvas') { $('draw').onclick(); return; }
    if (!picture?.width || photo === picture) return;
    const wasPaused = paused;
    if (onCamera()) silence();
    showPhoto(picture);
    paused = wasPaused;
    showPlay();
  },
  exampleDrawing: (name) => structuredClone(Board.EXAMPLES[name]),
  // plainDrawing: nobody made what's on the canvas, or there's nothing on it.
  plainDrawing() {
    const now = JSON.stringify(Board.clean(board.shapes));
    return [[], Board.OLD_START, ...Object.values(Board.EXAMPLES)].some((d) => JSON.stringify(Board.clean(d)) === now);
  },
  drawing: () => (onBoard() ? Board.clean(board.shapes) : null),
  board: () => board,
  openDrawing(list, song, show = true) {
    const shapes = Board.clean(list);
    if (!shapes) return;
    board.open(shapes, song);
    if (show) $('draw').onclick();
  },
};

// ---- page ----

// Only for HTML written here: text from a file, a link or a color's name goes in
// with textContent or a property.
const el = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
const stage = el(`
  <section id="stage">
    <p id="notice" role="status" hidden></p>
    <div id="screen">
      <div id="view"><div id="frame">
        <video id="video" playsinline muted></video>
        <canvas id="feed" hidden></canvas>
        <canvas id="photo" hidden></canvas>
        <canvas id="overlay"></canvas>
        <canvas id="together" role="img" aria-label="Every layer’s shapes, each with its layer’s number"></canvas>
        <p id="teach-hint" role="status" hidden></p>
        <button id="big-play" type="button" aria-label="Play"><span></span></button>
      </div></div>
      <input id="scrub" type="range" min="0" max="1" step="0.001" value="0" aria-label="Playhead" hidden>
    </div>
    <p id="asleep" role="status" hidden>Your browser is holding the sound back. Click anywhere to turn it on.</p>
    <p id="problem" role="alert"></p>
    <div id="stage-bar">
      <span id="transport" role="group" aria-label="Playing">
        <button id="play" class="btn icon" type="button"></button>
        <button id="freeze" class="btn icon" type="button" aria-label="Freeze"></button>
        <button id="stop" class="btn icon" type="button" aria-label="Stop" title="Stop, and go back to the start"></button>
        <button id="mute" class="btn icon" type="button"></button>
      </span>
      <button id="line" class="btn" type="button"></button>
      <span class="tabs" role="group" aria-label="Play from">
        <button id="draw" class="btn" type="button">Canvas</button>
        <button id="start" class="btn" type="button">Camera</button>
        <button id="open-photo" class="btn open-photo" type="button">Photo</button>
      </span>
      <button id="teach" class="btn" type="button" title="Tap something in the picture, like your hand, to make it a color of its own" hidden>Teach</button>
      <select id="which-camera" aria-label="Camera" hidden></select>
      <span id="beat-here"></span>
      <input id="photo-file" type="file" accept="image/*" hidden>
    </div>
    <p id="take" role="status" hidden></p>
    <div id="tools" hidden>
      <div class="row" id="add-shapes" role="group" aria-label="Add a shape"><span class="muted">Add</span></div>
      <div class="row" id="paints" role="group" aria-label="Color"></div>
      <div class="row">
        <span id="with-picked">
          <button id="smaller" class="btn" type="button" aria-label="Smaller">−</button>
          <button id="bigger" class="btn" type="button" aria-label="Bigger">+</button>
          <button id="copy-shape" class="btn" type="button">Copy</button>
          <button id="remove-shape" class="btn" type="button">Delete</button>
        </span>
        <button id="undo-board" class="btn" type="button">Undo</button>
        <button id="clear-board" class="btn" type="button">Clear</button>
        <button id="reset-board" class="btn" type="button">Start over</button>
        <button id="random-board" class="btn" type="button" title="Draw something new. Undo brings yours back">Random</button>
        <button id="lock-board" class="btn" type="button" data-knob="lock" title="Dragging anywhere scratches, and shapes stay put">Lock shapes</button>
      </div>
      <p id="tools-hint" class="muted">Drag a shape to move it. Drag the empty space to scratch.</p>
    </div>
    <ul id="seen" aria-label="Colors in view"></ul>
    <p id="quiet" class="muted" role="status"></p>
    <p id="private" class="muted">Your camera and photos stay on this device. <span class="keys">Space plays and pauses, F freezes, M mutes, R records; number keys pick modes.</span></p>
  </section>`);
document.querySelector('main').before(stage);
document.body.classList.add('browser');
document.querySelector('h1').before(el('<a id="home-link" href="https://zachisntdead.com/">← Zach Isn’t Dead</a>'));

const card = el(`
  <details id="sounds" class="card" data-section="sound" open>
    <summary><h2>Sound</h2><span class="now"></span></summary>
    <label>Play through
      <select id="output">
        <option value="builtin">Built-in sounds</option>
        <option value="midi">MIDI ports (Ableton and others)</option>
      </select>
      <small id="midi-note"></small>
    </label>
    <div id="builtin">
    </div>
    <details class="more" data-section="settings-file">
    <summary>Settings file</summary>
    <div class="files">
      <button id="load-settings" class="btn" type="button">Load…</button>
      <button id="save-settings" class="btn" type="button">Save</button>
    </div>
    <small id="file-note">The same file as the desktop app: chromesthesia.json. It has no drawing, sound or echo in it. Save under Code, at the top of the page, keeps everything.</small>
    <input id="settings-file" type="file" accept=".json,application/json" hidden>
    </details>
  </details>`);
document.getElementById('ableton').before(card);
// The desk: what shapes the music, all in view beside the picture. Controls
// the panel already has move here; what's rarely needed waits in More settings.
{
  const main = document.querySelector('main');
  const desk = el(`
    <section id="desk">
      <div class="card" id="scene-card">
        <div id="scenes"></div>
        <p id="scene-about"></p>
        <div id="scene-tools" class="chips"></div>
      </div>
      <div class="card" id="knobs">
        <h2>Music</h2>
        <div class="grid">
          <div class="knob" data-knob="tempo" id="tempo-knob"></div>
          <div class="knob" data-knob="key" id="key-knob"><span class="name">Key <output id="scale-note"></output></span><div class="two"></div></div>
          <label class="knob" data-knob="chords">Chords <output id="chord-now"></output><select id="chords"></select></label>
          <label class="knob" data-knob="bars">Next chord
            <select id="bars">
              <option value="1">Every bar</option>
              <option value="2">Every 2 bars</option>
              <option value="4">Every 4 bars</option>
              <option value="8">Every 8 bars</option>
            </select></label>
          <label class="knob" data-knob="notes">Notes come from
            <select id="notes-from">
              <option value="height">Height: up is high</option>
              <option value="area">Color and size: big is low</option>
              <option value="single">Color only</option>
              <option value="spatial">Left to right: right is high</option>
            </select></label>
          <label class="knob" data-knob="style">Shapes play
            <select id="style">
              <option value="hold">Held notes</option>
              <option value="track">Held notes that bend</option>
              <option value="pulse">Short notes, repeating</option>
              <option value="band">A part per color (band)</option>
            </select></label>
          <label class="knob" data-knob="timing">Notes land
            <select id="timing">
              <option value="0">Right away</option>
              <option value="1">On the beat</option>
              <option value="2">2 per beat (1/8)</option>
              <option value="4">4 per beat (1/16)</option>
              <option value="8">8 per beat (1/32)</option>
            </select></label>
          <label class="knob" data-knob="repeat">Repeat
            <select id="repeat">
              <option value="0">Off</option>
              <option value="0.25">4 per beat (1/16)</option>
              <option value="0.5">2 per beat (1/8)</option>
              <option value="1">Every beat</option>
              <option value="2">Every 2 beats</option>
              <option value="4">Every bar</option>
            </select></label>
          <label class="knob" data-knob="line">Line crosses in
            <select id="scan">
              <option value="8">2 bars</option>
              <option value="16">4 bars</option>
              <option value="32">8 bars</option>
              <option value="0">No line: play it all at once</option>
            </select></label>
        </div>
        <div id="beat-row" class="grid" data-knob="beat"></div>
        <p id="beat-snap" class="muted" hidden>Notes land as the line meets each shape, not always on the beat. <button id="snap" class="btn" type="button">Snap them to it</button></p>
      </div>
      <details class="card" id="colors-card" data-section="sound-box" open><summary><h2>Sound</h2><span class="now"></span></summary>
        <div id="sound-tabs" class="tabs" role="group" aria-label="Sound view"><button type="button" class="btn" data-tab="sounds-pane">Sounds</button><button type="button" class="btn" data-tab="mixer">Mixer</button></div>
        <div id="sounds-pane">
        <div id="room-box">
          <div id="room-row" data-knob="sound">
            <button id="room-pick" class="btn" type="button" aria-expanded="false" aria-controls="rooms"><span></span><i class="chevron"></i></button>
            <button class="btn step" type="button" data-step="-1" aria-label="Previous sound" title="Previous sound"><i class="chevron"></i></button>
            <button class="btn step" type="button" data-step="1" aria-label="Next sound" title="Next sound"><i class="chevron"></i></button>
          </div>
          <div id="rooms" role="group" aria-label="Sounds" hidden></div>
        </div>
        <div id="sound-more">
          <span id="room-about" class="muted"></span>
          <label class="knob" data-knob="echo">Echo <output></output><input id="echo" type="range" min="0" max="2" step="0.05"></label>
          <label class="knob" data-knob="space">Space <output></output><input id="space" type="range" min="0" max="2" step="0.05"></label>
          <label class="knob" data-knob="wear" title="How old the recording sounds: wobble, hiss and dullness">Wear: hiss, wobble <output></output><input id="wear" type="range" min="0" max="2" step="0.05"></label>
          <label class="knob" data-knob="shape" title="How much an object's shape changes its sound. See what it does to each kind below.">Shape <output></output><input id="shape" type="range" min="0" max="2" step="0.05"></label>
        </div>
        <details class="more" data-section="shape-guide"><summary>What an object’s shape does to its sound</summary><dl id="shape-guide"></dl></details>
        <div id="color-sounds" data-knob="colors"></div>
        <div id="colors-off" class="line"></div>
        </div>
        <div id="mixer" data-knob="levels"><p class="now muted"></p><div id="strips"></div></div>
      </details>
    </section>`);
  const byPath = (p) => document.querySelector(`[data-path="${p}"]`).closest('label');
  const take = (label, title) => { label.firstChild.textContent = title; label.querySelector('small')?.remove(); return label; };
  desk.querySelector('#tempo-knob').append(take(byPath('tempo.bpm'), 'Tempo '), document.getElementById('tap'));
  desk.querySelector('#tap').textContent = 'Tap';
  desk.querySelector('#tempo-knob').append(el('<button id="keep-tempo" class="btn" type="button" title="Scenes leave the tempo alone">Keep</button>'));
  // Movement can set the tempo. Its range opens right under the switch.
  const byMovement = document.querySelector('[data-when-dynamic]');
  byPath('tempo.dynamic').lastChild.textContent = ' Follow movement';
  take(byPath('tempo.sensitivity'), 'Sensitivity ').title = 'Higher reaches the fastest tempo with less movement';
  byMovement.prepend(el('<p id="tempo-why" class="muted"></p>'));
  desk.querySelector('#tempo-knob').after(byMovement);
  byMovement.id = 'tempo-range';
  desk.querySelector('#tempo-knob').append(byPath('tempo.dynamic'));
  document.querySelector('[data-section="tempo"]').classList.add('desktop'); // nothing left in it here
  for (const [path, name] of [['harmony.root', 'Key note'], ['harmony.scale', 'Scale']]) {
    const label = take(byPath(path), '');
    label.querySelector('select').setAttribute('aria-label', name);
    desk.querySelector('#key-knob .two').append(label);
  }
  const row = desk.querySelector('#beat-row');
  for (const path of ['beat.style', 'compose.beats_per_bar', 'beat.busy', 'beat.swing', 'beat.level']) {
    const label = byPath(path);
    label.classList.add('knob');
    row.append(label);
  }
  take(row.querySelector('[data-path="beat.level"]').closest('label'), 'Level ');
  row.querySelector('[data-path="beat.level"]').max = 2;
  row.firstChild.after(el('<label class="knob">Kit<select id="beat-kit"></select></label>'));
  row.querySelector('[data-path="compose.beats_per_bar"]').closest('label').dataset.knob = 'meter';
  row.append(el('<label class="knob" title="How often the beat breaks for a moment. It always lands back in time.">Glitch <output></output><input type="range" min="0" max="1" step="0.05" data-path="beat.glitch" data-pct></label>'),
    el(`<label class="knob">Glitch kind<select data-path="beat.glitch_kind">${Object.entries(GLITCHES).map(([k, name]) => `<option value="${k}">${name}</option>`).join('')}</select></label>`));
  row.append(document.getElementById('beat-own'));
  document.getElementById('beat-card').remove();
  // The desk has these under clearer names.
  byPath('compose.enabled').classList.add('desktop');
  document.getElementById('compose-preset').closest('label').classList.add('desktop');
  for (const path of ['arrangement', 'play.mode', 'play.note_mode', 'play.timing', 'play.grid_div', 'play.repeat_ms', 'play.repeat_beats', 'compose.bars_per_chord']) byPath(path).classList.add('desktop');
  const more = el('<details class="card" id="more-settings" data-section="more-settings"><summary><h2>More settings</h2><span class="now">note details, chord writing, detection, MIDI</span></summary><div class="cards"></div></details>');
  more.querySelector('.cards').append(...[...main.children].filter((c) => c.id !== 'wires'));
  main.prepend(desk);
  stage.append(desk.querySelector('#colors-card')); // under the picture they're in
  main.append(more);
  document.getElementById('frame').append(document.getElementById('quiet')); // over the picture, so nothing moves
  if (innerWidth >= 1000) document.querySelector('.header-actions').before(document.getElementById('private'));
  else document.getElementById('screen').append(document.getElementById('stage-bar')); // Play stays in reach while you scroll
  document.getElementById('beat-here').append(document.querySelector('.beat'));
  if (innerWidth < 1000) document.getElementById('line').after(document.getElementById('beat-here')); // it fits there
  if (innerWidth < 700 || innerHeight < 500) document.getElementById('wires').open = false; // the picture first; remembered once opened
  document.querySelector('[data-section="live"] .live').before(document.getElementById('stats'));
  document.getElementById('panic').hidden = true; // Pause does it
  // What this is, in about.html, opens under its button.
  const about = document.getElementById('about');
  const aboutOpen = el('<button id="about-open" class="btn" type="button" popovertarget="about">About</button>');
  document.querySelector('.header-actions').append(aboutOpen);
  about.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    const r = aboutOpen.getBoundingClientRect();
    const wide = Math.min(380, innerWidth - 16);
    about.style.top = `${r.bottom + 6}px`;
    about.style.left = `${Math.max(8, Math.min(r.left, innerWidth - wide - 8))}px`;
    about.style.maxHeight = `${innerHeight - r.bottom - 16}px`;
  });
  const record = el('<button id="film" class="btn" type="button" aria-pressed="false"><i></i><span>Record</span></button>');
  if (innerWidth >= 1000) document.querySelector('.header-actions').append(record);
  else document.querySelector('#stage-bar .tabs').after(record); // in reach, like Play
  if (innerWidth < 1000) document.getElementById('colors-card').before(document.getElementById('scene-card')); // read in the order they're seen
  document.querySelector('.header-actions').append(el('<button id="share" class="btn" type="button">Share</button>'), el('<button id="theme" class="btn" type="button"></button>'),
    el('<a id="github" class="btn" href="https://github.com/zgastley/synesthesia" title="The code and the manual, on GitHub" aria-label="GitHub"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg><span>GitHub</span></a>'));
}

const $ = (id) => document.getElementById(id);
const video = $('video');
const overlay = $('overlay');

// ---- camera ----

const onBoard = () => photo === board.canvas;
// Some phones play the camera without ever showing it, though its pictures can
// be read. So on a touch screen it's painted on a canvas over the video.
const feed = matchMedia('(pointer: coarse)').matches && $('feed');
function showCamera() {
  const { videoWidth: vw, videoHeight: vh } = video;
  if (!feed || !vw) return;
  const w = Math.min(vw, Math.round(feed.parentElement.clientWidth * (devicePixelRatio || 1)));
  const h = Math.round(vh * w / vw);
  if (feed.width !== w || feed.height !== h) { feed.width = w; feed.height = h; }
  const g = feed.getContext('2d');
  g.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? w : 0, 0);
  g.drawImage(video, 0, 0, w, h);
  feed.hidden = false;
}
const small = document.createElement('canvas');
const smallCtx = small.getContext('2d', { willReadFrequently: true });
let synth = null;
let mirrored = true;
let running = false; // pictures are being sent
let busy = false; // the worker has one
let cameraId = '';
let photo = null; // playing this picture instead of the camera
const board = new Board();
let photoColors = []; // what's in it, most first
let photoObjects = []; // and where
let paused = true;
let solo = []; // the only colors to hear, if any
let shapes = new Map(); // object → its outline, as last sent
let status = null; // the instrument's latest report
let answeredAt = 0; // when it last answered a picture
const byName = (objects) => {
  const size = new Map();
  for (const o of objects) size.set(o.color, (size.get(o.color) || 0) + o.box[2] * o.box[3]);
  return [...size].sort((a, b) => b[1] - a[1]).map(([name]) => name);
};

// openCamera says whether it's on: something else may have been opened while the
// camera was starting, or the player asked.
let cameraTurn = 0;
// One camera does for every layer that plays it, so it stays on while any of
// them does. onCamera is whether the one in front is.
const onCamera = () => !photo && !!video.srcObject;
const cameraBehind = () => layers.some((l) => l !== front && l.from === 'camera');
function stopCamera() {
  video.srcObject?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  video.srcObject = null;
}
// What's playing goes on until the camera has a picture. opening is the turn of
// one that's on its way.
let opening = 0;
const isOpening = () => opening > 0 && opening === cameraTurn;
const inTime = (promise, ms, why) => { let t; return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(t)); };
async function useCamera(stream) {
  const track = stream.getVideoTracks()[0];
  track.onended = () => {
    const mine = onCamera();
    stopCamera();
    const why = 'The camera stopped. Check it, then try again.';
    if (mine) { silence(); showPhoto(board.canvas); } // the music goes on, with the drawing
    $('problem').textContent = why;
    showTools();
    window.layers?.draw();
  };
  // A camera facing the player should act like a mirror; one facing away shouldn't.
  mirrored = track.getSettings().facingMode !== 'environment';
  $('frame').classList.toggle('mirrored', mirrored);
  video.srcObject = stream;
  await inTime(video.play(), 8000, 'it sent no picture');
}
async function openCamera(turn) {
  if (video.srcObject) { // another layer has it on
    if (video.paused) await inTime(video.play(), 8000, 'it sent no picture');
    return turn === cameraTurn;
  }
  const size = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } };
  const stream = await navigator.mediaDevices.getUserMedia({
    video: cameraId ? { ...size, deviceId: { exact: cameraId } } : { ...size, facingMode: 'user' },
  });
  if (turn !== cameraTurn) { // another layer was opened meanwhile, or the player changed their mind
    if (video.srcObject || !cameraBehind()) stream.getTracks().forEach((t) => t.stop());
    else { await useCamera(stream).catch(() => {}); if (paused) video.pause(); playBehind(); window.layers?.draw(); }
    return false;
  }
  await useCamera(stream);
  return turn === cameraTurn;
}
async function listCameras() {
  const current = video.srcObject?.getVideoTracks()[0]?.getSettings().deviceId;
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  if (!onCamera()) return;
  $('which-camera').replaceChildren(...cams.map((c, i) => new Option(c.label || `Camera ${i + 1}`, c.deviceId)));
  $('which-camera').value = current;
  $('which-camera').hidden = cams.length < 2;
}

// playBehind sends the camera to the layers that play it behind the one in
// front, in less detail so everything else stays in time.
let playingBehind = false;
let behindTook = 0; // ms, lately, to look at one
const behindCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function playBehind() {
  if (playingBehind) return;
  playingBehind = true;
  const next = () => {
    if (!video.srcObject || !cameraBehind()) { playingBehind = false; return; }
    later(next, Math.max(33, behindTook * 3)); // a slow or busy computer gets fewer
    const { videoWidth: vw, videoHeight: vh } = video;
    if (paused || !vw) return;
    // One at a time, whoever has waited longest, so more of them don't cost more.
    const [l] = layers.filter((x) => x !== front && x.from === 'camera').sort((x, y) => (x.sent || 0) - (y.sent || 0));
    if (!l.asked || performance.now() - l.asked > 3000) {
      const w = Math.min(vw, l.settings.detection.process_width || vw, 640);
      const h = Math.round(vh * w / vw);
      const c = behindCtx.canvas;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      behindCtx.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? w : 0, 0);
      behindCtx.drawImage(video, 0, 0, w, h);
      const pixels = behindCtx.getImageData(0, 0, w, h).data.buffer;
      l.sent = l.asked = performance.now();
      worker.postMessage({ type: 'behind', layer: l.id, pixels, w, h }, [pixels]);
    }
  };
  next();
}

// closeCamera takes the camera away from the layer in front. It goes off unless
// another layer plays it, or keep says so.
function closeCamera(keep) {
  cameraTurn++;
  running = false;
  $('asleep').hidden = true;
  photo = null;
  photoColors = photoObjects = [];
  $('photo').hidden = $('scrub').hidden = $('feed').hidden = true;
  $('frame').classList.remove('deck');
  synth?.turn(0, null);
  if (!keep && !cameraBehind()) stopCamera();
  overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
  lastSeen.clear();
  $('seen').replaceChildren();
  seenShown = null;
}

function wakeSynth() {
  if (!synth) { // browsers only allow sound after a click
    const ctx = new AudioContext({ latencyHint: 0.02 }); // seconds: enough slack for a busy moment, too little to notice
    master = { crowd: new Crowd(), in: ctx.createGain(), out: ctx.createGain() };
    master.in.connect(master.out).connect(ctx.destination);
    master.meter = ctx.createAnalyser();
    master.out.connect(master.meter);
    wakeAll(ctx);
    // The system can pause audio, e.g. when headphones are unplugged.
    synth.ctx.onstatechange = wake;
    // An iPhone's silent switch would mute it otherwise.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* it keeps its own way */ }
  }
  wake();
}
// wakeAll gives every layer its sounds.
function wakeAll(ctx) {
  synth = makeSynth(front, settings, sound, ctx);
  setSolo(solo);
  mix();
  synth.muted = sound.muted;
  for (const l of everyone()) if (l !== front) wakeLayer(l);
  mixLayers();
}

let master = null; // where every layer's sound comes together
function makeSynth(layer, set, snd, ctx) {
  layer.fader = ctx.createGain();
  layer.fader.connect(master.in);
  const s = new Synth(ctx, layer.fader, master.crowd);
  s.out.gain.value = loudness();
  if (set) s.setRoom(snd.room, set.tempo.bpm, snd.wear);
  s.setEffects(snd.echo, snd.space);
  s.shapely = snd.shape;
  s.loadGlitch().catch((err) => console.warn('no glitches:', err));
  s.loadScratch().catch((err) => console.warn('no scratching:', err));
  return s;
}

// wake keeps the sound on. Browsers hold it back until the page has been
// clicked (a dropped photo isn't a click), so say so rather than play in silence.
function wake() {
  if (!synth) return;
  const on = running || !paused;
  if (on && synth.ctx.state !== 'running') synth.ctx.resume().catch(() => {});
  $('asleep').hidden = !on || synth.ctx.state === 'running';
}
for (const type of ['pointerup', 'keydown']) document.addEventListener(type, wake);

// ---- layers ----
// Several pictures playing together, each with its own sounds and wires. The
// one in front is what the rest of this file is about; the others wait in this
// list with everything of theirs, and the worker plays them.

const OWN = ['room', 'echo', 'space', 'wear', 'shape', 'scan', 'cameraScan', 'lastLine', 'kit', 'boxes', 'levels', 'lock', 'colors']; // of sound, a layer's own
const MOST_LAYERS = 8;
let front = { id: 1, name: 'Layer 1', level: 1, muted: false, solo: false };
let layers = [front];
let song = null; // with more than one: what plays the beat, and has Master's wires
const everyone = () => (song ? [...layers, song] : layers);
// shown is the settings the page's controls are for.
// outOfSight: the front layer isn't on the page, only Master or closed rows, so
// keys leave it alone.
const outOfSight = () => song?.open || document.body.classList.contains('folded');
const shown = () => (song?.open ? { ...settings, wires: song.wires, colors: song.colors } : settings);
// Whatever changes which layer is open, or a whole layer, goes one at a time.
let switching = Promise.resolve();
// settled is after whatever is being typed or wired has been played, so it's
// kept with the layer it's for. (Not inside a queue: playing it may need one.)
const settled = async () => { await window.sheet?.flush(); await window.wires?.flush(); };
function queue(fn) {
  const run = switching.then(() => fn());
  switching = run.catch(() => {});
  return run;
}

function wakeLayer(l) {
  l.synth = makeSynth(l, l.settings, l.sound, synth.ctx);
  l.synth.tempo = deck.bpm;
  setLevelsOf(l.synth, l.settings, l.sound);
}
const hushed = (l) => l.muted || (!l.solo && layers.some((x) => x.solo));
function mixLayers() {
  if (!synth) return;
  if (layers.length > 1 && !master.limiter) { // together they can be too much
    master.limiter = new DynamicsCompressorNode(synth.ctx, { threshold: -6, ratio: 8, attack: 0.005, release: 0.2, knee: 6 });
    master.in.disconnect();
    // It makes up for what it takes away, so take that back.
    master.in.connect(master.limiter).connect(new GainNode(synth.ctx, { gain: 0.7 })).connect(master.out);
  }
  // Stopped, those behind don't hiss either.
  const resting = (l) => paused && layers.length > 1 && l !== front;
  for (const l of everyone()) l.fader?.gain.setTargetAtTime(hushed(l) || resting(l) ? 0 : l.level ** 2, synth.ctx.currentTime, resting(l) ? 0.15 : 0.02);
  if (midi) for (const [key, h] of held) if (hushed(h.layer)) letGo(key);
}
const playLayers = () => { mixLayers(); worker.postMessage({ type: 'play', on: !paused, beat: deck.on ? deck.head * deck.beats : 0, beats: deck.on ? deck.beats : 0 }); };
// shareSong gives the others what the whole song has in common, as the worker has.
function shareSong() {
  songColors();
  for (const l of everyone()) {
    if (l === front || !l.settings) continue;
    const { tempo, harmony, compose, beat } = structuredClone(settings);
    const was = l.settings.tempo.bpm;
    Object.assign(l.settings, { tempo, harmony, compose, beat });
    if (was !== tempo.bpm) l.synth?.setRoom(l.sound.room, tempo.bpm, l.sound.wear);
    setLevelsOf(l.synth, l.settings, l.sound);
  }
  window.layers?.draw();
}
// headOf is where the line of a layer behind is, 0..1 across.
function headOf(l) {
  if (!paused && l.beats && deck.clock) l.head = wrap((deck.clock.beat + (performance.now() - deck.clock.at) / 60000 * deck.clock.bpm) / l.beats);
  return l.head;
}
// inFront is what the front layer is made of now. setAside puts it in its place in
// the list.
const inFront = () => ({
    settings, solo1: solo, shapes, head: deck.head, beats: deck.on ? deck.beats : 0,
    sound: structuredClone(Object.fromEntries(OWN.map((k) => [k, sound[k]]))),
    drawing: board.shapes, past: board.past, pasts: board.pasts, song: board.song,
    from: isOpening() ? 'camera' : onBoard() ? 'canvas' : photo ? 'photo' : 'camera', photo: onBoard() ? null : photo, photoColors, photoObjects, now: [], scenes: window.scenes.swap(),
});
function setAside() { Object.assign(front, { synth }, inFront()); }
// What a layer's color is called in Master's wires: layer_1_red.
const named = (l, color) => `${l.name}_${color}`;
const token = (s) => s.toLowerCase().replace(/[ -]/g, '_'); // as in wires.js
// splitWires takes out the wires that change the whole song, with the notes
// right above them.
function splitWires(text) {
  const [own, whole] = [[], []];
  let notes = [];
  for (const line of (text || '').split('\n')) {
    if (/^\s*#/.test(line)) { notes.push(line); continue; }
    const to = /->\s*(tempo\b|chord\s*\.|beat\s*\.)/i.test(line.split('#')[0]) ? whole : own;
    to.push(...notes, line);
    notes = [];
  }
  own.push(...notes);
  return [own, whole].map((l) => l.join('\n').trim());
}
// words changes the names in a text's wires, leaving the notes alone. fn gets
// each name and whether it's after the arrow.
const words = (text, fn) => text.split('\n').map((line) => {
  const at = line.indexOf('#');
  const wire = at < 0 ? line : line.slice(0, at);
  const arrow = wire.indexOf('->');
  return wire.replace(/(?<![.\p{L}\p{N}_])[\p{L}\p{N}_]+(?=\s*[.,)])/gu, (w, i) => (/^\d+$/.test(w) ? w : fn(w.toLowerCase(), arrow >= 0 && i > arrow) ?? w)) + (at < 0 ? '' : line.slice(at));
}).join('\n');
// without is Master's wires less those about a layer, with the notes right above
// them, or a layer's less those about a color.
function without(l, text) {
  const its = token(l.name);
  const [left, notes] = [[], []];
  for (const line of text.split('\n')) {
    if (/^\s*#/.test(line)) { notes.push(line); continue; }
    let yes = false;
    words(line, (w) => { if (w === its || w.startsWith(`${its}_`)) yes = true; return null; });
    if (!yes) left.push(...notes, line);
    notes.length = 0;
  }
  return [...left, ...notes].join('\n');
}
// toSong is a layer's wires as Master would write them, and fromSong the other way.
const toSong = (l, text) => words(text, (w) => (['any', 'all'].includes(w) ? token(l.name) : settings.colors.some((c) => token(c.name) === w) ? token(named(l, w)) : null));
function fromSong(l, text) {
  const mine = token(l.name);
  return words(text, (w, after) => (w === mine ? (after ? 'all' : 'any') : w.startsWith(`${mine}_`) ? w.slice(mine.length + 1) : null));
}

// songColors tells Master what there is to wire: each layer as a whole, and
// each color in its picture.
let toldColors = '';
async function songColors() {
  if (!song || !settings) return;
  const used = new Set();
  words(song.wires, (w) => { used.add(w); return null; });
  let all = layers.flatMap((l) => {
    const on = l === front;
    const set = on ? settings : l.settings;
    const from = on ? (onBoard() ? 'canvas' : photo ? 'photo' : 'camera') : l.from;
    const seen = from === 'canvas' ? (on ? board.shapes : l.drawing).map((s) => s.color) : from === 'photo' ? (on ? photoColors : l.photoColors) : set.colors.filter((c) => !isPlain(c)).map((c) => c.name);
    return [{ ...set.colors[0], name: l.name, port: `${l.id}/`, rgb: [150, 158, 175], enabled: true },
      ...set.colors.map((c) => ({ ...c, name: named(l, c.name), port: `${l.id}/${c.name}`, enabled: c.enabled && seen.includes(c.name) })).filter((c) => c.enabled || used.has(token(c.name)))];
  });
  if (all.length > 160) { // as many as it takes: whole layers and what's wired come first
    const first = (c) => c.port.endsWith('/') || used.has(token(c.name));
    const keep = new Set([...all.filter(first), ...all.filter((c) => !first(c))].slice(0, 160));
    all = all.filter((c) => keep.has(c));
  }
  const told = JSON.stringify(all);
  if (told === toldColors) return;
  toldColors = told;
  song.colors = all;
  await askSong('PATCH', '/api/settings', { colors: all }).catch(() => {});
  if (song?.open) window.panel.use(shown());
}
// openSong shows Master's settings and wires in place of the front layer's.
async function openSong(on) {
  if (!song || !!song.open === on) return;
  await window.panel.flush();
  const code = window.sheet.swap(on ? song.code : front.code);
  (on ? front : song).code = code;
  song.open = on;
  if (on) { song.ar = $('screen').style.getPropertyValue('--ar'); showTogether(); } else $('screen').style.setProperty('--ar', song.ar || 16 / 9);
  document.body.classList.toggle('master-open', on);
  window.wires.forget();
  window.panel.use(shown());
  window.wires.refresh();
  window.sheet.refresh();
  window.scenes.draw();
  window.layers?.draw();
}

async function toFront(next) {
  if (next === front) return;
  document.activeElement?.blur();
  await window.panel.flush();
  await openSong(false);
  deck.letGo();
  synth?.turn(0, null);
  setAside();
  const camera = front.from === 'camera';
  if (camera) closeCamera(true);
  const [line, front0] = [front.beats, front];
  front = next;
  mixLayers();
  worker.postMessage({ type: 'front', id: next.id, beats: line });
  front0.code = window.sheet.swap(next.code);
  showLayer(next);
}
// showLayer puts a layer that's now in front on the page.
function showLayer(next) {
  Object.assign(sound, structuredClone(next.sound));
  ({ synth, settings, shapes, solo1: solo } = next);
  Object.assign(board, { shapes: next.drawing, past: next.past, pasts: next.pasts, song: next.song, picked: -1, drag: null });
  board.paint();
  board.keep();
  window.scenes.swap(next.scenes);
  busy = false;
  drawn = [];
  lastSeen.clear();
  Object.assign(deck, { hand: null, frozen: false, stopping: 0, peeked: null, last: performance.now() });
  if (!paused && deck.on && deck.clock) deck.head = wrap((deck.clock.beat + (deck.last - deck.clock.at) / 60000 * deck.clock.bpm) / deck.beats);
  else deck.head = next.head;
  deck.from = deck.head;
  deck.v = paused || !deck.on ? 0 : deck.bpm / 60 / deck.beats;
  photo = next.photo || board.canvas;
  present(photo);
  boardMoved = false;
  if (next.isNew) sendPhoto(false);
  photoDetail = settings.detection.process_width;
  next.isNew = false;
  worker.postMessage({ type: 'peek', at: -1 });
  deck.show();
  run();
  keepSettings();
  saveSound();
  renderSounds();
  showTools();
  window.wires?.forget();
  window.panel.use(shown());
  window.wires?.refresh();
  window.scenes.draw();
  window.layers?.draw();
  $('problem').textContent = '';
  if (next.from === 'camera') start(true);
  playBehind();
  keepStack();
}

// ---- the whole stack ----
// Every layer at once, as plain data: to keep between visits, save as a scene,
// share, write as code, and put back.

const STACK_KEY = 'synesthesia-stack';
const LAYER_KEEPS = ['id', 'name', 'level', 'muted', 'solo', 'from', 'settings', 'sound', 'song', 'photoKey', 'photoColors', 'code'];
const codeText = (c) => (typeof c === 'string' ? c : c?.code || '');

// snapshot is the stack with what can't be written down too: photos, and undo steps.
function snapshot() {
  const text = window.sheet.text();
  for (const l of layers) keepPhoto(l === front ? (onBoard() ? null : photo) : l.photo);
  const list = layers.map((l) => {
    const x = l === front ? { ...l, ...inFront(), code: song?.open ? l.code : text } : l;
    return { ...x, synth: null, fader: null, settings: structuredClone(x.settings), code: codeText(x.code), photoKey: photoKeys.get(x.photo) };
  });
  return { front: front.id, layers: list, song: song && { wires: song.wires, boxes: song.boxes, code: codeText(song.open ? text : song.code) } };
}
// plainly is a snapshot as it can be written down.
const plainly = (stack) => ({
  front: stack.front, song: stack.song,
  layers: stack.layers.map((l) => ({
    ...Object.fromEntries(LAYER_KEEPS.map((k) => [k, l[k]])), drawing: Board.clean(l.drawing),
    scenes: (({ active, mode, activeKey, activeDrawing, stock, stockBeat, last }) => ({ active, mode, activeKey, activeDrawing, stock, stockBeat, last }))(l.scenes),
  })),
});

// Photos are too big for where the rest is kept, so they have a place of their own.
const photoKeys = new WeakMap(); // picture → its name there
const shelf = (mode, fn) => new Promise((resolve) => {
  try {
    const ask = indexedDB.open('synesthesia', 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore('photos');
    ask.onerror = () => resolve(null);
    ask.onsuccess = () => {
      const db = ask.result;
      const t = db.transaction('photos', mode);
      const got = fn(t.objectStore('photos'));
      t.oncomplete = () => { db.close(); resolve(got?.result ?? null); };
      t.onabort = t.onerror = () => { db.close(); resolve(null); };
    };
  } catch { resolve(null); }
});
function keepPhoto(picture) {
  if (!picture || photoKeys.has(picture)) return;
  const key = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  photoKeys.set(picture, key);
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; // behind see-through PNGs
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(picture, 0, 0, c.width, c.height);
  c.toBlob((blob) => { if (blob) shelf('readwrite', (s) => s.put(blob, key)); }, 'image/jpeg', 0.9);
}

// keepStack keeps it for the next visit, once things have settled. One layer
// without a photo is kept as it always was.
let restored = false; // not before the last visit's is back
let keeping = 0;
function keepStack() {
  if (!restored) return;
  clearTimeout(keeping);
  keeping = setTimeout(keepNow, 400);
}
function keepNow() {
  clearTimeout(keeping);
  keeping = 0;
  if (!restored || !settings || crashed) return;
  if (layers.length > 1 || (photo && !onBoard())) store.set(STACK_KEY, JSON.stringify(plainly(snapshot())));
  else try { localStorage.removeItem(STACK_KEY); } catch { /* nothing kept */ }
}
window.addEventListener('pagehide', () => { if (keeping) keepNow(); });

// whyNot says why a layer can't have a name, if it can't.
function whyNot(name, others) {
  const t = token(name);
  if (!/^[\p{L}\p{N} _]{1,20}$/u.test(name) || !/^[\p{L}\p{N}_]+$/u.test(t) || // some capitals have a small letter in two parts
    !/\p{L}/u.test(name)) return 'Names are up to 20 letters and numbers, with at least one letter.';
  if (RESERVED.includes(t) || settings.colors.some((c) => token(c.name) === t)) return `“${name}” means something else in wires.`;
  if (others.some((x) => token(x) === t || token(x).startsWith(`${t}_`) || t.startsWith(`${token(x)}_`))) return 'That’s too close to another layer’s name.';
  return '';
}

// freeName is a name for a new layer that goes with the others'. Next to one
// called "Layer" no "Layer 2" will do, but "Layer2" does. Every name taken
// rules out one number at most, so there's always one left.
function freeName(from, others) {
  const last = from + others.length + settings.colors.length;
  for (const gap of [' ', '']) {
    for (let n = from; n <= last; n++) if (!whyNot(`Layer${gap}${n}`, others)) return `Layer${gap}${n}`;
  }
  return `Layer${last + 1}`;
}

// cleanStack checks a stack from outside: a link, a file, or an old visit.
function cleanStack(stack) {
  const list = Array.isArray(stack?.layers) ? stack.layers.filter((l) => l?.settings && typeof l.settings === 'object').slice(0, MOST_LAYERS) : [];
  if (!list.length) return null;
  const ids = new Set();
  const names = [];
  const alone = list.length < 2;
  const out = list.map((l, i) => {
    const id = Number.isInteger(l.id) && l.id > 0 && l.id < 10000 && !ids.has(l.id) ? l.id : Math.max(i, ...ids) + 1;
    ids.add(id);
    let name = String(l.name || '').trim();
    if (whyNot(name, names)) name = freeName(id, names);
    names.push(name);
    const from = ['canvas', 'camera', 'photo'].includes(l.from) ? l.from : 'canvas';
    return {
      ...l, id, name, from, settings: alone ? l.settings : { ...l.settings, wires: splitWires(String(l.settings.wires || ''))[0] }, level: Number.isFinite(l.level) ? Math.max(0, Math.min(1, l.level)) : 1, muted: l.muted === true, solo: l.solo === true,
      sound: cleanSound(l.sound), drawing: Board.clean(l.drawing) || structuredClone(Board.START), song: typeof l.song === 'string' ? l.song : '',
      photoColors: Array.isArray(l.photoColors) ? l.photoColors.filter((n) => typeof n === 'string').slice(0, 100) : [], code: codeText(l.code).slice(0, 60000),
      scenes: { active: '', mode: '', activeKey: '', activeDrawing: '', stock: null, stockBeat: null, last: 'Moonrise', ...l.scenes, befores: l.scenes?.befores || [], kept: null, did: null, lost: null },
    };
  });
  const s = stack.song || {};
  return { front: ids.has(stack.front) ? stack.front : out[0].id, layers: out, song: { wires: typeof s.wires === 'string' ? s.wires : '', boxes: cleanBoxes(s.boxes), code: codeText(s.code).slice(0, 60000) } };
}

// putStack puts a stack in place of every layer there is. quietly leaves the
// camera off: nobody has asked for it.
async function putStack(from, quietly) {
  const stack = cleanStack(from);
  if (!stack) throw new Error('no layers');
  for (const l of stack.layers) {
    if (l.from !== 'photo') { l.photo = null; continue; }
    if (!l.photo && l.photoKey) {
      const blob = await shelf('readonly', (s) => s.get(String(l.photoKey)));
      l.photo = blob && await createImageBitmap(blob).catch(() => null);
      if (l.photo) photoKeys.set(l.photo, String(l.photoKey));
    }
    if (!l.photo) l.from = 'canvas';
  }
  let next = stack.layers.find((l) => l.id === stack.front);
  if (quietly && next.from === 'camera') {
    next = stack.layers.find((l) => l.from !== 'camera') || next;
    if (next.from === 'camera') next.from = 'canvas';
  }
  document.activeElement?.blur();
  await window.panel.flush();
  await openSong(false);
  const line = (l) => { const beats = l.from === 'camera' ? l.sound.cameraScan : l.sound.scan; return beats / 4 * (l.settings.compose?.beats_per_bar || 4); };
  const came = await ask('REBUILD', '', { front: next.id, layers: stack.layers.map((l) => ({ id: l.id, beats: line(l), settings: l.settings })) }, 'rebuild');
  deck.letGo();
  synth?.turn(0, null);
  const ctx = synth?.ctx;
  closeCamera();
  stopCamera();
  for (const l of [{ synth, fader: front.fader }, ...everyone().filter((x) => x !== front)]) { l.synth?.close(); l.fader?.disconnect(); }
  synth = null;
  removed = null;
  clearTimeout(forgetting);
  solo = [];
  layers = stack.layers.map((l) => ({
    past: [], pasts: new Map(), ...l, settings: came[l.id], shapes: new Map(), now: [], photoObjects: [], solo1: [], asked: 0, head: 0, beats: line(l), synth: null, fader: null, isNew: l.id === next.id,
  }));
  front = layers.find((l) => l.id === next.id);
  song = layers.length > 1 ? { id: 0, level: 1, open: false, wires: '', colors: [], boxes: stack.song.boxes, code: '', live: {}, settings: structuredClone(front.settings), sound: structuredClone(front.sound), shapes: new Map() } : null;
  toldColors = '';
  for (const l of layers) if (l !== front && l.from !== 'camera') sendBehind(l);
  Object.assign(sound, structuredClone(front.sound));
  ({ settings } = front);
  if (ctx) wakeAll(ctx);
  front.synth = synth;
  window.sheet.swap(front.code);
  showLayer(front);
  worker.postMessage({ type: 'peek', at: -1 });
  if (song) {
    await songColors();
    song.wires = (await askSong('PATCH', '/api/settings', { wires: stack.song.wires })).wires;
    song.code = stack.song.code;
    await songColors();
    if (!paused) playLayers();
  }
  keepSettings();
  window.scenes.draw();
  window.layers?.draw();
}
// sendBehind gives the worker what a layer behind plays.
function sendBehind(l) {
  let picture = l.photo;
  if (l.from !== 'photo') {
    picture = Object.assign(document.createElement('canvas'), { width: Board.WIDTH, height: Board.HEIGHT });
    board.paint(picture.getContext('2d'), l.drawing);
  }
  const { pixels, w, h } = pixelsOf(picture, l.settings.detection.process_width);
  worker.postMessage({ type: 'picture', layer: l.id, pixels, w, h, drawing: l.from !== 'photo' }, [pixels]);
}
// pixelsOf is a picture at the size it's looked at ("Detail" in the panel).
function pixelsOf(picture, detail, width = picture.width, height = picture.height) {
  const scale = Math.min(1, (detail || 1280) / Math.max(width, height));
  small.width = Math.max(1, Math.round(width * scale));
  small.height = Math.max(1, Math.round(height * scale));
  smallCtx.setTransform(1, 0, 0, 1, 0, 0);
  smallCtx.fillStyle = '#fff'; // behind see-through PNGs
  smallCtx.fillRect(0, 0, small.width, small.height);
  smallCtx.drawImage(picture, 0, 0, small.width, small.height);
  return { pixels: smallCtx.getImageData(0, 0, small.width, small.height).data.buffer, w: small.width, h: small.height };
}
// restoreStack brings back the last visit's layers.
async function restoreStack() {
  let saved = null;
  try { saved = JSON.parse(store.get(STACK_KEY)); } catch { /* unreadable: one layer it is */ }
  try { if (saved) await queue(() => putStack(saved, true)); } catch (err) { console.warn('the layers couldn’t be brought back:', err); }
  restored = true;
  // Photos no layer has any more.
  const used = new Set([...(saved?.layers || []), ...window.scenes.photos()].map((l) => l?.photoKey).filter(Boolean));
  shelf('readwrite', (s) => { const all = s.getAllKeys(); all.onsuccess = () => { for (const k of all.result) if (!used.has(k)) s.delete(k); }; });
}

// addLayer makes a layer, a copy of the open one, or puts back one that was removed.
let removed = null; // the last one, for Undo
let forgetting; // when it goes for good
async function addLayer(back, blank) {
  if (layers.length >= MOST_LAYERS) return;
  await window.panel.flush();
  wakeSynth();
  if (back?.own !== undefined && settings.wires === back.now) await window.platform.api('PATCH', '/api/settings', { wires: back.own });
  setAside();
  const id = Math.max(...layers.map((l) => l.id)) + 1;
  const l = back ? Object.assign(back.l, { synth: null, fader: null, isNew: true, shapes: new Map(), asked: 0 }) : {
    ...front, id, name: freeName(id, layers.map((x) => x.name)), level: 1, muted: false, solo: false, synth: null, fader: null, isNew: front.from === 'camera',
    ...structuredClone({ settings, sound: front.sound, drawing: board.shapes }), shapes: new Map(), past: [], pasts: new Map(), solo1: [],
    from: front.from === 'camera' ? 'canvas' : front.from, scenes: { ...front.scenes, befores: [] },
  };
  if (blank) { // blank is what it starts with: nothing on its canvas
    const { tempo, harmony, compose, beat, colors } = structuredClone(settings);
    Object.assign(l, { from: 'canvas', isNew: false, photo: null, photoKey: '', photoColors: [], photoObjects: [], drawing: [], code: '', now: [], sound: cleanSound({ ...blank.sound, kit: sound.kit }), scenes: blank.scenes, settings: { ...structuredClone(settings), ...blank.settings, tempo, harmony, compose, beat, colors, wires: '' } });
  }
  if (back) {
    const { tempo, harmony, compose, beat } = structuredClone(settings); // the song has gone on without it
    Object.assign(l.settings, { tempo, harmony, compose, beat });
    l.given = structuredClone(l.settings);
    layers.splice(back.at, 0, l);
  } else { layers.push(l); removed = null; }
  worker.postMessage({ type: 'add', id: l.id });
  if (blank) sendBehind(l);
  if (!song) { // what's for the whole song goes to Master
    const [own, whole] = splitWires(settings.wires);
    song = { id: 0, level: 1, open: false, wires: toSong(front, whole), colors: [], boxes: {}, code: '', live: {}, settings: structuredClone(settings), sound: structuredClone(front.sound), shapes: new Map() };
    toldColors = '';
    if (whole) {
      l.settings.wires = own;
      await window.platform.api('PATCH', '/api/settings', { wires: own });
      front.settings = settings;
    }
    await songColors();
    await askSong('PATCH', '/api/settings', { wires: song.wires });
    wakeLayer(song);
    if (!back) { l.settings.wires = own; l.given = { wires: own }; }
  }
  if (back) {
    Object.assign(song, { wires: back.wires, boxes: back.boxes, code: '' });
    await songColors();
    await askSong('PATCH', '/api/settings', { wires: song.wires });
  }
  if (blank) l.given = Object.fromEntries([...Object.keys(blank.settings), 'wires'].filter((k) => !['tempo', 'harmony', 'compose', 'beat'].includes(k)).map((k) => [k, l.settings[k]]));
  wakeLayer(l);
  mixLayers();
  playLayers();
  await toFront(l);
  if (l.given !== undefined) { await window.platform.api('PATCH', '/api/settings', l.given); delete l.given; window.panel.use(shown()); }
}

const RESERVED = ['any', 'all', 'playhead', 'wave', 'every', 'beat', 'chord', 'echo', 'tempo', 'distance', 'touch', 'master'];
window.platform.layers = {
  most: MOST_LAYERS,
  whyNot,
  list: () => layers,
  front: () => front,
  song: () => song,
  // setSong changes what the layers share: tempo, key, chords, beat, and Master's wires.
  setSong: ({ wires, ...parts }) => queue(async () => {
    if (!song) return;
    if (sound.keepTempo) delete parts.tempo;
    window.panel.use(await window.platform.api('PATCH', '/api/settings', parts));
    if (wires !== undefined) {
      song.wires = wires;
      if (song.code) song.code = '';
      await songColors();
      song.wires = (await askSong('PATCH', '/api/settings', { wires })).wires;
    }
    keepStack();
    if (song.open) window.panel.use(shown());
    window.layers?.draw();
  }),
  // asSong is a layer's wires for the whole song, as Master writes them.
  asSong: (l, text) => toSong(l, splitWires(text)[1]),
  openSong: (on) => settled().then(() => queue(() => openSong(on))),
  // rename changes a layer's name, in Master's wires too. It says why not if it can't.
  async rename(id, name) {
    await settled();
    const l = layers.find((x) => x.id === id);
    name = name.trim().replace(/[\s-]+/g, ' ');
    if (!name || name === l.name) return '';
    const why = whyNot(name, layers.filter((x) => x !== l).map((x) => x.name));
    if (why) return why;
    const t = token(name);
    const was = token(l.name);
    l.name = name;
    if (song) {
      song.wires = words(song.wires, (w) => (w === was ? t : w.startsWith(`${was}_`) ? t + w.slice(was.length) : null));
      if (song.code) song.code = '';
      await songColors();
      await askSong('PATCH', '/api/settings', { wires: song.wires });
      if (song.open) { window.sheet.swap(''); window.panel.use(shown()); }
    }
    window.layers?.draw();
    return '';
  },
  load: () => layerLoad,
  cameraOn: () => !!video.srcObject,
  // picture draws a layer's picture, with its line.
  picture(l, g, w, h) {
    const on = l === front;
    const cam = (on ? !photo : l.from === 'camera') && video.srcObject && video.videoWidth;
    const what = cam ? video : (on ? photo : l.photo) || null;
    g.fillStyle = Board.BACKGROUND;
    g.fillRect(0, 0, w, h);
    if (what) {
      g.save();
      if (cam && mirrored) { g.translate(w, 0); g.scale(-1, 1); }
      g.drawImage(what, 0, 0, w, h);
      g.restore();
    }
    else if (!on && l.from !== 'camera') {
      g.save();
      g.scale(w / Board.WIDTH, h / Board.HEIGHT);
      for (const s of l.drawing) { g.fillStyle = Board.PAINTS[s.color]; g.fill(board.path(s)); }
      g.restore();
    }
    if (on ? deck.on : l.beats) { g.fillStyle = '#fff'; g.fillRect((on ? deck.head : headOf(l)) * w - 1, 0, 2, h); }
  },
  select: (id) => settled().then(() => queue(() => { const l = layers.find((x) => x.id === id); return l && toFront(l); })),
  add: (blank) => settled().then(() => queue(() => addLayer(null, blank))),
  removed: () => removed?.l.name || '',
  restore: () => settled().then(() => queue(async () => { const back = removed; removed = null; if (back) await addLayer(back); })),
  drop: (id) => settled().then(() => queue(async () => {
    const i = layers.findIndex((l) => l.id === id);
    if (i < 0 || layers.length < 2) return;
    const l = layers[i];
    removed = { l, at: i, wires: song.wires, boxes: song.boxes };
    if (l === front) await toFront(layers[i ? i - 1 : 1]);
    layers = layers.filter((x) => x !== l);
    endNotes(l); // the worker ends them too, but what it says about a layer that's gone isn't heard
    const left = without(l, song.wires);
    if (left !== song.wires) {
      song.wires = left;
      song.code = '';
      if (layers.length > 1) await askSong('PATCH', '/api/settings', { wires: left });
      if (song.open) { window.sheet.swap(''); window.panel.use(shown()); }
    }
    worker.postMessage({ type: 'drop', id });
    l.synth?.close();
    l.fader?.disconnect();
    l.synth = l.fader = null; // it's kept for Undo, but not its sound
    if (layers.length === 1) { // it's all one again
      await openSong(false);
      const back = fromSong(front, song.wires);
      removed.own = settings.wires;
      song.synth?.close();
      song.fader?.disconnect();
      endNotes(song);
      song = null;
      if (back) await window.platform.api('PATCH', '/api/settings', { wires: [settings.wires, back].filter(Boolean).join('\n') });
      removed.now = settings.wires; // if they're changed after this, Undo leaves them
      window.panel.use(shown());
    } else await songColors();
    if (photo && !cameraBehind()) stopCamera();
    mixLayers();
    window.layers?.draw();
    clearTimeout(forgetting);
    forgetting = setTimeout(() => { removed = null; window.layers?.draw(); }, 30000);
  })),
  set(id, what) { Object.assign(layers.find((l) => l.id === id), what); mixLayers(); if (sound.output === 'midi' && ('muted' in what || 'solo' in what)) worker.postMessage({ type: 'again' }); window.layers?.draw(); },
  volume: (v) => { if (v !== undefined) { sound.volume = v; saveSound(); renderMute(); mix(); } return sound.volume; },
  paused: () => paused,
};

// ---- photos ----

async function openPhoto(file) {
  let picture;
  try {
    picture = await createImageBitmap(file);
  } catch {
    $('problem').textContent = "This browser can't open that picture. Try a JPEG or PNG.";
    return;
  }
  showPhoto(picture);
  setPaused(false);
}

function showPhoto(picture) {
  if (running) silence();
  closeCamera();
  photo = picture;
  deck.show();
  present(picture);
  $('problem').textContent = '';
  $('which-camera').hidden = true;
  showTools();
  cameraNote('');
  sendPhoto();
  deck.reset();
  run();
}

// present puts a picture on the screen.
function present(picture) {
  // Enough to look good on screen; detection gets a smaller copy.
  const show = $('photo');
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  show.width = Math.round(picture.width * scale);
  show.height = Math.round(picture.height * scale);
  show.getContext('2d').drawImage(picture, 0, 0, show.width, show.height);
  show.hidden = false;
  $('screen').style.setProperty('--ar', picture.width / picture.height);
}

// ---- canvas ----

let brush = 'Red';
let boardMoved = false; // it changed since it was last looked at
let looking; // for new colors, once a change has settled
board.onchange = () => {
  boardMoved = true;
  deck.peeked = null;
  window.sheet?.refresh(); // the code follows a shape as it moves
  if (onBoard()) $('photo').getContext('2d').drawImage(board.canvas, 0, 0);
  clearTimeout(looking);
  looking = setTimeout(() => { window.scenes?.draw(); songColors(); if (onBoard()) worker.postMessage({ type: 'peek', at: -1 }); }, 400);
  showTools();
};

let shownFrom = '';
function showTools() {
  const from = onBoard() ? 'canvas' : photo ? 'photo' : 'camera';
  if (from !== shownFrom) { shownFrom = from; window.scenes?.draw(); } // scenes are described for what's playing
  $('tools').hidden = !onBoard();
  for (const [id, on] of [['draw', onBoard()], ['start', onCamera() || isOpening()], ['open-photo', !!photo && !onBoard()]]) $(id).setAttribute('aria-pressed', on);
  $('frame').classList.toggle('board', onBoard());
  $('teach').hidden = !canTeach();
  if (teaching && !canTeach()) teach(false);
  window.desk?.draw();
  if (!onBoard()) return;
  if (board.current) brush = board.current.color;
  for (const b of $('with-picked').children) b.disabled = !board.current; // kept in place, so nothing below moves
  $('undo-board').disabled = !board.past.length;
  $('lock-board').setAttribute('aria-pressed', !!sound.lock);
  $('tools-hint').textContent = sound.lock ? 'Shapes are locked. Drag anywhere on the picture to scratch.' : !board.shapes.length ? 'Pick a color, then drag a shape onto the canvas.'
    : board.current ? 'Drag it to move it, or its corner to resize it. Pick a color to change it.' : 'Drag shapes up from here. Tap one to change it. Drag elsewhere to scratch.';
  for (const b of $('add-shapes').children) {
    b.disabled = board.shapes.length >= Board.MOST;
    if (b.tagName === 'BUTTON') b.title = b.disabled ? `That’s as many shapes as fit (${Board.MOST})` : 'Drag it onto the canvas, or click to add one';
  }
  for (const b of $('paints').children) {
    b.setAttribute('aria-pressed', b.title === brush);
  }
  for (const p of $('add-shapes').querySelectorAll('path')) p.setAttribute('fill', Board.PAINTS[brush]);
}

// Painting with a color that's switched off means you want to hear it.
function hearable(name) {
  if (settings?.colors.some((c) => c.name === name && !c.enabled)) toggleColor(name);
}

// carry lets a shape be dragged from its button onto the canvas. A plain click
// still adds one.
function carry(button, kind, d) {
  let from = null;
  let ghost = null;
  let carried = false;
  const drop = () => { ghost?.remove(); ghost = from = null; $('frame').classList.remove('dropping'); };
  const above = (e) => e.clientY - (e.pointerType === 'touch' ? 44 : 0); // where a finger doesn't hide it
  const over = (e) => { const r = overlay.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && above(e) >= r.top && above(e) <= r.bottom && r; };
  button.title = `Drag it onto the canvas, or click to add a ${kind}`;
  button.addEventListener('pointerdown', (e) => {
    carried = false;
    if (e.button || button.disabled) return;
    from = [e.clientX, e.clientY];
    button.setPointerCapture(e.pointerId);
  });
  button.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 6) return;
      carried = true;
      const scale = overlay.clientWidth / Board.WIDTH; // as big as it will be
      const { w, h } = Board.sized({ kind, w: Board.sizeOf(kind)[0], h: Board.sizeOf(kind)[1] });
      const unit = Board.outline(kind);
      ghost = el(`<svg class="ghost" viewBox="-1 -1 2 2" preserveAspectRatio="none" width="${2 * w * scale}" height="${2 * h * scale}"><path d="${unit}" fill="${Board.PAINTS[brush]}"/></svg>`);
      document.body.append(ghost);
    }
    ghost.style.transform = `translate(${e.clientX}px, ${above(e)}px) translate(-50%, -50%)`;
    ghost.classList.toggle('over', !!over(e));
    $('frame').classList.toggle('dropping', !!over(e));
  });
  button.addEventListener('pointerup', (e) => {
    const r = ghost && over(e);
    drop();
    if (!r) return;
    hearable(brush);
    board.add(kind, brush, (e.clientX - r.left) / r.width * Board.WIDTH, (above(e) - r.top) / r.height * Board.HEIGHT);
    redraw();
  });
  button.addEventListener('pointercancel', drop);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ghost) drop(); });
  button.addEventListener('click', (e) => { if (carried) { carried = false; e.stopImmediatePropagation(); } }, true);
}

$('add-shapes').append(...Object.entries({
  circle: 'M12 3a9 9 0 1 0 .01 0Z', square: 'M4 4H20V20H4Z', triangle: 'M12 3L21 20H3Z', star: 'M12 2L15 9H22L16.500 13.500L18.500 21L12 16.500L5.500 21L7.500 13.500L2 9H9Z', hill: 'M1 19C7 19 7 6 12 6S17 19 23 19Z',
}).map(([kind, d]) => {
  const b = el(`<button class="btn" type="button" aria-label="Add a ${kind}" title="Add a ${kind}"><svg viewBox="0 0 24 24" width="24" height="24"><path d="${d}"/></svg></button>`);
  b.onclick = () => { hearable(brush); board.add(kind, brush, (deck.head + 0.08) % 1 * Board.WIDTH); redraw(); }; // just ahead of the line, to be heard soon
  carry(b, kind, d);
  return b;
}));
$('paints').append(...Object.entries(Board.PAINTS).map(([name, css]) => {
  const b = el(`<button class="paint" type="button" title="${name}" aria-label="${name}"></button>`);
  b.style.background = css;
  b.onclick = () => { brush = name; hearable(name); if (board.current) board.change({ color: name }); showTools(); };
  return b;
}));
$('smaller').onclick = () => board.scale(0.8);
$('bigger').onclick = () => board.scale(1.25);
$('copy-shape').onclick = () => board.copy(Board.WIDTH / (deck.beats || 16));
$('remove-shape').onclick = () => board.remove();
$('wires-undo').after(el('<button id="keep-wires" class="btn" type="button" title="Scenes leave your wires alone, even ones you saved">Keep</button>'));
$('keep-wires').onclick = () => { sound.keepWires = !sound.keepWires; saveSound(); window.desk.draw(); };
$('keep-tempo').onclick = () => { sound.keepTempo = !sound.keepTempo; saveSound(); window.desk.draw(); };
$('lock-board').onclick = () => { if (!sound.lock) { board.picked = -1; redraw(); } window.platform.setLock(!sound.lock); window.scenes?.draw(); };
if (matchMedia('(pointer: coarse)').matches) $('screen').append($('take')); // stays in sight
if (innerWidth < 1000) $('stage-bar').after($('problem'), $('asleep')); // where the Camera button is
// A slider's label starts with its value, which would be read as its name.
for (const label of document.querySelectorAll('label:has(output)')) {
  const control = label.querySelector('input, select');
  if (control && !control.hasAttribute('aria-label')) control.setAttribute('aria-label', label.firstChild.textContent.trim());
}
// A finger that scrolls past a slider shouldn't change it.
let slid = null;
window.addEventListener('pointerdown', (e) => { slid = e.pointerType === 'touch' && e.target.matches?.('input[type=range]:not(#scrub)') ? [e.target, e.target.value] : null; }, true);
window.addEventListener('pointercancel', () => {
  if (!slid) return;
  const [slider, was] = slid;
  slid = null;
  if (slider.value === was) return;
  slider.value = was;
  for (const type of ['input', 'change']) slider.dispatchEvent(new Event(type, { bubbles: true }));
}, true);
$('undo-board').onclick = () => board.undo();
$('clear-board').onclick = () => board.replace([]);
$('reset-board').onclick = () => board.replace(window.scenes?.itsDrawing() || Board.START);
$('random-board').onclick = () => {
  const paints = Object.keys(Board.PAINTS);
  const on = paints.filter((name) => settings?.colors.some((c) => c.name === name && c.enabled));
  board.replace(Board.random(on.length > 1 ? on : paints.filter((name) => name !== 'White')));
  if (on.length < 2) for (const name of new Set(board.shapes.map((s) => s.color))) hearable(name);
};
$('draw').onclick = (e) => {
  if (e) { // the player, not a mode opening its drawing
    $('problem').textContent = '';
    if (isOpening()) { cameraTurn++; showTools(); }
  }
  if (onBoard()) return;
  const wasPaused = paused;
  if (onCamera()) silence();
  showPhoto(board.canvas);
  paused = wasPaused;
  showPlay();
};
document.addEventListener('keydown', (e) => {
  if (!onBoard() || outOfSight() || document.activeElement.matches('textarea, input, select') || e.altKey) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); board.undo(); return; }
  if (!board.current || e.metaKey || e.ctrlKey) return;
  const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
  if (step) board.change({ x: Math.max(0, Math.min(Board.WIDTH, board.current.x + step[0])), y: Math.max(0, Math.min(Board.HEIGHT, board.current.y + step[1])) });
  else if (e.key === 'Delete' || e.key === 'Backspace') board.remove();
  else if (e.key === 'Escape') { board.picked = -1; showTools(); redraw(); } else return;
  e.preventDefault();
});

// 1 to 9 pick a scene, for switching without looking.
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !/^[1-9]$/.test(e.key)) return;
  if (outOfSight()) return;
  if (document.activeElement.matches('textarea, input:not([type=range]), select')) return;
  document.querySelectorAll('#scenes [data-scene]')[e.key - 1]?.click();
});

// ---- play and pause ----
// One button for everything: camera, photo, and the space bar.

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4.500"/><path class="line" d="M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300L19 19M19 5l-1.700 1.700M6.700 17.300L5 19"/>',
  moon: '<path d="M20.500 14.500A9 9 0 1 1 9.500 3.500a7.200 7.200 0 0 0 11 11z"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  stop: '<path d="M5 5h14v14H5z"/>',
  freeze: '<path class="line" d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9 3.500l3 3 3-3M9 20.500l3-3 3 3M3.500 11l4-1.500-.700-4M20.500 13l-4 1.500.700 4M20.500 11l-4-1.500.700-4M3.500 13l4 1.500-.700 4"/>',
  loud: '<path d="M3 9h4l5-5v16l-5-5H3z"/><path class="line" d="M15.500 8.500a5 5 0 0 1 0 7M18.500 5.500a9 9 0 0 1 0 13"/>',
  muted: '<path d="M3 9h4l5-5v16l-5-5H3z"/><path class="line" d="M16 9l6 6M22 9l-6 6"/>',
  line: '<path class="line" d="M3 5h18v14H3z" opacity=".5"/><path class="line" d="M12 2v20"/>',
  solo: '<path class="line" d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M3 14h4v7H3zM17 14h4v7h-4z"/>',
};
function icon(name) { return el(`<svg class="icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${ICONS[name]}</svg>`); }

// rest stops the bars with the music, and goes on from the same place. beat is
// where to go on from, if not from here.
let rested = false;
function rest(beat = -1) {
  if (paused === rested && beat < 0) return;
  rested = paused;
  worker.postMessage({ type: 'rest', on: paused, beat });
}
function setPaused(to) {
  if (to === paused) return;
  paused = to;
  rest();
  if (!paused) {
    wakeSynth();
    if (deck.on && settings?.beat.style !== 'off') deck.v = deck.bpm / 60 / deck.beats; // up to speed at once, so the beat starts with it
    alignBeat();
    deck.last = performance.now();
    if (video.srcObject) video.play().catch(() => {});
  } else if (photo && deck.on) {
    deck.stopping = deck.v > 0 ? deck.v : 0; // the sound winds down with the record
  } else {
    video.pause();
    deck.v = 0;
    deck.lift();
    ask('POST', '/api/panic').catch(() => {});
  }
  if (layers.length > 1) playLayers();
  showPlay();
}
// alignBeat keeps the clock's bars with the line, so the beat starts where the
// picture does. Without a line it starts a bar now.
function alignBeat(beat = deck.on ? deck.head * deck.beats : 0) {
  if (layers.length > 1) return; // then the line keeps to the clock
  if (settings && settings.beat.style !== 'off') ask('POST', '/api/align', { beat, at: performance.timeOrigin + performance.now() }).catch(() => {});
}
function showPlay() {
  rest();
  $('play').replaceChildren(icon(paused ? 'play' : 'pause'));
  $('play').setAttribute('aria-label', paused ? 'Play' : 'Pause');
  $('play').title = `${paused ? 'Play' : 'Pause'} (space)`;
  $('play').classList.toggle('go', paused);
  $('big-play').hidden = !paused || !!synth; // only the first time: after that it would hide the picture
}
$('play').onclick = $('big-play').onclick = () => setPaused(!paused);

// Freeze holds the line where it is, and what it's on goes on sounding.
function setFrozen(to) {
  if (to && !deck.on) return;
  deck.frozen = to;
  if (to) setPaused(false); // it's for listening to a place
  deck.show();
}
$('freeze').append(icon('freeze'));
$('freeze').onclick = () => setFrozen(!deck.frozen);
$('stop').append(icon('stop'));
$('stop').onclick = () => {
  setPaused(true);
  if (layers.length > 1) worker.postMessage({ type: 'play', on: false, beat: -1, beats: 0 });
  rest(0);
  deck.reset();
  synth?.turn(0, null);
  ask('POST', '/api/panic').catch(() => {});
  if (photo) redraw();
};

// setLine sets how many beats a line takes to cross, for pictures (scan) and
// for the camera (cameraScan). With 0 there's none, and all of it plays at once.
function setLine(next) {
  let changed = false;
  for (const k of ['scan', 'cameraScan']) {
    const beats = Number(next[k] ?? NaN);
    if (![0, 8, 16, 32].includes(beats) || beats === sound[k]) continue;
    sound[k] = beats;
    if (beats) sound.lastLine = beats;
    changed = true;
  }
  if (!deck.on) deck.frozen = false;
  if (changed) saveSound();
  deck.show();
  return changed;
}
function pickLine(beats) {
  if (!setLine({ [photo ? 'scan' : 'cameraScan']: beats })) return;
  synth?.turn(0, null);
  ask('POST', '/api/panic').catch(() => {});
  redraw();
  window.desk?.draw(); // some settings work differently with a line
  window.wires?.refresh();
  window.scenes?.draw();
}
$('line').append(icon('line'), 'Line');
$('line').onclick = () => pickLine(deck.on ? 0 : sound.lastLine || 16);
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.activeElement.matches('textarea, input:not([type=range]), select')) return;
  if ((e.key === 'f' || e.key === 'F') && !outOfSight()) setFrozen(!deck.frozen);
  else if (e.key === 'm' || e.key === 'M') $('mute').click();
});
let byKeys = false; // getting about with Tab, not a mouse or finger
document.addEventListener('keydown', (e) => { if (e.key === 'Tab') byKeys = true; }, true);
document.addEventListener('pointerdown', () => { byKeys = false; }, true);
document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey) return;
  const at = document.activeElement;
  if (at.matches('textarea, input:not([type=range]), select')) return;
  if (at.matches('button, summary, [tabindex]') && byKeys) return; // the keyboard is pressing that instead
  e.preventDefault();
  if (!e.repeat) setPaused(!paused);
});

// ---- playhead ----
// It behaves like a record. Left alone it turns at the tempo's speed. Grab it
// (on the picture or the slider) and it goes where your hand goes, sounding
// like it; let go and it swings back to speed, or stops if it's paused.
// Paused, it's silent until you move it.

const deck = {
  head: 0, // 0..1 across the photo
  from: 0, // where it was when last played
  v: 0, // its speed, photos per second
  bpm: 90,
  hand: null, // where the hand has it, while held
  resting: false, // paused and stopped: nothing to play
  aligned: 0, // when the beat was last brought in step
  last: 0,

  frozen: false, // held still by the Freeze button, and playing

  get line() { return photo ? sound.scan : sound.cameraScan; },
  get on() { return this.line > 0; },
  // The menu counts in bars of 4.
  get beats() { return (this.line || 16) / 4 * (settings?.compose.beats_per_bar || 4); },

  reset() {
    Object.assign(this, { head: 0, from: 0, v: 0, hand: null, resting: false, frozen: false, peeked: null, last: performance.now() });
    this.show();
  },

  show() {
    const here = this.on && !!(photo || onCamera());
    $('scrub').hidden = !here;
    $('scrub').value = this.head;
    $('frame').classList.toggle('deck', here);
    $('scan').value = String(this.line);
    $('line').setAttribute('aria-pressed', this.on);
    $('line').title = this.on ? 'A line crosses the picture and plays what it meets. Turn it off to play the whole picture at once' : 'The whole picture plays at once. Turn it on for a line that crosses it and plays what it meets';
    $('freeze').disabled = !this.on;
    $('freeze').setAttribute('aria-pressed', this.frozen);
    $('freeze').title = !this.on ? 'Freeze holds the line still. Turn the line on first' : this.frozen ? 'Let the line move again (F)' : 'Freeze: hold the line here and keep playing (F)';
  },

  // step moves the record on and reports whether there's anything to play.
  step() {
    this.turning = true;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    let own = paused || this.frozen ? 0 : this.bpm / 60 / this.beats;
    // With other layers playing, the line keeps to the clock they share.
    if (own && this.hand === null && layers.length > 1 && this.clock) {
      const at = (this.clock.beat + (now - this.clock.at) / 60000 * this.clock.bpm) / this.beats;
      const off = at - this.head - Math.round(at - this.head);
      if (Math.abs(off) > 0.0005) own += Math.max(-1, Math.min(1, off * 4));
    }
    if (this.hand !== null) {
      // The picture is a loop, so the short way round is the way it went.
      const moved = this.hand - this.head - Math.round(this.hand - this.head);
      this.v += (moved / dt - this.v) * (1 - Math.exp(-dt / 0.03));
      this.head = wrap(this.head + moved);
    } else if (this.frozen && !paused) {
      this.v = 0; // at once, with no winding down
    } else {
      this.v += (own - this.v) * (1 - Math.exp(-dt / (paused ? 0.12 : 0.2)));
      this.head = wrap(this.head + this.v * dt);
    }
    const loose = this.hand !== null || Math.abs(this.v - own) > 0.03;
    if (loose) {
      const rate = Math.max(-4, Math.min(4, this.v / 0.35));
      // Slow moves let you hear what's under the needle; fast ones scratch.
      const x = Math.max(0, Math.min(1, (Math.abs(rate) - 0.3) / 1.1));
      synth?.turn(this.stopping ? this.v / this.stopping : rate, this.stopping ? 1 : 0.92 * x * x * (3 - 2 * x));
    } else {
      this.stopping = 0;
      synth?.turn(0, paused ? 1 : null); // a stopped record is silent
    }
    // The clock and the line keep their own time, so they'd drift apart.
    if (loose) this.aligned = 0;
    else if (!paused && !this.frozen && now - this.aligned > 1000 && Math.abs(this.v - own) < own * 0.02) { this.aligned = now; alignBeat(); }
    if (document.activeElement !== $('scrub') || this.hand === null) $('scrub').value = this.head;
    if (paused && !loose) {
      if (!this.resting) ask('POST', '/api/panic').catch(() => {});
      this.resting = true;
      this.from = this.head;
      return false;
    }
    this.resting = false;
    this.peeked = null;
    return true;
  },

  // span is what the line has passed since the last picture.
  span() {
    // Across the edge it only plays the side it landed on.
    const from = Math.abs(this.head - this.from) > 0.5 ? this.head : this.from;
    this.from = this.head;
    return { from, to: this.head, speed: this.v };
  },

  // lift ends the record once there's no line, however that came about: a
  // stopped one is silent, and one winding down would never finish.
  lift() {
    if (!this.turning) return;
    this.turning = false;
    this.stopping = 0;
    this.hand = null;
    synth?.turn(0, null);
    if (paused) ask('POST', '/api/panic').catch(() => {});
  },

  grab(at) {
    if (!photo && paused) return; // a paused camera has nothing to scratch
    wakeSynth(); 
    this.hand = at;
    this.stopping = 0;
  },
  letGo() { this.hand = null; },
};
const wrap = (x) => x - Math.floor(x);
const DOUBLE = matchMedia('(pointer: coarse)').matches ? 'Double-tap' : 'Double-click';

{
  const scrub = $('scrub');
  let sliding = false;
  let idle;
  scrub.onpointerdown = () => { sliding = true; };
  scrub.oninput = () => {
    deck.grab(Math.min(0.999, Number(scrub.value)));
    clearTimeout(idle);
    if (!sliding) idle = setTimeout(() => deck.letGo(), 150); // arrow keys
  };
  for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { if (sliding) { sliding = false; deck.letGo(); } });

  // On the picture: drag anywhere to turn the record, click to jump there.
  let start = null;
  const spot = (e) => {
    const b = overlay.getBoundingClientRect();
    const scale = Board.WIDTH / b.width;
    return [(e.clientX - b.left) * scale, (e.clientY - b.top) * scale, (e.pointerType === 'touch' ? 22 : 8) * scale];
  };
  overlay.onpointerdown = (e) => {
    if (!e.isPrimary) return; // a second finger
    if (teaching) return; // it's a tap, below
    if (onBoard() && !sound.lock) {
      const held = board.press(...spot(e));
      showTools();
      redraw();
      if (held) { overlay.setPointerCapture(e.pointerId); return; }
    }
    if (!deck.on || (!photo && paused)) return;
    overlay.setPointerCapture(e.pointerId);
    start = { x: e.clientX, head: deck.head, moved: false };
    deck.grab(deck.head);
  };
  // A finger that isn't on a shape can still scroll the page.
  overlay.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    if (onBoard() && !sound.lock && board.hit(...spot(Object.assign({ pointerType: 'touch' }, { clientX: t.clientX, clientY: t.clientY })))) e.preventDefault();
  }, { passive: false });
  overlay.onpointermove = (e) => {
    if (!e.isPrimary) return;
    if (board.drag) { board.move(...spot(e)); redraw(); return; }
    if (onBoard() && sound.lock) overlay.style.cursor = '';
    else if (onBoard() && !start) overlay.style.cursor = { true: 'nwse-resize', false: 'move' }[!!board.hit(...spot(e))?.handle && 'true'] || (board.hit(...spot(e)) ? 'move' : '');
    if (!start) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) > 3) start.moved = true;
    if (start.moved) deck.grab(start.head + dx / overlay.clientWidth);
  };
  overlay.onpointerup = overlay.onpointercancel = (e) => {
    if (!e.isPrimary) return;
    board.release();
    if (!start) return;
    if (!start.moved && e.type === 'pointerup') {
      const r = overlay.getBoundingClientRect();
      deck.head = deck.from = wrap((e.clientX - r.left) / r.width);
    }
    start = null;
    deck.letGo();
  };
}

let photoDetail = -1;
function sendPhoto(isNew = true) {
  boardMoved = false;
  photoDetail = settings.detection.process_width;
  const { pixels, w, h } = pixelsOf(photo, photoDetail);
  worker.postMessage({ type: 'photo', pixels, w, h, drawing: onBoard() }, [pixels]);
  if (isNew) worker.postMessage({ type: 'peek', at: -1, isNew });
}

document.querySelectorAll('.open-photo').forEach((b) => { b.onclick = () => $('photo-file').click(); });
$('photo-file').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file && settings) openPhoto(file);
};
$('frame').ondragover = (e) => e.preventDefault();
$('frame').ondrop = (e) => {
  e.preventDefault();
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
  if (file && settings) openPhoto(file);
};
deck.show();
$('scan').onchange = (e) => {
  e.target.blur();
  pickLine(Number(e.target.value));
};

// asIs: a layer with a camera was opened, which doesn't start a stopped song.
async function start(asIs) {
  if (isOpening()) { // pressed again while it's on its way: never mind
    cameraTurn++;
    $('problem').textContent = '';
    showTools();
    return;
  }
  if (onCamera()) { // it's on: turn it off
    silence();
    showPhoto(board.canvas);
    if (layers.length < 2) setPaused(true); // the other layers play on, and so does this one
    return;
  }
  $('problem').textContent = '';
  const turn = opening = ++cameraTurn;
  const was = paused;
  const slowly = setTimeout(() => { if (turn === cameraTurn) $('problem').textContent = 'Waiting for the camera. Your browser may be asking if this page can use it.'; }, 2000);
  try {
    if (!navigator.mediaDevices) throw new DOMException('', 'InsecureContext');
    wakeSynth();
    showTools();
    if (!await openCamera(turn)) return;
    // Only now does it take the place of what was playing.
    silence();
    closeCamera(true);
    small.width = 1; // so the frame takes the camera's shape again
    $('problem').textContent = '';
    listCameras().catch(() => {});
    deck.reset();
    adapted = false;
    suggested = '';
    cameraNote('');
    showTools();
    window.wires?.refresh();
    if (paused && (asIs === true || !was)) video.pause(); // or it was paused while waiting
    else if (paused) { paused = false; rest(); if (layers.length > 1) playLayers(); }
    showPlay();
    window.layers?.draw();
    run();
    playBehind();
  } catch (err) {
    if (turn !== cameraTurn) return;
    opening = 0;
    if (!cameraBehind()) stopCamera();
    const why = {
      NotAllowedError: 'The camera is blocked. Allow it for this page in your browser, then try again.',
      NotFoundError: 'No camera found on this device. A photo works too.',
      NotReadableError: 'Another app is using the camera. Close it, then try again.',
      InsecureContext: 'The camera only works on a secure (https) address.',
    }[err.name] || `The camera didn't start (${err.message || err.name}).`;
    if (photo) { $('problem').textContent = why; showTools(); } else fail(why); // with a photo, that plays on
  } finally {
    clearTimeout(slowly);
  }
}

function fail(message) {
  if (!crashed && !photo) showPhoto(board.canvas);
  if (crashed || layers.length < 2) paused = true; // other layers play on
  showPlay();
  $('problem').textContent = message;
}

function silence() {
  running = false;
  ask('POST', '/api/panic').catch(() => {});
}

function run() {
  if (running) return;
  running = true;
  wake();
  busy = false;
  nextPicture();
}

const onFrame = video.requestVideoFrameCallback
  ? (fn) => video.requestVideoFrameCallback(fn)
  : (fn) => later(fn, 16);
// The browser may stop reporting camera pictures while the page is covered or
// in the background. Carry on without it: people play with other windows open.
const onPicture = (fn) => {
  if (photo) { later(fn, 20); return; }
  let done = false;
  const once = () => { if (!done) { done = true; fn(); } };
  onFrame(once);
  later(once, document.hidden || song?.open || document.body.classList.contains('folded') ? 33 : 200);
};
let sentAt = 0;
let frontTook = 0; // ms the last camera picture took
let pictureWaiting = false;
function nextPicture() {
  if (pictureWaiting && pictureWaiting === (photo || video.srcObject)) return;
  const source = pictureWaiting = photo || video.srcObject;
  onPicture(() => {
    if (pictureWaiting !== source) return; // switched between camera and photo meanwhile
    pictureWaiting = null;
    if (!running) return;
    if (!photo && !paused) showCamera();
    if (busy && performance.now() - sentAt > 3000) busy = false; // its answer got lost
    if (!busy) sentAt = performance.now();
    if (photo && !busy) {
      if (onBoard() && boardMoved) sendPhoto(false);
      if (photoDetail !== settings.detection.process_width) sendPhoto();
      if (!deck.on) {
        deck.lift();
        if (!paused) {
          busy = true;
          worker.postMessage({ type: 'scan', from: -1, to: -1, speed: 0 });
        }
      } else if (deck.step()) {
        busy = true;
        worker.postMessage({ type: 'scan', ...deck.span(), paused });
      } else if (deck.peeked !== deck.head) {
        deck.peeked = deck.head;
        worker.postMessage({ type: 'peek', at: deck.head });
      }
    } else if (!photo && !paused && !busy && settings && video.videoWidth && (layers.length < 2 || performance.now() - answeredAt > frontTook / 2)) { // the other layers need time too
      if (deck.on) deck.step(); else deck.lift();
      sendPicture(deck.on ? deck.span() : { from: -1, to: -1, speed: 0 });
    }
    nextPicture();
  });
}

let detail = null; // the "Detail" last asked for
let most = Infinity; // the widest this computer has kept up with
let lowered = false; // and whether that's less than asked for
function sendPicture(span) {
  const { videoWidth: vw, videoHeight: vh } = video;
  let width = settings.detection.process_width || vw; // "Detail" in the panel
  // Playing in time matters more than detail, so a slow computer gets less.
  // Choosing a detail tries it again.
  if (detail !== settings.detection.process_width) { detail = settings.detection.process_width; slow = 0; most = Infinity; }
  if (slow > 45 && Math.min(vw, width, most) > 640) {
    most = Math.min(vw, width, most) > 960 ? 960 : 640;
    slow = 0;
    if (lowered) lowered = false; // say the new size
  }
  const lower = most < Math.min(vw, width);
  width = Math.min(width, most);
  if (lower !== lowered) {
    lowered = lower;
    setTimeout(() => window.desk?.draw());
  }
  const w = Math.min(vw, width);
  const h = Math.round(vh * w / vw);
  if (small.width !== w || small.height !== h) {
    small.width = w;
    small.height = h;
    $('screen').style.setProperty('--ar', vw / vh);
  }
  smallCtx.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? w : 0, 0);
  smallCtx.drawImage(video, 0, 0, w, h);
  const pixels = smallCtx.getImageData(0, 0, w, h).data.buffer;
  busy = true;
  worker.postMessage({ type: 'frame', pixels, w, h, ...span }, [pixels]);
}

// Trace what's in view along its own outline, in a light tint of its color:
// bright and glowing while it sounds.
let drawn = [];
const PICKED = '#8fd3ff'; // the box around the shape being edited
const redraw = () => draw(drawn);
function draw(objects) {
  drawn = objects;
  const ratio = devicePixelRatio || 1;
  const w = overlay.width = overlay.clientWidth * ratio;
  const h = overlay.height = overlay.clientHeight * ratio;
  const ctx = overlay.getContext('2d');
  outline(ctx, w, h, ratio, objects, () => {
    const s = onBoard() && board.current;
    if (!s) return;
    const scale = w / Board.WIDTH;
    ctx.setLineDash([6 * ratio, 5 * ratio]);
    ctx.lineWidth = 1.5 * ratio;
    ctx.strokeStyle = PICKED;
    ctx.strokeRect((s.x - s.w) * scale, (s.y - s.h) * scale, 2 * s.w * scale, 2 * s.h * scale);
    ctx.setLineDash([]);
    ctx.fillStyle = PICKED;
    ctx.beginPath();
    ctx.arc((s.x + s.w) * scale, (s.y + s.h) * scale, 8 * ratio, 0, 7);
    ctx.fill();
  });
  renderSeen(objects);
}

// tiles is how n pictures fit best in a space: how many across, and how wide each is.
function tiles(n, w, h) {
  let best = { across: 1, wide: 0 };
  for (let across = 1; across <= n; across++) {
    const wide = Math.min(w / across, h / Math.ceil(n / across) * 16 / 9);
    if (wide > best.wide + 0.5) best = { across, wide };
  }
  return { ...best, down: Math.ceil(n / best.across) };
}
// together draws every layer for Master, each in a tile of its own. ratio is for
// their names; 0 leaves them out, for a video. It returns where the tiles are.
function together(g, w, h, ratio, back = '#000') {
  g.globalAlpha = 1;
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  const soloed = layers.some((l) => l.solo);
  const { across, down, wide } = tiles(layers.length, w, h);
  const high = wide * 9 / 16;
  const gap = Math.min(w, h) / 90;
  const one = ratio || w / 900;
  return layers.map((l, i) => {
    const on = l === front;
    const from = on ? (onBoard() ? 'canvas' : photo ? 'photo' : 'camera') : l.from;
    const pic = from === 'photo' ? (on ? photo : l.photo) : from === 'camera' && video.srcObject && video.videoWidth ? video : null;
    const [pw, ph] = pic ? [pic.videoWidth || pic.width, pic.videoHeight || pic.height] : [Board.WIDTH, Board.HEIGHT];
    const t = { l, x: (w - across * wide) / 2 + (i % across) * wide + gap / 2, y: (h - down * high) / 2 + Math.floor(i / across) * high + gap / 2, w: wide - gap, h: high - gap };
    const scale = Math.min(t.w / pw, t.h / ph);
    const [iw, ih] = [pw * scale, ph * scale];
    g.save();
    g.beginPath();
    g.roundRect(t.x, t.y, t.w, t.h, 8 * one);
    g.clip();
    g.fillStyle = Board.BACKGROUND;
    g.fillRect(t.x, t.y, t.w, t.h);
    g.globalAlpha = l.muted || (soloed && !l.solo) ? 0.25 : 1;
    g.translate(t.x + (t.w - iw) / 2, t.y + (t.h - ih) / 2);
    g.save();
    if (pic) {
      if (from === 'camera' && mirrored) { g.translate(iw, 0); g.scale(-1, 1); }
      g.drawImage(pic, 0, 0, iw, ih);
    } else if (from === 'canvas') {
      g.scale(scale, scale);
      for (const s of on ? board.shapes : l.drawing) { g.fillStyle = Board.PAINTS[s.color]; g.fill(board.path(s)); }
    }
    g.restore();
    trace(g, iw, ih, one, paused ? [] : on ? drawn : l.now || [], on ? settings.colors : l.settings.colors);
    if (on ? deck.on : l.beats) {
      const x = (on ? deck.head : headOf(l)) * iw;
      g.fillStyle = 'rgb(0 0 0 / .5)';
      g.fillRect(x - 2.5 * one, 0, 5 * one, ih);
      g.fillStyle = '#fff';
      g.fillRect(x - one, 0, 2 * one, ih);
    }
    g.restore();
    if (!ratio) return t;
    g.font = `600 ${12 * ratio}px system-ui, sans-serif`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const text = `${l.id}  ${l.name}${l.muted ? ' (muted)' : from === 'camera' && !pic ? ' (camera off)' : ''}`;
    g.fillStyle = 'rgb(12 14 20 / .75)';
    g.beginPath();
    g.roundRect(t.x + 6 * ratio, t.y + 6 * ratio, Math.min(t.w - 12 * ratio, g.measureText(text).width + 14 * ratio), 22 * ratio, 5 * ratio);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText(text, t.x + 13 * ratio, t.y + 17.5 * ratio, t.w - 26 * ratio);
    return t;
  });
}
let spots = [];
let showing = false;
function showTogether() {
  if (showing) return;
  showing = true;
  let last = 0;
  const next = (now) => {
    if (!song?.open) { showing = false; spots = []; return; }
    requestAnimationFrame(next);
    if (now - last < 30) return;
    last = now;
    const c = $('together');
    const ratio = devicePixelRatio || 1;
    fitTiles();
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    if (c.width) spots = together(c.getContext('2d'), c.width, c.height, ratio, getComputedStyle(document.body).backgroundColor);
  };
  requestAnimationFrame(next);
}
// fitTiles shapes the picture to its tiles, as big as there's room for.
function fitTiles() {
  const wide = innerWidth >= 1000;
  const room = wide ? $('stage').clientHeight - 120 : innerHeight * (innerWidth > innerHeight ? 0.7 : 0.38); // it stays in view, so the wires need the rest
  const t = tiles(layers.length, $('view').clientWidth, Math.max(wide ? 200 : 120, room));
  const [ar, all] = [String(+(t.across * 16 / (t.down * 9)).toFixed(4)), `${Math.floor(t.across * t.wide)}px`];
  const { style } = $('screen');
  if (style.getPropertyValue('--ar') !== ar) style.setProperty('--ar', ar);
  if (style.getPropertyValue('--all') !== all) style.setProperty('--all', all);
}
// A tile opens its layer.
$('together').onclick = (e) => {
  const c = $('together');
  const [x, y] = [e.offsetX / c.clientWidth * c.width, e.offsetY / c.clientHeight * c.height];
  const at = spots.find((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h);
  if (!at) return;
  if (at.l === front) window.platform.layers.openSong(false); else window.platform.layers.select(at.l.id);
};
$('together').title = 'Click a layer to open it';

// outline draws what's playing and the line; marks go in between.
function outline(ctx, w, h, ratio, objects, marks) {
  trace(ctx, w, h, ratio, objects, settings.colors);
  marks?.();
  if (deck.on && (photo || video.srcObject)) {
    const { head } = deck;
    ctx.fillStyle = 'rgb(0 0 0 / .5)';
    ctx.fillRect(head * w - 2.5 * ratio, 0, 5 * ratio, h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(head * w - ratio, 0, 2 * ratio, h);
  }
}
function trace(ctx, w, h, ratio, objects, colors) {
  const rgb = new Map(colors.map((c) => [c.name, c.rgb]));
  ctx.lineJoin = 'round';
  for (const o of objects) {
    const [x, y, bw, bh] = o.box;
    const color = rgb.get(o.color) || [255, 255, 255];
    const light = Math.max(...color) > 200 && Math.min(...color) > 150; // white and the like need a darker line to show
    const tint = (part) => color.map((v) => Math.round(light ? v * (1 - part) : v + (255 - v) * part)).join(' ');
    const line = new Path2D();
    if (o.shape) {
      for (let i = 0; i < o.shape.line.length; i += 2) line.lineTo((x + o.shape.line[i] / 1000 * bw) * w, (y + o.shape.line[i + 1] / 1000 * bh) * h);
      line.closePath();
    } else line.roundRect(x * w, y * h, bw * w, bh * h, 6 * ratio);
    if (o.sounding) {
      ctx.fillStyle = `rgb(${tint(0.5)} / .3)`;
      ctx.fill(line);
      ctx.shadowColor = `rgb(${tint(0.3)})`;
      ctx.shadowBlur = 14 * ratio;
    }
    ctx.lineWidth = (o.sounding ? 3 : 1.5) * ratio;
    ctx.strokeStyle = `rgb(${tint(0.45)} / ${o.sounding ? 1 : 0.8})`;
    ctx.stroke(line);
    ctx.shadowBlur = 0;
  }
}

// Tapping a color turns it off or back on: walls and clothes get in the way.
function seenColor(c, does) {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.color = c.name;
  b.title = `${does} ${c.name.replace(/_/g, ' ')}`;
  b.append(colorSquare(c.rgb), c.name.replace(/_/g, ' '));
  li.append(b);
  return li;
}
async function toggleColor(name) {
  const colors = settings.colors.map((c) => (c.name === name ? { ...c, enabled: !c.enabled } : c));
  window.panel.use(await window.platform.api('PATCH', '/api/settings', { colors }));
  lastSeen.delete(name);
  if (photo) worker.postMessage({ type: 'peek', at: -1 });
  deck.peeked = null;
  window.scenes?.draw();
}
// The row redraws as things come and go, so a tap counts from its start.
stage.addEventListener('pointerdown', (e) => { const b = e.target.closest('#seen [data-color]'); if (!b || e.button !== 0) return;
  e.preventDefault();
  if (e.pointerType === 'touch') pressed = { name: b.dataset.color, x: e.clientX, y: e.clientY }; else toggleColor(b.dataset.color); // a finger may be starting to scroll
});
let pressed = null;
window.addEventListener('pointercancel', () => { pressed = null; });
window.addEventListener('pointerup', (e) => {
  if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 10) toggleColor(pressed.name);
  pressed = null;
});
stage.addEventListener('click', (e) => { const b = e.target.closest('#seen [data-color]'); if (b && e.detail === 0) toggleColor(b.dataset.color); });

// The colors in view, by name; lit while they sound. It keeps the settings'
// order, and a color for a moment after it goes, so the row doesn't flicker.
const lastSeen = new Map();
const motion = new Map(); // color → how fast it's been moving lately, in frame-widths a second
let seenShown = null;
function renderSeen(objects) {
  const now = performance.now();
  const count = new Map();
  const playing = new Set();
  for (const [c, v] of motion) motion.set(c, v * 0.95);
  for (const o of objects) {
    motion.set(o.color, Math.max(motion.get(o.color) || 0, (o.speed || 0) * 0.5));
    lastSeen.set(o.color, now);
    count.set(o.color, (count.get(o.color) || 0) + 1);
    if (o.sounding) playing.add(o.color);
  }
  const colors = settings.colors.filter((c) => (paused ? count.has(c.name) : now - lastSeen.get(c.name) < 400));
  if (!photo) suggest(colors.map((c) => c.name).join());
  const key = colors.map((c) => c.name + count.get(c.name) + playing.has(c.name)).join() + running + settings.colors.filter((c) => c.enabled).length;
  if (key === seenShown) return;
  seenShown = key;
  for (const row of $('color-sounds').children) {
    row.classList.toggle('sounding', playing.has(row.dataset.color));
    row.classList.toggle('seen', colors.some((c) => c.name === row.dataset.color));
  }
  $('seen').replaceChildren(...colors.map((c) => {
    const li = seenColor(c, 'Turn off');
    li.classList.toggle('sounding', playing.has(c.name));
    const n = count.get(c.name) || 1;
    if (n > 1) li.firstChild.append(` ×${n}`);
    return li;
  }));
  if (!colors.length && running) $('seen').append(Object.assign(document.createElement('li'), { className: 'muted', textContent: deck.on ? 'No color under the line' : 'No colors in view' }));
}

// On camera, what wires suggest follows what's been in view for a moment.
let suggested = '';
let suggesting = 0;
let slow = 0; // ms a detailed camera picture takes
let adapted = false; // to this camera; once, so scenes don't shift while you play
function suggest(names) {
  if (names === suggested || !names) { clearTimeout(suggesting); suggesting = 0; return; }
  suggesting ||= setTimeout(() => { suggesting = 0; suggested = names; window.wires?.refresh(); if (!adapted) { adapted = true; window.scenes?.pictureChanged(); } }, 1500);
}

$('start').onclick = start;
$('which-camera').onchange = async (e) => {
  silence();
  cameraId = e.target.value;
  stopCamera(); // for every layer that plays it
  closeCamera();
  await start();
};
$('mute').onclick = () => {
  sound.muted = !sound.muted;
  saveSound();
  renderMute();
};
function renderMute() {
  $('mute').replaceChildren(icon(sound.muted ? 'muted' : 'loud'));
  $('mute').setAttribute('aria-label', 'Mute');
  $('mute').setAttribute('aria-pressed', sound.muted);
  $('mute').title = sound.muted ? 'Unmute (M)' : 'Mute (M)';
  for (const s of [synth, ...everyone().filter((l) => l !== front).map((l) => l.synth)]) s?.out.gain.setTargetAtTime(loudness(), s.ctx.currentTime, 0.02);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) wake();
});

// ---- sound watch ----
// Four times a second: is there sound when there should be? If not, say why
// under the picture, and restart the sound if it has died.

const levels = new Float32Array(2048);
const watch = { clock: 0, since: 0, restarted: 0 };
function whyQuiet(level) {
  const now = performance.now();
  const { ctx } = synth;
  if (ctx.state === 'closed') return ['the sound had stopped, so it was restarted.', true];
  if (ctx.state !== 'running') return ['the browser has paused the sound. Click anywhere.', false];
  if (watch.still > 2500) return ['the sound had frozen, so it was restarted.', true];
  if (Number.isNaN(level)) return ['the sound had broken, so it was restarted.', true];
  if (!settings.colors.some((c) => c.enabled)) return ['every color is turned off.', false];
  if (solo.length && ![...synth.voices.keys()].some((key) => synth.hears(key.split('/')[0]))) return [`you’re hearing only ${solo.map((n) => n.replace(/_/g, ' ')).join(' and ')}, which isn’t playing right now.`, false];
  // Some rooms hiss, which isn't music. With notes or a beat, any sound at all will do.
  const noise = synth.voices.size || settings.beat.style !== 'off' ? 0 : synth.hiss.gain.value * 0.6 + synth.crackle.gain.value * 0.06;
  if (level > 0.0003 + noise) return null;
  if (sound.volume < 0.05) return ['the mixer’s volume is all the way down.', false];
  if (now - answeredAt > 1500) return ['pictures have stopped coming in.', false];
  if (synth.voices.size) {
    const ports = [...synth.voices.keys()].map((key) => synth.portOf(key.split('/')[0]));
    if (ports.every((p) => p.heard.offset.value < 0.05)) return ['the mixer has these colors turned all the way down.', false];
    if (ports.every((p) => p.loud.offset.value < 0.05)) return ['a wire has turned the loudness down to nothing.', false];
    if (ports.every((p) => p.loud.offset.value < 0.05 || p.dark.offset.value < -5000)) return ['a wire has turned the brightness down so far that these notes can’t be heard.', false];
    return ['notes were playing but silent, so the sound was restarted.', true];
  }
  if (status?.too_big?.length) return [`${status.too_big.map((n) => n.replace(/_/g, ' ')).join(' and ')} fills too much of the picture to play. Move it back a little.`, false];
  if (![...lastSeen.values()].some((at) => now - at < 500)) return [deck.on ? 'the line isn\'t on a color.' : 'there\'s no color in view.', false];
  return [settings.play.mode === 'pulse' && settings.arrangement !== 'band' ? 'this scene plays when something moves.' : 'colors are in view, but no notes are playing.', false];
}

// strain is the computer failing to work the sound out in time. Then little or
// nothing reaches the speakers while every meter here still moves, so ask the
// browser what it lost, or see whether the sound's clock runs slow. Fewer notes
// play until it copes, and slowly more again.
const strain = { ctx: null, since: 0, calm: 10000 };
function easeOff(now) {
  const { ctx } = synth;
  const lost = ctx.playbackStats?.underrunDuration;
  if (strain.ctx !== ctx || ctx.state !== 'running' || document.hidden) {
    Object.assign(strain, { ctx, at: now, clock: ctx.currentTime, lost, bad: 0, changed: now });
    return;
  }
  const took = (now - strain.at) / 1000;
  if (took < 1.2) return; // the browser counts once a second
  const missing = took > 3 ? 0 // the page itself was held up
    : lost === undefined ? 1 - (ctx.currentTime - strain.clock) / took : (lost - strain.lost) / took;
  Object.assign(strain, { at: now, clock: ctx.currentTime, lost });
  const { crowd } = master;
  if (missing < 0.08) {
    strain.bad = 0;
    if (crowd.most < MOST_NOTES && now - strain.changed > strain.calm) {
      crowd.most = Math.min(MOST_NOTES, crowd.most + 4);
      strain.changed = now;
    }
    return;
  }
  if (++strain.bad < 2 && missing < 0.3) return; // one hiccup is only that
  strain.bad = 0;
  strain.since = now;
  strain.changed = now;
  strain.calm = Math.min(160000, strain.calm * 2); // it has shown what's too many
  crowd.most = Math.max(FEWEST_NOTES, Math.floor(Math.min(crowd.most, crowd.notes.size) * 0.6));
  crowd.shed(crowd.most);
}

setInterval(() => {
  if (!synth || !settings) return;
  const now = performance.now();
  easeOff(now);
  watch.still = synth.ctx.currentTime !== watch.clock || synth.ctx.state !== 'running' ? 0 : (watch.still || 0) + Math.min(1000, now - (watch.at || now)); // a hidden page is asked less often
  watch.at = now;
  watch.clock = synth.ctx.currentTime;
  if (!running || paused || sound.muted || deck.hand !== null || sound.output === 'midi') {
    watch.since = 0;
    $('quiet').textContent = running && !paused && sound.muted ? 'Muted.' : '';
    return;
  }
  synth.meter.getFloatTimeDomainData(levels);
  let level = Math.sqrt(levels.reduce((sum, v) => sum + v * v, 0) / levels.length);
  master.meter.getFloatTimeDomainData(levels);
  if (levels.some(Number.isNaN)) level = NaN; // one layer can break it for all
  const quiet = whyQuiet(level);
  if (!quiet) {
    watch.since = 0;
    if (strain.since && now - strain.since < 8000) {
      $('quiet').textContent = master.crowd.most > FEWEST_NOTES ? 'This device can’t keep up, so fewer notes play at once.'
        : layers.length > 1 ? 'This device can’t keep up with the sound. Fewer layers would help.' : 'This device can’t keep up with the sound. Closing other apps would help.';
    } else if (now - watch.restarted > 6000) $('quiet').textContent = '';
    return;
  }
  watch.since ||= now;
  if (now - watch.since < 1200) return;
  const [why, dead] = quiet;
  $('quiet').textContent = `Quiet: ${why}`;
  if (dead && now - watch.restarted > 5000) {
    watch.restarted = now;
    watch.since = 0;
    restartSound();
  }
}, 250);

// restartSound throws the audio away and starts again; the instrument then
// plays whatever is in view afresh.
function restartSound() {
  const old = synth;
  synth = null;
  old.ctx.onstatechange = null;
  for (const l of everyone()) l.synth = null;
  old.ctx.close().catch(() => {});
  wakeSynth();
  worker.postMessage({ type: 'again' }); // every layer plays what it has afresh
}

// ---- sounds ----

const colorOf = (port, set = settings) => set.colors.find((c) => c.port === port)?.name || port;
// A color with no sound of its own in a room, because the player taught it, goes
// with the usual one nearest it.
function nearest(name, set = settings) {
  const c = set.colors.find((x) => x.name === name);
  if (!c?.taught) return name;
  const mid = ({ hsv_lower: [a], hsv_upper: [b] }) => (a + ((b - a + 180) % 180) / 2) % 180;
  const off = (o) => { const d = Math.abs(mid(o) - mid(c)); return Math.min(d, 180 - d); };
  return set.colors.filter((o) => !o.taught && !isPlain(o)).sort((a, b) => off(a) - off(b))[0]?.name || name;
}
const roleOf = (color, set = settings) => (set.arrangement === 'band' ? set.band.roles[color] || 'off' : '');
const soundFor = (port, of = { settings, sound, synth }) => { // of: a layer
  if (port === of.settings.beat.port) return of.sound.kit || ROOMS[(of !== song ? of : layers[0] === front ? { sound } : layers[0]).sound.room].sounds.drum; // the first layer's, with several
  const color = colorOf(port, of.settings);
  return of.synth.sound(nearest(color, of.settings), roleOf(color, of.settings), of.sound.colors[color]);
};

// ---- colors the player teaches ----
// Teach, then a tap on something in the picture, makes a color of it.

const MOST_TAUGHT = 6; // in a layer
let teaching = false;
const canTeach = () => !!settings && !song?.open && !onBoard() && !!(photo || (video.srcObject && video.videoWidth));
function teach(on, say = 'Tap what you want to play with, like your hand') {
  teaching = on;
  $('teach').setAttribute('aria-pressed', on);
  $('teach').textContent = on ? 'Cancel' : 'Teach';
  $('frame').classList.toggle('teaching', on);
  $('teach-hint').hidden = !on;
  $('teach-hint').textContent = say;
}
$('teach').onclick = () => {
  $('teach').blur();
  if (!teaching && settings.colors.filter((c) => c.taught).length >= MOST_TAUGHT) { tell(`A layer can learn ${MOST_TAUGHT} colors. Forget one under Sound first.`); return; }
  teach(!teaching);
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && teaching) teach(false); });
overlay.addEventListener('click', (e) => { if (teaching) { e.stopPropagation(); learn(e); } });
async function learn(e) {
  const r = overlay.getBoundingClientRect();
  let x = (e.clientX - r.left) / r.width;
  if (!photo && mirrored) x = 1 - x;
  const { pixels, w, h } = photo ? pixelsOf(photo, 640) : pixelsOf(video, 640, video.videoWidth, video.videoHeight);
  const layer = front;
  let got;
  try {
    got = await ask('LEARN', '', undefined, 'learn', { pixels, w, h, x: Math.floor(x * w), y: Math.floor((e.clientY - r.top) / r.height * h) });
  } catch (err) {
    teach(true, err.message);
    return;
  }
  if (!teaching || front !== layer) return;
  teach(false);
  let name = got.was;
  if (!name) for (let n = 1; !name || settings.colors.some((c) => token(c.name) === token(name)); n++) name = n > 1 ? `My_color_${n}` : 'My_color';
  const color = { ...got.color, name, port: name };
  const colors = got.was ? settings.colors.map((c) => (c.name === name ? { ...c, ...color, port: c.port } : c)) : [...settings.colors, color];
  await setColors({ colors });
  await window.scenes.pictureChanged(); // an example nobody has changed follows it
  if (got.was) { tell(`Took another look at ${name.replace(/_/g, ' ')}.`); return; }
  tell('Learned it. It has its own row under Sound, and you can wire it.', ['Only this', () => { setSolo([name]); renderSounds(); }], ['Name it', () => {
    $('colors-card').open = true;
    const b = $('color-sounds').querySelector(`[data-color="${CSS.escape(name)}"] .name`);
    b?.scrollIntoView({ block: 'nearest' });
    b?.click();
  }]);
}
// setColors changes which colors there are, and has the picture looked at again.
async function setColors(patch) {
  window.panel.use(await window.platform.api('PATCH', '/api/settings', patch));
  if (photo) worker.postMessage({ type: 'peek', at: -1 });
  deck.peeked = null;
  await songColors();
  renderSounds();
  mix();
  window.scenes?.draw();
}
// tell says something above the picture for a while, with buttons for what
// there is to do about it.
function tell(text, ...todo) {
  const box = $('notice');
  box.replaceChildren(text, ...todo.flatMap(([label, fn]) => [' ', Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: label, onclick: () => { box.hidden = true; fn(); } })]));
  box.hidden = false;
  clearTimeout(box.timer);
  box.timer = setTimeout(() => window.scenes.noticed(), 9000);
}
// nameable makes a taught color's name a button, to change it.
function nameable(row, c) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'name', title: 'Rename it', textContent: c.name.replace(/_/g, ' ') });
  row.querySelector('.name').replaceWith(b);
  b.onclick = () => {
    const box = Object.assign(document.createElement('input'), { className: 'name', value: b.textContent, maxLength: 20 });
    box.setAttribute('aria-label', 'Name');
    let done = false;
    const end = async (keep) => {
      if (done) return;
      done = true;
      const why = keep ? await renameColor(c.name, box.value) : '';
      if (why) tell(why);
      renderSounds();
    };
    box.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
    box.onblur = () => end(true);
    b.replaceWith(box);
    box.focus();
    box.select();
  };
}
const inSong = (l, color) => token(named(l, color));
async function renameColor(from, to) {
  to = to.trim().replace(/[\s-]+/g, '_');
  if (!to || to === from) return '';
  const t = token(to);
  if (!/^[\p{L}\p{N}_]{1,20}$/u.test(to) || !/^[\p{L}\p{N}_]+$/u.test(t) || !/\p{L}/u.test(to)) return 'Names are up to 20 letters and numbers, with at least one letter.';
  if (RESERVED.includes(t)) return `“${to}” means something else in wires.`;
  if (settings.colors.some((c) => c.name !== from && token(c.name) === t) || layers.some((l) => token(l.name) === t)) return `There’s already a “${to.replace(/_/g, ' ')}”.`;
  const was = token(from);
  for (const o of [sound.colors, sound.levels]) if (from in o) { o[to] = o[from]; delete o[from]; }
  sound.boxes = Object.fromEntries(Object.entries(sound.boxes).map(([k, v]) => [k.replace(/^(in|out) (.+)$/, (all, side, id) => (token(id) === was ? `${side} ${t}` : all)), v]));
  saveSound();
  await window.panel.flush();
  if (song) { // before its colors go by the new name
    const [a, b] = [inSong(front, from), inSong(front, to)];
    const next = words(song.wires, (w) => (w === a ? b : null));
    if (next !== song.wires) { Object.assign(song, { wires: next, code: '' }); toldColors = ''; }
  }
  await setColors({
    colors: settings.colors.map((c) => (c.name === from ? { ...c, name: to, port: c.port === from ? to : c.port } : c)),
    wires: words(settings.wires || '', (w) => (w === was ? t : null)), band: { roles: { [to]: settings.band.roles[from] } },
  });
  if (song) await askSong('PATCH', '/api/settings', { wires: song.wires });
  return '';
}
// forget takes a taught color away, with its wires.
async function forget(name) {
  await window.panel.flush();
  const layer = front;
  const before = { colors: settings.colors, wires: settings.wires || '', role: settings.band.roles[name], own: sound.colors[name], level: sound.levels[name], song: song?.wires };
  const wires = without({ name }, before.wires);
  if (song) {
    const next = without({ name: named(front, name) }, song.wires);
    if (next !== song.wires) { Object.assign(song, { wires: next, code: '' }); await askSong('PATCH', '/api/settings', { wires: next }); }
  }
  const after = song?.wires;
  delete sound.colors[name];
  delete sound.levels[name];
  saveSound();
  if (solo.includes(name)) setSolo(solo.filter((n) => n !== name));
  await setColors({ colors: before.colors.filter((c) => c.name !== name), wires });
  tell(`Forgot ${name.replace(/_/g, ' ')}${wires !== before.wires || after !== before.song ? ', and the wires that used it' : ''}.`, ['Undo', async () => {
    if (front !== layer || settings.colors.some((c) => c.name === name)) return;
    if (before.own) sound.colors[name] = before.own;
    if (before.level !== undefined) sound.levels[name] = before.level;
    saveSound();
    await setColors({ colors: [...settings.colors, before.colors.find((c) => c.name === name)], band: { roles: { [name]: before.role } }, ...((settings.wires || '') === wires && { wires: before.wires }) });
    if (song && song.wires === after && after !== before.song) {
      Object.assign(song, { wires: before.song, code: '' });
      toldColors = '';
      await songColors();
      await askSong('PATCH', '/api/settings', { wires: song.wires });
    }
  }]);
}
// withTaught adds the taught colors that came with a scene. The player's own by
// the same name stay as they are: they're in this light.
function withTaught(colors, taught, over = false) {
  const more = cleanTaught(taught);
  const had = over ? colors.filter((c) => !c.taught) : colors;
  return [...had, ...more.filter((c) => !had.some((o) => token(o.name) === token(c.name)))].slice(0, colors.filter((c) => !c.taught).length + MOST_TAUGHT);
}
function cleanTaught(taught) {
  const three = (v, most) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v.map((n, i) => Math.round(Math.max(0, Math.min(most[i], n)))) : null);
  return (Array.isArray(taught) ? taught : []).slice(0, MOST_TAUGHT).flatMap((c) => {
    const [rgb, lo, hi] = [three(c?.rgb, [255, 255, 255]), three(c?.hsv_lower, [180, 255, 255]), three(c?.hsv_upper, [180, 255, 255])];
    const name = String(c?.name || '');
    if (!rgb || !lo || !hi || !/^[\p{L}\p{N}_]{1,20}$/u.test(name) || !/\p{L}/u.test(name) || RESERVED.includes(token(name))) return [];
    return [{ ...structuredClone(settings.colors[0]), name, port: name, rgb, hsv_lower: lo, hsv_upper: hi, method: 'hsv', enabled: c.enabled !== false, taught: true, largest: 0.6, cc: 0, cc_port: '' }];
  });
}
window.platform.withTaught = withTaught;

// ---- mixer ----

// mix puts the faders where the settings are, and the sound with them.
const setLevelsOf = (s, set, snd) => s?.setLevels(new Map([...set.colors.filter((c) => c.enabled).map((c) => [c.port, snd.levels[c.name] ?? 1]), [set.beat.port, Math.max(1, set.beat.level)]]), set.beat.port);
const strips = new Map(); // id: { row, fader, port }
function mix() {
  if (!settings) return;
  const colors = settings.colors.filter((c) => c.enabled);
  const { beat } = settings;
  setLevelsOf(synth, settings, sound);
  const want = [['beat', 'Beat'], ...colors.map((c) => [`color ${c.name}`, c.name.replace(/_/g, ' '), c]), ['all', 'All']];
  if (want.map(([id]) => id).join() !== [...strips.keys()].join()) {
    strips.clear();
    for (const [id, name, c] of want) {
      const row = el('<label class="strip"><output></output><span class="slot"><i></i><input type="range" min="0" max="2" step="0.05"></span><span class="who"></span></label>');
      const fader = row.querySelector('input');
      fader.dataset.strip = id;
      if (id === 'all') fader.max = 1;
      fader.setAttribute('aria-label', id === 'all' ? 'Overall volume' : `${name} level`);
      row.title = id === 'all' ? 'Everything. Scenes leave this alone.' : `${name}: 100% is normal. ${DOUBLE} to go back to it.`;
      if (c) row.querySelector('.who').append(colorSquare(c.rgb));
      row.querySelector('.who').append(Object.assign(document.createElement('span'), { textContent: name }));
      const move = (v) => {
        if (id === 'beat') { // the same control as Level, under Music
          const level = document.querySelector('#beat-row [data-path="beat.level"]');
          level.value = v;
          level.dispatchEvent(new Event('input', { bubbles: true }));
          settings.beat.level = v;
        } else if (c) sound.levels = cleanLevels({ ...sound.levels, [c.name]: v });
        else { sound.volume = v; renderMute(); }
        saveSound();
        mix();
        window.scenes?.draw();
        window.sheet?.refresh();
      };
      fader.oninput = () => move(Number(fader.value));
      const reset = () => move(id === 'beat' ? 0.7 : 1);
      fader.ondblclick = reset;
      let tapped = 0;
      fader.onpointerup = (e) => { // two taps aren't a double click on a slider
        if (e.pointerType !== 'touch') return;
        if (e.timeStamp - tapped < 350) setTimeout(reset); // after the tap has moved it
        tapped = e.timeStamp;
      };
      strips.set(id, { row, fader, c, port: c ? c.port : id === 'beat' && beat.port });
    }
    $('strips').replaceChildren(...[...strips.values()].map((s) => s.row));
  }
  for (const [id, { row, fader, c }] of strips) {
    const v = id === 'beat' ? beat.level : c ? sound.levels[c.name] ?? 1 : sound.volume;
    fader.value = v;
    row.querySelector('output').textContent = `${Math.round(v * 100)}%`;
    row.classList.toggle('off', id === 'beat' && beat.style === 'off');
    row.classList.toggle('moved', id !== 'beat' && v !== 1);
    fader.disabled = id === 'all' && sound.output === 'midi';
  }
  window.desk?.live();
  const n = Object.keys(sound.levels).filter((k) => colors.some((c) => c.name === k)).length;
  $('mixer').querySelector('.now').textContent = n ? `${n} color${n > 1 ? 's' : ''} moved. ${DOUBLE} a fader to put it back.` : 'How loud each thing is. The bars show what it’s adding right now.';
}
// The Sound card shows the sounds or the mixer.
const TAB_KEY = 'chromesthesia-sound-tab';
function soundTab(id) {
  for (const b of $('sound-tabs').children) {
    b.setAttribute('aria-pressed', b.dataset.tab === id);
    $(b.dataset.tab).hidden = b.dataset.tab !== id;
  }
  store.set(TAB_KEY, id);
}
for (const b of $('sound-tabs').children) b.onclick = () => soundTab(b.dataset.tab);
soundTab(store.get(TAB_KEY) === 'mixer' ? 'mixer' : 'sounds-pane');
// The bars behind the faders show what each one is adding.
const wave = new Float32Array(1024);
setInterval(() => {
  if (!synth || document.hidden || $('mixer').hidden || !$('colors-card').open) return;
  for (const [id, s] of strips) {
    const meter = id === 'all' ? synth.meter : synth.ports.get(s.port)?.meter;
    let peak = 0;
    if (meter) { meter.getFloatTimeDomainData(wave); for (const v of wave) peak = Math.max(peak, Math.abs(v)); }
    const at = peak > 0 ? Math.max(0, Math.min(1, 1 + Math.log10(peak) * 20 / 42)) : 0; // 42 dB from bottom to top
    s.shown = Math.max(at, (s.shown || 0) - 0.05);
    s.row.style.setProperty('--level', s.shown.toFixed(3));
  }
}, 50);

// Solo is for listening closer, so it isn't kept: a scene or a reload ends it.
function setSolo(names) {
  solo = names.filter((n) => settings.colors.some((c) => c.name === n && c.enabled));
  synth?.setSolo(solo.length ? new Set(settings.colors.filter((c) => solo.includes(c.name)).map((c) => c.port)) : null);
}

$('shape-guide').append(...Object.entries(FAMILIES).flatMap(([name, { shape }]) => [Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: shape })]));
$('shape-guide').after(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'A circle plays each sound as it is. With the line on, organs, voices, winds and bells are also louder where a shape is taller. Shape at 0% turns all of this off.' }));
const groupOf = (label, options) => {
  const g = Object.assign(document.createElement('optgroup'), { label });
  g.append(...options);
  return g;
};

// One row per color: on or off, its part in a band, and its sound.
const PARTS = { bass: 'Bass', pad: 'Chords', arp: 'Broken chords', lead: 'Melody', color: 'Sparkle', drum: 'Drums', off: 'Silent' };
function renderSounds() {
  mix();
  if (solo.some((n) => !settings.colors.some((c) => c.name === n && c.enabled))) setSolo(solo); // one was turned off
  const box = $('color-sounds');
  card.querySelector('.now').textContent = sound.output === 'midi' ? 'MIDI ports' : 'Built-in';
  $('builtin').hidden = sound.output !== 'builtin';
  const kept = Object.keys(sound.colors).map((c) => c.replace(/_/g, ' '));
  $('colors-card').querySelector('.now').textContent = sound.room;
  $('room-about').textContent = ROOMS[sound.room].about + (kept.length ? `. ${kept.length > 2 ? `${kept.length} colors keep` : `${kept.join(' and ')} ${kept.length > 1 ? 'keep' : 'keeps'}`} the sound you chose` : '');
  const at = box.contains(document.activeElement) && document.activeElement;
  if (at?.tagName === 'SELECT') return; // don't fight the user
  const band = settings.arrangement === 'band';
  box.classList.toggle('band', band);
  const square = (c, does) => {
    const b = el('<button class="square-btn" type="button"></button>');
    b.title = `${does} ${c.name.replace(/_/g, ' ')}`; // names come from files, so never as HTML
    b.ariaLabel = b.title;
    b.append(colorSquare(c.rgb));
    b.onclick = () => toggleColor(c.name);
    return b;
  };
  // Colors keep their places when they're off. Black, white and grays, mostly
  // walls and clothes, only take one up when they're on.
  const rows = [...settings.colors.filter((c) => !isPlain(c)), ...settings.colors.filter((c) => isPlain(c) && c.enabled)];
  box.replaceChildren(...rows.map((c) => {
    const row = el('<div class="color-row"><span class="name"></span></div>');
    const alone = solo.includes(c.name);
    row.classList.toggle('hushed', solo.length > 0 && !alone);
    row.dataset.color = c.name;
    row.classList.toggle('off', !c.enabled);
    row.prepend(square(c, c.enabled ? 'Turn off' : 'Turn on'));
    row.querySelector('.name').textContent = c.name.replace(/_/g, ' ');
    if (c.taught) nameable(row, c);
    const role = roleOf(c.name);
    if (band) {
      const part = document.createElement('select');
      part.setAttribute('aria-label', `${c.name} part`);
      part.append(...Object.entries(PARTS).map(([id, label]) => new Option(label, id)));
      part.value = role;
      part.onchange = async () => {
        part.blur();
        window.panel.use(await window.platform.api('PATCH', '/api/settings', { band: { roles: { [c.name]: part.value } } }));
      };
      row.append(part);
    }
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', `${c.name} sound`);
    const auto = role === 'off' ? '' : role ? ROOMS[sound.room].sounds[role] : ROOMS[sound.room].colors[nearest(c.name)] || 'glow';
    pick.append(groupOf(`Goes with ${sound.room}`, [new Option(auto ? SOUND_NAMES[auto] : 'Silent', '')]),
      ...Object.entries(FAMILIES).map(([label, { sounds }]) => groupOf(label, sounds.map((id) => new Option(SOUND_NAMES[id], id)))));
    pick.value = sound.colors[c.name] || '';
    pick.disabled = role === 'off' || sound.output === 'midi';
    pick.classList.toggle('chosen', !!pick.value);
    pick.title = pick.value ? 'Your choice. The first in the list goes with the sound above.' : `Goes with ${sound.room}`;
    pick.onchange = () => {
      if (pick.value) sound.colors[c.name] = pick.value;
      else delete sound.colors[c.name];
      saveSound();
      pick.blur();
      renderSounds();
      ask('POST', '/api/panic').catch(() => {}); // play what's held again, in the new sound
      window.scenes?.draw();
    };
    row.append(pick);
    const only = el('<button class="solo" type="button"></button>');
    only.append(icon('solo'));
    only.disabled = !c.enabled;
    only.setAttribute('aria-pressed', alone);
    only.setAttribute('aria-label', `Solo ${c.name.replace(/_/g, ' ')}`);
    only.title = alone ? 'Hear every color again' : `Hear only ${c.name.replace(/_/g, ' ')} (hold Shift to add it to others)`;
    only.onclick = (e) => {
      const rest = e.shiftKey ? solo.filter((n) => n !== c.name) : [];
      setSolo(alone ? rest : [...rest, c.name]);
      renderSounds();
      if (sound.output === 'midi') ask('POST', '/api/panic').catch(() => {}); // ends what's hushed, and starts the rest again
    };
    row.append(only);
    if (c.taught) {
      const gone = el('<button class="forget" type="button">×</button>');
      gone.title = `Forget ${c.name.replace(/_/g, ' ')}`;
      gone.setAttribute('aria-label', gone.title);
      gone.onclick = () => forget(c.name);
      row.append(gone);
    }
    return row;
  }));
  if (at) box.querySelector(`[data-color="${at.closest('[data-color]').dataset.color}"] button${at.matches('.solo') ? '.solo' : ''}`)?.focus({ focusVisible: at.matches(':focus-visible') });
  const offs = settings.colors.filter((c) => !c.enabled && isPlain(c));
  $('colors-off').replaceChildren(...(offs.length ? ['Also off:', ...offs.map((c) => square(c, 'Turn on'))] : []));
}

// ---- MIDI ports ----
// Notes go to the port each color is set to, matched like the desktop app:
// the exact name first, then any port whose name contains it.

let midi = null;
const missing = new Set();
function midiPort(name) {
  const ports = [...midi.outputs.values()];
  const low = name.toLowerCase();
  return ports.find((p) => p.name === name) || ports.find((p) => p.name.toLowerCase().includes(low));
}

const held = new Map(); // notes on at the ports, by layer, port and note
function letGo(key) {
  const h = held.get(key);
  held.delete(key);
  if (![...held.values()].some((x) => x.out === h.out && x.status === h.status && x.a === h.a)) h.out.send([h.status & 0x0f | 0x80, h.a, 0]);
}
// endNotes ends what a layer has on at the ports.
function endNotes(l) {
  for (const [key, h] of held) if (h.layer === l) letGo(key);
}
function sendMidi({ port, status, a, b }, l) {
  const [set, snd, solos] = l === front ? [settings, sound, solo] : [l.settings, l.sound, l.solo1 || []];
  const out = midi && midiPort(port);
  if (!out) {
    if (midi && !missing.has(port)) { missing.add(port); midiNote(); }
    return;
  }
  const kind = status & 0xf0;
  const key = `${l.id}/${port}/${status & 0x0f}/${a}`;
  if (kind === 0x80 || (kind === 0x90 && !b)) { // another layer may be playing the same one
    if (held.has(key)) letGo(key);
    return;
  }
  if (kind === 0x90 && (sound.muted || hushed(l) || (solos.length && !solos.includes(colorOf(port, set))))) return;
  if (status === 0xb0 && a === 20 && port === set.beat.port) return; // glitches are the built-in sound's
  if (kind === 0x90) { // the beat's level is in its notes already
    b = Math.min(127, Math.round(b * l.level * (port === set.beat.port ? 1 : snd.levels?.[colorOf(port, set)] ?? 1)));
    if (!b) return;
    held.set(key, { out, status, a, layer: l });
  }
  out.send(kind === 0xd0 ? [status, a] : [status, a, b]);
}

function midiNote(text) {
  $('midi-note').textContent = text ?? (sound.output !== 'midi' || !midi ? ''
    : missing.size ? `No MIDI port for: ${[...missing].join(', ')}.`
      : `${midi.outputs.size} MIDI port${midi.outputs.size === 1 ? '' : 's'} found. Each color plays on the port with its name.`);
}

async function setOutput(output) {
  worker.postMessage({ type: 'again' });
  await ask('POST', '/api/panic').catch(() => {}); // end notes where they started
  for (const key of held.keys()) letGo(key);
  for (const l of [{ synth }, ...everyone()]) l.synth?.silence();
  sound.output = output;
  midiNote();
  if (output === 'midi' && !midi) {
    try {
      if (!navigator.requestMIDIAccess) throw new Error("This browser can't send MIDI. Chrome and Edge can.");
      midi = await navigator.requestMIDIAccess();
      midi.onstatechange = () => { missing.clear(); midiNote(); };
      midiNote();
    } catch (err) {
      sound.output = 'builtin';
      midiNote(err.name === 'NotAllowedError' || err.name === 'SecurityError'
        ? 'MIDI is blocked. Allow it for this page in your browser, then try again.' : err.message);
    }
  }
  $('output').value = sound.output;
  if (settings) renderSounds();
  saveSound();
  worker.postMessage({ type: 'again' });
  await ask('POST', '/api/panic').catch(() => {}); // it has to hear what the wires are doing
}
$('output').onchange = (e) => setOutput(e.target.value);
if (sound.output === 'midi') { sound.output = 'builtin'; setOutput('midi'); }

// ---- settings file ----

$('load-settings').onclick = () => $('settings-file').click();
$('settings-file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const was = { settings: alone(), layer: front.id, ...(song && { own: settings.wires, song: song.wires }) };
    const next = await ask('PUT', '/api/settings', JSON.parse(await file.text()));
    // It's the open layer's. With more of them, its wires for the whole song go
    // to Master, in place of the ones about this layer there.
    settings = next;
    shareSong();
    if (song) {
      const [between, whole] = splitWires(song.wires);
      const kept = without(front, whole);
      const more = toSong(front, splitWires(next.wires)[1]).split('\n').filter((line) => !kept.split('\n').includes(line));
      Object.assign(song, { wires: [between, kept, ...more].filter((t) => t.trim()).join('\n'), code: '' });
    }
    store.set(SETTINGS_KEY, JSON.stringify(next));
    store.set(BEFORE_FILE, JSON.stringify(was));
    keepNow(); // or the layers as they were would be put back over it
    location.reload(); // the panel reads the new settings from the start
  } catch (err) {
    $('file-note').textContent = err instanceof SyntaxError ? "That isn't a Synesthesia settings file." : err.message;
  }
};
// After a settings file is loaded, there's a way back.
function offerBack() {
  const was = store.get(BEFORE_FILE);
  const notice = $('notice');
  if (!was || !notice.hidden) return;
  const button = (text, onclick) => Object.assign(document.createElement('button'), { type: 'button', className: 'chip-btn', textContent: text, onclick });
  const done = () => { try { localStorage.removeItem(BEFORE_FILE); } catch { /* nothing kept */ } notice.hidden = true; };
  notice.replaceChildren('Your settings file is loaded. ', button('Go back', async () => {
    const got = JSON.parse(was);
    const { settings: before, layer, own, song: wires } = got.settings ? got : { settings: got }; // it used to be just the settings
    if (layers.some((l) => l.id === layer)) await window.platform.layers.select(layer);
    if (song && wires !== undefined) {
      Object.assign(song, { wires, code: '' });
      before.wires = own;
    }
    await window.platform.api('PUT', '/api/settings', before);
    done();
    location.reload();
  }), ' ', button('Keep it', done));
  notice.hidden = false;
}
$('save-settings').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(alone(), null, 2)], { type: 'application/json' }));
  link.download = 'chromesthesia.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

renderMute();
rest(0);
showPlay();
ask('GET', '/api/settings').then(async (s) => {
  settings ||= s;
  showPhoto(board.canvas);
  while (!window.scenes || !window.sheet || !window.wires || !window.panel) await new Promise((r) => { setTimeout(r, 20); });
  window.panel.use(shown());
  await window.scenes.begin();
  await restoreStack();
  window.scenes.resumed();
  await window.scenes.open();
  offerBack();
}).catch(() => {}); // a crash has said so already
$('more-settings').after(el('<p id="legal" class="muted">© 2024–2026 <a href="https://zachisntdead.com/">Zach Gastley</a> · <a href="https://github.com/zgastley/synesthesia">Source</a> · <a href="licenses.txt">Licenses</a></p>'));

// Light or dark: the player's pick, or whichever the computer is set to.
{
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const show = () => {
    const pick = store.get('theme');
    const is = pick === 'light' || pick === 'dark' ? pick : dark.matches ? 'dark' : 'light';
    document.documentElement.style.colorScheme = is;
    const b = $('theme');
    b.replaceChildren(icon(is === 'dark' ? 'moon' : 'sun'));
    b.title = b.ariaLabel = is === 'dark' ? 'Switch to light' : 'Switch to dark';
    b.onclick = () => { store.set('theme', is === 'dark' ? 'light' : 'dark'); show(); };
  };
  dark.addEventListener('change', show);
  show();
}
DEV: window.platform.debug = { spots: () => spots, get master() { return master; }, get synth() { return synth; }, handlers, small, sound, deck, board, restartSound, get paused() { return paused; } }; // for tests and the console
})();
