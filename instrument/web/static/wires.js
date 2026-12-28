// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The Wires card: what objects do → what's heard. Wires are text
// (settings.wires); the server reads it, and the builder shows each line as a
// sentence and rewrites only the line you change, so notes and hand-written
// lines survive switching views.
'use strict';
(() => {
const $ = (id) => document.getElementById(id);
const VIEW_KEY = 'chromesthesia-wires-view';
const VIEWS = { patch: 'patch', builder: 'list', code: 'code' }; // and how each is remembered

// Each input as something you do, and each output as what then happens, so a
// wire reads as a plain sentence: "Raise Red → Blue gets brighter".
const INPUTS = [
  ['height', 'raise'], ['across', 'move right'], ['size', 'bring closer (bigger)'], ['speed', 'move faster'], ['roundness', 'make rounder'],
  ['distance', 'move apart (two colors)'], ['appears', 'bring into view'], ['leaves', 'take out of view'], ['touch', 'touch together (two colors)'],
];
// Inputs that aren't an object: "in" or "in/source".
const OTHER_INPUTS = [['across/playhead', 'the line moves right'], ['speed/playhead', 'I scratch faster'], ['thickness', 'the line crosses more of'], ['wave', 'time passes, in waves'], ['every', 'so many beats go by']];
const WAVES = [1, 2, 4, 8, 16, 32];
const EVERY = [1, 2, 3, 4, 6, 8, 16, 32];
const isTimed = (i) => i === 'wave' || i === 'every'; // reads the clock, not the picture
const waveText = (beats) => {
  const bars = beats / (settings?.compose.beats_per_bar || 4);
  return Number.isInteger(bars) && bars ? `every ${bars === 1 ? 'bar' : `${bars} bars`}` : `every ${beats === 1 ? 'beat' : `${beats} beats`}`;
};
const DO = {
  height: (a) => ['Raise ', a], across: (a) => ['Move ', a, ' right'], size: (a) => ['Bring ', a, ' closer'],
  speed: (a) => ['Move ', a, ' faster'], distance: (a, b) => ['Move ', a, ' and ', b, ' apart'],
  wave: (w) => [`In waves, ${waveText(w.beats)}`], every: (w) => [waveText(w.beats).replace('e', 'E')],
  roundness: (a) => ['Make ', a, ' rounder'], thickness: (a) => ['The line crosses more of ', a],
  touch: (a, b) => ['Touch ', a, ' to ', b], appears: (a) => ['Show ', a], leaves: (a) => ['Take ', a, ' away'],
};
// In a photo things don't move; the line moves onto them.
const ON_PHOTO = {
  height: (a) => ['The higher ', a, ' is'], across: (a) => ['The further right ', a, ' is'], size: (a) => ['The bigger ', a, ' is'],
  roundness: (a) => ['The rounder ', a, ' is'],
  appears: (a) => ['The line reaches ', a], leaves: (a) => ['The line leaves ', a],
};
const PHOTO_INPUTS = [['height', 'is higher'], ['across', 'is further right'], ['size', 'is bigger'], ['roundness', 'is rounder'], ['thickness', 'is taller under the line'], ['appears', 'is reached by the line'], ['leaves', 'is left by the line']];
// What each input reads: what it is, and what 0% and 100% look like.
const READS = [
  ['height', 'Height', 'how high up it is', 'at the bottom', 'at the top'],
  ['across', 'Across', 'how far to the right it is', 'left edge', 'right edge'],
  ['size', 'Size', 'how big it looks', 'tiny', 'a quarter of the picture'],
  ['speed', 'Speed', 'how fast it’s moving', 'still', 'a quick wave'],
  ['roundness', 'Roundness', 'how round its outline is', 'spiky, like a star', 'a circle'],
  ['thickness', 'Thickness', 'how tall it is where the line crosses it', 'a thin tip', 'its tallest place'],
  ['distance', 'Distance', 'the gap between two colors', 'together', 'across the picture'],
  ['across/playhead', 'The line', 'where the line is', 'left edge', 'right edge'],
  ['speed/playhead', 'Scratching', 'how fast you drag the line', 'still', 'a fast pull'],
  ['wave', 'Waves', 'nothing: it rises and falls by itself, in time', 'at the start', 'halfway through'],
];
const HITS = [['appears', 'Appears', 'a color comes into view, or the line reaches it'], ['leaves', 'Leaves', 'a color goes, or the line leaves it'], ['touch', 'Touch', 'two colors meet'], ['every', 'Every few beats', 'that many beats have gone by']];
// What each output does: what it is, and what 0% and 100% sound like.
const CHANGES = [
  ['pitch', 'Pitch', 'which note it plays', 'low', 'high'],
  ['loudness', 'Loudness', 'how loud it is', 'silent', 'full'],
  ['brightness', 'Brightness', 'its tone, like a treble knob', 'muffled', 'sharp (50% is normal)'],
  ['bend', 'Bend', 'slides the note off its pitch', 'in tune', 'two semitones up (-100% is down)'],
  ['echo', 'Echo', 'repeats of everything', 'none', 'lots'],
  ['tempo', 'Tempo', 'how fast it all goes', 'slowest', 'fastest'],
  ['chord.next', 'Next chord', 'moves the chords on', '', 'moves once, on passing halfway'],
  ['beat.busy', 'Beat: busy', 'how much the beat plays', 'the bare pulse', 'everything, with fills'],
  ['beat.loudness', 'Beat: loudness', 'how loud the beat is', 'silent', 'as loud as its Level'],
  ['beat.swing', 'Beat: swing', 'how much the beat shuffles', 'straight', 'a full shuffle'],
  ['beat.glitch', 'Beat: glitch', 'how often the beat breaks for a moment; a jump breaks it at once', 'never', 'nearly all the time'],
  ['beat.fill', 'Beat: fill', 'a drum fill up to the next bar', '', 'plays once, on passing halfway'],
];
// [output, up?, words]. mid: a partial amount is centered on normal.
const EFFECTS = {
  color: [['brightness', 1, 'brighter'], ['brightness', 0, 'darker'], ['loudness', 1, 'louder'], ['loudness', 0, 'quieter'],
    ['pitch', 1, 'higher'], ['pitch', 0, 'lower'], ['bend', 1, 'bend up'], ['bend', 0, 'bend down']],
  echo: [['echo', 1, 'stronger'], ['echo', 0, 'weaker']],
  tempo: [['tempo', 1, 'faster'], ['tempo', 0, 'slower']],
  beat: [['beat.busy', 1, 'busier'], ['beat.busy', 0, 'simpler'], ['beat.loudness', 1, 'louder'], ['beat.loudness', 0, 'quieter'], ['beat.swing', 1, 'swingier'], ['beat.swing', 0, 'straighter'], ['beat.glitch', 1, 'glitchier'], ['beat.glitch', 0, 'cleaner']],
};
// A hit rests here, jumps, and fades back (wires.go: atRest).
const REST = { pitch: 0.5, brightness: 0.5, loudness: 0.4, tempo: 0.5, 'beat.loudness': 0.4, 'beat.busy': 0.5 };
const AMOUNTS = [[0.4, 'a little'], [0.8, 'a lot'], [1, 'all the way']];
function range(out, up, amount, hit = false) {
  if (hit) {
    const rest = REST[out] || 0;
    if (out === 'bend') return [0, up ? amount : -amount];
    if (!rest) return up ? [0, amount] : [amount, 0];
    return [rest, up ? rest + (1 - rest) * amount : rest * (1 - amount)];
  }
  if (out === 'bend') return [0, up ? amount : -amount];
  let r = [1 - amount, 1];
  if (out === 'echo' || out === 'beat.swing' || out === 'beat.glitch') r = [0, amount];
  else if (!out.endsWith('loudness')) r = [(1 - amount) / 2, (1 + amount) / 2];
  return up ? r : r.reverse();
}
const goesUp = (w) => (w.to >= w.from ? 1 : 0);
const amountOf = (w) => AMOUNTS.find(([a]) => {
  const [from, to] = range(w.out, goesUp(w), a, isHit(w));
  return Math.abs(from - w.from) < 0.006 && Math.abs(to - w.to) < 0.006;
})?.[0];
const isMoment = (i) => ['appears', 'leaves', 'touch', 'every'].includes(i);
const isHit = (w) => isMoment(w.in) && !w.plus?.length; // on its own: jumps, then fades
const usual = (w) => [isHit(w) ? REST[w.out] || 0 : 0, 1]; // the range a wire has without saying
const isPair = (i) => ['distance', 'touch'].includes(i);
const steps = (o) => o === 'chord.next' || o === 'beat.fill'; // happens each time, instead of having a level
const onBeat = (o) => o.startsWith('beat.');
const needsTarget = (o) => !['echo', 'tempo', 'chord.next'].includes(o) && !onBeat(o);

// Ready-made wires, small enough to stack: each adds its lines to yours, marked
// with its name, and takes only those away again. a and b are colors in the
// picture, so they do something you can hear. on says where one makes sense,
// and beat that it needs the drums.
const READY = [
  { name: 'Pump', about: 'Everything dips on each beat, like dance music.', wires: () => ['wave(1) -> all.loudness 0.35..1'] },
  { name: 'Glitch', beat: true, on: () => !!window.platform, about: 'The beat breaks for a moment every 3 beats. Click its wire to change how often.', wires: () => ['every(3) -> beat.glitch 0..0.7'] },
  { name: 'Drummer', beat: true, on: ({ photo, line }) => line || !photo, about: ({ line }) => (line ? 'The beat fills in as the line moves right, and one color sets off a drum fill.' : 'Raise a color and the beat fills in. Show another for a drum fill.'),
    wires: (a, b, { line }) => [`${line ? 'playhead.across' : `${a}.height`} -> beat.busy`, `${b}.appears -> beat.fill`] },
  { name: 'Tide', about: 'Two colors swell in and out, never quite together.', wires: (a, b) => [`wave(16) -> ${a}.loudness 0.3..1`, `wave(12) -> ${b}.brightness 0.2..0.9`] },
  { name: 'Skyline', about: 'Higher things sound brighter.', wires: () => ['any.height -> all.brightness 0.1..1'] },
  { name: 'Spiky', about: 'Spiky shapes sound bright and round ones soft.', wires: () => ['any.roundness -> all.brightness 0.95..0.35'] },
  { name: 'Outline', on: ({ line }) => line, about: 'Each shape swells and fades as the line crosses it.', wires: () => ['any.thickness -> all.loudness 0.15..1'] },
  { name: 'Build-up', on: ({ line }) => line, about: 'Opens up as the line moves right, then drops.', wires: () => ['playhead.across -> all.brightness 0.15..1', 'playhead.across -> echo 0.5..0'] },
  { name: 'Turntable', on: ({ line }) => line, about: 'Drag the line like a record: faster is brighter, with more echo.', wires: () => ['playhead.speed -> all.brightness 0.5..1', 'playhead.speed -> echo 0..0.6'] },
  { name: 'Flash', on: ({ photo, line }) => line || !photo, about: ({ line }) => (line ? 'Reaching one color makes the others flash, and another throws an echo.' : 'Show a color and the others flash. Show another to throw an echo.'),
    wires: (a, b) => [`${a}.appears -> all.brightness`, `${b}.appears -> echo 0..0.8`] },
  { name: 'New chord', on: ({ photo, line }) => line || !photo, about: ({ line }) => `The chord changes each time ${line ? 'the line reaches one color' : 'you show one color'}.`, wires: (a) => [`${a}.appears -> chord.next`] },
  { name: 'Duet', on: ({ photo }) => !photo, about: 'Raise one color to brighten the other. Move them apart for echo.', wires: (a, b) => [`${a}.height -> ${b}.brightness`, `${b}.height -> ${a}.brightness`, `distance(${a}, ${b}) -> echo`] },
  { name: 'Conductor', on: ({ photo }) => !photo, about: 'Move more and it all speeds up. Lift things to make it louder.', wires: () => ['any.speed -> tempo 70..150', 'any.height -> all.loudness 0.2..1'] },
  { name: 'Theremin', on: ({ photo }) => !photo, about: 'One color: up and down picks the note, left and right how loud.', wires: (a) => [`${a}.height -> ${a}.pitch`, `${a}.across -> ${a}.loudness 0.05..1`] },
  { name: 'Tension', on: ({ photo }) => !photo, about: 'Bring two colors together: the pitch strains, then the chord changes when they touch.', wires: (a, b) => [`distance(${a}, ${b}) -> all.bend 0.5..0`, `touch(${a}, ${b}) -> chord.next`] },
];
// With several layers, what's for the whole song is wired in Master.
const ofSong = (out) => /^(tempo|chord\.|beat\.)/.test(out);
const apart = () => { const song = window.platform?.layers?.song(); return !!song && !song.open; };
const fits = (lines) => !apart() || !lines.some((l) => ofSong(l.split('->')[1].trim()));
const SNIPPETS = {
  photo: (a) => ['playhead.speed -> all.brightness', 'playhead.across -> echo', 'any.height -> all.pitch', `wave(3) + ${a}.height -> ${a}.pitch`, `${a}.appears -> all.brightness`, 'any.thickness -> all.loudness', `${a}.appears -> chord.next`, 'wave(8) -> tempo 80..120', 'every(3) -> beat.glitch 0..0.7'],
  camera: (a, b) => [`${a}.height -> ${b}.brightness`, 'any.speed -> echo', `distance(${a}, ${b}) -> all.bend 0..0.5`, `wave(3) + ${a}.height -> ${a}.pitch`, `${b}.appears -> all.brightness`, 'any.roundness -> all.brightness', `${b}.appears -> chord.next`, 'wave(8) -> tempo 80..120', 'every(3) -> beat.glitch 0..0.7'],
};
const onPhoto = () => !!window.platform?.photo?.();
const kind = () => (onPhoto() ? 'photo' : 'camera');
// Two colors to write examples with: those in the picture first.
const examples = () => [...new Set([...(window.platform?.layers?.song()?.open ? window.platform.layers.list().map((l) => l.name) : []), ...inView(), ...settings.colors.filter((c) => c.enabled).map((c) => c.name)])].map(token);

let code = ''; // what's on screen; settings.wires is the last version without mistakes
let list = []; // code's wires, as the server read them
let errors = [];
let shown = null; // the settings.wires that code came from
let before = null; // for Undo
let view = 'patch';
try { view = Object.keys(VIEWS).find((v) => VIEWS[v] === localStorage.getItem(VIEW_KEY)) || 'patch'; } catch { /* patch */ }
// Cables need some room, so a very narrow panel gets the list.
const roomy = () => $('wires').clientWidth >= 290;
// In the browser version the code is the whole piece, so it has a place of its
// own on the page (sheet.js) and isn't one of these.
const showing = () => { const v = window.sheet && view === 'code' ? 'patch' : view; return v === 'patch' && !roomy() ? 'builder' : v; };

const token = (color) => color.toLowerCase().replace(/[ -]/g, '_');
const num = (n) => String(Number(n.toFixed(2)));

// ---- text ----

const source = (i) => (isTimed(i.in) ? `${i.in}(${num(i.beats || 8)})` : isPair(i.in) ? `${i.in}(${token(i.a)}, ${token(i.b)})` : `${token(i.a)}.${i.in}`);
const mixed = (w) => (w.plus || []).map(source).join(' + ');
function write(w) {
  const input = source(w) + (w.plus?.length ? ` + ${mixed(w)}` : '');
  const range = steps(w.out) || (w.from === usual(w)[0] && w.to === usual(w)[1]) ? '' : ` ${num(w.from)}..${num(w.to)}`;
  return `${input} -> ${outText(w)}${range}`;
}

function editLine(line, text) {
  const lines = code.split('\n');
  if (line > lines.length) return code; // the wires were replaced while its menu was open
  if (text === null) lines.splice(line - 1, 1);
  else {
    const note = lines[line - 1].indexOf('#');
    lines[line - 1] = text + (note >= 0 ? `  ${lines[line - 1].slice(note)}` : '');
  }
  return lines.join('\n');
}

// use shows new code and, if every line is a wire, plays it. With a mistake
// in it, the last good version keeps playing.
let turn = 0;
let using; // the latest
const use = (next) => (using = play(next));
async function play(next) {
  code = next;
  const mine = ++turn;
  try {
    const res = await api('POST', '/api/wires', { code: next });
    if (mine !== turn) return; // edited again meanwhile
    list = res.wires;
    errors = res.errors;
    if (errors.length && window.sheet) { // only the text can hold a mistake, so say why and go back
      code = settings.wires || '';
      list = (await api('POST', '/api/wires', { code })).wires;
      if (mine !== turn) return;
      errors = [{ line: 0, text: `${errors[0].text}.` }];
    }
    if (!errors.length && next !== settings.wires) {
      shown = next;
      settings = await api('PATCH', '/api/settings', { wires: next });
    }
  } catch (err) {
    errors = [{ line: 0, text: err.message }];
  }
  if (mine === turn) draw();
}

function replaceAll(next) {
  window.sheet?.forget();
  before = code;
  use(next);
}

// ---- builder ----

const select = (label, options, value, onchange) => {
  const s = document.createElement('select');
  s.setAttribute('aria-label', label);
  for (const [v, text, group] of options) {
    let into = s;
    if (group) into = [...s.children].find((g) => g.label === group) || s.appendChild(Object.assign(document.createElement('optgroup'), { label: group }));
    into.append(new Option(text, v));
  }
  s.value = value;
  s.onchange = () => onchange(s.value);
  return s;
};
const pretty = (color) => color.replace(/_/g, ' ');
function colorOptions(current, extra) {
  const on = settings.colors.filter((c) => c.enabled || c.name === current);
  return [...on.map((c) => [c.name, pretty(c.name) + (c.enabled ? '' : ' (off)')]), ...extra];
}
const otherColor = (not) => (settings.colors.find((c) => c.enabled && c.name !== not) || settings.colors.find((c) => c.name !== not))?.name;

// Colors in the picture right now, so a new wire is one you can hear.
const inView = () => (window.platform?.inView?.() || []).filter((name) => settings.colors.some((c) => c.name === name && c.enabled));

let editing = 0; // the line whose menus are open

function named(color) {
  const b = document.createElement('b');
  const c = settings.colors.find((x) => x.name === color);
  if (c) b.append(colorSquare(c.rgb));
  b.append({ any: 'anything', all: 'every sound' }[color] || pretty(color));
  return b;
}

function sentence(w) {
  const what = document.createElement('span');
  [w, ...(w.plus || [])].forEach((i, n) => {
    if (n) what.append(' + ');
    if (isTimed(i.in)) what.append(...DO[i.in](i));
    else if (i.a === 'playhead') what.append(i.in === 'speed' ? 'Scratch faster' : 'The line moves right');
    else what.append(...((onPhoto() && ON_PHOTO[i.in]) || DO[i.in])(named(i.a), i.b && named(i.b)));
  });
  const arrow = Object.assign(document.createElement('span'), { className: 'arrow', textContent: '→' });
  const then = document.createElement('span');
  const word = Object.values(EFFECTS).flat().find(([out, up]) => out === w.out && up === goesUp(w))?.[2];
  if (steps(w.out)) then.append((w.out === 'beat.fill' ? 'a drum fill' : 'next chord') + (isHit(w) ? '' : ', on passing halfway'));
  else if (onBeat(w.out)) then.append(`the beat gets ${word}`);
  else if (w.out === 'echo') then.append(`echo gets ${word}`);
  else if (w.out === 'tempo') then.append(`tempo gets ${word}`);
  else if (w.out === 'bend') then.append(named(w.target), ` ${word.replace('bend', 'bends')}`);
  else then.append(named(w.target), ` gets ${word}`);
  if (isHit(w) && !steps(w.out)) then.append(' for a moment');
  return [what, arrow, then];
}

// Whether a line crosses the picture, on a photo or the camera.
const hasLine = () => !!window.platform?.line?.();
// Reads the line, and there isn't one.
const idle = (w) => { const all = [w, ...(w.plus || [])]; return !hasLine() && (all.some((i) => i.in === 'thickness') || all.every((i) => i.a === 'playhead')); };
const noBeat = (w) => onBeat(w.out) && settings.beat.style === 'off';

// What a wire is waiting for, when what it watches isn't there or hasn't happened.
function waitingFor(w) {
  if (isHit(w)) {
    if (w.in === 'every') return 'Waiting for its beat';
    if (w.in === 'touch') return `Waiting for ${pretty(w.a)} and ${pretty(w.b)} to touch`;
    const who = w.a === 'any' ? 'anything' : pretty(w.a);
    if (w.in === 'leaves') return hasLine() ? `Waiting for the line to leave ${who}` : `Waiting for ${who} to go`;
    return hasLine() ? `Waiting for the line to reach ${who}` : `Waiting for ${who} to appear`;
  }
  const who = [...new Set([w, ...(w.plus || [])].flatMap((i) => [i.a, i.b]).filter((c) => c && c !== 'playhead'))].map((c) => (c === 'any' ? 'anything' : pretty(c)));
  return who.length ? `Waiting for ${hasLine() ? 'the line to reach ' : ''}${who.join(' and ')}${hasLine() ? '' : ' to be in view'}` : 'Not moving yet';
}

// status is the line under a wire: what it reads now and what that makes of
// the sound, or for a moment, whether it has just happened.
function status(w) {
  const span = (className, text = '') => Object.assign(document.createElement('span'), { className, textContent: text });
  const box = span('status');
  if (idle(w)) box.append('Waiting: there’s no line crossing the picture. Turn on Line under it.');
  else if (noBeat(w)) box.append('Waiting: the beat is off. Choose one under Music.');
  else if (isHit(w)) box.append(span('lamp'), span('says', waitingFor(w)));
  else {
    const meter = span('meter');
    meter.append(document.createElement('span'));
    meter.classList.toggle('half', steps(w.out)); // it happens on passing the mark
    box.append(span('reads'), meter, span('gives'), span('says', waitingFor(w)));
    box.classList.add('waiting');
  }
  return box;
}
const share = (v) => `${Math.round(v * 100)}%`;
function showStatus(li, r) {
  const w = list.find((x) => String(x.line) === li.dataset.line);
  const box = li.querySelector('.status');
  if (!w || !box?.querySelector('.says')) return;
  const text = (q, t) => { const e = box.querySelector(q); if (e.textContent !== t) e.textContent = t; };
  if (isHit(w)) {
    if (r?.at > 0.5) box.lit = Date.now();
    const lit = Date.now() - (box.lit || 0) < 900; // long enough to notice
    box.classList.toggle('lit', lit);
    text('.says', lit ? 'Just happened' : waitingFor(w));
    return;
  }
  box.classList.toggle('waiting', !r);
  if (!r) { text('.says', waitingFor(w)); return; }
  const at = Math.max(0, Math.min(1, r.at));
  const reads = w.plus?.length ? 'Together' : w.a === 'playhead' ? { across: 'Line position', speed: 'Scratch speed' }[w.in] : READS.find(([i]) => i === w.in)?.[1].replace(/s$/, '');
  text('.reads', `${reads} ${share(at)}`);
  box.querySelector('.meter span').style.width = share(at);
  const out = CHANGES.find(([o]) => o === w.out)[1].replace(/^Beat: ./, (m) => m.at(-1).toUpperCase());
  text('.gives', steps(w.out) ? `${out} at 50%` : `${out} ${Math.abs(r.level) > 1 ? `${Math.round(r.level)} BPM` : share(r.level)}`);
}

function row(w) {
  const li = document.createElement('li');
  li.dataset.line = w.line;
  const open = editing === w.line;
  const title = document.createElement('button');
  title.type = 'button';
  title.className = 'wire';
  title.setAttribute('aria-expanded', open);
  title.append(...sentence(w));
  title.onclick = () => { editing = open ? 0 : w.line; draw(); };
  li.append(title, status(w));
  if (open) li.append(editor(w));
  return li;
}

const readsText = (key) => {
  const [, , what, low, high] = READS.find(([i]) => i === key) || [];
  if (what) return key === 'wave' ? 'Rises and falls by itself, in time with the music.' : `Watches ${what}. 0% is ${low}, 100% is ${high}.`;
  if (key === 'every') return 'A hit, in time with the music: it jumps to 100% on the beat, then fades.';
  return `A hit: it jumps to 100% when ${HITS.find(([i]) => i === key)?.[2]}, then fades.`;
};
const changesText = (w) => {
  const [, , what, low, high] = CHANGES.find(([o]) => o === w.out);
  if (w.out === 'chord.next') return isHit(w) ? 'Moves the chords on each time.' : 'Moves the chords on each time it passes halfway, going up.';
  if (w.out === 'beat.fill') return isHit(w) ? 'Plays a drum fill each time, up to the next bar.' : 'Plays a drum fill each time it passes halfway, going up.';
  return `Changes ${what}: 0% is ${low}, 100% is ${high}.`;
};

function editor(w) {
  const change = (fields) => {
    const n = { ...w, ...fields };
    if (isTimed(n.in)) n.beats = n.beats || (n.in === 'every' ? 4 : 8);
    else if (n.a === '' || (n.a === 'playhead' && !['across', 'speed'].includes(n.in))) n.a = inView()[0] || otherColor();
    if (isPair(n.in)) {
      if (n.a === 'any') n.a = otherColor(n.b);
      if (!n.b || n.b === n.a) n.b = otherColor(n.a);
    }
    // A hit rests somewhere else, so keep the direction and strength instead of the numbers.
    if (isHit(n) !== isHit(w) && n.out === w.out && !steps(n.out)) [n.from, n.to] = range(n.out, goesUp(w), amountOf(w) ?? 1, isHit(n));
    if (needsTarget(n.out) && !n.target) n.target = 'all';
    use(editLine(w.line, write(n)));
  };
  // Same strength, or a sensible one: "all the way" would make a loudness wire silent.
  const effect = (out, up, amount = amountOf(w) ?? 1) => {
    if (steps(out)) return { out, from: 0, to: 1 };
    const [from, to] = range(out, up, out.endsWith('loudness') && !w.out.endsWith('loudness') ? 0.8 : amount, isHit(w));
    return { out, from, to };
  };
  const box = document.createElement('div');
  box.className = 'wire-edit';
  const line = (label, ...parts) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('span'), { className: 'muted', textContent: label }), ...parts);
    box.append(d);
  };
  const hint = (text) => box.append(Object.assign(document.createElement('small'), { textContent: text }));
  const other = isTimed(w.in) || w.a === 'playhead';
  const first = !other && select('Object', colorOptions(w.a, isPair(w.in) ? [] : [['any', 'anything']]), w.a, (a) => change({ a }));
  const lined = (i) => i.includes('playhead') || i === 'thickness';
  const here = w.a === 'playhead' ? `${w.in}/playhead` : w.in;
  const actions = [...(onPhoto() ? PHOTO_INPUTS : INPUTS), ...OTHER_INPUTS.filter(([i]) => !(onPhoto() && i === 'thickness'))].filter(([i]) => hasLine() || !lined(i) || i === here);
  if (!actions.some(([i]) => i === here)) actions.push(INPUTS.find(([i]) => i === here));
  const grouped = actions.map(([i, text]) => [i, text, isMoment(i) ? 'A moment: jumps, then fades' : 'All the time: from 0% to 100%']);
  const doing = select('What you do', grouped, here, (v) => {
    const [i, source] = v.split('/');
    change({ in: i, a: source || (other ? '' : w.a) });
  });
  if (isTimed(w.in)) {
    const lengths = [...new Set([...(w.in === 'every' ? EVERY : WAVES), w.beats])].map((b) => [String(b), waveText(b)]);
    line('When', doing, select('How often', lengths, String(w.beats), (b) => change({ beats: Number(b) })));
  } else if (other) line('When', doing);
  else if (isPair(w.in)) {
    line('When I', doing, first, 'and', select('Other object', colorOptions(w.b, []).filter(([c]) => c !== w.a), w.b, (b) => change({ b })));
  } else if (onPhoto() || w.in === 'thickness') line('When', ...(onPhoto() ? [first, doing] : [doing, first]));
  else line('When I', doing, first);
  hint(readsText(here));
  {
    const mixes = [{ in: 'wave', beats: 1 }, { in: 'wave', beats: 4 }, { in: 'wave', beats: 16 }, ...inView().map((a) => ({ in: 'height', a })), ...(onPhoto() ? [{ in: 'across', a: 'playhead' }] : [])];
    const words = (i) => (i.in === 'wave' ? `waves, ${waveText(i.beats)}` : i.a === 'playhead' ? 'where the line is' : `how high ${pretty(i.a)} is`);
    const options = [['', 'nothing else'], ...mixes.map((i) => [source(i), words(i)])].filter(([v]) => v !== source(w));
    const now = mixed(w);
    if (!options.some(([v]) => v === now)) options.push([now, `${now} (custom)`]);
    line('mixed with', select('Mixed with', options, now, (v) => { if (v !== now) change({ plus: mixes.filter((i) => source(i) === v) }); }));
  }
  {
    const kind = needsTarget(w.out) ? 'color' : onBeat(w.out) && !steps(w.out) ? 'beat' : w.out;
    const target = select('What changes', [...colorOptions(w.target, [['all', 'every sound'], ['.echo', 'the echo'], ['.tempo', 'the tempo'], ['.chord.next', 'the chord'], ['.beat', 'the beat'], ['.beat.fill', 'a drum fill']])],
      kind === 'color' ? w.target : `.${kind}`, (t) => {
        if (t[0] === '.') change({ ...effect(t === '.beat' ? 'beat.busy' : t.slice(1), goesUp(w)), target: '' });
        else if (kind === 'color') change({ target: t });
        else change({ ...effect('brightness', goesUp(w)), target: t });
      });
    if (kind === 'chord.next') line('then change', target, 'to the next one');
    else if (kind === 'beat.fill') line('then play', target);
    else line('then make', target, select('How', EFFECTS[kind].map(([out, up, text]) => [`${out} ${up}`, text]), `${w.out} ${goesUp(w)}`, (v) => {
      const [out, up] = v.split(' ');
      change(effect(out, Number(up)));
    }));
    hint(changesText(w));
    const now = amountOf(w);
    const amounts = AMOUNTS.map(([a, text]) => [String(a), text]);
    if (!now) amounts.push(['', Math.max(w.from, w.to) > 1 ? `${num(w.from)} to ${num(w.to)} BPM (custom)` : `${Math.round(w.from * 100)}% to ${Math.round(w.to * 100)}% (custom)`]);
    if (!steps(kind)) line('by', select('How much', amounts, now ? String(now) : '', (a) => { if (a) change(effect(w.out, goesUp(w), Number(a))); }));
  }
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'btn';
  remove.textContent = 'Remove';
  remove.onclick = () => { editing = 0; replaceAll(editLine(w.line, null)); };
  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'btn';
  done.textContent = 'Done';
  done.onclick = () => { editing = 0; draw(); };
  const foot = document.createElement('div');
  foot.append(done, remove);
  box.append(foot);
  return box;
}

// newWire is one you'll hear and don't have yet: from what's moving, if
// anything is, to what's in the picture.
function newWire() {
  const wire = (i, a, out, target) => ({ in: i, a, out, target, from: 0, to: 1 });
  const on = settings.colors.filter((c) => c.enabled).map((c) => c.name);
  const seen = inView();
  const options = [];
  if (onPhoto()) { // nothing in a photo can be raised, but the line crossing it moves
    options.push(wire('across', 'playhead', 'brightness', 'all'), wire('across', 'playhead', 'echo', ''), wire('height', 'any', 'pitch', 'all'));
  }
  const from = [...new Set([...(onPhoto() ? [] : window.platform?.moving?.() || []), ...seen, ...(seen.length ? [] : on)])].filter((c) => on.includes(c));
  const to = seen.length ? seen : on;
  for (const out of ['brightness', 'pitch', 'loudness']) {
    for (const a of from) for (const b of [...to.filter((c) => c !== a), a]) options.push(wire('height', a, out, b));
  }
  const key = (w) => source(w) + w.out + (w.target || '');
  const had = new Set(list.map(key));
  return options.find((w) => !had.has(key(w))) || options[0] || wire('height', settings.colors[0].name, 'brightness', 'all');
}

$('wires-add').onclick = () => {
  const next = added(write(newWire()));
  editing = next.split('\n').length;
  use(next);
};

// randomWires makes up 3 to 5 wires that all do something here. They read
// colors in the picture, change a different thing each, and never fade a sound
// out or leave the tempo somewhere silly.
function randomWires() {
  const one = (options) => options[Math.floor(Math.random() * options.length)];
  const [photo, line, colors] = [onPhoto(), hasLine(), examples().slice(0, inView().length || 4)];
  const color = () => one(colors);
  const levels = [
    () => `wave(${one([2, 4, 8, 16])})`, () => `wave(${one([4, 8, 16, 32])})`, () => `${color()}.height`, () => 'any.height',
    () => 'any.roundness', () => `${color()}.size`, () => `wave(${one([3, 6, 12])}) + ${color()}.height`,
    ...(line ? [() => 'playhead.across', () => 'playhead.speed', () => 'any.thickness'] : []),
    ...(photo ? [] : [() => 'any.speed', () => `${color()}.across`, () => `${color()}.speed`]),
    ...(!photo && colors.length > 1 ? [() => { const a = color(); return `distance(${a}, ${one(colors.filter((c) => c !== a))})`; }] : []),
  ];
  const moments = !photo || line ? [() => `${color()}.appears`, () => `${color()}.leaves`] : [];
  if (moments.length) moments.push(() => `every(${one([4, 8, 16])})`);
  const any = [...levels, ...moments, ...moments];
  const both = (lo, hi) => one([`${lo}..${hi}`, `${lo}..${hi}`, `${hi}..${lo}`]); // backwards now and then
  const ideas = [
    () => `${one(levels)()} -> all.brightness ${both(one([0.2, 0.3, 0.4]), one([0.8, 0.9, 1]))}`,
    () => `${one(any)()} -> ${color()}.brightness ${both(one([0.1, 0.3]), one([0.8, 1]))}`,
    () => `${one(levels)()} -> all.loudness ${both(one([0.4, 0.5]), 1)}`,
    () => `${one(any)()} -> ${color()}.loudness ${both(0.4, 1)}`,
    () => `${one(any)()} -> echo ${both(0, one([0.4, 0.6, 0.7]))}`,
    () => `${one(levels)()} -> ${color()}.pitch ${both(one([0, 0.2]), one([0.8, 1]))}`,
    () => `${one(any)()} -> ${color()}.bend 0..${one([-1, -0.5, 0.5, 1])}`,
    () => `${one(levels)()} -> tempo ${one(['70..100', '80..120', '90..130'])}`,
    ...(moments.length ? [() => `${one(moments)()} -> chord.next`, () => `${one(moments)()} -> chord.next`] : []),
    ...(settings.beat.style === 'off' ? [] : [
      () => `${one(levels)()} -> beat.busy ${both(0.2, 1)}`, () => `${one(any)()} -> beat.glitch ${both(0, one([0.3, 0.6]))}`, () => `every(${one([2, 3, 4, 6, 8])}) -> beat.glitch 0..0.7`,
      () => `${one(levels)()} -> beat.swing ${both(0, 0.6)}`, ...(moments.length ? [() => `${one(moments)()} -> beat.fill`] : []),
    ]),
  ];
  const wires = new Map(); // by what they change
  for (let i = 0, want = 3 + Math.floor(Math.random() * 3); i < 60 && wires.size < want; i++) {
    const text = one(ideas)();
    const out = text.split(' -> ')[1].split(' ')[0];
    if (!wires.has(out) && fits([text])) wires.set(out, text);
  }
  return `# Made up at random\n${[...wires.values()].join('\n')}`;
}
$('wires-random').onclick = () => { editing = 0; replaceAll(randomWires()); };

// ---- the patch bay ----

const outText = (w) => (needsTarget(w.out) ? `${token(w.target)}.${w.out}` : w.out);
const same = (a, b) => source(a) === source(b) && mixed(a) === mixed(b) && outText(a) === outText(b);
const added = (line) => (code.trim() ? `${code.replace(/\s+$/, '')}\n${line}` : line);
// strength is a new wire's range: all the way, but never to silence.
const strength = (w, up = 1, amount = 1) => (steps(w.out) ? [0, 1] : range(w.out, up, w.out.endsWith('loudness') ? Math.min(amount, 0.8) : amount, isHit(w)));
const BOXES_KEY = 'chromesthesia-wires-boxes'; // where the player put them; the browser version keeps its own
let ownBoxes = {};
try { ownBoxes = { ...JSON.parse(localStorage.getItem(BOXES_KEY)) }; } catch { /* in columns */ }
const patch = window.makePatch($('wires-patch'), {
  source, outText, token, sentence, isMoment, isHit, isPair, steps, pretty, waves: WAVES, every: EVERY, isTimed, waveText,
  square: colorSquare,
  label: (key) => [...READS, ...HITS, ...CHANGES].find(([k]) => k === key)[1].replace(/^Beat: ./, (m) => m.at(-1).toUpperCase()),
  scene: () => ({ colors: settings.colors, seen: inView(), photo: onPhoto(), line: hasLine(), song: !!window.platform?.layers?.song()?.open, apart: apart() }),
  beatOff: () => settings.beat.style === 'off',
  waiting: (w) => (idle(w) ? 'Waiting for a line. Turn on Line under the picture' : waitingFor(w)),
  editing: () => editing,
  layout: () => window.platform?.boxes?.() || ownBoxes,
  setLayout(to) {
    if (window.platform?.setBoxes) { window.platform.setBoxes(to); return; }
    ownBoxes = to;
    try { localStorage.setItem(BOXES_KEY, JSON.stringify(to)); } catch { /* not remembered */ }
  },
  edit(line) { editing = editing === line ? 0 : line; draw(); },
  connect(from, to) {
    const w = { target: '', ...from, ...to };
    [w.from, w.to] = strength(w);
    const have = list.find((x) => same(x, w));
    if (have) { editing = have.line; draw(); return; }
    const next = added(write(w));
    editing = next.split('\n').length;
    replaceAll(next);
  },
  mix(w, from) { editing = w.line; replaceAll(editLine(w.line, write({ ...w, plus: [...(w.plus || []), from] }))); },
  move(w, to) {
    const n = { ...w, target: '', ...to };
    if (n.out !== w.out) [n.from, n.to] = strength(n, goesUp(w), amountOf(w) ?? 1);
    editing = w.line;
    replaceAll(editLine(w.line, write(n)));
  },
  // Input k comes from somewhere else, or from nothing.
  from(w, k, to) {
    const ins = [w, ...(w.plus || [])].map(({ in: i, a, b, beats }) => ({ in: i, a, b, beats }));
    if (to) ins[k] = to; else ins.splice(k, 1);
    if (!ins.length) { this.remove(w); return; }
    const n = { ...w, a: '', b: '', beats: 0, ...ins[0], plus: ins.slice(1) };
    if (isHit(n) !== isHit(w) && !steps(n.out)) [n.from, n.to] = strength(n, goesUp(w), amountOf(w) ?? 1);
    editing = w.line;
    replaceAll(editLine(w.line, write(n)));
  },
  remove(w) { editing = 0; replaceAll(editLine(w.line, null)); },
});
let wasRoomy = null;
new ResizeObserver(() => { if (settings && wasRoomy !== roomy()) { wasRoomy = roomy(); draw(); } }).observe($('wires'));

// ---- code ----

let typing;
$('wires-code').oninput = (e) => {
  if (window.sheet) { window.sheet.typed(e.target.value); return; } // the browser version: everything as text, not just wires
  code = e.target.value;
  clearTimeout(typing);
  typing = setTimeout(() => use(code), 400);
};
// The values run beside the code, line for line.
$('wires-code').onscroll = () => { $('wires-values').scrollTop = $('wires-code').scrollTop; };
$('wires-copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(window.sheet?.all() || $('wires-code').value);
    $('wires-copy').textContent = 'Copied';
  } catch {
    $('wires-code').select();
    $('wires-copy').textContent = 'Selected: press Cmd+C or Ctrl+C';
  }
  setTimeout(() => { $('wires-copy').textContent = window.sheet ? 'Copy it all' : 'Copy code'; }, 2000);
};

// ---- both ----

// The guide: every input and output, and what its two ends mean.
{
  const cell = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const table = (heads, rows) => {
    const t = document.createElement('table');
    const tr = (tag, cells) => { const r = document.createElement('tr'); r.append(...cells.map((c, i) => cell(i ? tag : 'th', c))); return r; };
    t.append(tr('th', heads), ...rows.map((r) => tr('td', r)));
    return t;
  };
  $('wires-guide').append(
    cell('h3', 'What it can watch'),
    table(['', 'reads', '0%', '100%'], READS.map(([, ...r]) => r)),
    cell('h3', 'Moments'),
    cell('p', 'These happen all at once: the wire jumps to 100%, then fades within a second or so.'),
    table(['', 'when'], HITS.map(([, ...r]) => r)),
    cell('h3', 'What it can change'),
    table(['', 'is', '0%', '100%'], CHANGES.map(([, ...r]) => r)),
    cell('p', 'Anything can go to anything. If two wires change the same thing, you hear the average.'),
  );
}
$('wires-undo').onclick = () => {
  if (before === null) return;
  const back = before;
  before = null;
  editing = 0;
  use(back);
};
document.querySelectorAll('#wires [data-view]').forEach((b) => {
  b.onclick = () => {
    view = b.dataset.view;
    try { localStorage.setItem(VIEW_KEY, VIEWS[view]); } catch { /* not remembered */ }
    draw();
  };
});

// ---- ready-made wires ----

const place = () => ({ photo: onPhoto(), line: hasLine() });
function readyLines(r) {
  const [a = 'any', b = a] = examples(); // there may be just one color
  return r.wires(a, b, place()).map((l) => `${l}  # ${r.name}`);
}
const isOf = (r, line) => { const at = line.indexOf('#'); return at > 0 && line.slice(0, at).trim() && line.slice(at + 1).trim() === r.name; };
const linesOf = (r) => code.split('\n').filter((l) => isOf(r, l));
const written = new Map(); // name → its lines as they were added, to tell whether they've been edited
let about = null; // the one being pointed at, or last pressed

function toggle(r) {
  about = r;
  editing = 0;
  const mine = linesOf(r);
  if (mine.length) {
    written.delete(r.name);
    replaceAll(code.split('\n').filter((l) => !isOf(r, l)).join('\n'));
    return;
  }
  const lines = readyLines(r);
  written.set(r.name, lines.join('\n'));
  replaceAll(added(lines.join('\n')));
}

// shared names what a ready-made's wires change that others change too.
function shared(r) {
  const at = new Set(code.split('\n').flatMap((l, i) => (isOf(r, l) ? [i + 1] : [])));
  const clash = list.filter((w) => at.has(w.line) && !steps(w.out)).find((w) => list.some((o) => !at.has(o.line) && o.out === w.out && (o.target === w.target || o.target === 'all' || w.target === 'all')));
  return clash && CHANGES.find(([o]) => o === clash.out)[1].replace(/^Beat: /, 'beat ').toLowerCase();
}

function drawAbout() {
  const p = $('wires-about-ready');
  if (!about) { p.textContent = 'Each one adds its wires to yours. Stack a few, and press one again to take it out.'; return; }
  const on = linesOf(about).length > 0;
  const same = on && shared(about);
  p.replaceChildren(typeof about.about === 'function' ? about.about(place()) : about.about, same ? ` Something else changes ${same} too, so you hear the average.` : '');
  if (about.beat && settings.beat.style === 'off') {
    p.append(' It needs a beat. ', Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Start one', onclick: async () => {
      settings = await api('PATCH', '/api/settings', { beat: { style: 'house' } });
      window.panel?.use(settings);
      draw();
    } }));
  }
}

// drawReady shows which ready-mades are on. One that's on stays in sight even
// where it wouldn't be offered, so it can be taken out.
function drawReady() {
  const here = place();
  const box = $('wires-examples');
  const offered = READY.filter((r) => ((!r.on || r.on(here)) && fits(readyLines(r))) || linesOf(r).length);
  const names = offered.map((r) => r.name).join();
  if (box.dataset.names !== names) {
    box.dataset.names = names;
    box.replaceChildren(...offered.map((r) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: r.name, onclick: () => toggle(r) });
      b.onpointerenter = (e) => { if (e.pointerType === 'mouse') { about = r; drawAbout(); } };
      b.onfocus = () => { if (b.matches(':focus-visible')) { about = r; drawAbout(); } };
      return b;
    }));
  }
  [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', linesOf(offered[i]).length > 0));
  $('wires-clear').hidden = !code.trim();
  drawAbout();
}
$('wires-clear').onclick = () => { editing = 0; written.clear(); replaceAll(''); };

// drawExamples writes the snippets for this picture.
function drawExamples() {
  $('wires-snippets').replaceChildren('Add: ', ...SNIPPETS[kind()](...examples()).filter((text) => fits([text])).map((text) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = () => use(code.trim() ? `${code.replace(/\s+$/, '')}\n${text}` : text);
    return b;
  }));
}

const colorsOf = (w) => [w.target, ...[w, ...(w.plus || [])].flatMap((i) => [i.a, i.b])];

// absent lists the colors these wires read or change that aren't in the picture.
function absent() {
  const seen = inView();
  if (!seen.length) return [];
  const used = new Set(list.flatMap(colorsOf).filter((c) => settings.colors.some((x) => x.name === c)));
  return [...used].filter((c) => !seen.includes(c));
}

// useSeen swaps those for colors that are, keeping different ones different
// while there are enough to go round.
function useSeen() {
  const gone = absent();
  const used = new Set(list.flatMap(colorsOf));
  const free = inView().filter((c) => !used.has(c));
  const swap = new Map(gone.map((c, i) => [token(c), token(free[i] || inView()[i % inView().length])]));
  replaceAll(code.split('\n').map((line) => {
    const at = line.indexOf('#');
    const wire = at < 0 ? line : line.slice(0, at);
    return wire.replace(/[\p{L}\p{N}_]+/gu, (word) => swap.get(word.toLowerCase()) || word) + (at < 0 ? '' : line.slice(at));
  }).join('\n'));
}

function draw() {
  // The text on show, where its wires start, and what's wrong with it.
  const sheet = window.sheet && settings ? window.sheet.view() : { text: code, first: 0, errors, notes: [], undo: false };
  const wrongs = [...errors, ...(window.sheet ? sheet.errors : [])];
  const box = $('wires-code');
  const gone = absent();
  $('wires-absent').hidden = !gone.length;
  $('wires-absent').firstChild.textContent = `${gone.map(pretty).join(' and ')} ${gone.length > 1 ? "aren't" : "isn't"} in this picture, so ${gone.length > 1 ? 'those wires are' : 'that wire is'} doing nothing. `;
  document.querySelectorAll('#wires [data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === showing()));
  const patched = showing() === 'patch';
  document.querySelector('#wires [data-view=patch]').hidden = !roomy();
  $('wires-builder').hidden = showing() === 'code';
  $('wires-patch').hidden = !patched;
  $('wires-about').hidden = patched;
  if (!window.sheet) $('wires-coder').hidden = view !== 'code';
  if ($('code-undo')) $('code-undo').hidden = !sheet.undo;
  $('wires-undo').hidden = before === null || before === code;
  if (box.value !== sheet.text) {
    const spot = [box.selectionStart, box.selectionEnd].map((i) => { const up = box.value.slice(0, i).split('\n'); return [up.length - 1, up.at(-1).length]; });
    const top = box.scrollTop;
    box.value = sheet.text;
    if (document.activeElement === box) {
      const lines = sheet.text.split('\n');
      box.setSelectionRange(...spot.map(([row, col]) => (row < lines.length ? lines.slice(0, row).reduce((n, l) => n + l.length + 1, 0) + Math.min(col, lines[row].length) : sheet.text.length)));
    }
    box.scrollTop = top;
  }
  $('wires-empty').hidden = patched || list.length > 0 || wrongs.length > 0;
  // Rebuilding the rows would drop the keyboard's place, so put it back.
  const at = document.activeElement?.closest('#wires-list li');
  const spot = at && [at.dataset.line, [...at.querySelectorAll('select, input, button')].indexOf(document.activeElement)];
  $('wires-list').replaceChildren(...list.filter((w) => !patched || w.line === editing).map(row)); // the patch bay draws the rest
  if (patched) patch.draw(list);
  if (spot) document.querySelector(`#wires-list li[data-line="${spot[0]}"]`)?.querySelectorAll('select, input, button')[spot[1]]?.focus();
  const wrong = new Set([...wrongs, ...sheet.notes].map((e) => e.line));
  const wired = new Map(list.map((w) => [w.line, w]));
  $('wires-values').replaceChildren(...sheet.text.split('\n').map((_, i) => {
    const line = document.createElement('div');
    const n = i + 1 - sheet.first; // its line among the wires
    line.dataset.line = n;
    if (wrong.has(i + 1)) Object.assign(line, { className: 'wrong', textContent: '✕ fix' });
    else if (n > 0 && wired.has(n)) line.append(Object.assign(document.createElement('i')), Object.assign(document.createElement('span'), { textContent: idle(wired.get(n)) ? 'no line' : noBeat(wired.get(n)) ? 'no beat' : '–' }));
    return line;
  }));
  $('wires-values').scrollTop = $('wires-code').scrollTop;
  const mistakes = (inBuilder) => [...[...wrongs, ...(inBuilder ? [] : sheet.notes)].map((e) => {
    const li = document.createElement('li');
    if (inBuilder && e.line) li.append(Object.assign(document.createElement('code'), { textContent: sheet.text.split('\n')[e.line - 1] }));
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = (e.line && !inBuilder ? `Line ${e.line}: ` : '') + e.text + (inBuilder ? ' (fix in Code)' : '');
    b.onclick = () => { // go to it
      if (window.sheet) window.sheet.show(true); else view = 'code';
      draw();
      const at = sheet.text.split('\n').slice(0, e.line - 1).join('\n').length + (e.line > 1 ? 1 : 0);
      box.focus();
      box.setSelectionRange(at, at + (sheet.text.split('\n')[e.line - 1] || '').length);
      box.scrollTop = Math.max(0, (e.line - 4) * 24);
    };
    li.append(b);
    return li;
  }), ...(wrongs.length && (window.sheet || settings.wires) ? [Object.assign(document.createElement('li'), { className: 'muted', textContent: 'The last version without mistakes is still playing.' })] : [])];
  $('wires-errors').replaceChildren(...mistakes(false));
  $('wires-broken').replaceChildren(...mistakes(true));
  drawReady();
  sectionNow('wires', wrongs.length ? 'needs a fix' : list.length ? `${list.length} wire${list.length === 1 ? '' : 's'}` : 'none yet');
}

const colorsKey = () => settings.colors.map((c) => c.name + c.enabled).join();
let colorsShown = '';
let wasApart = false;
let beatless = null; // whether the beat was off when this was drawn
$('wires-use-seen').onclick = useSeen;
window.wires = {
  token,
  words: { READS, HITS, CHANGES },
  draw,
  forget() { before = null; errors = []; },
  flush: () => using,
  offers: (out) => !apart() || !ofSong(out),
  // The picture changed, so what's worth suggesting did too.
  refresh() {
    if (!settings) return;
    drawExamples();
    // Ready-mades nobody has edited move to the colors in this photo.
    let next = code;
    if (onPhoto() && absent().length) {
      for (const r of READY) {
        const was = written.get(r.name);
        if (!was || !next.includes(was) || linesOf(r).join('\n') !== was) continue;
        const now = readyLines(r).join('\n');
        next = next.replace(was, () => now);
        written.set(r.name, now);
      }
    }
    if (next !== code) use(next); else draw();
  },
  // The settings changed: here, in another window, or by loading a file.
  render() {
    const beat = settings.beat.style === 'off';
    if ((settings.wires || '') === shown && colorsKey() === colorsShown && beat === beatless && apart() === wasApart) return;
    beatless = beat;
    wasApart = apart();
    colorsShown = colorsKey();
    if ((settings.wires || '') !== shown) code = shown = settings.wires || '';
    use(code);
    drawExamples();
  },
  // The same for the cables alone, as often as there are pictures.
  glow(readings) { patch.levels(readings); },
  // How far along each wire is, a few times a second.
  levels(readings) {
    patch.levels(readings);
    const live = new Set();
    for (const r of readings) {
      live.add(String(r.line));
      const beside = document.querySelector(`#wires-values [data-line="${r.line}"]`);
      if (beside?.firstChild?.style) {
        beside.firstChild.style.setProperty('--at', r.at);
        beside.lastChild.textContent = Math.abs(r.level) > 1 ? Math.round(r.level) : r.level.toFixed(2);
      }
    }
    // Its object isn't in view, so nothing's happening.
    document.querySelectorAll('#wires-values [data-line]:not(.wrong)').forEach((d) => {
      if (d.lastChild && !live.has(d.dataset.line)) { if (d.lastChild.textContent !== 'no line') d.lastChild.textContent = '–'; d.firstChild.style.setProperty('--at', 0); }
    });
    document.querySelectorAll('#wires-list li[data-line]').forEach((li) => showStatus(li, readings.find((r) => String(r.line) === li.dataset.line)));
  },
};
if (settings) { drawExamples(); window.wires.render(); }
})();
