// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Scenes: how everything sounds, one tap away. Some are ready-made, the rest
// are the player's own. A link can carry one to somebody else.
(() => {
'use strict';
const $ = (id) => document.getElementById(id);
const KEY = 'chromesthesia-scenes';
const NOW_KEY = 'chromesthesia-scene-now'; // which one is picked
const { platform } = window;

// What a scene holds. Colors and detection stay out: they fit a camera and a
// room, not a piece of music.
const PARTS = ['arrangement', 'band', 'play', 'harmony', 'compose', 'tempo', 'wires', 'beat'];

// Ready-made scenes: changes to the starting settings. a, b and c are colors
// in the picture, so a scene's wires always have something to work with.
const READY = {
  Drift: { room: 'Dusk', about: (camera) => (camera ? 'Each thing holds its note while it’s in view, and bends as it moves. Fast moves are brighter.' : 'Each shape holds its note while the line is on it. Dragging fast makes everything brighter.'),
    set: ([a, b], _, camera) => ({
      wires: `# What you do -> what it changes
${camera ? '# Move something fast:\nany.speed' : '# Drag the picture fast:\nplayhead.speed'} -> all.brightness 0.5..1
# Lift something ${a}:
${a}.height -> ${b}.brightness`,
    }),
  },
  Band: {
    room: 'Tape', about: () => 'Each color is a player: the biggest get chords, broken chords and bass, the rest melody.',
    set: (_, names) => ({
      arrangement: 'band', band: { roles: parts(names), parts: { ...fresh.band.parts, drum: { ...fresh.band.parts.drum, grid_div: 2, repeat_beats: 2 } } }, tempo: { bpm: 92 }, compose: { enabled: true, progression: 'I vi IV V', bars_per_chord: 1 },
      wires: '# Each color has a part. Swells every 8 bars\nwave(32) -> all.brightness 0.4..0.8',
    }),
  },
  Pulse: {
    room: 'Night', about: () => 'Short notes repeat in time, over darker chords. Higher is brighter, and echo comes in waves.',
    set: () => ({
      play: { mode: 'pulse', timing: 'grid', grid_div: 4, repeat_beats: 0.5, note_length_ms: 180 }, tempo: { bpm: 112 },
      compose: { enabled: true, progression: 'i bVI bVII i', bars_per_chord: 2 }, harmony: { scale: 'Minor' },
      wires: '# Notes repeat on the beat while something is in view\nany.height -> all.brightness 0.3..1\nwave(16) -> echo 0..0.6',
    }),
  },
  Scratch: {
    room: 'Tape', about: (camera) => (camera ? 'Wave things about: faster is brighter. The chord changes when one color appears.' : 'Grab the picture anywhere and pull: faster is brighter. One color changes the chord.'), scan: 8, lock: true,
    set: ([a], _, camera) => ({
      play: { mode: 'hold' }, tempo: { bpm: 88 }, compose: { enabled: true, progression: 'Imaj7 vi7', bars_per_chord: 2 },
      wires: `${camera ? `# Wave things about: faster is brighter
any.speed -> all.brightness 0.4..1
any.across -> echo 0..0.7` : `# Grab the picture and pull: faster is brighter
playhead.speed -> all.brightness 0.4..1
playhead.across -> echo 0..0.7`}
# Each time ${a} comes round:
${a}.appears -> chord.next`,
    }),
  },
};

// parts gives the biggest colors in the picture the parts that carry a band,
// so it's never just a melody with nothing under it.
const parts = (names) => {
  const usual = { ...fresh.band.roles };
  if (names.length < 2) return usual;
  for (const n of Object.keys(usual)) usual[n] = 'off';
  names.forEach((n, i) => { usual[n] = ['pad', 'arp', 'bass', 'lead', 'color', 'arp'][i] || 'lead'; });
  return usual;
};

let mine = {};
try { mine = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY)) || {}).filter(([, s]) => s?.settings)); } catch { /* none kept */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { platform.notKept(); } };
const GUEST_KEY = 'chromesthesia-before-link';

let active = ''; // the scene last tapped
let activeKey = ''; // how it was then, to notice changes
let before = null; // for Undo
let guest = null; // the player's own, while a shared link is open
let gone = null; // the last scene deleted
let fresh = null; // the starting settings
let stock = null; // the wires a ready-made scene last put in; any others are the player's
let kept = null; // the scene just picked, if it left the wires alone
// The player's wires outlast ready-made scenes, and with Keep on, all of them.
const theirs = (own) => {
  const { settings, sound } = platform.state();
  return sound.keepWires || (!own && !!settings.wires.trim() && settings.wires !== stock);
};

function capture() {
  const { settings, sound, scan } = platform.state();
  const s = {};
  for (const p of PARTS) s[p] = settings[p];
  return structuredClone({ settings: s, room: sound.room, colors: sound.colors, kit: sound.kit, boxes: sound.boxes, levels: sound.levels, scan, cameraScan: sound.cameraScan, echo: sound.echo, space: sound.space, wear: sound.wear, shape: sound.shape, lock: !!sound.lock, off: settings.colors.filter((c) => !c.enabled).map((c) => c.name) });
}
// The player's own scenes keep the drawing too, when there is one.
// Notes written in the code go with them.
const withDrawing = () => ({ ...capture(), ...(platform.drawing() && { drawing: structuredClone(platform.drawing()) }), ...(window.sheet.notes() && { notes: window.sheet.notes() }) });
const renoted = () => !!mine[active.slice(5)] && active.startsWith('mine:') && !window.sheet.sameNotes(mine[active.slice(5)].notes || '');
let activeDrawing = ''; // and its drawing, if it keeps one
const settle = () => {
  activeKey = JSON.stringify(capture());
  activeDrawing = mine[active.slice(5)]?.drawing && platform.drawing() ? JSON.stringify(platform.drawing()) : '';
};
const same = () => !!activeKey && !window.desk.diff(JSON.parse(activeKey), capture(), true).length
  && (!activeDrawing || !platform.drawing() || JSON.stringify(platform.drawing()) === activeDrawing) && !renoted();

// pick plays a scene by its button. wiresToo brings its wires even if the
// player's would stay.
async function pick(name, wiresToo = false) {
  const own = name.startsWith('mine:');
  const stay = !wiresToo && theirs(own);
  let scene = own ? mine[name.slice(5)] : await ready(name, wiresToo);
  const wires = platform.state().settings.wires;
  const its = own ? scene.settings.wires : (await ready(name, true)).settings.wires;
  if (own && stay) scene = { ...scene, boxes: undefined, settings: { ...scene.settings, wires } };
  await apply(scene, name);
  if (!own && !stay) stock = capture().settings.wires;
  kept = stay && its !== wires ? name : null;
  draw();
  platform.play();
}

async function apply(scene, name, song = name, link = false) {
  kept = null;
  // Undo brings a drawing back only if this replaces it, on camera too.
  const { shapes, song: was } = platform.board();
  // Picking the same one twice changes nothing, so Undo still goes back to before the first.
  const again = !link && name === active && same();
  const from = { scene: { ...capture(), ...((scene.drawing || link) && { drawing: structuredClone(shapes) }) }, notes: window.sheet.notes(), name: active, song: was, shown: !!platform.drawing(), activeKey, activeDrawing, stock };
  if (link && !guest) {
    guest = from;
    before = null;
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(guest)); } catch { platform.notKept(); }
  } else if (!again) before = from;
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
  const b = before;
  before = null;
  if (b) await restore(b);
}
// goHome leaves a shared link for what was here before it.
async function goHome() {
  const b = guest;
  forgetGuest();
  before = null;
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
  if (b.scene.drawing) platform.openDrawing(b.scene.drawing, b.song, b.shown);
  window.sheet.use(b.notes);
  ({ name: active, activeKey, activeDrawing } = b);
  if (active.startsWith('mine:') && !Object.hasOwn(mine, active.slice(5))) active = ''; // deleted since
  draw();
}

async function ready(name, wiresToo = false) {
  fresh ||= await platform.api('GET', '/api/fresh');
  const r = READY[name];
  const names = platform.inView();
  const seen = names.map(window.wires.token);
  const colors = [...new Set([...seen, 'red', 'blue', 'green'])];
  const changes = r.set(colors, names, !platform.photo());
  const settings = {};
  for (const p of PARTS) {
    const base = structuredClone(fresh[p]);
    settings[p] = p in changes ? (typeof base === 'object' ? { ...base, ...changes[p] } : changes[p]) : base;
  }
  const now = platform.state(); // the beat goes on under a new scene
  settings.beat = structuredClone(now.settings.beat);
  if (!wiresToo && theirs(false)) settings.wires = now.settings.wires;
  return { settings, room: r.room, colors: {}, kit: now.sound.kit, levels: now.sound.levels, scan: r.scan || 16, lock: !!r.lock };
}

// A new picture has other colors. A ready-made scene nobody has changed
// adapts to them; anything the player made is left alone.
async function pictureChanged() {
  if (READY[active] && same()) {
    const was = capture();
    const mineStay = theirs(false);
    await platform.applyScene(await ready(active));
    if (!mineStay) stock = capture().settings.wires;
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
  if (now?.gone?.scene?.settings) gone = now.gone;
  if (PARTS.every((p) => JSON.stringify(settings[p]) === JSON.stringify(fresh[p]))) {
    active = 'Drift';
    stock = settings.wires;
    settle();
    await pictureChanged();
  } else { // carry on from the last visit
    if (now?.activeKey && JSON.stringify(parsed(now.activeKey)?.settings) && (READY[now.active] || mine[String(now.active).slice(5)])) {
      ({ active, activeKey, activeDrawing } = now);
      stock = now.stock ?? (READY[active] ? parsed(activeKey).settings.wires : null);
      platform.board().song = now.song || '';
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
  if (naming || !begun) return;
  if (pressing) { owed = true; return; }
  owed = false;
  try { localStorage.setItem(NOW_KEY, JSON.stringify({ active, activeKey, activeDrawing, stock, song: platform.board().song, gone })); } catch { /* private window */ }
  const changed = active && !same();
  const own = active.startsWith('mine:') && active.slice(5);
  const row = (text, ...chips) => {
    const e = Object.assign(document.createElement('div'), { className: 'chips' });
    e.append(Object.assign(document.createElement('h2'), { textContent: text }), ...chips);
    return e;
  };
  $('scenes').replaceChildren(
    row('Start from', ...Object.keys(READY).map((n) => chip(n, active === n, READY[n].about(!platform.photo()), () => pick(n)))),
    row('My scenes',
      ...Object.keys(mine).map((n) => chip(n, active === `mine:${n}`, 'Your scene', () => pick(`mine:${n}`))),
      chip('+ Save this', null, 'Keep everything as it is now, with your wires and drawing', save)),
  );
  const tools = [];
  $('scene-about').textContent = READY[active]?.about(!platform.photo()) || (own ? `Your scene${mine[own].drawing ? ', with its drawing' : ''}.` : 'Your own mix. Save it to come back to it.');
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
  if (kept && kept === active) {
    say(platform.state().sound.keepWires ? 'Your wires stayed, because Keep is on.' : 'Your wires stayed.');
    tools.push(chip(`Use ${own ? `the ones in “${own}”` : `${active}’s`} instead`, null, 'Undo brings yours back', () => pick(active, true)));
  }
  if (own && changed) tools.push(chip(`Update “${own}”`, null, '', () => { mine[own] = { ...(mine[own].drawing && { drawing: mine[own].drawing }), ...withDrawing() }; keep(); settle(); draw(); }));
  if (own && mine[own].drawing && !platform.drawing()) tools.push(chip('Open its drawing', null, 'Go to the canvas', () => { platform.openDrawing(mine[own].drawing, active); settle(); draw(); }));
  if (before) tools.push(chip('Undo', null, 'Back to how it was before the last scene', goBack));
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
      for (const b of [before, guest]) if (b?.name === `mine:${id}`) b.name = active;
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
    const { errors } = await platform.api('POST', '/api/wires', { code: settings.wires });
    if (errors.length) throw new Error('bad wires');
    const colors = Object.fromEntries(Object.entries(got.colors || {}).filter(([, v]) => typeof v === 'string'));
    await apply({ settings, room: got.room, colors, kit: got.kit, boxes: got.boxes, levels: got.levels, scan: got.scan, cameraScan: got.cameraScan, echo: got.echo, space: got.space, wear: got.wear, shape: got.shape, lock: got.lock, off: got.off, drawing: got.drawing, notes: got.notes }, '', '', true);
    showGuest(true);
  } catch {
    note.replaceChildren("That shared link is broken or incomplete, so your own sound is still here.");
  }
}

window.scenes = { draw, open, begin, pictureChanged };
})();
