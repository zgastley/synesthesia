// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The desk's controls that stand for several settings at once. The rest are
// the panel's own (app.js), moved here by platform.js.
(() => {
'use strict';
const $ = (id) => document.getElementById(id);
const { platform } = window;
const send = async (changes) => window.panel.use(await platform.api('PATCH', '/api/settings', changes));

// ---- chords ----

const presets = [...$('compose-preset').options].filter((o) => o.value).map((o) => [o.value, o.textContent]);
$('chords').append(new Option('None: just the scale', ''), ...presets.map(([v, t]) => new Option(t, v)), new Option('Write your own…', '…'));
let ownScale = ''; // the scale before chords brought theirs, for when they go
let broughtScale = '';
const own = new Option('', 'own'); // the player's, when it isn't one of these
const chordsName = (compose) => (!compose.enabled ? 'none' : presets.find(([v]) => v === compose.progression)?.[1].split(':')[0] || compose.progression);
$('chords').onchange = (e) => {
  const v = e.target.value;
  if (v === '…') { // it lives with the other chord settings
    send({ compose: { enabled: true } });
    $('more-settings').open = true;
    const box = $('progression');
    box.closest('details').open = true;
    box.scrollIntoView({ block: 'center' });
    box.focus();
  } else if (v !== 'own') {
    // Chords named from the major scale (I) or the minor one (i): show the one in use.
    const scale = /^i(?![IV])/.test(v) ? 'Minor' : 'Major';
    const { compose, harmony } = platform.state().settings;
    if (v) {
      if (!compose.enabled) ownScale = harmony.scale;
      broughtScale = scale;
      send({ compose: { enabled: true, progression: v }, harmony: { scale } });
    } else send({ compose: { enabled: false }, ...(ownScale && harmony.scale === broughtScale && { harmony: { scale: ownScale } }) });
  }
  e.target.blur();
};

// ---- how it plays ----

const styleOf = (s) => (s.arrangement === 'band' ? 'band' : s.play.mode);
$('style').onchange = (e) => {
  const v = e.target.value;
  e.target.blur();
  // Short notes that don't repeat would play once and stop.
  const again = v === 'pulse' && !beatsOf(platform.state().settings) && { repeat_beats: 1, repeat_sync: true };
  send(v === 'band' ? { arrangement: 'band' } : { arrangement: 'classic', play: { mode: v, ...again } });
  if (again) flash([{ id: 'repeat' }]);
};
$('timing').onchange = (e) => {
  const div = Number(e.target.value);
  e.target.blur();
  // Notes can't repeat faster than they're let land, so one moves the other.
  const was = beatsOf(platform.state().settings);
  const beats = div && was ? Math.max(was, 1 / div) : was;
  send({ play: { ...(div ? { timing: 'grid', grid_div: div } : { timing: 'free' }), repeat_beats: beats, repeat_sync: true } });
  if (beats !== was) flash([{ id: 'repeat' }]);
};
$('repeat').onchange = (e) => {
  const beats = Number(e.target.value);
  e.target.blur();
  const { timing, grid_div: div } = platform.state().settings.play;
  const finer = timing === 'grid' && beats && 1 / beats > div;
  send({ play: { repeat_beats: beats, repeat_sync: true, ...(finer && { grid_div: 1 / beats }) } }); // in beats, so it keeps up with the tempo
  if (finer) flash([{ id: 'timing' }]);
};
// Settings from before repeat_sync can still hold milliseconds.
const inMs = (s) => s.play.timing !== 'grid' && !s.play.repeat_sync;
const beatsOf = (s) => (inMs(s) ? s.play.repeat_ms * s.tempo.bpm / 60000 : s.play.repeat_beats);
const oddRepeat = new Option('', '');
const everyMs = (s) => `every ${s.play.repeat_ms} ms`;

// ---- which notes ----

const byWire = new Option('When a wire says so', 'wire');
$('bars').onchange = (e) => { const v = Number(e.target.value); e.target.blur(); send({ compose: { bars_per_chord: v } }); };
// In a band each part picks its own notes: by height, or by place across.
const notesFrom = (s) => (platform.still() && s.play.height_pitch ? 'height' : s.arrangement === 'band' ? 'spatial' : s.play.note_mode);
$('notes-from').onchange = (e) => {
  const v = e.target.value;
  e.target.blur();
  send({ play: v === 'height' ? { height_pitch: true } : { note_mode: v, ...(platform.still() && { height_pitch: false }) } });
};

for (const id of ['echo', 'space', 'wear', 'shape']) $(id).oninput = (e) => { platform.setEffects({ [id]: Number(e.target.value) }); draw(); window.scenes?.draw(); };

// ---- the beat ----

// How much each usually swings.
const USUAL_SWING = { boombap: 0.35, house: 0, halftime: 0.15, trap: 0, bossa: 0, brushes: 1, shaker: 0.2 };
$('beat').addEventListener('change', (e) => {
  const v = e.target.value;
  e.target.blur();
  if (v in USUAL_SWING) send({ beat: { style: v, swing: USUAL_SWING[v] } });
});
$('beat-kit').append(new Option('Goes with the sound', ''), ...Object.entries(platform.kits).map(([id, name]) => new Option(name, id)));
$('beat-kit').onchange = (e) => { platform.setKit(e.target.value); e.target.blur(); draw(); window.scenes?.draw(); };
$('snap').onclick = () => { send({ play: { timing: 'grid', grid_div: 4 } }); flash([{ id: 'timing' }]); };

// off greys a control out and says why, so the desk keeps its shape.
function off(id, why) {
  $(id).disabled = !!why;
  $(id).closest('.knob').classList.toggle('idle', !!why);
  $(id).closest('.knob').title = why || '';
}

// Settings in the panel that do something else, or nothing, for this picture.
function aside(path, why, dead) {
  for (const input of document.querySelectorAll(`[data-path="${path}"]`)) explain(input, why, dead);
}
function explain(input, why, dead) {
  const label = input.closest('label');
  let small = label.querySelector('.why');
  if (!small) label.append(small = Object.assign(document.createElement('small'), { className: 'why' }));
  small.textContent = why || '';
  small.hidden = !why;
  input.disabled = !!(why && dead);
  label.classList.toggle('idle', !!(why && dead));
}

// A band part's editor is built afresh each time (app.js).
function partAsides() {
  const { settings: s } = platform.state();
  const label = [...$('part-editor').children].find((l) => l.textContent.startsWith('Choices by position'));
  const again = [...$('part-editor').children].find((l) => l.textContent.startsWith('Repeat while still'));
  if (again && s) explain(again.querySelector('select'), platform.photo() && !Number(again.querySelector('select').value) && s.band.parts[$('part-select').value]?.note_length_ms > 0 && 'With no line crossing the picture, this still repeats once a bar. Otherwise it would play once and stop.');
  const byHeight = s && platform.still() && s.play.height_pitch && ['bass', 'lead', 'color'].includes($('part-select').value);
  if (label && (byHeight || label.querySelector('.why'))) explain(label.querySelector('input'), byHeight && 'Height is choosing this part’s notes. To use this, set Notes come from to Left to right.', true);
}
new MutationObserver(partAsides).observe($('part-editor'), { childList: true });

function draw() {
  const { settings: s, sound } = platform.state();
  if (!s) return;
  const known = !s.compose.enabled || presets.some(([v]) => v === s.compose.progression);
  own.remove();
  if (!known) { own.textContent = s.compose.progression; $('chords').prepend(own); }
  $('chords').value = !s.compose.enabled ? '' : known ? s.compose.progression : 'own';
  $('style').value = styleOf(s);
  $('timing').value = s.play.timing === 'grid' ? String(s.play.grid_div) : '0';
  const beats = beatsOf(s);
  oddRepeat.remove();
  if (![...$('repeat').options].some((o) => Number(o.value) === beats)) {
    oddRepeat.value = String(beats);
    oddRepeat.textContent = inMs(s) ? everyMs(s).replace('e', 'E') : `Every ${beats} beats`;
    $('repeat').prepend(oddRepeat);
  }
  $('repeat').value = String(beats);
  const bar = [...$('repeat').options].find((o) => o.value === '4');
  if (bar !== oddRepeat) bar.textContent = s.compose.beats_per_bar === 4 ? 'Every bar' : 'Every 4 beats';
  if (![...$('bars').options].some((o) => Number(o.value) === s.compose.bars_per_chord)) $('bars').add(new Option(`${s.compose.bars_per_chord} bars`, s.compose.bars_per_chord));
  $('bars').value = String(s.compose.bars_per_chord);
  $('notes-from').value = notesFrom(s);
  for (const o of $('notes-from').options) o.disabled = o.value === 'height' ? !platform.still() : o.value !== 'spatial' && s.arrangement === 'band';
  const band = s.arrangement === 'band' && 'In a band each part has its own. See More settings → Band.';
  off('timing', band);
  $('keep-wires').setAttribute('aria-pressed', !!sound.keepWires);
  $('keep-tempo').setAttribute('aria-pressed', !!sound.keepTempo);
  // A wire can move the chords on instead of the clock.
  const wired = s.compose.enabled && /^[^#\n]*->\s*chord\.next/m.test(s.wires || '');
  off('bars', !s.compose.enabled ? 'Choose some chords first.' : wired && 'A wire changes the chord, so the clock doesn’t.');
  if (wired) $('bars').prepend(byWire); else byWire.remove();
  if (wired) $('bars').value = 'wire';
  off('notes-from', s.arrangement === 'band' && !platform.still() && 'On camera, a band’s notes go from left to right.');
  off('repeat', band || (s.play.mode !== 'pulse' && 'Held notes last as long as the line or camera sees them. Choose short notes to repeat.'));
  const still = platform.still();
  const picture = platform.photo(); // or a drawing
  const flicker = still && (picture ? 'Only for the camera. A drawing or photo doesn’t flicker, so its notes start and stop at once.' : 'With a line, notes start and stop as it meets things.');
  aside('detection.response_frames', flicker, true);
  aside('detection.release_frames', flicker, true);
  aside('play.notes_per_color', still && s.play.height_pitch && 'Height is choosing the notes, so there’s nothing for this to pick.', true);
  for (const path of ['play.gap_ms', 'play.move_threshold']) aside(path, picture && 'Mostly for the camera. Shapes here only move when you drag them.');
  aside('play.bend_semis', picture && 'Here notes bend only while you drag a shape.');
  partAsides();
  const bySize = s.arrangement === 'band' || notesFrom(s) === 'area' || notesFrom(s) === 'single';
  aside('detection.max_area', picture ? (bySize ? 'On a drawing or photo nothing is too large. This sets what counts as big, and bigger is louder' + (notesFrom(s) === 'area' ? ' and lower.' : '.') : 'On a drawing or photo nothing is too large, so this does nothing here.')
    : s.detection.max_area <= s.detection.min_area && 'This is below Smallest object, so nothing can play.', picture && !bySize);
  const crowd = !still && 'When the camera sees over 40 things at once, only the bigger ones of each color play.';
  aside('play.max_voices_per_color', crowd);
  const wide = platform.lowered();
  aside('detection.process_width', wide && `This computer can’t keep up with that on camera, so it’s using ${wide > 640 ? 'Balanced' : 'Fast'}. `);
  if (wide) {
    const again = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Try again', onclick: (e) => { e.preventDefault(); platform.tryDetail(); } });
    document.querySelector('[data-path="detection.process_width"]').closest('label').querySelector('.why').append(again);
  }
  const beatOff = s.beat.style === 'off' && 'Choose a beat first.';
  $('beat-kit').value = sound.kit;
  $('beat-kit').disabled = !!beatOff || s.beat.style === 'shaker' || sound.output === 'midi';
  $('beat-kit').closest('.knob').classList.toggle('idle', $('beat-kit').disabled);
  for (const [k, why] of [['busy', s.beat.style === 'own' && 'Your own beat plays just as you wrote it.'], ['swing'], ['level'], ...['glitch', 'glitch_kind'].map((k) => [k, sound.output === 'midi' && 'Only the built-in sound can glitch.'])]) {
    const input = document.querySelector(`[data-path="beat.${k}"]`);
    input.disabled = !!(beatOff || why);
    input.closest('.knob').classList.toggle('idle', input.disabled);
    input.closest('.knob').title = beatOff || why || '';
  }
  $('beat-snap').hidden = !!beatOff || s.arrangement === 'band' || s.play.timing === 'grid';
  // Something else can be setting the tempo.
  const byWireTempo = /^[^#\n]*->\s*tempo\b/m.test(s.wires || '');
  const moved = byWireTempo ? 'A wire is setting the tempo.' : s.tempo.dynamic && 'Movement is setting the tempo.';
  const bpm = document.querySelector('#tempo-knob [data-path="tempo.bpm"]');
  if (bpm) {
    bpm.disabled = !!moved;
    bpm.closest('.knob').title = moved || '';
    bpm.closest('label').classList.toggle('idle', byWireTempo);
    $('tap').disabled = !!moved;
    $('tempo-why').textContent = byWireTempo ? 'A wire is setting the tempo, so movement waits.'
      : platform.photo() && !platform.drawing() ? 'Nothing moves in a photo, so it plays at the slowest.'
      : platform.photo() ? 'Things here only move when you drag them. Until then it plays at the slowest.'
      : 'Still is the slowest. The more you move, the faster it goes.';
  }
  // Chords bring their own notes, so the scale only steers a band's melody.
  const byChords = s.compose.enabled && s.arrangement !== 'band';
  off('scale', byChords && 'The chords are choosing the notes. Set Chords to None to use a scale.');
  $('scale').closest('.knob').classList.remove('idle');
  $('scale').classList.toggle('idle', byChords);
  $('scale-note').textContent = byChords ? '· chords set the scale' : s.compose.enabled ? (/(^|\s)[#b]?[ivIV]+/.test(s.compose.progression) ? '· steers melody and chords' : '· steers the melody') : '';
  for (const id of ['echo', 'space', 'wear', 'shape']) {
    if ($(id) !== document.activeElement) $(id).value = sound[id];
    $(id).previousElementSibling.textContent = `${Math.round(sound[id] * 100)}%`;
  }
  live();
}

// ---- wires moving the sliders ----

// live puts each slider a wire is moving where the wire has it. The player's
// own setting stays as it is: it's shown beside the live one, it's what a key
// press steps from, and the slider goes back to it when the wire lets go.
let moving = {}; // from the engine; see Live in engine.go
let movedAt = 0;
const share = (v) => `${Math.round(v * 100)}%`;
const FOLLOW = [
  { find: '#tempo-knob [data-path="tempo.bpm"]', set: (s) => s.tempo.bpm, now: (l) => l.tempo ?? (platform.state().settings.tempo.dynamic ? l.bpm : undefined), text: (v) => `${Math.round(v)}`, short: true },
  { find: '#echo', set: (s, sound) => sound.echo, now: (l, set) => l.echo && set + (2 - set) * l.echo, text: share }, // a wire adds echo to what's there
  { find: '#beat-row [data-path="beat.busy"]', set: (s) => s.beat.busy, now: (l) => l.busy, text: share },
  { find: '#beat-row [data-path="beat.swing"]', set: (s) => s.beat.swing, now: (l) => l.swing, text: share },
  { find: '#beat-row [data-path="beat.glitch"]', set: (s) => s.beat.glitch, now: (l) => l.glitch, text: share },
  { find: '#beat-row [data-path="beat.level"]', set: (s) => s.beat.level, now: (l, set) => l.level === undefined ? undefined : set * l.level, text: share },
];
const strip = (e) => (e.dataset.strip === 'beat' ? { ...FOLLOW.at(-1), short: true } : {
  short: true, text: share, set: (s, sound) => sound.levels[e.dataset.strip.slice(6)] ?? 1,
  now: (l, set) => { const v = l.loudness?.[e.dataset.strip.slice(6)]; return v === undefined ? undefined : set * v; },
});
const following = new Map(); // slider → its own setting, while a wire has it
function live(l) {
  if (l) { moving = l; movedAt = performance.now(); }
  const { settings: s, sound } = platform.state();
  if (!s) return;
  const sliders = [...FOLLOW.map((f) => [document.querySelector(f.find), f]), ...[...document.querySelectorAll('[data-strip]:not([data-strip=all])')].map((e) => [e, strip(e)])];
  for (const e of following.keys()) if (!e.isConnected) following.delete(e);
  for (const [e, f] of sliders) {
    if (!e || e.matches(':active')) continue; // in the player's hand
    const held = following.get(e);
    const set = held?.until > performance.now() ? held.set : f.set(s, sound);
    const beatOff = s.beat.style === 'off' && (e.dataset.strip === 'beat' || e.closest('#beat-row'));
    const at = beatOff ? undefined : f.now(moving, set);
    if (at === undefined && !held) continue;
    const label = e.closest('label');
    label.classList.toggle('moving', at !== undefined);
    e.value = at ?? set;
    label.querySelector('output').textContent = at === undefined ? f.text(set) : f.short ? f.text(at) : `${f.text(set).replace(/%$/, '')} → ${f.text(at)}`;
    if (at === undefined) following.delete(e); else following.set(e, { until: 0, ...held, set });
  }
}
for (const type of ['keydown', 'input']) document.addEventListener(type, (ev) => {
  const held = following.get(ev.target);
  if (!held) return;
  if (type === 'input') following.set(ev.target, { set: Number(ev.target.value), until: performance.now() + 600 }); // until the setting catches up
  else if (/^(Arrow|Page|Home|End)/.test(ev.key)) ev.target.value = held.set;
}, true);
setInterval(() => { if (following.size && performance.now() - movedAt > 1500) live({}); }, 500); // no pictures coming

// The chord playing now, beside the menu.
setInterval(() => {
  const c = platform.status()?.compose;
  const text = c?.enabled ? (c.error ? 'check this' : c.now_chord || '') : '';
  if ($('chord-now').textContent !== text) $('chord-now').textContent = text;
}, 250);

// ---- what differs ----

const beatName = (c) => [...$('beat').options].find((o) => o.value === (c.settings.beat?.style || 'off'))?.text.toLowerCase().replace('…', '');
const STYLES = { hold: 'held notes', track: 'held notes that bend', pulse: 'short notes', band: 'a band' };
const NOTES = { height: 'height', area: 'color and size', single: 'color', spatial: 'left to right' };
const TIMING = { 0: 'right away', 1: 'on the beat', 2: '2 per beat', 4: '4 per beat', 8: '8 per beat' };
const note = (n) => ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][n % 12];
const sorted = (o) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)); // older captures lack some, in another order
// Each control, how it reads in words, and everything it covers.
const KNOBS = [
  ['sound', 'Sound', (c) => c.room],
  ['tempo', 'Tempo', (c) => { const t = c.settings.tempo; return t.dynamic ? `follows movement, ${t.min_bpm} to ${t.max_bpm}` : `${t.bpm}`; }, (c) => { const t = c.settings.tempo; return t.dynamic ? [t.min_bpm, t.max_bpm, t.sensitivity] : t.bpm; }],
  ['key', 'Key', (c) => `${note(c.settings.harmony.root)} ${c.settings.harmony.scale}`, (c) => c.settings.harmony],
  ['chords', 'Chords', (c) => chordsName(c.settings.compose), (c) => ({ ...c.settings.compose, bars_per_chord: 0, beats_per_bar: 0 })],
  ['bars', 'Next chord', (c) => (c.settings.compose.enabled ? `every ${c.settings.compose.bars_per_chord === 1 ? 'bar' : `${c.settings.compose.bars_per_chord} bars`}` : null)],
  ['notes', 'Notes come from', (c) => NOTES[notesFrom(c.settings)]],
  ['style', 'Shapes play', (c) => STYLES[styleOf(c.settings)]],
  ['timing', 'Notes land', (c) => (c.settings.arrangement === 'band' ? null : TIMING[c.settings.play.timing === 'grid' ? c.settings.play.grid_div : 0])],
  ['repeat', 'Repeat', (c) => { const p = c.settings.play; return c.settings.arrangement === 'band' || p.mode !== 'pulse' ? null : !inMs(c.settings) ? ([...$('repeat').options].find((o) => Number(o.value) === p.repeat_beats)?.text.replace(/ \(.*/, '') || `every ${p.repeat_beats} beats`).toLowerCase() : p.repeat_ms ? everyMs(c.settings) : 'off'; }, (c) => [c.settings.play.repeat_beats, c.settings.play.repeat_ms]],
  ['beat', 'Beat', beatName, (c) => { const { style = 'off', kick, snare, hat, ...b } = c.settings.beat || {}; return style === 'off' ? 'off' : [style, b, style === 'own' && [kick, snare, hat], c.kit || '']; }],
  ['meter', 'Beats per bar', (c) => `${c.settings.compose.beats_per_bar}`],
  ['line', 'Line', (c) => (Number(c.scan) ? `${c.scan / 4} bars` : 'none')],
  ['line', 'Line on camera', (c) => (Number(c.cameraScan) ? `${c.cameraScan / 4} bars` : 'none')],
  ['echo', 'Echo', (c) => `${Math.round((c.echo ?? 1) * 100)}%`],
  ['space', 'Space', (c) => `${Math.round((c.space ?? 1) * 100)}%`],
  ['wear', 'Wear', (c) => `${Math.round((c.wear ?? 1) * 100)}%`],
  ['shape', 'Shape', (c) => `${Math.round((c.shape ?? 1) * 100)}%`],
  ['lock', 'Shapes', (c) => (c.lock ? 'locked' : 'free to move')],
  ['off', 'Colors off', (c) => (c.off || []).map((n) => n.replace(/_/g, ' ')).join(', ') || 'none'],
  ['colors', 'Color sounds', () => '', (c) => [c.room, c.colors, c.settings.arrangement === 'band' && c.settings.band]],
  ['levels', 'Mixer', () => '', (c) => c.levels || {}],
  ['wires', 'Wires', () => '', (c) => c.settings.wires],
  ['length', 'Note length', (c) => (c.settings.arrangement !== 'band' && c.settings.play.mode === 'pulse' ? `${c.settings.play.note_length_ms} ms` : null), (c) => c.settings.play.note_length_ms],
  ['more', 'Fine-tuning', () => '', (c) => [sorted({ ...c.settings.play, mode: 0, timing: 0, grid_div: 0, repeat_beats: 0, repeat_ms: 0, repeat_sync: 0, height_pitch: 0, note_mode: 0, note_length_ms: 0 }), { ...c.settings.tempo, bpm: 0, dynamic: 0, min_bpm: 0, max_bpm: 0, sensitivity: 0 }]],
];
// diff lists the controls that differ between two captures (see scenes.js).
// byHand leaves out what only started to matter, like Repeat once notes are short.
function diff(a, b, byHand = false) {
  return KNOBS.flatMap(([id, name, words, all]) => {
    if (JSON.stringify([words(a), all?.(a)]) === JSON.stringify([words(b), all?.(b)])) return [];
    if (id === 'off' && !(a.off && b.off)) return []; // that one doesn't say
    const [was, is] = [words(a), words(b)];
    if (is === null || (byHand && was === null && all && JSON.stringify(all(a)) === JSON.stringify(all(b)))) return []; // it does nothing now
    if (id === 'off') {
      const only = (x, y, how) => x.off.filter((n) => !y.off.includes(n)).map((n) => ({ id, name: `${n.replace(/_/g, ' ')} ${how}` }));
      return [...only(b, a, 'off'), ...only(a, b, 'on')];
    }
    return [{ id, name, was, is }];
  });
}
// home is where a control lives.
const inMore = { more: 'play.max_voices_per_color', length: 'play.note_length_ms' };
const home = (id) => (id === 'wires' ? $('wires') : inMore[id] ? $('more-settings') : document.querySelector(`[data-knob="${id === 'off' ? 'colors' : id}"]`));
// show takes you to it.
function show(id) {
  let e = home(id);
  if (e?.closest('#colors-card')) {
    $('colors-card').open = true;
    platform.soundTab(id === 'levels' ? 'mixer' : 'sounds-pane');
  }
  if (inMore[id]) {
    e = document.querySelector(`[data-path="${inMore[id]}"]`).closest('label');
    for (let d = e.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  } else if (id === 'wires') e.open = true;
  e.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  e.classList.remove('moved');
  void e.offsetWidth;
  e.classList.add('moved');
  (e.matches('select, input, button') ? e : e.querySelector('select:not(:disabled), input:not(:disabled), button'))?.focus({ preventScroll: true });
}
// flash points out the controls something else just moved.
function flash(changes) {
  for (const { id } of changes) {
    const e = home(id);
    e.classList.remove('moved');
    void e.offsetWidth; // start again if it's still going
    e.classList.add('moved');
  }
}

window.desk = { live, draw, diff, flash, show };
})();
