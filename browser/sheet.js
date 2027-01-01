// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The whole instrument as text: the Code view. Everything a player can set is a
// line in it, so it can be read, edited, copied, kept in a file and sent to
// someone. It goes both ways: editing the text changes the page, and turning a
// knob or dragging a shape changes its line, leaving the player's notes alone.
(() => {
'use strict';
const $ = (id) => document.getElementById(id);
const { platform } = window;
const { token } = window.wires;
const KEY = 'chromesthesia-code'; // the text, if the player has written notes in it
const OPEN_KEY = 'synesthesia-code-open';
const LONGEST = 60000;

// ---- how values are written ----
// Each kind shows a value as text and reads it back (undefined = it can't).

const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0]);
const plain = (t) => t.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
const number = { show: String, read: (t) => (NUMBER.test(t) ? Number(t) : undefined), takes: 'a number' };
const whole = { show: String, read: (t) => (/^-?\d{1,6}$/.test(t) ? Number(t) : undefined), takes: 'a whole number' };
const percent = {
  show: (v) => `${Number((v * 100).toPrecision(8))}%`,
  read: (t) => { const n = t.replace(/\s*%$/, ''); return NUMBER.test(n) ? Number((Number(n) / 100).toPrecision(10)) : undefined; },
  takes: 'a percentage, like 50%',
};
const yes = { show: (v) => (v ? 'yes' : 'no'), read: (t) => new Map([['yes', true], ['on', true], ['true', true], ['no', false], ['off', false], ['false', false]]).get(plain(t)), takes: 'yes or no', options: ['yes', 'no'] };
const text = { show: String, read: (t) => t, takes: 'something' };
// one of some ids, each with the words the page uses for it
const choice = (words) => ({
  show: (v) => words[v] ?? String(v),
  read: (t) => Object.keys(words).find((id) => plain(words[id]) === plain(t)) ?? Object.keys(words).find((id) => plain(id) === plain(t)),
  takes: list(Object.values(words)),
  options: Object.values(words), // for suggest.js
});
const oneOf = (values) => choice(Object.fromEntries(values.map((v) => [v, v])));
const numbers = (...most) => ({
  show: (v) => v.map((n) => Number(n.toFixed(2))).join(' '),
  read: (t) => { const n = t.split(/[\s,]+/).map(Number); return n.length === most.length && n.every((x, i) => Number.isInteger(x) && x >= 0 && x <= most[i]) ? n : undefined; },
  takes: `${most.length} whole numbers, up to ${[...new Set(most)].join(' and ')}`,
});
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const pitch = {
  show: (n) => NAMES[n % 12] + (Math.floor(n / 12) - 1),
  read: (t) => {
    const m = t.match(/^([a-g])([#♯b♭]?)(-?\d)$/i);
    if (!m) return undefined;
    const n = NAMES.indexOf(m[1].toUpperCase()) + ('#♯'.includes(m[2]) && m[2] ? 1 : m[2] ? -1 : 0) + 12 * (Number(m[3]) + 1);
    return n >= 0 && n <= 127 ? n : undefined;
  },
  takes: 'a note, like C4 or F#3',
};
const hsv = {
  show: (v) => `${v[0].join(' ')} to ${v[1].join(' ')}`,
  read: (t) => { const [a, b, more] = t.split(/\s+to\s+/i).map(numbers(180, 255, 255).read); return a && b && !more ? [a, b] : undefined; },
  takes: 'two sets of hue (up to 180), saturation and brightness (up to 255), like 95 80 60 to 125 255 255',
};
const lab = {
  show: (v) => v.map((n) => Number(n.toFixed(2))).join(' '),
  read: (t) => { const n = t.split(/[\s,]+/).map(Number); return n.length === 5 && n.every((x, i) => Number.isFinite(x) && Math.abs(x) <= 300 && (i < 3 || x >= 0)) ? n : undefined; },
  takes: 'five numbers: L, a, b, how far off still counts, and how much lightness matters',
};
const looks = { ...numbers(255, 255, 255), takes: 'how the color you taught looks: red, green and blue, like 230 180 150' };
const steps = {
  show: (v) => v || 'none',
  read: (t) => (/^none$/i.test(t) ? '' : t.length <= 160 && /^[xogr.\-\s|]+$/i.test(t) ? t.toLowerCase() : undefined),
  takes: 'a pattern, four letters to a beat: x a hit, o softer, g a ghost, r two quick ones, . a rest. Or none',
};
const boxes = {
  show: (v) => Object.entries(v || {}).map(([k, [x, y]]) => `${k} ${x},${y}`).join('; ') || 'columns',
  read(t) {
    if (/^columns$/i.test(t)) return {};
    const all = t.split(';').filter((p) => p.trim()).map((p) => p.trim().toLowerCase().match(/^((?:in|out) [\p{L}\p{N}_]+)\s+(\d+)\s*,\s*(\d+)$/u));
    return all.length && all.every(Boolean) ? Object.fromEntries(all.map(([, k, x, y]) => [k, [Number(x), Number(y)]]).sort(([a], [b]) => (a < b ? -1 : 1))) : undefined;
  },
  takes: 'columns, or where each box is: in red 0,120; out echo 100,40 (percent across, pixels down)',
};
const sounds = platform.sounds;
const colorSound = {
  show: ([on, sound, level = 1]) => (on ? 'on' : 'off') + (sound ? `, ${sounds[sound]}` : '') + (level === 1 ? '' : `, ${percent.show(level)}`),
  read: (t) => {
    const [first, ...rest] = t.split(',');
    const on = yes.read(first);
    const level = /%\s*$/.test(rest.at(-1) || '') ? percent.read(rest.pop().trim()) : 1;
    const name = rest.join(',').trim();
    const sound = name && choice(sounds).read(name);
    return on === undefined || sound === undefined || !(level >= 0 && level <= 2) ? undefined : [on, sound, level];
  },
  takes: 'on or off, then a sound and a level from 0% to 200% if you want other ones, like: on, Felt piano, 80%',
  parts: [['on', 'off'], Object.values(sounds)], // choices between the commas
};

// ---- the lines ----

const at = (path, kind) => ({
  ...kind,
  get: (s) => path.reduce((o, k) => o?.[k], s),
  set: (s, v) => { path.slice(0, -1).reduce((o, k) => o[k], s)[path.at(-1)] = v; },
});
const PARTS = { bass: 'bass', pad: 'chords', arp: 'broken chords', lead: 'melody', color: 'sparkle', drum: 'drums', off: 'silent' };
const COMMON = ['octave', 'timing', 'grid_div', 'repeat_beats', 'note_length_ms', 'notes', 'level'];
const PART_LINES = { // what each part uses
  bass: COMMON, pad: [...COMMON, 'smooth', 'sevenths'], arp: ['octave', 'grid_div', 'note_length_ms', 'notes', 'level', 'pattern', 'swing', 'sevenths'],
  lead: COMMON, color: COMMON, drum: ['timing', 'grid_div', 'repeat_beats', 'note_length_ms', 'level', 'pattern', 'swing', 'drum_notes'],
};
const TIMING = { free: 'right away', grid: 'on the grid' };
const menu = (e) => Object.fromEntries([...e.options].map((o) => [o.value, o.value === '0' ? 'none' : o.textContent]));

// sections lists every line, in order. Colors are the player's own. Master has
// what the whole song shares.
function sections(s) {
  const set = (path, kind) => at(['settings', ...path.split('.')], kind);
  const colors = s.settings.colors.map((c, i) => [token(c.name), c.name, ['settings', 'colors', i]]);
  const kindOf = { octave: whole, timing: choice(TIMING), grid_div: whole, repeat_beats: number, note_length_ms: whole, notes: whole, level: percent, smooth: yes, sevenths: yes, swing: number, drum_notes: numbers(127, 127, 127) };
  const all = {
    wires: {},
    music: {
      tempo: set('tempo.bpm', { ...number, takes: 'a number, from 20 to 300' }),
      key: set('harmony.root', pitch),
      scale: set('harmony.scale', oneOf(Object.keys(menu(document.querySelector('[data-path="harmony.scale"]'))))),
      chords: set('compose.progression', text),
      chords_on: set('compose.enabled', yes),
      bars_per_chord: set('compose.bars_per_chord', whole),
      beats_per_bar: set('compose.beats_per_bar', whole),
      play_as: set('arrangement', choice({ classic: 'shapes', band: 'a band' })),
      shapes_play: set('play.mode', choice({ hold: 'held notes', track: 'held notes that bend', pulse: 'short notes' })),
      notes_from: set('play.note_mode', choice({ area: 'color and size', single: 'color only', spatial: 'left to right' })),
      notes_from_height: set('play.height_pitch', yes),
      notes_land: set('play.timing', choice(TIMING)),
      grid_per_beat: set('play.grid_div', whole),
      repeat_beats: set('play.repeat_beats', number),
      note_length_ms: set('play.note_length_ms', whole),
    },
    sound: {
      sound: at(['room'], oneOf(platform.rooms)),
      echo: at(['echo'], percent),
      space: at(['space'], percent),
      wear: at(['wear'], percent),
      shape: at(['shape'], percent),
      line_crosses_in: at(['scan'], choice(menu($('scan')))),
      line_on_camera: at(['cameraScan'], choice(menu($('scan')))),
      lock_shapes: at(['lock'], yes),
    },
    beat: {
      beat: set('beat.style', choice(Object.fromEntries([...$('beat').options].map((o) => [o.value, o.value === 'own' ? 'own' : o.textContent.toLowerCase()])))),
      beat_kit: at(['kit'], choice({ '': 'goes with the sound', ...platform.kits })),
      beat_busy: set('beat.busy', percent),
      beat_swing: set('beat.swing', percent),
      beat_level: set('beat.level', percent),
      beat_glitch: set('beat.glitch', percent),
      beat_glitch_kind: set('beat.glitch_kind', choice(Object.fromEntries(Object.entries(platform.glitches).map(([k, v]) => [k, v.toLowerCase()])))),
      beat_kick: set('beat.kick', steps),
      beat_snare: set('beat.snare', steps),
      beat_hat: set('beat.hat', steps),
    },
    patch: { boxes: at(['boxes'], boxes) },
    colors: Object.fromEntries(colors.map(([key, name, path]) => [key, {
      ...colorSound,
      get: (x) => [at([...path, 'enabled']).get(x), x.colors[name] || '', x.levels[name] ?? 1],
      set: (x, [on, sound, level]) => { if (level === 1) delete x.levels[name]; else x.levels[name] = level; at([...path, 'enabled']).set(x, on); if (sound) x.colors[name] = sound; else delete x.colors[name]; },
    }])),
    canvas: {},
    band: {
      ...Object.fromEntries(colors.map(([key, name]) => [`${key}.part`, set(`band.roles.${name}`, choice(PARTS))])),
      ...Object.fromEntries(Object.entries(PART_LINES).flatMap(([role, fields]) => fields.map((f) => [
        `${token(PARTS[role])}.${f}`,
        set(`band.parts.${role}.${f}`, f === 'pattern' ? oneOf(role === 'drum' ? ['up', 'groove'] : ['up', 'down', 'updown']) : kindOf[f]),
      ]))),
    },
    details: {
      repeat_ms: set('play.repeat_ms', whole),
      repeat_follows_tempo: set('play.repeat_sync', yes),
      shortest_gap_ms: set('play.gap_ms', whole),
      moved_enough: set('play.move_threshold', percent),
      most_notes_per_color: set('play.max_voices_per_color', whole),
      notes_per_color: set('play.notes_per_color', whole),
      mpe: set('play.mpe', yes),
      bend_semitones: set('play.bend_semis', number),
      tempo_follows_movement: set('tempo.dynamic', yes),
      slowest_tempo: set('tempo.min_bpm', number),
      fastest_tempo: set('tempo.max_bpm', number),
      movement_needed: set('tempo.sensitivity', percent),
    },
    camera: {
      smallest: set('detection.min_area', percent),
      largest: set('detection.max_area', percent),
      frames_to_start: set('detection.response_frames', whole),
      frames_to_stop: set('detection.release_frames', whole),
      picture_width: set('detection.process_width', whole),
      ...Object.fromEntries(colors.flatMap(([key, , path]) => [
        ...(s.settings.colors[path[2]].taught ? [[`${key}.taught`, { ...looks, get: (x) => at(path).get(x)?.rgb, set: (x, v) => { at(path).get(x).rgb = v; } }]] : []),
        [`${key}.finds_by`, at([...path, 'method'], oneOf(['hsv', 'lab', 'hybrid']))],
        [`${key}.hsv`, {
          ...hsv, get: (x) => { const c = at(path).get(x); return [c.hsv_lower, c.hsv_upper]; },
          set: (x, [lo, hi]) => Object.assign(at(path).get(x), { hsv_lower: lo, hsv_upper: hi }),
        }],
        [`${key}.lab`, {
          ...lab, get: (x) => { const l = at(path).get(x).lab; return [...l.target, l.delta_e, l.lightness_weight]; },
          set: (x, [l, a, b, delta_e, lightness_weight]) => { at(path).get(x).lab = { target: [l, a, b], delta_e, lightness_weight }; },
        }],
        [`${key}.midi_port`, at([...path, 'port'], text)],
      ])),
    },
  };
  if (!s.master) return all;
  const music = Object.fromEntries(['tempo', 'key', 'scale', 'chords', 'chords_on', 'bars_per_chord', 'beats_per_bar'].map((k) => [k, all.music[k]]));
  return { wires: {}, music, beat: all.beat, patch: all.patch };
}
const ABOUT = {
  patch: '# where you put the boxes in the Patch view',
  beat: '# kick, snare and hat are for beat = own',
  canvas: '# shape, color, middle (out of 1280,720), size. Later ones are in front.',
  colors: '# on or off, and a sound if you chose one',
  band: '# used when play_as is a band',
  camera: '# fits your camera and room, so Share links leave it out',
};
const INTRO = ['# Everything you hear and see. Change a line and it plays.', '# To play another one, select all and paste it in.'];

// ---- shapes ----

const tidy = (n) => String(Number(n.toFixed(2)));
const showShape = (s) => `${s.kind} ${token(s.color)} at ${tidy(s.x)},${tidy(s.y)} size ${tidy(2 * s.w)}x${tidy(2 * s.h)}`;
const SHAPE = /^([a-z]+)\s+([a-z]+)\s+(?:at\s+)?(-?[\d.]+)\s*,\s*(-?[\d.]+)\s+(?:size\s+)?([\d.]+)(?:\s*[x×]\s*([\d.]+))?$/i;
function readShape(t) {
  const m = t.match(SHAPE);
  if (!m) return { error: 'Shapes look like this: circle red at 640,360 size 120x120' };
  const { kinds, paints } = platform.shapes;
  const kind = kinds.find((k) => k === m[1].toLowerCase());
  const color = paints.find((p) => token(p) === m[2].toLowerCase());
  if (!kind) return { error: `There's no “${m[1]}”. Shapes are ${list(kinds)}.` };
  if (!color) return { error: `There's no ${m[2]} paint. Paints are ${list(paints.map(token))}.` };
  const [x, y, w, h] = [m[3], m[4], m[5], m[6] ?? m[5]].map(Number);
  if (![x, y, w, h].every(Number.isFinite)) return { error: 'One of those numbers isn’t a number.' };
  return { shape: { kind, color, x, y, w: w / 2, h: h / 2 } };
}

// ---- reading ----

const HEAD = /^\s*\[\s*([a-z]+)\s*\]\s*(#.*)?$/i;
// C#4 and the chord #IV aren't notes to yourself.
const noteAt = (line) => line.search(/(^|\s+)#(?!(?:[IV]+|[iv]+)(?:[\s\d:°]|maj|m|dim|aug|sus|$))/);
const bare = (line) => { const i = noteAt(line); return (i < 0 ? line : line.slice(0, i)).trim(); };

// taughtHere adds the colors a text says were taught (hand.taught = 230 180 150)
// that aren't in s, for their other lines to change.
function taughtHere(lines, s) {
  if (s.master) return s;
  const have = new Set(s.settings.colors.map((c) => token(c.name)));
  const more = lines.flatMap((l) => {
    const m = l.match(/^\s*([\p{L}\p{N}_]+)\.taught\s*=\s*(\d+[\s,]+\d+[\s,]+\d+)\s*(?:#.*)?$/iu);
    const key = m && token(m[1]);
    if (!key || have.has(key)) return [];
    have.add(key);
    return [{ name: key[0].toUpperCase() + key.slice(1), rgb: looks.read(m[2]) || [128, 128, 128], hsv_lower: [0, 60, 60], hsv_upper: [10, 255, 255] }];
  });
  return more.length ? { ...s, settings: { ...s.settings, colors: platform.withTaught(s.settings.colors, more), band: { ...s.settings.band, roles: { ...Object.fromEntries(more.map((c) => [c.name, 'lead'])), ...s.settings.band.roles } } } } : s;
}

// find is the line a name stands for: [the section it's from, its entry]. A
// color can be called what a setting is, so the section it's under comes first.
// Elsewhere, or without sections, it's the setting, and a color if there's none.
function find(all, key, here) {
  const has = (name) => Object.hasOwn(all, name) && Object.hasOwn(all[name], key);
  const name = has(here) ? here : Object.keys(all).find((n) => n !== 'colors' && has(n)) || (has('colors') ? 'colors' : '');
  return name ? [name, all[name][key]] : null;
}
// idOf tells lines with the same name in two sections apart.
const idOf = (section, key) => `${section} ${key}`;

// parse says what every line is. Without any [section] the text is just
// wires, or a few lines of settings.
function parse(source, s) {
  const lines = source.split('\n');
  s = taughtHere(lines, s);
  const all = sections(s);
  const got = { base: s, lines: [], values: new Map(), shapes: null, wires: null, wiresAt: 0, errors: [], heads: new Set() };
  const wrong = (i, message) => { got.errors.push({ line: i + 1, text: message }); };
  const whole = lines.some((l) => HEAD.test(l));
  let here = '';
  const wires = [];
  lines.forEach((line, i) => {
    const head = line.match(HEAD);
    const t = bare(line);
    const add = (what) => got.lines.push(what);
    if (head) {
      here = head[1].toLowerCase();
      if (!all[here]) wrong(i, `There's no [${head[1]}] section. There's ${list(Object.keys(all).map((k) => `[${k}]`))}.`);
      else if (got.heads.has(here)) wrong(i, `There are two [${here}] sections. To replace everything, select all before you paste.`);
      got.heads.add(here);
      if (here === 'wires') got.wiresAt = i + 1;
      if (here === 'canvas') got.shapes ||= [];
      return add({ type: 'head', name: here });
    }
    if (here === 'wires') { wires.push(line); return add({ type: 'wire' }); }
    if (!t) return add({ type: 'note' });
    if (t.includes('->')) {
      if (whole) wrong(i, 'Wires go under [wires].');
      return add({ type: 'wire' });
    }
    const eq = t.indexOf('=');
    if (eq >= 0) {
      const key = t.slice(0, eq).trim().toLowerCase().replace(/[\s-]+/g, '_');
      const value = t.slice(eq + 1).trim();
      const found = find(all, key, here);
      if (!found) { wrong(i, `There's no setting called “${t.slice(0, eq).trim()}”.`); return add({ type: 'bad' }); }
      const [section, entry] = found;
      const id = idOf(section, key);
      if (got.values.has(id)) wrong(i, `${key} is already on line ${got.values.get(id).line}.`);
      const read = entry.read(value);
      if (read === undefined) wrong(i, `${key} takes ${entry.takes}.`);
      else if (!got.values.has(id)) got.values.set(id, { key, line: i + 1, value: read, entry });
      return add({ type: 'set', id, value: read, entry });
    }
    const { shape, error } = readShape(t);
    if (error) wrong(i, here === 'canvas' || SHAPE.test(t) ? error : 'This isn’t a setting (name = value), a shape or a wire.');
    else (got.shapes ||= []).push({ ...shape, line: i + 1 });
    return add({ type: 'shape', shape });
  });
  if (got.shapes?.length > platform.shapes.most) wrong(got.shapes[platform.shapes.most].line - 1, `The canvas holds ${platform.shapes.most} shapes.`);
  if (got.heads.has('wires')) got.wires = wires.join('\n').trimEnd();
  else if (!whole && got.lines.some((l) => l.type === 'wire')) got.wires = lines.map((l, i) => (['wire', 'note'].includes(got.lines[i].type) ? l : '')).join('\n').trimEnd();
  return got;
}

// ---- writing ----

const setLine = (key, entry, s) => `${key} = ${entry.show(entry.get(s))}`;
const showSame = (a, b) => JSON.stringify(a.map(showShape)) === JSON.stringify(b.map(showShape));
const body = (name, lines, s) => (name === 'wires' ? (s.settings.wires || '').trimEnd().split('\n')
  : name === 'canvas' ? s.shapes.map(showShape) : Object.entries(lines).map(([k, e]) => setLine(k, e, s)));
const section = (name, lines, s) => [`[${name}]`, ...(ABOUT[name] ? [ABOUT[name]] : []), ...body(name, lines, s), ''];
const write = (s) => [...INTRO, '', ...Object.entries(sections(s)).flatMap(([name, lines]) => section(name, lines, s))].join('\n').trimEnd();

// edges is how many lines two lists share at the start and at the end.
function edges(a, b) {
  const most = Math.min(a.length, b.length);
  let top = 0;
  while (top < most && a[top] === b[top]) top++;
  let end = 0;
  while (end < most - top && a.at(-1 - end) === b.at(-1 - end)) end++;
  return [top, end];
}

// drawnLines says what becomes of each shape line (its place → new lines), and
// what to add if there are none. was is the shapes the lines stood for.
function drawnLines(drawn, was, want) {
  // Which line stands for which shape: those that match, then in order.
  const stands = [];
  const [top, end] = edges(drawn.map((d) => d.text), was);
  was.forEach((_, k) => {
    const i = k < top ? k : k >= was.length - end ? drawn.length - (was.length - k) : k < drawn.length - end ? k : -1;
    stands[k] = drawn[i];
  });
  const swap = new Map();
  const [same, after] = edges(was, want);
  const next = want.slice(same, want.length - after);
  const old = stands.slice(same, was.length - after);
  old.forEach((d, k) => { if (d) swap.set(d.i, k < next.length ? [next[k]] : []); });
  const more = next.slice(old.length);
  if (!more.length) return { swap, more: [] };
  const last = stands.slice(0, same + old.length).filter(Boolean).at(-1);
  if (!last) return { swap, more, first: stands.find(Boolean)?.i ?? drawn[0]?.i };
  swap.set(last.i, [...(swap.get(last.i) || [null]), ...more]); // null = the line as it is
  return { swap, more: [] };
}

// rewrite brings text up to date with s, changing only the lines that have to.
// With base, how things were when the text was last read, it's a merge: only
// what has changed on the page since is written, and what the player is in the
// middle of stays. Without, everything is, and what's been left out comes back.
function rewrite(source, s, base = null) {
  const got = parse(source, s);
  if (!got.heads.size) return base ? source : write(s);
  const lines = source.split('\n');
  const all = sections(s);
  const idsOf = (x) => new Set(Object.entries(x).flatMap(([n, its]) => Object.keys(its).map((key) => idOf(n, key))));
  const ids = idsOf(all);
  const had = base ? idsOf(sections(base)) : ids;
  const have = new Set(got.lines.filter((l) => l.type === 'set').map((l) => l.id));
  const drawn = got.lines.flatMap((l, i) => (l.type === 'shape' ? [{ i, text: l.shape ? showShape(l.shape) : null }] : []));
  const { swap, more, first } = drawnLines(drawn, base ? base.shapes.map(showShape) : drawn.map((d) => d.text), s.shapes.map(showShape));
  const wiresOf = (x) => (x.settings.wires || '').trimEnd();
  const [wasWires, isWires] = [base ? wiresOf(base) : got.wires, wiresOf(s)];
  const newWires = got.wires !== null && wasWires !== isWires;
  // Wires added on the page join the text; other changes replace it.
  const wires = base && isWires.startsWith(`${wasWires}\n`) ? `${got.wires}${isWires.slice(wasWires.length)}` : isWires;
  const out = [];
  let name = '';
  const close = () => { // the end of a section: add what's missing before the space below it
    if (!Object.hasOwn(all, name)) return;
    let space = 0;
    while (out.length && !out.at(-1).trim()) { out.pop(); space++; }
    if (name === 'canvas' && first === undefined) out.push(...more);
    if (!base) for (const [key, entry] of Object.entries(all[name])) if (!have.has(idOf(name, key))) out.push(setLine(key, entry, s));
    out.push(...Array(Math.max(1, space)).fill(''));
  };
  const noteOf = (line) => { const n = noteAt(line); return n >= 0 ? line.slice(n) : ''; };
  got.lines.forEach((l, i) => {
    const line = lines[i];
    if (l.type === 'head') { close(); name = l.name; out.push(line); if (name === 'wires' && newWires) out.push(...wires.split('\n')); return; }
    if (name === 'wires' && newWires) return;
    if (l.type === 'shape') {
      if (i === first) out.push(...more);
      if (swap.has(i)) out.push(...swap.get(i).map((t, k) => (t === null ? line : k === 0 ? t + noteOf(line) : t)));
      else out.push(line);
      return;
    }
    if (l.type === 'set' && !ids.has(l.id)) { // a taught color: one that's been forgotten, or just written here
      if (base && !had.has(l.id)) out.push(line);
      return;
    }
    if (l.type === 'set') {
      const is = l.entry.show(l.entry.get(s));
      if (is !== (base ? l.entry.show(l.entry.get(base)) : l.value !== undefined && l.entry.show(l.value))) {
        out.push(`${line.slice(0, line.indexOf('=') + 1)} ${is}${noteOf(line)}`);
        return;
      }
    }
    out.push(line);
  });
  close();
  if (!base) for (const [n, x] of Object.entries(all)) if (!got.heads.has(n)) out.push(...section(n, x, s));
  return base ? out.join('\n').replace(/\n+$/, source.match(/\n*$/)[0]) : out.join('\n').trimEnd();
}

// ---- every layer ----
// With more than one layer, a file holds a text for each, under a line with its
// name: [[Layer 2]] camera, muted, level 80%

const LAYER = /^\s*\[\[\s*(.+?)\s*\]\]\s*(.*)$/;
const isWhole = (t) => t.split('\n').some((l) => LAYER.test(l));
const WHOLE_INTRO = ['# Every layer. Open or paste all of this under Code to get them back.', ''];
function writeAll() {
  const { layers, song } = platform.stack.now();
  const its = (t, l) => { const s = platform.everything(l); return (t.trim() ? rewrite(t, s) : write(s)).split('\n').filter((x) => !INTRO.includes(x)).join('\n').trim(); };
  return [...WHOLE_INTRO, '[[Master]]', '', its(song.code, song), ...layers.flatMap((l) => ['', '',
    `[[${l.name}]] ${[l.from, l.muted && 'muted', l.solo && 'solo', l.level !== 1 && `level ${percent.show(l.level)}`].filter(Boolean).join(', ')}`, '', its(l.code, l)])].join('\n');
}
// readAll makes a file's text into layers, or says what's wrong with it.
async function readAll(source) {
  const blocks = [];
  const wrong = [];
  source.split('\n').forEach((line, i) => {
    const m = line.match(LAYER);
    if (m) blocks.push({ name: m[1], what: m[2].replace(/#.*$/, ''), at: i + 1, lines: [] });
    else if (blocks.length) blocks.at(-1).lines.push(line);
    else if (bare(line)) wrong.push({ line: i + 1, text: 'This is above the first [[layer]], so it’s in none of them.' });
  });
  const isMaster = (b) => plain(b.name) === 'master';
  const layers = blocks.filter((b) => !isMaster(b));
  if (!layers.length) wrong.push({ line: blocks[0].at, text: 'There’s no layer here, only Master.' });
  if (layers.length > platform.layers.most) wrong.push({ line: layers[platform.layers.most].at, text: `There can be up to ${platform.layers.most} layers.` });
  if (blocks.filter(isMaster).length > 1) wrong.push({ line: blocks.filter(isMaster)[1].at, text: 'There are two Masters.' });
  const fresh = await window.scenes.fresh();
  const colors = platform.state().settings.colors.filter((c) => !c.taught);
  const check = async (b, base, names, song) => {
    const text = b.lines.join('\n');
    const got = parse(text, base);
    got.errors = got.errors.map((e) => ({ line: e.line + b.at, text: e.text }));
    const s = structuredClone(got.base);
    for (const v of got.values.values()) if (v.value !== undefined) v.entry.set(s, v.value);
    if (got.shapes) s.shapes = got.shapes.map(({ line, ...shape }) => shape);
    const { errors: bad } = await platform.api('POST', '/api/wires', { code: got.wires || '', names: names || s.settings.colors.map((c) => c.name), song });
    got.errors.push(...bad.map((e) => ({ line: (e.line || 0) + got.wiresAt + b.at, text: e.text })));
    s.settings.wires = got.wires || '';
    const chords = got.values.get(idOf('music', 'chords'));
    if (chords?.value) {
      const { error } = await platform.api('POST', '/api/chords', { progression: chords.value });
      if (error) got.errors.push({ line: chords.line + b.at, text: `${error[0].toUpperCase()}${error.slice(1)}.` });
    }
    wrong.push(...got.errors);
    return { s, code: text.trim() };
  };
  const blank = () => ({ settings: { ...structuredClone(fresh), colors: structuredClone(colors), wires: '' }, ...platform.stack.freshSound(), scan: '16', cameraScan: '0', shapes: [], master: false });
  const out = [];
  for (const b of layers) {
    const { s, code: text } = await check(b, blank());
    const { settings, shapes, master, ...sound } = s;
    const l = { name: b.name.replace(/[\s-]+/g, ' '), from: 'canvas', level: 1, muted: false, solo: false, settings, sound: { ...sound, scan: Number(sound.scan), cameraScan: Number(sound.cameraScan) }, drawing: shapes, code: text };
    const why = platform.layers.whyNot(l.name, out.map((x) => x.name));
    if (why) wrong.push({ line: b.at, text: why });
    for (const w of b.what.split(',').map(plain).filter(Boolean)) {
      const level = w.startsWith('level ') ? percent.read(w.slice(6)) : undefined;
      if (['canvas', 'camera', 'photo'].includes(w)) l.from = w;
      else if (w === 'muted' || w === 'solo') l[w] = true;
      else if (level >= 0 && level <= 1) l.level = level;
      else wrong.push({ line: b.at, text: `“${w}” isn’t something a layer can be. It can be canvas, camera, muted, solo, or level 80%.` });
    }
    out.push(l);
  }
  const song = { wires: '', boxes: {}, code: '' };
  const m = blocks.find(isMaster);
  if (m && out.length) {
    const names = out.flatMap((l) => [l.name, ...l.settings.colors.map((c) => `${l.name}_${c.name}`)]);
    const { s, code: text } = await check(m, { ...blank(), master: true }, names, true);
    Object.assign(song, { wires: s.settings.wires, boxes: s.boxes, code: text });
    for (const l of out) {
      for (const k of ['tempo', 'harmony', 'compose', 'beat']) l.settings[k] = structuredClone(s.settings[k]);
      l.sound.kit = s.kit;
    }
  }
  if (out.length === 1 && song.wires) wrong.push({ line: m.at, text: 'Master’s wires need more than one layer.' });
  return { stack: { front: 1, layers: out, song }, errors: wrong.sort((a, b) => a.line - b.line) };
}

// ---- the page ----

const box = $('wires-code');
let code = ''; // what's in the box
const renamed = (text) => text.replaceAll('Wurlitzer', 'Reed piano'); // a sound's old name
try { code = renamed(localStorage.getItem(KEY) || ''); } catch { /* none kept */ }
let errors = [];
let base = null; // how everything was when the text was last read or written
let kept = ''; // the text with the player's notes, as of the last time it had no mistakes
let notes = []; // values that came out differently, as {line, text}
let typed = false; // typed and not read yet
let before = null; // for Undo: how everything was before the edits
let applying = false; // the page is being changed from here
let turn = 0;
const now = () => platform.everything();
const ready = () => !!platform.state().settings;
const editing = () => document.activeElement === box;

// sync brings the text up to date with the page and returns it. What the
// player is writing stays as it is.
function sync() {
  if (!ready() || typed || applying) return code;
  if (isWhole(code)) return code; // it's being written, or has a mistake
  const s = now();
  if (base && before && JSON.stringify(s) !== JSON.stringify(base)) before = null; // Undo would take this along
  const taught = (x) => x.settings.colors.filter((c) => c.taught).map((c) => c.name).join();
  code = rewrite(code, s, base && taught(base) === taught(s) && (editing() || errors.length) ? base : null);
  base = s;
  return code;
}

// run plays the text, unless there's a mistake in it: then what was playing
// goes on.
async function run(source) {
  let next = source;
  const mine = ++turn;
  typed = false;
  notes = [];
  if (isWhole(source)) {
    code = source;
    base = null;
    errors = source.length > LONGEST * 8 ? [{ line: 0, text: 'That’s too long to be one of these.' }] : [];
    if (errors.length) return show();
    const got = await readAll(source);
    if (mine !== turn) return undefined;
    errors = got.errors;
    if (errors.length) return show();
    await window.scenes.putLayers(got.stack, '', true, true);
    return show();
  }
  const seen = now();
  if (base) next = rewrite(next, seen, base); // the page may have changed since
  base = seen;
  code = next;
  if (!next.trim() || next.length > LONGEST) { // cleared, maybe to paste: nothing to play yet
    errors = next.length > LONGEST ? [{ line: 0, text: 'That’s too long to be one of these.' }] : [];
    return show();
  }
  const got = parse(next, now());
  if (got.wires !== null) {
    try {
      const { errors: bad } = await platform.api('POST', '/api/wires', { code: got.wires, names: got.base.settings.colors.map((c) => c.name), song: got.base.master });
      if (mine !== turn) return undefined; // edited again meanwhile
      got.errors.push(...bad.map((e) => ({ line: e.line ? e.line + got.wiresAt : 0, text: e.text })));
    } catch (err) {
      got.errors.push({ line: 0, text: err.message });
    }
  }
  const chords = got.values.get(idOf('music', 'chords'));
  if (chords?.value) {
    const { error } = await platform.api('POST', '/api/chords', { progression: chords.value });
    if (mine !== turn) return undefined;
    if (error) got.errors.push({ line: chords.line, text: `${error[0].toUpperCase()}${error.slice(1)}.` });
  }
  if (JSON.stringify(now()) !== JSON.stringify(base)) return run(next); // the page changed while that was checked
  errors = got.errors.sort((a, b) => a.line - b.line);
  if (errors.length) return show();
  const was = now();
  const s = structuredClone(got.base);
  const changed = [...got.values].filter(([, v]) => v.entry.show(v.entry.get(s)) !== v.entry.show(v.value));
  for (const [, v] of changed) v.entry.set(s, v.value);
  const keys = changed.map(([, v]) => v.key);
  // Someone editing just this line means it, whatever repeat_ms says.
  if (keys.join() === 'repeat_beats') s.settings.play.repeat_sync = true;
  if (got.shapes && !showSame(got.shapes, s.shapes)) s.shapes = got.shapes.map(({ line, ...shape }) => shape);
  if (got.wires !== null && got.wires !== (s.settings.wires || '').trimEnd()) s.settings.wires = got.wires;
  if (JSON.stringify(s) === JSON.stringify(was)) return show();
  before ||= was;
  window.wires.forget();
  applying = true;
  try {
    await platform.change(s);
  } catch (err) {
    applying = false;
    errors = [{ line: 0, text: err.message }];
    return show();
  }
  applying = false;
  if (mine !== turn) return undefined;
  // Say where the instrument settled on something else.
  const is = now();
  base = is;
  for (const [, v] of changed) {
    const [asked, got2] = [v.entry.show(v.value), v.entry.show(v.entry.get(is))];
    if (asked !== got2) notes.push({ line: v.line, text: `${v.key} can’t be ${asked} here, so it’s ${got2}.` });
  }
  got.shapes?.forEach((shape, i) => {
    if (is.shapes[i] && showShape(is.shapes[i]) !== showShape(shape)) notes.push({ line: shape.line, text: `That doesn’t fit, so it’s ${showShape(is.shapes[i])}.` });
  });
  return show();
}

function show() { window.sheet.notes(); window.wires.draw(); window.scenes?.draw(); }

let typing;
let running; // playing what was typed
const play = () => { clearTimeout(typing); running = run(code).catch(() => {}); };
let drawing = 0;
window.sheet = {
  // For suggest.js: how the text is read.
  HEAD,
  noteAt,
  known: () => sections(now()),
  find,
  // flush plays what's been typed without waiting for a pause.
  flush() { if (typed) play(); return running; },
  // all is every layer as one text, if there's more than one.
  all: () => (platform.layers.list().length > 1 ? writeAll() : ''),
  text: () => (isWhole(code) ? '' : code),
  // noted is a layer's text (or Master's), if the player has written notes in it.
  noted(t, l) {
    if (!t?.trim()) return '';
    const s = platform.everything(l);
    try { const is = rewrite(t, s); return is === write(s) ? '' : is; } catch { return ''; }
  },
  // swap puts another layer's text here, or Master's, and returns what was, to
  // give back later. Text with a mistake in it stays as it was written.
  swap(next = '') {
    clearTimeout(typing);
    turn++;
    const was = errors.length ? { code, errors, notes, base } : code;
    ({ code, errors, notes, base } = next.errors ? next : { code: next, errors: [], notes: [], base: null });
    typed = false;
    before = null;
    return was;
  },
  // What the Code view shows: the text, the line its wires start on, and
  // what's wrong with it.
  view() { const t = sync(); if (isWhole(t)) return { text: t, first: 0, errors, notes, undo: false }; return { text: t, first: parse(t, now()).wiresAt, errors, notes, undo: !!before }; },
  typed(next) {
    code = next;
    typed = true;
    clearTimeout(typing);
    typing = setTimeout(play, 400);
  },
  // Something on the page changed.
  refresh() {
    const about = platform.layers.list().length > 1 ? `${platform.layers.song().open ? 'Master' : platform.layers.front().name}, as text you can edit. Copy and Save take every layer.` : 'Everything on the page, as text you can edit, copy or send.';
    if ($('code-about').textContent !== about) $('code-about').textContent = about;
    if (drawing || $('code-card').hidden) return;
    drawing = requestAnimationFrame(() => { drawing = 0; window.wires.draw(); });
  },
  async undo() {
    if (!before) return;
    const s = before;
    before = null;
    errors = notes = [];
    typed = false;
    base = null;
    turn++;
    clearTimeout(typing);
    box.blur();
    applying = true;
    try { await platform.change(s); } finally { applying = false; }
    base = null;
    show();
  },
  forget() { before = null; },
  show(on, quietly = false) {
    $('code-card').hidden = !on;
    $('code-open').setAttribute('aria-pressed', on);
    try { if (on) localStorage.setItem(OPEN_KEY, '1'); else localStorage.removeItem(OPEN_KEY); } catch { /* not remembered */ }
    if (ready()) window.wires.draw();
    if (!on || quietly) return;
    // On a phone the picture stays put over the top of the page.
    const over = ['sticky', 'fixed'].includes(getComputedStyle($('screen')).position) ? $('screen').offsetHeight : 0;
    const top = $('code-card').getBoundingClientRect().top;
    if (over || top < 0 || top > innerHeight * 0.6) window.scrollBy({ top: top - over - 8, behavior: 'smooth' });
  },
  // The player's notes, as the whole text they're in; '' if there are none.
  notes() {
    if (!ready()) return '';
    if (platform.layers.song()?.open) return kept;
    if (isWhole(code)) return kept;
    const t = code ? sync() : '';
    if (!typed && !errors.length) {
      kept = t.trim() && t !== write(now()) ? t : '';
      try { if (kept) localStorage.setItem(KEY, kept); else localStorage.removeItem(KEY); } catch { /* private window */ }
    }
    return kept;
  },
  // Whether they're still the ones in some saved text, whatever the settings are now.
  sameNotes(saved) { const mine = this.notes(); return saved && mine ? rewrite(saved, now()) === mine : !saved === !mine; },
  // A scene brings its own notes, or none.
  use(t) {
    clearTimeout(typing);
    turn++;
    code = typeof t === 'string' && t.length <= LONGEST ? renamed(t) : '';
    errors = notes = [];
    typed = false;
    before = base = null;
    this.notes();
    this.refresh();
  },
};

// ---- where it is ----
// A button at the top of the page opens it, above everything it describes.
{
  const card = Object.assign(document.createElement('section'), { id: 'code-card', className: 'card', hidden: true });
  const about = Object.assign(document.createElement('span'), { id: 'code-about', className: 'muted' });
  const bar = Object.assign(document.createElement('div'), { className: 'code-bar' });
  const undo = Object.assign(document.createElement('button'), { type: 'button', id: 'code-undo', className: 'btn', textContent: 'Undo', hidden: true, onclick: () => window.sheet.undo() });
  const close = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Close', onclick: () => { window.sheet.show(false); $('code-open').focus(); } });
  bar.append(Object.assign(document.createElement('h2'), { textContent: 'Code' }), about, undo, close);
  card.append(bar, $('wires-coder'));
  $('scene-card').before(card);
  $('wires-coder').hidden = false;
  document.querySelector('#wires [data-view=code]').remove();
  const open = Object.assign(document.createElement('button'), { type: 'button', id: 'code-open', className: 'btn', title: 'Everything on the page, as text' });
  open.append('</>', Object.assign(document.createElement('span'), { textContent: ' Code' }));
  open.setAttribute('aria-label', 'Code');
  open.setAttribute('aria-pressed', 'false');
  open.setAttribute('aria-controls', 'code-card');
  open.onclick = () => window.sheet.show(card.hidden);
  $('share').before(open);
}
box.addEventListener('focus', () => { before = null; });
box.addEventListener('blur', () => { if (typed) play(); else show(); });

// ---- files, and what can be written ----

const button = (label, title, onclick) => Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: label, title, onclick });
const file = Object.assign(document.createElement('input'), { type: 'file', accept: '.txt,text/plain', hidden: true });
file.id = 'code-file';
file.onchange = async () => {
  const f = file.files[0];
  file.value = '';
  if (!f) return;
  const t = f.size > LONGEST * 16 ? '' : (await f.text()).replace(/\r\n?/g, '\n');
  if (!t.trim() || t.length > LONGEST * (isWhole(t) ? 8 : 1)) { notes = [{ line: 0, text: `“${f.name}” isn’t a file saved from here.` }]; window.wires.draw(); return; }
  before = null;
  sync();
  await run(t);
};
$('wires-copy').textContent = 'Copy it all';
$('wires-copy').after(' ', button('Save as a file', 'Everything here, as a text file', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`${window.sheet.all() || sync()}\n`], { type: 'text/plain' }));
  link.download = 'synesthesia.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}), ' ', button('Open a file', 'Play a file saved from here', () => file.click()), file);
box.setAttribute('aria-label', 'Everything as code');

const help = document.querySelector('[data-section="wires-help"]');
help.querySelector('summary').textContent = 'What you can write';
let helped = false;
help.addEventListener('toggle', () => { // what each setting takes, from the lines themselves
  if (helped || !help.open || !ready()) return;
  helped = true;
  const dl = document.createElement('dl');
  for (const [name, lines] of Object.entries(sections(now()))) {
    if (name === 'wires') continue;
    dl.append(Object.assign(document.createElement('dt'), { textContent: `[${name}]` }));
    const add = (k, v) => { const dd = document.createElement('dd'); dd.append(Object.assign(document.createElement('b'), { textContent: k }), ` ${v}`); dl.append(dd); };
    if (name === 'canvas') { add('circle red at 640,360 size 120x120', `Shapes: ${list(platform.shapes.kinds)}. Paints: ${list(platform.shapes.paints.map(token))}.`); continue; }
    const first = token(now().settings.colors[0].name);
    for (const [k, e] of Object.entries(lines)) {
      const color = name === 'colors' || /\.(part|finds_by|hsv|lab|midi_port)$/.test(k);
      if (!color || k.split('.')[0] === first) add(color ? k.replace(first, 'red') : k, name === 'colors' ? `${e.takes}. Sounds: ${list(Object.values(sounds))}.` : `takes ${e.takes}`);
    }
  }
  help.append(Object.assign(document.createElement('p'), { textContent: 'Everything else:' }), dl);
});
let wasOpen = false;
try { wasOpen = !!localStorage.getItem(OPEN_KEY); } catch { /* closed */ }
if (wasOpen) window.sheet.show(true, true); else if (ready()) window.wires.draw();
})();
