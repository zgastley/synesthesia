// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Scenes: how everything sounds, one tap away. A mode is how shapes play, and
// leaves the player's drawing and wires alone. An example is a whole piece,
// with a drawing and wires, in one of the modes. The rest are the player's
// own. A link can carry one to somebody else.
(() => {
'use strict';
const $ = (id) => document.getElementById(id);
const KEY = 'chromesthesia-scenes';
const NOW_KEY = 'chromesthesia-scene-now'; // which one is picked
const { platform } = window;

// What a scene holds. Colors and detection stay out: they fit a camera and a
// room, not a piece of music.
const PARTS = ['arrangement', 'band', 'play', 'harmony', 'compose', 'tempo', 'wires', 'beat'];

// Modes: changes to the starting settings. names is the colors in the
// picture, the biggest first.
const MODES = {
  Drift: { room: 'Dusk', about: (camera) => (camera ? 'Each thing holds its note while it’s in view, and bends as it moves.' : 'Each shape holds its note while the line is on it.'),
    set: () => ({ beat: { style: 'halftime', busy: 0.4, swing: 0.15, level: 0.5 } }) },
  Band: { room: 'Tape', about: () => 'Each color is a player: the biggest get chords, broken chords and bass, the rest melody.',
    set: (names) => ({
      beat: { style: 'boombap', busy: 0.5, swing: 0.35, level: 0.6 }, tempo: { bpm: 92 }, compose: { enabled: true, progression: 'I vi IV V', bars_per_chord: 1 },
      arrangement: 'band', band: { roles: parts(names), parts: { ...fresh.band.parts, drum: { ...fresh.band.parts.drum, grid_div: 2, repeat_beats: 2 } } },
    }) },
  Pulse: { room: 'Night', about: () => 'Short notes repeat in time for as long as a shape plays, over darker chords.',
    set: () => ({
      beat: { style: 'trap', busy: 0.6, swing: 0, level: 0.7 }, tempo: { bpm: 112 }, compose: { enabled: true, progression: 'i bVI bVII i', bars_per_chord: 2 }, harmony: { scale: 'Minor' },
      play: { mode: 'pulse', timing: 'grid', grid_div: 4, repeat_beats: 0.5, note_length_ms: 180 },
    }) },
  Pluck: { room: 'Timber', about: (camera) => (camera ? 'One short note each time something appears or moves, in time.' : 'Each shape plays one short note, in time, and lets it ring.'),
    set: () => ({
      beat: { style: 'bossa', busy: 0.5, level: 0.55 }, tempo: { bpm: 104 }, compose: { enabled: true, progression: 'I V vi IV', bars_per_chord: 1 },
      play: { mode: 'pulse', timing: 'grid', grid_div: 4, repeat_beats: 0, note_length_ms: 450 },
    }) },
  Chords: { room: 'Sunday', about: () => 'Each shape is a whole chord. Where it sits picks which one.',
    set: () => ({
      beat: { style: 'brushes', busy: 0.5, swing: 1, level: 0.6 }, tempo: { bpm: 84 }, compose: { enabled: false },
      arrangement: 'band', band: { roles: every('pad'), parts: fresh.band.parts },
    }) },
  Drums: { room: 'Vinyl', about: () => 'Each shape is a drum: big ones thump, middling ones snap, small ones tick. Blue plays the bass.',
    set: () => ({
      beat: { style: 'shaker', busy: 0.5, swing: 0.2, level: 0.5 }, tempo: { bpm: 96 }, compose: { enabled: true, progression: 'i bVI bVII i', bars_per_chord: 1 }, harmony: { scale: 'Minor' },
      arrangement: 'band', band: { roles: { ...every('drum'), Blue: 'bass' }, parts: fresh.band.parts },
    }) },
};
const every = (part) => Object.fromEntries(Object.keys(fresh.band.roles).map((n) => [n, part]));

// Examples: a mode, a drawing (Board.EXAMPLES), wires, and anything else that
// differs from the mode. a is the color its wires are about: cast on its own
// drawing, or one that's in the picture.
const EXAMPLES = {
  Moonrise: { mode: 'Drift', cast: 'Yellow', about: (camera) => (camera ? 'Lift things to make them louder. One color throws an echo.' : 'The hills swell as the line climbs them, and each star throws an echo.'),
    wires: (a, camera) => `# ${camera ? 'Higher is louder' : 'The hills swell as the line climbs them'}
any.${camera ? 'height' : 'thickness'} -> all.loudness 0.35..1
# Each time ${a} comes round
${a}.appears -> echo 0..0.7` },
  Street: { mode: 'Band', cast: 'Red', about: (camera) => `${camera ? 'Lift things' : 'Taller houses'} and the drums get busier. One color sets off a drum fill.`,
    wires: (a) => `# Higher makes the drums busier
any.height -> beat.busy 0.3..0.9
# Each time ${a} comes round
${a}.appears -> beat.fill
# Swells every 8 bars
wave(32) -> all.brightness 0.4..0.9` },
  Starlight: { mode: 'Pulse', cast: 'Blue', about: (camera) => (camera ? 'It opens up and closes again every 4 bars. One color changes the chord.' : 'It opens up as the line moves right, then drops. Blue changes the chord.'),
    wires: (a, camera) => (camera ? `wave(16) -> all.brightness 0.15..1
wave(16) -> echo 0.5..0
${a}.appears -> chord.next  # New chord` : `playhead.across -> all.brightness 0.15..1  # Build-up
playhead.across -> echo 0.5..0  # Build-up
${a}.appears -> chord.next  # New chord`) },
  Raindrops: { mode: 'Pluck', cast: 'Red', about: (camera) => (camera ? 'Lower things echo more. One color changes the chord.' : 'Drops echo more the further they fall. The mushroom changes the chord.'),
    wires: (a) => `# The further it falls, the more it echoes
any.height -> echo 0.7..0
# Each time ${a} comes round
${a}.appears -> chord.next` },
  'Stained glass': { mode: 'Chords', cast: 'Red', about: (camera) => (camera ? 'Held chords that slowly brighten and dim. Lift things to make them louder.' : 'Held chords that slowly brighten and dim, louder where the glass is tall.'),
    wires: (_, camera) => `# Slowly brighter and dimmer
wave(16) -> all.brightness 0.25..0.9
any.${camera ? 'height' : 'thickness'} -> all.loudness 0.5..1` },
  'Drum machine': { mode: 'Drums', scan: 8, cast: 'Blue', about: (camera) => (camera ? 'Show things to play drums. Every 8 beats the beat breaks for a moment.' : 'Every shape is a hit: drag them about to write a beat. Every 8 beats it breaks for a moment.'),
    wires: () => `# The beat breaks for a moment
every(8) -> beat.glitch 0..0.7
wave(16) -> all.brightness 0.3..0.9` },
  'Record player': { mode: 'Drift', cast: 'White', scan: 8, lock: true, room: 'Tape', about: (camera) => (camera ? 'Wave things about: faster is brighter, with more echo.' : 'Hold the picture and pull it back and forth, like a DJ with a record. Faster is brighter, with more echo.'),
    also: { beat: { style: 'boombap', busy: 0.7, swing: 0.3, level: 0.75 }, tempo: { bpm: 88 }, play: { mode: 'hold' } },
    wires: (a, camera) => `# ${camera ? 'Wave things about' : 'Pull the picture back and forth'}: faster is brighter
${camera ? 'any' : 'playhead'}.speed -> all.brightness 0.4..1
${camera ? 'any' : 'playhead'}.speed -> echo 0..0.6
# Each time ${a} comes round
${a}.appears -> chord.next` },
};
// An example goes by 'eg:' and its name, so it can't be taken for a mode.
const example = (name) => (name.startsWith('eg:') && Object.hasOwn(EXAMPLES, name.slice(3)) ? EXAMPLES[name.slice(3)] : null);
const made = (name) => example(name) || (Object.hasOwn(MODES, name) ? MODES[name] : null);

// parts gives the biggest colors in the picture the parts that carry a band,
// so it's never just a melody with nothing under it.
const parts = (names) => {
  const usual = { ...fresh.band.roles };
  if (names.length < 2) return usual;
  for (const n of Object.keys(usual)) usual[n] = 'off';
  names.forEach((n, i) => { usual[n] = ['pad', 'arp', 'bass', 'lead', 'color', 'arp'][i] || 'lead'; });
  return usual;
};

// The player's scenes. Another window may have saved some since, so what's
// changed here goes on top of what's kept, not in its place.
const stored = () => {
  try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY)) || {}).filter(([, s]) => s?.settings)); } catch { return {}; }
};
let mine = stored();
let seen = { ...mine }; // as kept when last looked at
function keep() {
  const theirs = stored();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const added = Object.entries(theirs).filter(([k, s]) => !Object.hasOwn(mine, k) && !same(s, seen[k]));
  for (const k of Object.keys(mine)) {
    if (!same(mine[k], seen[k])) continue; // changed here
    if (Object.hasOwn(theirs, k)) mine[k] = theirs[k];
    else delete mine[k];
  }
  for (const [k, s] of added) mine[k] = s;
  try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { platform.notKept(); }
  seen = { ...mine };
}
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  mine = stored();
  seen = { ...mine };
  if (active.startsWith('mine:') && !Object.hasOwn(mine, active.slice(5))) active = '';
  draw();
});
const GUEST_KEY = 'chromesthesia-before-link';

let active = ''; // the scene last tapped
let activeKey = ''; // how it was then, to notice changes
let befores = []; // for Undo, the latest last
let guest = null; // the player's own, while a shared link is open
let gone = null; // the last scene deleted
let fresh = null; // the starting settings
let last = 'Moonrise'; // the example last picked
let stock = null; // the wires it put in; any others are the player's
let stockBeat = null; // and the beat it put in, as text
let kept = null; // the scene just picked, and which of the player's things it left alone
// The player's own beat stays when the mode changes: one they chose, or turned off.
const theirBeat = () => JSON.stringify(platform.state().settings.beat) !== (stockBeat ?? JSON.stringify(fresh.beat));
const theirWires = () => platform.state().settings.wires !== stock;
const theirDrawing = () => !!platform.drawing() && !platform.plainDrawing();
const stocked = (stay) => {
  const { wires, beat } = platform.state().settings;
  if (!stay.wires) stock = wires;
  if (!stay.beat) stockBeat = JSON.stringify(beat);
};

function capture() {
  const { settings, sound, scan } = platform.state();
  const s = {};
  for (const p of PARTS) s[p] = settings[p];
  return structuredClone({ settings: s, room: sound.room, colors: sound.colors, kit: sound.kit, boxes: sound.boxes, levels: sound.levels, scan, cameraScan: sound.cameraScan, echo: sound.echo, space: sound.space, wear: sound.wear, shape: sound.shape, lock: !!sound.lock, off: settings.colors.filter((c) => !c.enabled).map((c) => c.name) });
}
// The player's own scenes keep the drawing too, when there is one.
// Notes written in the code go with them.
const complete = () => { const c = capture(); c.settings.wires = platform.wiresAlone(); return c; }; // with what's in Master for it
const withDrawing = () => ({ ...complete(), ...(platform.drawing() && { drawing: structuredClone(platform.drawing()) }), ...(window.sheet.notes() && { notes: window.sheet.notes() }) });
const renoted = () => !!mine[active.slice(5)] && active.startsWith('mine:') && !window.sheet.sameNotes(mine[active.slice(5)].notes || '');
let activeDrawing = ''; // and its drawing, if it keeps one
const settle = () => {
  activeKey = JSON.stringify(capture());
  activeDrawing = mine[active.slice(5)]?.drawing && platform.drawing() ? JSON.stringify(platform.drawing()) : '';
};
const same = () => !!activeKey && !window.desk.diff(JSON.parse(activeKey), capture(), true).length
  && (!activeDrawing || !platform.drawing() || JSON.stringify(platform.drawing()) === activeDrawing) && !renoted();

// pick plays a scene by its button. all takes everything in it, even wires or
// a beat that would stay.
async function pick(name, all = false) {
  const own = name.startsWith('mine:');
  fresh ||= await platform.api('GET', '/api/fresh');
  const { settings: { wires, beat }, sound } = platform.state();
  const keepWires = !all && sound.keepWires;
  const stay = own ? { wires: keepWires } : example(name) ? { wires: keepWires } : { wires: theirWires(), drawing: true, beat: !all && theirBeat() };
  if (example(name)) last = name.slice(3);
  let scene = own ? mine[name.slice(5)] : await ready(name, stay);
  const its = own ? scene : await ready(name, { ...stay, beat: false, wires: !example(name) && stay.wires });
  if (own && stay.wires) scene = { ...scene, boxes: undefined, settings: { ...scene.settings, wires } };
  await apply(scene, name);
  if (!own) stocked(stay);
  kept = stay.wires && its.settings.wires !== wires ? { name, what: 'wires' } : stay.beat && JSON.stringify(its.settings.beat) !== JSON.stringify(beat) ? { name, what: 'beat' } : null;
  draw();
  platform.play();
}

async function apply(scene, name, song = name, link = false) {
  kept = null;
  // Undo brings a drawing back only if this replaces it, on camera too.
  const { shapes, song: was } = platform.board();
  // Picking the same one twice changes nothing, so Undo still goes back to before the first.
  const redrawn = scene.drawing && platform.drawing() && JSON.stringify(scene.drawing) !== JSON.stringify(platform.drawing());
  const again = !link && name === active && same() && !redrawn;
  const from = { scene: { ...capture(), ...((scene.drawing || link) && { drawing: structuredClone(shapes) }) }, notes: window.sheet.notes(), name: active, song: was, shown: !!platform.drawing(), activeKey, activeDrawing, stock, stockBeat, last };
  if (link && !guest) {
    guest = { ...from, scene: { ...from.scene, settings: complete().settings }, layer: platform.layers.front().id };
    befores = [];
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(guest)); } catch { platform.notKept(); }
  } else if (!again) befores = [...befores.slice(-29), from];
  if (!again) lost = active && !same() ? window.desk.diff(JSON.parse(activeKey), capture(), true) : null;
  await platform.applyScene(scene);
  // On the camera or a photo, a scene changes the sound and leaves the picture.
  if (scene.drawing && (platform.drawing() || link)) platform.openDrawing(scene.drawing, song);
  active = name;
  window.sheet.use(scene.notes);
  settle();
  // Show what it did: the controls it moved light up, and it says so.
  if (!again) {
    did = window.desk.diff(from.scene, capture());
    window.desk.flash(did);
    lost = lost?.filter((c) => did.some((m) => m.id === c.id)); // not what it left alone
  }
  draw();
}

// goBack undoes the last scene. Edits that weren't saved then still aren't.
async function goBack() {
  const b = befores.pop();
  if (b) await restore(b);
}
// goHome leaves a shared link for what was here before it.
async function goHome() {
  const b = guest;
  forgetGuest();
  if (b && b.layer !== platform.layers.front().id) { // it was another layer's
    if (platform.layers.list().some((l) => l.id === b.layer)) await platform.layers.select(b.layer);
    else await platform.layers.add();
  }
  befores = [];
  if (b) await restore(b);
}
function forgetGuest() {
  guest = null;
  try { localStorage.removeItem(GUEST_KEY); } catch { /* nothing kept */ }
  $('notice').hidden = true;
}
function showGuest(first = false) {
  $('notice').hidden = !guest;
  if (guest) $('notice').replaceChildren(`Someone shared this with you.${first ? ' Press Play.' : ''} `, chip('Go back to mine', null, '', goHome), ' ', chip('Keep this', null, 'Stay with it. Save yours first if you want it again', forgetGuest));
}
async function restore(b) {
  did = lost = kept = null;
  await platform.applyScene(b.scene);
  stock = b.stock ?? stock;
  stockBeat = b.stockBeat ?? null;
  last = b.last ?? last;
  if (b.scene.drawing) platform.openDrawing(b.scene.drawing, b.song, b.shown);
  window.sheet.use(b.notes);
  ({ name: active, activeKey, activeDrawing } = b);
  if (active.startsWith('mine:') && !Object.hasOwn(mine, active.slice(5))) active = ''; // deleted since
  draw();
}

// ready makes up a mode or an example. stay says what is the player's own, and
// stays: wires, beat or drawing.
async function ready(name, stay) {
  fresh ||= await platform.api('GET', '/api/fresh');
  const eg = example(name);
  const mode = eg ? MODES[eg.mode] : MODES[name];
  const now = platform.state();
  const camera = !platform.photo();
  const drawing = eg && platform.drawing() && !stay.drawing ? platform.exampleDrawing(name.slice(3)) : null;
  const names = drawing ? biggest(drawing) : platform.inView();
  const changes = { ...mode.set(names), ...eg?.also };
  const settings = {};
  for (const p of PARTS) {
    const base = structuredClone(fresh[p]);
    settings[p] = p in changes ? (typeof base === 'object' ? { ...base, ...changes[p] } : changes[p]) : base;
  }
  if (stay.beat) settings.beat = structuredClone(now.settings.beat);
  // Wires stay with a mode, but an example's nobody has changed fit the picture.
  const from = eg || EXAMPLES[last];
  const a = names.includes(from.cast) || !names.length ? from.cast : names[0];
  settings.wires = stay.wires ? now.settings.wires : from.wires(window.wires.token(a), camera);
  return { settings, room: eg?.room || mode.room, colors: {}, kit: now.sound.kit, levels: now.sound.levels, scan: eg?.scan || 16, lock: !!eg?.lock, ...(drawing && { drawing }) };
}

// biggest is the colors of a drawing that are on, most first, as platform.inView
// has them once it's been looked at.
function biggest(drawing) {
  const size = new Map();
  for (const { color, w, h } of drawing) size.set(color, (size.get(color) || 0) + w * h);
  const on = new Set(platform.state().settings.colors.filter((c) => c.enabled).map((c) => c.name));
  return [...size].filter(([name]) => on.has(name)).sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

// A new picture has other colors. A mode or example nobody has changed
// adapts to them; anything the player made is left alone.
async function pictureChanged() {
  if (made(active) && same()) {
    const was = capture();
    const stay = { wires: theirWires(), beat: theirBeat(), drawing: theirDrawing() };
    const scene = await ready(active, stay);
    await platform.applyScene(scene);
    if (scene.drawing && platform.drawing() && JSON.stringify(scene.drawing) !== JSON.stringify(platform.drawing())) platform.openDrawing(scene.drawing, active);
    stocked(stay);
    settle();
    if (begun) window.desk.flash(window.desk.diff(was, capture())); // its wires now follow other colors
    draw();
  }
}

// begin marks the starting settings as the first scene.
async function begin() {
  fresh = await platform.api('GET', '/api/fresh');
  const { settings } = platform.state();
  const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
  let now = null;
  try {
    now = parsed(localStorage.getItem(NOW_KEY));
    guest = parsed(localStorage.getItem(GUEST_KEY));
  } catch { /* none kept */ }
  if (!guest?.scene?.settings) guest = null;
  if (guest) guest.layer = platform.layers.front().id; // the only one there is yet
  if (now?.gone?.scene?.settings) gone = now.gone;
  if (PARTS.every((p) => JSON.stringify(settings[p]) === JSON.stringify(fresh[p]))) {
    active = 'eg:Moonrise';
    stock = settings.wires;
    settle();
    await pictureChanged();
  } else { // carry on from the last visit
    const old = now && now.stockBeat === undefined; // from before there were examples
    if (now?.activeKey && JSON.stringify(parsed(now.activeKey)?.settings) && (made(String(now.active)) || (old && now.active === 'Scratch') || mine[String(now.active).slice(5)])) {
      ({ active, activeKey, activeDrawing } = now);
      stockBeat = now.stockBeat ?? null;
      stock = now.stock ?? (active.startsWith('mine:') ? null : parsed(activeKey).settings.wires);
      platform.board().song = now.song || '';
      if (Object.hasOwn(EXAMPLES, now.last)) ({ last } = now);
      const eg = { Drift: 'Moonrise', Band: 'Street', Pulse: 'Starlight', Scratch: 'Record player' }[active];
      if (old && eg) {
        if (same()) { last = eg; active = `eg:${eg}`; } else if (active === 'Scratch') active = '';
        await pictureChanged();
      }
    }
  }
  begun = true;
  showGuest();
  window.addEventListener('hashchange', open); // a link pasted into this tab
  draw();
}

const chip = (text, pressed, title, onclick) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip-btn';
  b.textContent = text;
  if (pressed !== null) b.setAttribute('aria-pressed', pressed);
  if (title) b.title = title;
  b.onclick = onclick;
  return b;
};

let naming = false;
// Drawing makes the buttons afresh, and a click on one that's gone is lost. So
// while one is held down (which can end typing elsewhere), drawing waits.
let pressing = false;
let owed = false;
window.addEventListener('pointerdown', (e) => { pressing = !!e.target.closest?.('#scenes, #scene-tools, #notice'); }, true);
for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { pressing = false; if (owed) setTimeout(draw); }, true);
let did = null; // what the scene just picked changed
let lost = null; // changes by hand that it replaced
let begun = false;
function draw() {
  window.sheet?.refresh();
  window.layers?.draw(); // the rows say which mode plays
  if (naming || !begun) return;
  if (pressing) { owed = true; return; }
  owed = false;
  try { localStorage.setItem(NOW_KEY, JSON.stringify({ active, activeKey, activeDrawing, stock, stockBeat, last, song: platform.board().song, gone })); } catch { /* private window */ }
  const changed = active && !same();
  const own = active.startsWith('mine:') && active.slice(5);
  const row = (text, ...chips) => {
    const e = Object.assign(document.createElement('div'), { className: 'chips' });
    e.append(Object.assign(document.createElement('h2'), { textContent: text }), ...chips);
    return e;
  };
  const camera = !platform.photo();
  $('scenes').replaceChildren(
    row('Modes', ...Object.keys(MODES).map((n) => chip(n, active === n || example(active)?.mode === n, MODES[n].about(camera), () => pick(n)))),
    row('Examples', ...Object.keys(EXAMPLES).map((n) => chip(n, active === `eg:${n}`, EXAMPLES[n].about(camera), () => pick(`eg:${n}`)))),
    row('My scenes',
      ...Object.keys(mine).map((n) => chip(n, active === `mine:${n}`, 'Your scene', () => pick(`mine:${n}`))),
      chip('+ Save this', null, 'Keep everything as it is now, with your wires and drawing', save)),
  );
  const tools = [];
  $('scene-about').textContent = made(active)?.about(camera) || (own ? `Your scene${mine[own].drawing ? ', with its drawing' : ''}.` : 'Your own mix. Save it to come back to it.');
  // Each change is a way to the control that holds it.
  const say = (text, list = [], after = '') => {
    const p = Object.assign(document.createElement('span'), { className: 'muted', textContent: text });
    list.forEach((c, i) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'change', textContent: c.id === 'off' ? c.name : c.is && c.was !== c.is ? `${c.name.toLowerCase()} ${c.is}` : c.name.toLowerCase(), title: 'Show me' });
      b.onclick = () => window.desk.show(c.id);
      p.append(i ? ' · ' : ' ', b);
    });
    p.append(after);
    tools.push(p);
  };
  if (changed) {
    const yours = window.desk.diff(JSON.parse(activeKey), capture(), true);
    if (yours.length) say('You changed:', yours);
    else say(renoted() ? 'You changed your notes in the code.' : 'You changed the drawing.');
  } else if (did?.length) {
    // Scenes leave your colors as they are, so say if one is missing.
    const { off } = capture();
    const quiet = off.filter((n) => { const c = platform.state().settings.colors.find((x) => x.name === n).rgb; return Math.max(...c) - Math.min(...c) >= 40; });
    const still = quiet.length ? ` ${quiet.join(' and ')} ${quiet.length > 1 ? 'are' : 'is'} still off.` : '';
    say('It set:', did, lost?.length ? `. That replaced your ${lost.map((c) => c.name.toLowerCase()).join(', ')}; Undo brings ${lost.length > 1 ? 'them' : 'it'} back.${still}` : still && `.${still}`);
  }
  if (kept?.name === active) {
    say(`Your ${kept.what} stayed${kept.what === 'wires' ? ', because Keep is on' : ''}.`);
    tools.push(chip(`Use ${own ? `the ones in “${own}”` : `${active.replace('eg:', '')}’s`} instead`, null, 'Undo brings yours back', () => pick(active, true)));
  }
  if (own && changed) tools.push(chip(`Update “${own}”`, null, '', () => {
    const next = { ...(mine[own].drawing && { drawing: mine[own].drawing }), ...withDrawing() };
    // Its wires for the whole song stayed out of this layer, so they aren't gone.
    const its = platform.wiresAlone(true);
    if (!platform.ofSong(its)) next.settings.wires = [its, platform.ofSong(mine[own].settings.wires || '')].filter(Boolean).join('\n');
    mine[own] = next;
    keep(); settle(); draw(); }));
  if (own && mine[own].drawing && !platform.drawing()) tools.push(chip('Open its drawing', null, 'Go to the canvas', () => { platform.openDrawing(mine[own].drawing, active); settle(); draw(); }));
  if (befores.length) tools.push(chip('Undo', null, 'Back to how it was before the last scene', goBack));
  if (gone) tools.push(chip(`Bring back “${gone.name}”`, null, 'The scene you deleted', bringBack));
  if (own) { // off to the side, away from what's used while playing
    const aside = document.createElement('span');
    aside.className = 'aside';
    tools.push(aside);
    aside.append(chip('Rename', null, '', () => name(own)), chip('Delete', null, '', () => {
      gone = { name: own, scene: mine[own], at: Object.keys(mine).indexOf(own), activeKey, activeDrawing };
      delete mine[own];
      keep();
      active = '';
      draw();
    }));
  }
  [...$('scenes').querySelectorAll('button')].slice(0, -1).forEach((b, i) => { b.dataset.scene = ''; if (i < 9) b.title += ` (press ${i + 1})`; });
  $('scene-tools').replaceChildren(...tools);
  window.desk.draw();
  $('room-pick').firstChild.textContent = platform.state().sound.room;
  for (const b of document.querySelectorAll('#rooms [data-room]')) b.setAttribute('aria-pressed', b.dataset.room === platform.state().sound.room);
}

function bringBack() {
  const { name: id, scene, at } = gone;
  let to = id;
  for (let n = 2; Object.hasOwn(mine, to); n++) to = `${id} ${n}`;
  const all = Object.entries(mine);
  all.splice(at, 0, [to, scene]);
  mine = Object.fromEntries(all);
  keep();
  if (!active) ({ activeKey, activeDrawing } = gone);
  active ||= `mine:${to}`;
  gone = null;
  draw();
}

function save() {
  let n = 1;
  while (mine[`Scene ${n}`]) n++;
  const id = `Scene ${n}`;
  mine[id] = withDrawing();
  keep();
  did = lost = null;
  active = `mine:${id}`;
  if (mine[id].drawing) platform.board().song = active;
  settle();
  draw();
  name(id);
}

// name swaps a scene's button for a text box. It's saved already, so leaving
// the box at any time is fine.
function name(id) {
  const b = [...$('scenes').querySelectorAll('button')].find((x) => x.title.startsWith('Your scene') && x.textContent === id);
  if (!b) return; // another is being named
  const box = Object.assign(document.createElement('input'), { type: 'text', value: id, maxLength: 24, className: 'scene-name' });
  box.setAttribute('aria-label', 'Scene name');
  naming = true;
  b.replaceWith(box);
  box.focus();
  box.select();
  const done = (ok) => {
    if (!naming) return;
    naming = false;
    if (!Object.hasOwn(mine, id)) { draw(); return; } // deleted meanwhile
    const to = box.value.trim();
    if (ok && to !== id && (to in mine)) { // constructor and the like are there too
      $('notice').replaceChildren(Object.hasOwn(mine, to) ? `You already have a scene called “${to}”, so this one is still “${id}”.` : `“${to}” can’t be a name, so this one is still “${id}”.`);
      $('notice').hidden = false;
      clearTimeout($('notice').timer);
      $('notice').timer = setTimeout(showGuest, 6000);
    } else if (ok && to && to !== id) {
      mine = Object.fromEntries(Object.entries(mine).map(([k, v]) => [k === id ? to : k, v]));
      keep();
      active = `mine:${to}`;
      platform.board().renamed(`mine:${id}`, active);
      for (const b of [...befores, guest]) if (b?.name === `mine:${id}`) b.name = active;
    }
    draw();
  };
  box.onblur = () => done(true);
  box.onkeydown = (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
}

// The list of sounds opens in place, and stays open to try one after another.
const listRooms = (open) => {
  $('rooms').hidden = !open;
  $('sounds-pane').classList.toggle('picking', open);
  $('room-pick').setAttribute('aria-expanded', open);
};
const pickRoom = async (room) => { await platform.pickRoom(room); draw(); };
$('rooms').append(...platform.rooms.map((room) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'room' });
  b.append(Object.assign(document.createElement('b'), { textContent: room }), Object.assign(document.createElement('span'), { textContent: platform.roomAbout(room) }));
  b.dataset.room = room;
  b.onclick = () => (platform.state().sound.room === room ? listRooms(false) : pickRoom(room));
  return b;
}), Object.assign(document.createElement('button'), { type: 'button', id: 'rooms-done', className: 'btn', textContent: 'Done', onclick: () => listRooms(false) }));
$('room-pick').onclick = () => listRooms($('rooms').hidden);
$('room-box').onkeydown = (e) => { if (e.key === 'Escape' && !$('rooms').hidden) { e.stopPropagation(); listRooms(false); $('room-pick').focus(); } };
for (const b of document.querySelectorAll('#room-row .step')) b.onclick = () => {
  const all = platform.rooms;
  pickRoom(all[(all.indexOf(platform.state().sound.room) + Number(b.dataset.step) + all.length) % all.length]);
};

// ---- links ----
// The scene travels in the link itself, after the #, which browsers don't
// send to the server.

const pack = async (text) => {
  const bytes = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unpack = async (code) => {
  const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > 200000) throw new Error('too big');
    out.push(value);
  }
  return new Blob(out).text();
};

$('share').onclick = async () => {
  const link = `${location.origin}${location.pathname}#scene=${await pack(JSON.stringify(withDrawing()))}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { // a phone's own way of sharing
    try { await navigator.share({ title: 'Synesthesia', url: link }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const local = ['localhost', '127.0.0.1', ''].includes(location.hostname);
  let said = platform.drawing() ? 'Link copied. It opens your canvas with this sound and its wires.' : 'Link copied. It opens this sound and its wires, not your picture.';
  try { await navigator.clipboard.writeText(link); } catch { said = 'Copy this link:'; }
  const note = $('notice');
  note.replaceChildren(said + (local ? ' It only opens on this computer until the page is put online.' : ''));
  if (said.startsWith('Copy')) note.append(Object.assign(document.createElement('input'), { type: 'text', value: link, readOnly: true }));
  note.hidden = false;
  clearTimeout(note.timer);
  note.timer = setTimeout(showGuest, 12000);
};

// open plays a link's scene. It came from someone else, so only the known
// parts are used, and the instrument checks every value.
async function open() {
  if (!location.hash.startsWith('#scene=')) return;
  const code = location.hash.match(/^#scene=([\w-]*)/)[1]; // whatever follows came from the message around it
  history.replaceState(null, '', location.pathname + location.search);
  const note = $('notice');
  note.hidden = false;
  try {
    const got = JSON.parse(await unpack(code));
    const settings = {};
    for (const p of PARTS) if (p in got.settings) settings[p] = got.settings[p];
    if (typeof settings.wires !== 'string') throw new Error('no wires');
    const { errors } = await platform.api('POST', '/api/wires', { code: platform.ofLayer(settings.wires) });
    if (errors.length) throw new Error('bad wires');
    const colors = Object.fromEntries(Object.entries(got.colors || {}).filter(([, v]) => typeof v === 'string'));
    await apply({ settings, room: got.room, colors, kit: got.kit, boxes: got.boxes, levels: got.levels, scan: got.scan, cameraScan: got.cameraScan, echo: got.echo, space: got.space, wear: got.wear, shape: got.shape, lock: got.lock, off: got.off, drawing: got.drawing, notes: got.notes }, '', '', true);
    showGuest(true);
  } catch {
    note.replaceChildren("That shared link is broken or incomplete, so your own sound is still here.");
  }
}

// itsDrawing is the last example's drawing, for Start over.
const itsDrawing = () => platform.exampleDrawing(last);

// swap changes which layer the scenes are about: it returns what was so, to give
// back later.
function swap(next) {
  const was = { active, activeKey, activeDrawing, befores, stock, stockBeat, last, kept, did, lost };
  if (next) ({ active, activeKey, activeDrawing, befores, stock, stockBeat, last, kept, did, lost } = next);
  return was;
}

// label is what a layer's row says it plays: its mode, and the example or the
// player's own scene. was is what swap gave back, for a layer that's not open.
function label(was) {
  const name = was ? was.active : active;
  if (name.startsWith('mine:')) return name.slice(5);
  const eg = example(name);
  return eg ? `${eg.mode} · ${name.slice(3)}` : MODES[name] ? name : '';
}

window.scenes = { label, itsDrawing, swap, draw, open, begin, pictureChanged };
})();
