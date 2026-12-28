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
// differs from the mode. Picking one opens the canvas with its drawing, or the
// camera if it's for that (from). After that the player can play it from
// anything, which is what about and wires are told. a is the color its wires are about: cast on its own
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
Object.assign(EXAMPLES, {
  Theremin: { from: 'camera', mode: 'Drift', cast: 'Orange', room: 'Night', about: (camera) => (camera ? 'Hold up something bright, or teach it your hand. Across is the note, up is louder, and a quick move throws an echo.' : 'Across is the note, higher is louder, and speed throws an echo. It’s made for the camera.'),
    also: { beat: { style: 'off' }, tempo: { bpm: 80 } },
    wires: (a, _, taught) => `# Higher is louder and brighter
${taught ? a : 'any'}.height -> all.loudness 0.15..1
${taught ? a : 'any'}.height -> all.brightness 0.2..0.9
# A quick move throws an echo
${taught ? a : 'any'}.speed -> echo 0.1..0.8` },
  'Dance floor': { from: 'camera', mode: 'Band', cast: 'Orange', about: (camera) => (camera ? 'Move, and the drums move with you. Reach up to open the sound, and step into view for a drum fill.' : 'Faster is busier drums, and higher opens the sound. It’s made for the camera.'),
    also: { tempo: { bpm: 108 }, beat: { style: 'boombap', busy: 0.4, swing: 0.2, level: 0.75 } },
    wires: (a, _, taught) => `# The more you move, the busier the drums
${taught ? a : 'any'}.speed -> beat.busy 0.2..1
# Reach up to open the sound
${taught ? a : 'any'}.height -> all.brightness 0.25..1
# Come into view for a drum fill
${a}.appears -> beat.fill` },
});

// Layer examples: several of the examples at once, each in its own layer, with
// wires between them in Master. of is the example a layer starts from.
const STACKS = {
  'Rain on the hills': { about: 'Rain falls over slow hills. The higher the drops, the brighter the hills, and the mushroom changes the chord.',
    layers: [{ name: 'Hills', of: 'Moonrise' }, { name: 'Rain', of: 'Raindrops', level: 0.8 }],
    song: { tempo: { bpm: 92 }, compose: { enabled: true, progression: 'Imaj7 IVmaj7', bars_per_chord: 2 }, beat: { style: 'halftime', busy: 0.35, swing: 0.15, level: 0.45 } },
    wires: `# The higher the drops, the brighter the hills
rain.height -> hills.brightness 0.35..1
# The mushroom changes the chord
rain_red.appears -> chord.next
# The rain comes and goes every 8 bars
wave(32) -> rain.loudness 0.35..1` },
  'Block party': { about: 'A street, a drum machine and stained glass. Each kick ducks the glass, and the houses make the drums busier.',
    layers: [{ name: 'Drums', of: 'Drum machine', wires: 'wave(16) -> all.brightness 0.4..0.9' }, { name: 'Street', of: 'Street', level: 0.85, scan: 16 }, { name: 'Glass', of: 'Stained glass', level: 0.7 }],
    song: { tempo: { bpm: 96 }, harmony: { scale: 'Minor' }, compose: { enabled: true, progression: 'i bVI bVII i', bars_per_chord: 1 }, beat: { style: 'shaker', busy: 0.4, swing: 0.2, level: 0.45 } },
    wires: `# Each kick ducks the glass
drums_red.appears -> glass.loudness 1..0.25
# Taller houses, busier shaker
street.height -> beat.busy 0.2..0.8
# The beat breaks for a moment
every(16) -> beat.glitch 0..0.6` },
  'Slow and fast': { about: 'The same clock at three speeds: chords cross in 8 bars, stars in 4 and drops in 2. They only line up again every 8 bars.',
    layers: [{ name: 'Slow', of: 'Stained glass', scan: 32, level: 0.8 }, { name: 'Stars', of: 'Starlight', scan: 16, level: 0.75, wires: 'any.thickness -> all.loudness 0.5..1' }, { name: 'Drops', of: 'Raindrops', scan: 8, level: 0.65, wires: 'any.height -> echo 0.6..0' }],
    song: { tempo: { bpm: 108 }, harmony: { scale: 'Minor' }, compose: { enabled: true, progression: 'i bVII bVI bVII', bars_per_chord: 2 }, beat: { style: 'off' } },
    wires: `# The slow line opens up the stars
slow.across -> stars.brightness 0.2..1
# The stars push the drops back
stars_red.appears -> drops.loudness 1..0.3` },
  'Play along': { about: 'A loop to play over with your camera. Open the Camera layer to turn yours on, then wave: higher brightens the loop, faster makes the drums busier.',
    layers: [{ name: 'Loop', of: 'Record player', lock: false, level: 0.8, wires: 'playhead.speed -> all.brightness 0.4..1' }, { name: 'Camera', of: 'Moonrise', from: 'camera' }],
    song: { tempo: { bpm: 88 }, compose: { enabled: true, progression: 'Imaj7 IVmaj7', bars_per_chord: 2 }, beat: { style: 'boombap', busy: 0.5, swing: 0.3, level: 0.6 } },
    wires: `# Lift something to brighten the loop
camera.height -> loop.brightness 0.3..1
# Move faster for busier drums
camera.speed -> beat.busy 0.3..1` },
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
  try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY)) || {}).filter(([, s]) => s?.settings || s?.stack)); } catch { return {}; }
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
let mode = ''; // the mode it's in, or began in
let befores = []; // for Undo, the latest last
let guest = null; // the player's own, while a shared link is open
let gone = null; // the last scene deleted
let fresh = null; // the starting settings
let last = 'Moonrise'; // the example last picked
let stock = null; // the wires it put in; any others are the player's
let stockBeat = null; // and the beat it put in, as text
let led = null; // what the scene just picked did to the beat all layers share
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

function capture({ settings, sound, scan } = platform.state()) {
  const s = {};
  for (const p of PARTS) s[p] = settings[p];
  return structuredClone({ settings: s, room: sound.room, colors: sound.colors, kit: sound.kit, boxes: sound.boxes, levels: sound.levels, scan, cameraScan: sound.cameraScan, echo: sound.echo, space: sound.space, wear: sound.wear, shape: sound.shape, lock: !!sound.lock, off: settings.colors.filter((c) => !c.enabled).map((c) => c.name),
    ...(settings.colors.some((c) => c.taught) && { taught: settings.colors.filter((c) => c.taught).map(({ name, rgb, hsv_lower, hsv_upper, enabled }) => ({ name, rgb, hsv_lower, hsv_upper, enabled })) }) });
}
// The player's own scenes keep the drawing too, when there is one.
// Notes written in the code go with them.
const complete = () => { const c = capture(); c.settings.wires = platform.wiresAlone(); return c; }; // with what's in Master for it
const withDrawing = () => ({ ...complete(), ...(platform.drawing() && { drawing: structuredClone(platform.drawing()) }), ...(window.sheet.notes() && { notes: window.sheet.notes() }) });
const renoted = () => !!mine[active.slice(5)] && active.startsWith('mine:') && !window.sheet.sameNotes(mine[active.slice(5)].notes || '');

// ---- the whole stack ----
// A scene can hold every layer. It's kept as { stack: { layers, song } }: each
// layer's scene, and what's in Master.
let whole = ''; // the player's scene that all the layers came from
let wholeKey = ''; // and how they were then
const ofLayer = (l) => ({ settings: l.settings, sound: l.sound, scan: l.sound.scan });
function packed(link = false) {
  const { layers, song, front } = platform.stack.plainly();
  return { front, song: song && { ...song, code: window.sheet.noted(song.code, song) }, layers: layers.map((l) => {
    const scene = capture(ofLayer(l));
    const { active, activeKey, stock, stockBeat, last } = l.scenes;
    const unchanged = !!made(active) && !!activeKey && !window.desk.diff(JSON.parse(activeKey), scene, true).length;
    return { id: l.id, name: l.name, level: l.level, muted: l.muted, solo: l.solo, from: link && l.from === 'photo' ? 'canvas' : l.from, ...(!link && l.photoKey && { photoKey: l.photoKey, photoColors: l.photoColors }), scene, drawing: l.drawing, notes: window.sheet.noted(l.code, l), mode: l.scenes.mode,
      ...(unchanged && { is: { active, stock, stockBeat, last } }) };
  }) };
}
// unpacked makes a packed stack into layers for the page. Only the known parts
// are used: it may be someone else's.
async function unpacked(stack) {
  fresh ||= await platform.api('GET', '/api/fresh');
  const { colors } = platform.state().settings;
  return { front: stack.front, song: stack.song, layers: stack.layers.map((l) => {
    const { settings: its, ...sound } = l.scene;
    const settings = { ...structuredClone(fresh), colors: platform.withTaught(structuredClone(colors), sound.taught, true) };
    for (const p of PARTS) if (its && p in its) settings[p] = its[p];
    if (Array.isArray(sound.off)) for (const c of settings.colors) c.enabled = !sound.off.includes(c.name);
    const is = l.is && made(String(l.is.active)) ? l.is : null;
    const layer = { id: l.id, name: l.name, level: l.level, muted: l.muted, solo: l.solo, from: l.from, photoKey: l.photoKey, photoColors: l.photoColors, settings, sound, drawing: l.drawing, code: typeof l.notes === 'string' ? l.notes : '' };
    layer.scenes = { mode: Object.hasOwn(MODES, l.mode) ? l.mode : '', active: is ? is.active : '', activeKey: is ? JSON.stringify(capture({ settings, sound: { ...platform.stack.freshSound(), ...sound }, scan: sound.scan })) : '', stock: is?.stock ?? null, stockBeat: is?.stockBeat ?? null, ...(is && Object.hasOwn(EXAMPLES, is.last) && { last: is.last }) };
    return layer;
  }) };
}
const wholeNow = () => JSON.stringify({ ...packed(), front: 0 });
// putWhole puts a stack in place of all there is, with a way back.
async function putWhole(stack, name = '', quietly = false) { await putLayers(await unpacked(stack), name, quietly); }
async function putLayers(stack, name = '', quietly = false, fromCode = false) {
  const before = { stack: platform.stack.now(), whole, wholeKey };
  await platform.stack[fromCode ? 'putNow' : 'put'](stack, quietly);
  did = lost = kept = led = null;
  befores = [before];
  whole = name;
  wholeKey = name ? wholeNow() : '';
  draw();
}
function saveWhole() {
  let n = 1;
  while (mine[`Song ${n}`]) n++;
  whole = `Song ${n}`;
  mine[whole] = { stack: packed() };
  keep();
  wholeKey = wholeNow();
  draw();
  if (!$('scenes').checkVisibility()) {
    $('notice').replaceChildren(`All your layers are saved as “${whole}”, under My scenes in Master.`);
    $('notice').hidden = false;
    clearTimeout($('notice').timer);
    $('notice').timer = setTimeout(showGuest, 8000);
  } else name(whole);
}
let activeDrawing = ''; // and its drawing, if it keeps one
const settle = () => {
  activeKey = JSON.stringify(capture());
  activeDrawing = mine[active.slice(5)]?.drawing && platform.drawing() ? JSON.stringify(platform.drawing()) : '';
};
const same = () => !!activeKey && !window.desk.diff(JSON.parse(activeKey), capture(), true).length
  && (!activeDrawing || !platform.drawing() || JSON.stringify(platform.drawing()) === activeDrawing) && !renoted();

// ---- the beat of a stack ----
// Layers share one tempo, key and beat, in Master. Those come from an example,
// and follow the one that has the drums. What the player set stays.
const SHARED = ['tempo', 'harmony', 'compose', 'beat'];
const shared = (s) => structuredClone(Object.fromEntries(SHARED.map((k) => [k, s[k]])));
const sharedOf = (name) => { const eg = example(name); return shared(withChanges({ ...MODES[eg ? eg.mode : name].set([]), ...eg?.also })); };
const DRUMS = ['Band', 'Drums', 'Pulse'];
const drummed = (name) => name === 'eg:Record player' || DRUMS.includes(example(name)?.mode || name);
const text = (o) => JSON.stringify(o, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
// ownWires says whether the player had a hand in Master's wires.
function ownWires() {
  const { wires } = platform.layers.song();
  if (!wires.trim()) return false;
  const colors = platform.state().settings.colors.map((c) => window.wires.token(c.name));
  return !platform.layers.list().some((l) => Object.values(EXAMPLES).some((eg) => colors.some((c) => [true, false].some((camera) => [true, false].some((taught) => platform.layers.asSong(l, eg.wires(c, camera, taught)) === wires)))));
}
// lead gives Master a scene's tempo, key and beat, if it should have them, or
// when asked to (all). It returns what was there, for Undo.
async function lead(name, scene, all = false) {
  const song = platform.layers.song();
  led = null;
  if (!song || !scene) return null;
  const now = shared(platform.state().settings);
  const its = shared({ ...now, ...scene.settings });
  if (platform.state().sound.keepTempo) its.tempo = now.tempo;
  const same = text(its) === text(now);
  if (!all) {
    const from = made(name) ? [...Object.keys(MODES), ...Object.keys(EXAMPLES).map((n) => `eg:${n}`)].filter((n) => text(sharedOf(n)) === text(now)) : [];
    const front = platform.layers.front();
    const on = platform.layers.list().filter((l) => l !== front && from.includes(l.scenes.active));
    if (!from.length || (on.length && (!drummed(name) || on.some((l) => drummed(l.scenes.active))))) {
      if (!same) led = { name, scene, took: false };
      return null;
    }
  }
  const wires = scene.settings.wires !== undefined && !ownWires() && !MODES[name] ? platform.layers.asSong(platform.layers.front(), scene.settings.wires) : song.wires;
  if (same && wires === song.wires) return null;
  const was = { ...now, wires: song.wires };
  await platform.layers.setSong({ ...its, wires });
  if (!same) led = { name, scene, took: true };
  return was;
}
const beatName = (s) => (s.beat.style === 'off' ? 'no beat' : `${[...$('beat').options].find((o) => o.value === s.beat.style)?.textContent || ''} beat`);
// sayLed says whose beat is playing, with a way to change it.
function sayLed() {
  if (!led || !platform.layers.song()) return [];
  const { name, scene, took } = led;
  const title = name.replace(/^(eg|mine):/, '');
  const bpm = (s) => Math.round(s.tempo.bpm);
  const p = Object.assign(document.createElement('span'), { className: 'muted', textContent: took
    ? `All layers now play to ${title}’s ${beatName(scene.settings)}, at ${bpm(platform.state().settings)} BPM.`
    : `It plays to Master’s ${beatName(platform.state().settings)}, at ${bpm(platform.state().settings)} BPM.` });
  return took ? [p] : [p, chip(`Use ${title}’s: ${beatName(scene.settings)}, ${bpm(scene.settings)} BPM`, null, 'For every layer. Undo goes back', async () => {
    const was = await lead(name, scene, true);
    if (was) befores.push({ master: was, only: true });
    draw();
  })];
}

// pick plays a scene by its button. all takes everything in it, even wires or
// a beat that would stay.
async function pick(name, all = false) {
  const own = name.startsWith('mine:');
  if (own && mine[name.slice(5)].stack) {
    await putWhole(mine[name.slice(5)].stack, name.slice(5));
    platform.play();
    return;
  }
  fresh ||= await platform.api('GET', '/api/fresh');
  const { settings: { wires, beat }, sound } = platform.state();
  const keepWires = !all && sound.keepWires;
  const stay = own ? { wires: keepWires } : example(name) ? { wires: keepWires } : { wires: theirWires(), drawing: true, beat: !all && theirBeat() };
  if (example(name)) last = name.slice(3);
  const source = example(name) ? example(name).from || 'canvas' : undefined;
  let scene = own ? mine[name.slice(5)] : await ready(name, stay, source);
  if (!own) mode = example(name)?.mode || name;
  const its = own ? scene : await ready(name, { ...stay, beat: false, wires: !example(name) && stay.wires }, source);
  if (own && stay.wires) scene = { ...scene, boxes: undefined, settings: { ...scene.settings, wires } };
  const latest = befores.at(-1);
  await apply(scene, name, name, false, source);
  if (!own) stocked(stay);
  const master = await lead(name, its);
  if (master) befores.push({ ...(befores.at(-1) !== latest ? befores.pop() : { only: true }), master }); // one Undo for both
  kept = stay.wires && its.settings.wires !== wires ? { name, what: 'wires' } : stay.beat && JSON.stringify(its.settings.beat) !== JSON.stringify(beat) ? { name, what: 'beat' } : null;
  draw();
  platform.play();
}

async function apply(scene, name, song = name, link = false, source = '') {
  kept = null;
  // Undo brings a drawing back only if this replaces it, on camera too.
  const { shapes, song: was } = platform.board();
  // Picking the same one twice changes nothing, so Undo still goes back to before the first.
  const redrawn = scene.drawing && platform.drawing() && JSON.stringify(scene.drawing) !== JSON.stringify(platform.drawing());
  const at = platform.source();
  const again = !link && name === active && same() && !redrawn && (!source || source === at.from);
  const from = { scene: { ...capture(), ...((scene.drawing || link) && { drawing: structuredClone(shapes) }) }, notes: window.sheet.notes(), name: active, song: was, shown: !!platform.drawing(), source: at, activeKey, activeDrawing, stock, stockBeat, last };
  if (link && !guest) {
    guest = { ...from, scene: { ...from.scene, settings: complete().settings }, layer: platform.layers.front().id };
    befores = [];
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(guest)); } catch { platform.notKept(); }
  } else if (!again) befores = [...befores.slice(-29), from];
  if (!again) lost = active && !same() ? window.desk.diff(JSON.parse(activeKey), capture(), true) : null;
  await platform.applyScene(scene);
  // On the camera or a photo, a mode or the player's own scene changes the sound
  // and leaves the picture. An example brings its own.
  if (scene.drawing && (platform.drawing() || link || source === 'canvas')) platform.openDrawing(scene.drawing, song);
  if (source) platform.toSource({ from: source });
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
  if (b?.stack) {
    await platform.stack.put(b.stack);
    ({ whole, wholeKey } = b);
    draw();
  } else if (b) await restore(b);
}
// goHome leaves a shared link for what was here before it.
async function goHome() {
  const b = guest;
  forgetGuest();
  if (b?.stack) {
    await platform.stack.put(b.stack);
    ({ whole = '', wholeKey = '' } = b);
    draw();
    return;
  }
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
  did = lost = kept = led = null;
  if (b.master) await platform.layers.setSong(b.master);
  if (b.only) { draw(); return; }
  await platform.applyScene(b.scene);
  stock = b.stock ?? stock;
  stockBeat = b.stockBeat ?? null;
  last = b.last ?? last;
  if (b.scene.drawing) platform.openDrawing(b.scene.drawing, b.song, b.shown);
  if (b.source && b.source.from !== platform.source().from) platform.toSource(b.source);
  window.sheet.use(b.notes);
  ({ name: active, activeKey, activeDrawing } = b);
  if (active.startsWith('mine:') && !Object.hasOwn(mine, active.slice(5))) active = ''; // deleted since
  draw();
}

// ready makes up a mode or an example. stay says what is the player's own, and
// stays: wires, beat or drawing. source is what it's about to play from, if not
// what's there.
async function ready(name, stay, source = platform.source().from) {
  fresh ||= await platform.api('GET', '/api/fresh');
  const eg = example(name);
  const mode = eg ? MODES[eg.mode] : MODES[name];
  const now = platform.state();
  const camera = source === 'camera';
  const drawing = (eg && source === 'canvas' && !stay.drawing && platform.exampleDrawing(name.slice(3))) || null;
  const names = drawing ? biggest(drawing) : platform.inView();
  const settings = withChanges({ ...mode.set(names), ...eg?.also });
  if (stay.beat) settings.beat = structuredClone(now.settings.beat);
  // Wires stay with a mode, but an example's nobody has changed fit the picture.
  const from = eg || EXAMPLES[last];
  const own = camera && now.settings.colors.find((c) => c.taught && c.enabled)?.name; // what they taught it is what they'll play with
  const a = own || (names.includes(from.cast) || !names.length ? from.cast : names[0]);
  settings.wires = stay.wires ? now.settings.wires : from.wires(window.wires.token(a), camera, !!own);
  return { settings, room: eg?.room || mode.room, colors: {}, kit: now.sound.kit, levels: now.sound.levels, scan: eg?.scan || 16, lock: !!eg?.lock, ...(drawing && { drawing }) };
}

// withChanges is the starting settings with some of them changed.
function withChanges(changes) {
  const settings = {};
  for (const p of PARTS) {
    const base = structuredClone(fresh[p]);
    settings[p] = p in changes ? (typeof base === 'object' ? { ...base, ...changes[p] } : changes[p]) : base;
  }
  return settings;
}

// pickStack plays a layer example.
async function pickStack(name) {
  fresh ||= await platform.api('GET', '/api/fresh');
  const { layers, song, wires } = STACKS[name];
  const front = platform.layers.front(); // what the player has taught it is for the camera
  const taught = platform.layers.list().flatMap((l) => (l === front ? platform.state().settings : l.settings).colors.filter((c) => c.taught)).filter((c, i, all) => all.findIndex((o) => o.name === c.name) === i);
  await putWhole({ front: 1, song: { wires, boxes: {}, code: '' }, layers: layers.map((l, i) => {
    const eg = EXAMPLES[l.of];
    const drawing = platform.exampleDrawing(l.of);
    const settings = withChanges({ ...MODES[eg.mode].set(biggest(drawing, true)), ...eg.also, ...song });
    settings.wires = l.wires ?? eg.wires(window.wires.token(eg.cast), l.from === 'camera');
    return { id: i + 1, name: l.name, level: l.level ?? 1, from: l.from || 'canvas', mode: eg.mode, drawing, scene: { settings, room: l.room || eg.room || MODES[eg.mode].room, scan: l.scan || eg.scan || 16, lock: l.lock ?? !!eg.lock, off: [], ...(l.from === 'camera' && { taught }) } };
  }) }, `eg:${name}`);
  platform.play();
}

// biggest is the colors of a drawing that are on, most first, as platform.inView
// has them once it's been looked at.
function biggest(drawing, all = false) {
  const size = new Map();
  for (const { color, w, h } of drawing) size.set(color, (size.get(color) || 0) + w * h);
  const on = new Set(platform.state().settings.colors.filter((c) => c.enabled).map((c) => c.name));
  return [...size].filter(([name]) => all || on.has(name)).sort((a, b) => b[1] - a[1]).map(([name]) => name);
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
  if (!guest?.scene?.settings && !guest?.stack) guest = null;
  if (now?.gone?.scene?.settings || now?.gone?.scene?.stack) gone = now.gone;
  if (typeof now?.whole === 'string' && (now.whole.startsWith('eg:') || mine[now.whole]?.stack)) ({ whole, wholeKey } = now);
  if (PARTS.every((p) => JSON.stringify(settings[p]) === JSON.stringify(fresh[p]))) {
    active = 'eg:Moonrise';
    mode = 'Drift';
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
      mode = String(now.mode || '');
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
  try { localStorage.setItem(NOW_KEY, JSON.stringify({ active, activeKey, activeDrawing, stock, stockBeat, last, mode, song: platform.board().song, gone, whole, wholeKey })); } catch { /* private window */ }
  const changed = active && !same();
  const own = active.startsWith('mine:') && active.slice(5);
  if (whole && !(whole.startsWith('eg:') ? STACKS[whole.slice(3)] : mine[whole]?.stack)) whole = '';
  const song = whole && !whole.startsWith('eg:'); // the player's own
  const row = (text, ...chips) => {
    const e = Object.assign(document.createElement('div'), { className: 'chips' });
    e.append(Object.assign(document.createElement('h2'), { textContent: text }), ...chips);
    return e;
  };
  const camera = !platform.photo();
  const many = platform.layers.list().length > 1;
  const inMaster = !!platform.layers.song()?.open; // there it's about every layer at once
  const wholes = Object.keys(mine).filter((n) => mine[n].stack);
  const mineChips = (names) => names.map((n) => chip(n, mine[n].stack ? whole === n : active === `mine:${n}`, mine[n].stack ? `Your scene, with ${mine[n].stack.layers.length} layers` : 'Your scene', () => pick(`mine:${n}`)));
  if (inMaster) $('scenes').replaceChildren(row('My scenes', ...mineChips(wholes), chip('+ Save all layers', null, 'Keep every layer, and Master', saveWhole)));
  else $('scenes').replaceChildren(
    row('Modes', ...Object.keys(MODES).map((n) => chip(n, active === n || example(active)?.mode === n, MODES[n].about(camera), () => pick(n)))),
    row('Examples', ...Object.keys(EXAMPLES).filter((n) => !EXAMPLES[n].from).map((n) => chip(n, active === `eg:${n}`, EXAMPLES[n].about(false), () => pick(`eg:${n}`)))),
    row('Camera', ...Object.keys(EXAMPLES).filter((n) => EXAMPLES[n].from).map((n) => chip(n, active === `eg:${n}`, `Turns your camera on. ${EXAMPLES[n].about(true)}`, () => pick(`eg:${n}`)))),
    row('My scenes', ...mineChips(Object.keys(mine).filter((n) => !many || !mine[n].stack)),
      chip(many ? '+ Save this layer' : '+ Save this', null, many ? 'Keep the open layer as it is now, with its wires and drawing' : 'Keep everything as it is now, with your wires and drawing', save)),
  );
  const tools = [];
  if (inMaster) $('scene-about').textContent = (whole.startsWith('eg:') && STACKS[whole.slice(3)].about) || 'Scenes here hold every layer. To change one layer, open it. + Layer has examples with several.';
  else $('scene-about').textContent = (!active && whole.startsWith('eg:') && STACKS[whole.slice(3)].about) || made(active)?.about(camera) || (own ? `Your scene${mine[own].drawing ? ', with its drawing' : ''}.` : 'Your own mix. Save it to come back to it.');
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
  tools.push(...sayLed());
  if (inMaster) { /* what follows is about one layer */ } else if (changed) {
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
  if (!inMaster && kept?.name === active) {
    say(`Your ${kept.what} stayed${kept.what === 'wires' ? ', because Keep is on' : ''}.`);
    tools.push(chip(`Use ${own ? `the ones in “${own}”` : `${active.replace('eg:', '')}’s`} instead`, null, 'Undo brings yours back', () => pick(active, true)));
  }
  if (!inMaster && own && changed) tools.push(chip(`Update “${own}”`, null, '', () => {
    const next = { ...(mine[own].drawing && { drawing: mine[own].drawing }), ...withDrawing() };
    // Its wires for the whole song stayed out of this layer, so they aren't gone.
    const its = platform.wiresAlone(true);
    if (!platform.ofSong(its)) next.settings.wires = [its, platform.ofSong(mine[own].settings.wires || '')].filter(Boolean).join('\n');
    mine[own] = next;
    keep(); settle(); draw(); }));
  if (!inMaster && own && mine[own].drawing && !platform.drawing()) tools.push(chip('Open its drawing', null, 'Go to the canvas', () => { platform.openDrawing(mine[own].drawing, active); settle(); draw(); }));
  if (befores.length) tools.push(chip('Undo', null, 'Back to how it was before the last scene', goBack));
  if (gone) tools.push(chip(`Bring back “${gone.name}”`, null, 'The scene you deleted', bringBack));
  if (song && (inMaster || !many) && wholeNow() !== wholeKey) tools.push(chip(`Update “${whole}”`, null, 'With every layer as it is now', () => { mine[whole] = { stack: packed() }; keep(); wholeKey = wholeNow(); draw(); }));
  if (inMaster ? song : own || (song && !many)) { // off to the side, away from what's used while playing
    const own = !inMaster && active.startsWith('mine:') ? active.slice(5) : whole;
    const aside = document.createElement('span');
    aside.className = 'aside';
    tools.push(aside);
    aside.append(chip('Rename', null, '', () => name(own)), chip('Delete', null, '', () => {
      gone = { name: own, scene: mine[own], at: Object.keys(mine).indexOf(own), activeKey, activeDrawing };
      delete mine[own];
      keep();
      if (own === whole) whole = ''; else active = '';
      draw();
    }));
  }
  if (!inMaster) [...$('scenes').querySelectorAll('button')].slice(0, -1).forEach((b, i) => { b.dataset.scene = ''; if (i < 9) b.title += ` (press ${i + 1})`; });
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
  if (scene.stack) { gone = null; draw(); return; }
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
      if (mine[to].stack) { if (whole === id) whole = to; draw(); return; }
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
    if ((size += value.length) > 600000) throw new Error('too big');
    out.push(value);
  }
  return new Blob(out).text();
};

$('share').onclick = async () => {
  const all = platform.layers.list();
  const link = `${location.origin}${location.pathname}#scene=${await pack(JSON.stringify(all.length > 1 ? { stack: packed(true) } : withDrawing()))}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { // a phone's own way of sharing
    try { await navigator.share({ title: 'Synesthesia', url: link }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const local = ['localhost', '127.0.0.1', ''].includes(location.hostname);
  const photos = all.some((l) => (l === platform.layers.front() ? platform.photo() && !platform.drawing() : l.from === 'photo'));
  let said = all.length > 1 ? `Link copied. It opens all ${all.length} layers, with their sounds and wires${photos ? ', but not your photos' : ''}.` : platform.drawing() ? 'Link copied. It opens your canvas with this sound and its wires.' : 'Link copied. It opens this sound and its wires, not your picture.';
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
    if (got.stack) {
      if (!Array.isArray(got.stack.layers) || !got.stack.layers.length || !got.stack.layers.every((l) => l?.scene?.settings)) throw new Error('no layers');
      const usual = platform.state().settings.colors.filter((c) => !c.taught);
      const names = [];
      const check = async (code, known, song) => {
        if (code === undefined || code === '') return;
        if (typeof code !== 'string' || (await platform.api('POST', '/api/wires', { code, names: known, song })).errors.length) throw new Error('bad wires');
      };
      for (const l of got.stack.layers.slice(0, platform.layers.most)) {
        const its = platform.withTaught(usual, l.scene.taught, true).map((c) => c.name);
        await check(l.scene.settings.wires, its);
        names.push(String(l.name), ...its.map((n) => `${l.name}_${n}`));
      }
      await check(got.stack.song?.wires, names, true);
      const was = guest || { stack: JSON.parse(JSON.stringify(platform.stack.plainly())), whole, wholeKey };
      await putWhole(got.stack, '', true);
      befores = [];
      guest = was;
      try { localStorage.setItem(GUEST_KEY, JSON.stringify(guest)); } catch { platform.notKept(); }
      showGuest(true);
      return;
    }
    const settings = {};
    for (const p of PARTS) if (p in got.settings) settings[p] = got.settings[p];
    if (typeof settings.wires !== 'string') throw new Error('no wires');
    const { errors } = await platform.api('POST', '/api/wires', { code: platform.ofLayer(settings.wires), names: platform.withTaught(platform.state().settings.colors, got.taught).map((c) => c.name) });
    if (errors.length) throw new Error('bad wires');
    const colors = Object.fromEntries(Object.entries(got.colors || {}).filter(([, v]) => typeof v === 'string'));
    await apply({ settings, room: got.room, colors, kit: got.kit, boxes: got.boxes, levels: got.levels, scan: got.scan, cameraScan: got.cameraScan, echo: got.echo, space: got.space, wear: got.wear, shape: got.shape, lock: got.lock, off: got.off, taught: got.taught, drawing: got.drawing, notes: got.notes }, '', '', true);
    showGuest(true);
  } catch {
    note.replaceChildren("That shared link is broken or incomplete, so your own sound is still here.");
  }
}

// itsDrawing is the last example's drawing, for Start over.
const itsDrawing = () => platform.exampleDrawing(last) || platform.exampleDrawing('Moonrise');

// swap changes which layer the scenes are about: it returns what was so, to give
// back later.
function swap(next) {
  const was = { active, mode, activeKey, activeDrawing, befores, stock, stockBeat, last, kept, did, lost };
  led = null;
  if (next) ({ active, mode = '', activeKey, activeDrawing, befores, stock, stockBeat, last, kept, did, lost } = next);
  return was;
}

// label is a layer's mode, and playing the example or the player's own scene it's
// from. was is what swap gave back, for a layer that's not open.
function label(was) {
  const name = was ? was.active : active;
  const eg = example(name);
  const its = was ? was.mode : mode;
  return eg ? eg.mode : MODES[name] ? name : Object.hasOwn(MODES, its) ? its : '';
}

function playing(was) {
  const name = was ? was.active : active;
  return MODES[name] ? '' : name.replace(/^(eg|mine):/, '');
}

// addBlank adds a layer with an empty canvas, in the mode the page starts in.
async function addBlank() {
  fresh ||= await platform.api('GET', '/api/fresh');
  const { tempo, harmony, compose, beat, ...settings } = withChanges({ ...MODES.Drift.set([]), wires: '' });
  await platform.layers.add({ settings, sound: { room: MODES.Drift.room }, scenes: { active: '', mode: 'Drift', activeKey: '', activeDrawing: '', befores: [], stock: '', stockBeat: null, last: 'Moonrise', kept: null, did: null, lost: null } });
  active = 'Drift';
  settle();
  draw();
}
// stacks is the layer examples, for the + Layer menu.
const stacks = () => Object.entries(STACKS).map(([name, { about, layers: { length } }]) => ({ name, about, length, pick: () => pickStack(name) }));

// resumed is once every layer of the last visit is back.
function resumed() {
  if (guest && !platform.layers.list().some((l) => l.id === guest.layer)) guest.layer = platform.layers.front().id;
  draw();
}

// photos is every layer in something kept that may have one.
const photos = () => [guest, gone?.scene, ...Object.values(mine)].flatMap((s) => (Array.isArray(s?.stack?.layers) ? s.stack.layers : []));

window.scenes = { playing, addBlank, stacks, noticed: () => showGuest(), photos, putLayers, fresh: async () => (fresh ||= await platform.api('GET', '/api/fresh')), saveWhole, resumed, label, itsDrawing, swap, draw, open, begin, pictureChanged };
})();
