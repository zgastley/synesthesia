// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Controls are bound by data-path ("play.gap_ms" → settings.play.gap_ms).
// A change sends only that field as a PATCH, so adding a setting is one line
// of HTML.
'use strict';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (n) => NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 1);

let settings = null;

function get(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function patchFor(path, value) {
  const keys = path.split('.');
  const out = {};
  let o = out;
  keys.slice(0, -1).forEach((k) => { o = o[k] = {}; });
  o[keys[keys.length - 1]] = value;
  return out;
}

async function api(method, url, body) {
  if (window.platform) return window.platform.api(method, url, body);
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// The browser version changes many settings at once (scenes).
window.panel = { use(next) { settings = next; render(); }, now: sectionNow, flush: () => flush() };

// Dragging a slider sends its latest value a few times a second, not hundreds.
const latest = {};
const timers = {};
function send(path, value) {
  latest[path] = value;
  timers[path] ??= setTimeout(() => sendNow(path), 60);
}
async function sendNow(path) {
  clearTimeout(timers[path]);
  timers[path] = null;
  try {
    settings = await api('PATCH', '/api/settings', patchFor(path, latest[path]));
    render();
  } catch (err) {
    console.error(err);
  }
}
// flush sends what's still waiting, so it can't land on top of a later change.
const flush = () => Promise.all(Object.keys(timers).filter((path) => timers[path]).map(sendNow));

function display(el, value) {
  const out = el.closest('label')?.querySelector('output');
  if (!out) return;
  if (el.dataset.zero && Number(value) === 0) out.textContent = el.dataset.zero;
  else if ('pct' in el.dataset) out.textContent = pct(value);
  else if (el.dataset.unitOne && Number(value) === 1) out.textContent = value + el.dataset.unitOne;
  else out.textContent = value + (el.dataset.unit || '');
}

// pct formats a 0..1 share with enough decimals to tell small values apart.
function pct(v) {
  const p = v * 100;
  const digits = p < 0.01 ? 4 : p < 0.1 ? 3 : p < 1 ? 2 : 1;
  return Number(p.toFixed(digits)) + '%';
}

function readValue(el) {
  if (el.type === 'checkbox') return el.checked;
  if ('log' in el.dataset) return Number((10 ** Number(el.value)).toPrecision(3));
  if (el.type === 'range' || 'number' in el.dataset || el.type === 'number') return Number(el.value);
  return el.value;
}

function bindControls() {
  document.querySelectorAll('[data-path]').forEach((el) => {
    const evt = el.type === 'range' ? 'input' : 'change';
    el.addEventListener(evt, () => {
      if (el.type === 'number' && !el.value.trim()) { el.value = get(settings, el.dataset.path); return; } // cleared: keep what it was
      const v = readValue(el);
      display(el, v);
      send(el.dataset.path, v);
      // Update visibility right away, before the server answers.
      const local = JSON.parse(JSON.stringify(settings));
      const keys = el.dataset.path.split('.');
      keys.slice(0, -1).reduce((o, k) => o[k], local)[keys[keys.length - 1]] = v;
      showWhen(local);
    });
  });
}

// Only show controls that affect the current settings. An element can need
// several conditions (data-when-mode + data-when-timing); all must hold.
function showWhen(s) {
  const now = {
    whenMode: s.play.mode,
    whenTiming: s.play.timing,
    whenTempo: s.tempo.mode,
    whenDynamic: String(s.tempo.dynamic),
    whenCompose: String(s.compose.enabled),
    whenNotSpatial: String(s.play.note_mode !== 'spatial'),
    whenArrangement: s.arrangement,
    whenBeat: s.beat.style,
  };
  document.querySelectorAll('.when').forEach((el) => {
    const ok = Object.keys(now).every((k) => !(k in el.dataset) || el.dataset[k] === now[k]);
    el.style.display = ok ? '' : 'none';
  });
}

// ---- Ableton ----
// Which Live track each color plays, via the Chromesthesia Remote Script.

async function pollLive() {
  try {
    const { status, colors } = await api('GET', '/api/live');
    const st = document.getElementById('live-status');
    document.getElementById('live-setup').hidden = status.connected;
    sectionNow('ableton', status.connected ? 'connected' : 'not connected');
    if (!status.connected) {
      st.textContent = 'Not connected. ' + (status.error || '');
      document.getElementById('live-colors').replaceChildren();
      return;
    }
    st.textContent = `Connected to Live ${status.version} · ${status.tracks.length} tracks · ${status.tempo.toFixed(1)} BPM` +
      (status.playing ? ' · playing' : '');
    const swatch = (name) => {
      const c = settings.colors.find((x) => x.name === name);
      const s = document.createElement('span');
      s.className = 'name';
      const dot = document.createElement('span');
      dot.className = 'swatch';
      if (c) dot.style.background = `rgb(${c.rgb.join(',')})`;
      s.append(dot, name);
      return s;
    };
    document.getElementById('live-colors').replaceChildren(...(colors || []).flatMap((c) => {
      const right = document.createElement('div');
      if (c.tracks.length) {
        c.tracks.forEach((t) => {
          const line = document.createElement('div');
          const name = document.createElement('span');
          name.className = 'track';
          name.textContent = `${t.index + 1} · ${t.name}`;
          const dev = document.createElement('span');
          dev.className = 'devices';
          dev.textContent = t.devices.length ? `  ${t.devices.map((d) => d.name).join(', ')}` : '  (no instrument)';
          line.append(name, dev);
          right.append(line);
        });
      } else {
        const warn = document.createElement('span');
        warn.className = 'warn';
        warn.textContent = c.everything.length
          ? `No track of its own; heard by ${c.everything.map((t) => t.name).join(', ')} (All Ins)`
          : `No track listens to port "${c.port}"`;
        right.append(warn);
      }
      if (c.role) {
        const role = document.createElement('div');
        role.className = 'devices';
        role.textContent = `plays ${ROLE_LABELS[c.role] || c.role}`;
        right.append(role);
      }
      if (c.tracks.length) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn sound-btn';
        btn.textContent = 'Choose sound';
        btn.addEventListener('click', () => openPicker(c.color, c.role, c.tracks[0]));
        right.append(btn);
      }
      return [swatch(c.color), right];
    }));
  } catch (err) {
    console.error(err);
  } finally {
    setTimeout(pollLive, 2000);
  }
}

// Sound picker: suggestions for the color's role, plus Live's browser.
let picking = null; // {color, role, track}

function itemButton(item, onFolder) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = item.name.replace(/\.(adg|adv|aupreset|vstpreset|fxp|fxb)$/i, '');
  if (item.loadable) {
    b.title = `Load onto ${picking.track.name}`;
    b.addEventListener('click', () => loadSound(item));
  } else {
    b.className = 'folder';
    b.addEventListener('click', () => onFolder(item.path));
  }
  return b;
}

async function openPicker(color, role, track) {
  picking = { color, role, track };
  document.getElementById('sound-picker').hidden = false;
  document.getElementById('picker-title').textContent =
    `${color}${role ? ` (${ROLE_LABELS[role] || role})` : ''} → ${track.index + 1} · ${track.name}`;
  document.getElementById('picker-message').textContent = '';
  const box = document.getElementById('picker-suggested');
  box.textContent = role && role !== 'off' ? 'Finding sounds…' : '';
  browseTo([]);
  if (!role || role === 'off') {
    box.textContent = 'In Band mode, sounds are suggested for the color\'s role. Browse Live below.';
    return;
  }
  try {
    const { groups } = await api('GET', `/api/live/suggest?color=${encodeURIComponent(color)}`);
    if (!groups || !groups.length) {
      box.textContent = 'No matching folders in Live\'s Sounds; browse below.';
      return;
    }
    box.replaceChildren(...groups.flatMap((g) => {
      const h = document.createElement('h3');
      h.textContent = g.title;
      const items = document.createElement('div');
      items.className = 'picker-items';
      items.append(...g.items.map((it) => itemButton(it, browseTo)));
      return [h, items];
    }));
  } catch (err) {
    box.textContent = err.message;
  }
}

async function browseTo(path) {
  const crumbs = document.getElementById('picker-crumbs');
  const box = document.getElementById('picker-browse');
  const parts = [['Live', []], ...path.map((name, i) => [name, path.slice(0, i + 1)])];
  crumbs.replaceChildren(...parts.flatMap(([name, p], i) => {
    const a = document.createElement('a');
    a.textContent = name.replace(/_/g, ' ');
    a.addEventListener('click', () => browseTo(p));
    return i ? [document.createTextNode(' / '), a] : [a];
  }));
  box.textContent = 'Loading…';
  try {
    const { items } = await api('GET', `/api/live/browse?path=${encodeURIComponent(JSON.stringify(path))}`);
    box.replaceChildren(...(items || []).map((it) => itemButton(it, browseTo)));
    if (!items || !items.length) box.textContent = 'Empty.';
  } catch (err) {
    box.textContent = err.message;
  }
}

async function loadSound(item) {
  const msg = document.getElementById('picker-message');
  msg.textContent = `Loading ${item.name}…`;
  try {
    const r = await api('POST', '/api/live/load', { color: picking.color, path: item.path });
    msg.textContent = `Loaded ${r.loaded} onto ${r.track}. (Cmd-Z in Live undoes it.)`;
  } catch (err) {
    msg.textContent = `Couldn't load: ${err.message}`;
  }
}

document.getElementById('picker-close').addEventListener('click', () => {
  document.getElementById('sound-picker').hidden = true;
  picking = null;
});

// ---- Band ----
// Role pickers per color, and an editor for one part's settings. A part's
// settings live in a map on the server, so a change sends the whole part
// (sending one field would reset the others).

const ROLE_LABELS = {
  bass: 'Bass', pad: 'Pad', lead: 'Lead', arp: 'Arp', drum: 'Drum', color: 'Color (tensions)', off: 'Off',
};
const ROLE_HELP = {
  bass: 'The chord root, low. Left half of the frame plays the root, right half the fifth.',
  pad: 'The whole chord, held and re-voiced on chord changes. Outside Compose, position picks which chord of the key.',
  lead: 'A scale melody: position left→right picks the note.',
  arp: 'Steps through the chord one note per grid step. Several arp objects interlock.',
  drum: 'Fixed drum notes: large objects play the first, medium the second, small the third.',
  color: 'Color tones over the chord (9th, 11th, 13th by position). Quieter and sparse.',
};
const PART_FIELDS = {
  bass: ['octave', 'timing', 'grid_div', 'note_length_ms', 'repeat_beats', 'notes', 'level'],
  pad: ['octave', 'timing', 'grid_div', 'note_length_ms', 'repeat_beats', 'notes', 'sevenths', 'level'],
  lead: ['octave', 'timing', 'grid_div', 'note_length_ms', 'repeat_beats', 'notes', 'level'],
  arp: ['octave', 'grid_div', 'pattern', 'note_length_ms', 'notes', 'sevenths', 'level'],
  drum: ['timing', 'grid_div', 'note_length_ms', 'repeat_beats', 'drum_notes', 'level'],
  color: ['octave', 'timing', 'grid_div', 'note_length_ms', 'repeat_beats', 'notes', 'level'],
};
const NOTES_MAX = { bass: 2, color: 3 };
let editingPart = 'bass';

function sendPart(role, field, value) {
  const part = { ...settings.band.parts[role], [field]: value };
  settings.band.parts[role] = part; // keep the editor in step before the reply
  send(`band.parts.${role}`, part);
}

function renderBand() {
  if (settings.arrangement !== 'band') return;
  const roles = document.getElementById('band-roles');
  if (!roles.contains(document.activeElement)) {
    roles.replaceChildren(...settings.colors.filter((c) => c.enabled).flatMap((c) => {
      const name = document.createElement('span');
      name.className = 'name';
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = `rgb(${c.rgb.join(',')})`;
      name.append(sw, c.name);
      const sel = document.createElement('select');
      sel.replaceChildren(...Object.keys(ROLE_LABELS).map((r) => new Option(ROLE_LABELS[r], r)));
      sel.value = settings.band.roles[c.name] || 'off';
      sel.addEventListener('change', () => send(`band.roles.${c.name}`, sel.value));
      return [name, sel];
    }));
  }
  const partSel = document.getElementById('part-select');
  if (!partSel.options.length) {
    partSel.replaceChildren(...Object.keys(PART_FIELDS).map((r) => new Option(ROLE_LABELS[r], r)));
    partSel.addEventListener('change', () => { editingPart = partSel.value; renderPartEditor(true); });
  }
  partSel.value = editingPart;
  renderPartEditor(false);
}

function field(labelText, control, help) {
  const label = document.createElement('label');
  label.append(labelText, control);
  if (help) {
    const small = document.createElement('small');
    small.textContent = help;
    label.append(small);
  }
  return label;
}

function rangeField(role, key, labelText, min, max, step, fmt, help) {
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min, max, step, value: settings.band.parts[role][key] });
  const out = document.createElement('output');
  const show = () => { out.textContent = fmt(Number(input.value)); };
  show();
  input.addEventListener('input', () => { show(); sendPart(role, key, Number(input.value)); });
  const label = field(labelText + ' ', input, help);
  label.insertBefore(out, input);
  return label;
}

function selectField(role, key, labelText, options, numeric) {
  const sel = document.createElement('select');
  sel.replaceChildren(...options.map(([v, t]) => new Option(t, v)));
  sel.value = String(settings.band.parts[role][key]);
  sel.addEventListener('change', () => sendPart(role, key, numeric ? Number(sel.value) : sel.value));
  return field(labelText, sel);
}

const GRID_OPTS = [[1, '1/4 notes'], [2, '1/8 notes'], [4, '1/16 notes'], [8, '1/32 notes']];
const REPEAT_OPTS = [[0, 'Off'], [0.25, 'Every 1/16'], [0.5, 'Every 1/8'], [1, 'Every 1/4'], [2, 'Every 1/2'], [4, 'Every bar'], [8, 'Every 2 bars']];

function renderPartEditor(force) {
  const box = document.getElementById('part-editor');
  if (!force && box.contains(document.activeElement)) return; // don't fight a drag
  const role = editingPart;
  const p = settings.band.parts[role];
  document.getElementById('part-help').textContent = ROLE_HELP[role];
  const octaves = (v) => (v === 0 ? 'key root' : `${v > 0 ? '+' : '−'}${Math.abs(v)} octave${Math.abs(v) === 1 ? '' : 's'}`);
  const controls = PART_FIELDS[role].map((key) => {
    switch (key) {
      case 'octave': return rangeField(role, key, 'Register', -3, 3, 1, octaves);
      case 'timing': return selectField(role, key, 'Timing', [['free', 'Free: right away'], ['grid', 'Grid: on the next step']]);
      case 'grid_div': return selectField(role, key, role === 'arp' ? 'Rate' : 'Grid', GRID_OPTS, true);
      case 'note_length_ms':
        return rangeField(role, key, 'Note length', 0, 2000, 10,
          (v) => (v === 0 ? (role === 'arp' ? 'full step' : 'held while in view') : `${v} ms`),
          role === 'arp' ? '' : '0 holds the note for as long as the object is in view.');
      case 'repeat_beats': return selectField(role, key, 'Repeat while still', REPEAT_OPTS, true);
      case 'notes':
        return rangeField(role, key, 'Choices by position', 1, NOTES_MAX[role] || 14, 1,
          (v) => (v === 1 ? '1 (position ignored)' : `${v}`));
      case 'sevenths': {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = p.sevenths;
        cb.addEventListener('change', () => sendPart(role, key, cb.checked));
        const l = field('', cb);
        l.className = 'check';
        l.append(' Four-note chords (outside Compose)');
        return l;
      }
      case 'pattern': return selectField(role, key, 'Pattern', [['up', 'Up'], ['down', 'Down'], ['updown', 'Up and down']]);
      case 'level': return rangeField(role, key, 'Level', 0, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`);
      case 'drum_notes': {
        const row = document.createElement('div');
        row.className = 'row3';
        ['Large', 'Medium', 'Small'].forEach((size, i) => {
          const n = document.createElement('input');
          Object.assign(n, { type: 'number', min: 0, max: 127, value: p.drum_notes[i] });
          n.title = noteName(p.drum_notes[i]);
          n.addEventListener('change', () => {
            const notes = [...settings.band.parts[role].drum_notes];
            notes[i] = Number(n.value);
            sendPart(role, 'drum_notes', notes);
          });
          row.append(field(size, n));
        });
        return field('Drum notes (36 kick, 38 snare, 42 hat in GM)', row);
      }
      default: return document.createTextNode('');
    }
  });
  box.replaceChildren(...controls);
}

// Camera picker: the dropdown starts with just the current camera; "Find
// cameras" opens each one briefly for a snapshot, since OpenCV's numbering
// doesn't reliably match macOS's camera names.
let cameras = [];
function renderCameraSelect() {
  const sel = document.getElementById('camera-select');
  const current = settings.camera.index;
  const list = cameras.length ? cameras : [{ index: current }];
  if (!list.some((c) => c.index === current)) list.push({ index: current });
  sel.replaceChildren(...list.map((c) => new Option(
    `Camera ${c.index}` + (c.width ? ` · ${c.width}×${c.height}` : '') + (c.index === current ? ' (in use)' : ''),
    c.index)));
  sel.value = String(current);
  document.querySelectorAll('.thumb').forEach((t) => t.classList.toggle('on', Number(t.dataset.index) === current));
}

async function findCameras() {
  const btn = document.getElementById('find-cameras');
  btn.disabled = true;
  btn.textContent = 'Looking… (a few seconds)';
  try {
    const res = await api('GET', '/api/cameras');
    cameras = res.cameras || [];
    document.getElementById('camera-thumbs').replaceChildren(...cameras.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'thumb';
      b.dataset.index = c.index;
      const img = document.createElement('img');
      img.src = c.thumb;
      img.alt = `Camera ${c.index}`;
      const label = document.createElement('span');
      label.textContent = `Camera ${c.index} · ${c.width}×${c.height}`;
      b.append(img, label);
      b.addEventListener('click', () => send('camera.index', c.index));
      return b;
    }));
    document.getElementById('camera-names').textContent = res.names && res.names.length
      ? `This Mac has: ${res.names.join(', ')}. The numbers above don't follow this order; use the snapshots.`
      : '';
    renderCameraSelect();
  } catch (err) {
    console.error(err);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Find cameras';
  }
}

// ---- sections ----
// Each card folds. Which ones are open is remembered, and the header says how
// the section is set, so a folded one still tells you something.

const SECTIONS_KEY = 'chromesthesia-sections';
function bindSections() {
  let open = {};
  try { open = { ...JSON.parse(localStorage.getItem(SECTIONS_KEY)) }; } catch { /* start with the page's own */ }
  document.querySelectorAll('details[data-section]').forEach((d) => {
    const name = d.dataset.section;
    if (typeof open[name] === 'boolean') d.open = open[name];
    d.addEventListener('toggle', () => {
      open[name] = d.open;
      try { localStorage.setItem(SECTIONS_KEY, JSON.stringify(open)); } catch { /* not remembered */ }
    });
  });
}

function sectionNow(name, text) {
  const el = document.querySelector(`details[data-section="${name}"] .now`);
  if (el && el.textContent !== text) el.textContent = text;
}

// choice is a dropdown's current label, up to its explanation.
const choice = (path) => {
  const sel = document.querySelector(`select[data-path="${path}"]`);
  return (sel.selectedOptions[0]?.textContent || '').split(':')[0];
};

function renderSections() {
  const s = settings;
  const on = s.colors.filter((c) => c.enabled);
  sectionNow('play', choice('arrangement') + (s.arrangement === 'classic' ? ` · ${choice('play.mode')}` : ''));
  sectionNow('band', `${on.filter((c) => (s.band.roles[c.name] || 'off') !== 'off').length} colors playing`);
  sectionNow('harmony', `${noteName(s.harmony.root)} ${s.harmony.scale}` + (s.compose.enabled ? ' · chords on' : ''));
  sectionNow('detection', `${on.length} of ${s.colors.length} colors · ${choice('detection.process_width')}`);
}

function render() {
  document.querySelectorAll('[data-path]').forEach((el) => {
    if (el === document.activeElement) return; // don't fight the user
    const v = get(settings, el.dataset.path);
    if (v === undefined) return;
    if (el.type === 'checkbox') el.checked = v;
    else el.value = 'log' in el.dataset ? String(Math.log10(Math.max(v, 1e-9))) : String(v);
    display(el, v);
  });
  showWhen(settings);
  renderColors();
  renderCameraSelect();
  renderBand();
  renderSections();
  window.wires?.render();
}

function renderColors() {
  const box = document.getElementById('colors');
  box.replaceChildren(...settings.colors.map((c, i) => {
    const chip = document.createElement('span');
    chip.className = 'chip' + (c.enabled ? ' on' : '');
    chip.title = `${c.name} → port "${c.port}"`;
    const sw = document.createElement('span');
    sw.className = 'swatch';
    sw.style.background = `rgb(${c.rgb.join(',')})`;
    chip.append(sw, c.name);
    chip.addEventListener('click', async () => {
      const colors = settings.colors.map((x, j) => (j === i ? { ...x, enabled: !x.enabled } : x));
      settings = await api('PATCH', '/api/settings', { colors });
      render();
    });
    return chip;
  }));
}

async function loadMeta() {
  const meta = await api('GET', '/api/meta');
  const scale = document.getElementById('scale');
  scale.replaceChildren(...meta.scales.map((s) => new Option(s, s)));
  const clockPort = document.getElementById('clock-port');
  clockPort.replaceChildren(new Option('All note + effects ports (like v1)', ''),
    ...meta.ports.map((p) => new Option(p, p)));
  const syncPort = document.getElementById('sync-port');
  syncPort.replaceChildren(new Option('Choose a port…', ''), ...(meta.inPorts || []).map((p) => new Option(p, p)));
  const root = document.getElementById('root');
  const roots = [];
  for (let n = 36; n <= 84; n++) roots.push(new Option(noteName(n), n));
  root.replaceChildren(...roots);
}

function renderCompose(c) {
  const box = document.getElementById('compose-now');
  if (!c || !c.enabled) return;
  // Show numerals as the chords they are in this key: "I V vi IV → C G Am F".
  document.getElementById('resolved').textContent = c.resolved ? '→ ' + c.resolved.join('  ') : '';
  if (c.error) {
    box.replaceChildren();
    const err = document.createElement('span');
    err.className = 'error';
    err.textContent = c.error;
    box.append(err);
    return;
  }
  const chord = document.createElement('span');
  chord.className = 'chord';
  // Lead with the real chord; keep the numeral alongside when one was used.
  chord.textContent = c.now_chord + (c.now !== c.now_chord ? ` (${c.now})` : '');
  const detail = document.createElement('span');
  detail.className = 'muted';
  detail.textContent = c.waiting ? `${(c.tones || []).join(' ')} · next ${c.next_chord}, when a wire says so` : `${(c.tones || []).join(' ')} · bar ${c.bar}/${c.bars} · next ${c.next_chord} in ${c.beats_to_next.toFixed(1)} beats`;
  box.replaceChildren(chord, detail);
}

function colorSquare(rgb) {
  const s = document.createElement('span');
  s.className = 'square';
  s.style.background = `rgb(${rgb.join(',')})`;
  return s;
}

function item(text, cls, color) {
  const li = document.createElement('li');
  if (color) li.append(colorSquare(color.rgb));
  li.append(text);
  if (cls) li.className = cls;
  return li;
}

async function poll() {
  try {
    const { engine, recording } = await api('GET', '/api/status');
    document.getElementById('stats').classList.toggle('error', !!engine.camera_note);
    document.getElementById('stats').textContent = engine.camera_note ? `No camera: ${engine.camera_note}` :
      `${engine.fps.toFixed(0)} fps · ${engine.latency_ms.toFixed(1)} ms latency · ${engine.voices} sounding`;
    const stages = engine.stages_ms || {};
    document.getElementById('stats').title = Object.keys(stages).length
      ? 'Per frame: ' + ['camera', 'detect', 'engine', 'preview']
        .filter((k) => k in stages).map((k) => `${k} ${stages[k].toFixed(1)} ms`).join(' · ')
      : '';
    const objs = engine.objects || [];
    document.getElementById('objects').replaceChildren(...(objs.length ? objs.map((o) => item(
      `#${o.id} ${o.color}  x ${(o.x * 100).toFixed(0)}%  size ${(o.area * 100).toFixed(1)}%  speed ${o.speed.toFixed(2)}`,
      o.sounding ? 'sounding' : '', settings.colors.find((c) => c.name === o.color))) : [item('Nothing tracked', 'muted')]));
    sectionNow('live', `${objs.length} object${objs.length === 1 ? '' : 's'} · ${engine.voices} sounding`);
    const notes = (engine.recent_notes || []).slice().reverse();
    document.getElementById('notes').replaceChildren(...(notes.length ? notes.map((n) => item(
      `${new Date(n.time).toLocaleTimeString()}  ${n.port}  ${n.note}  vel ${n.vel}`, '', settings.colors.find((c) => c.port === n.port))) : [item('No notes yet', 'muted')]));
    const tempo = engine.tempo;
    const beat = Math.floor(tempo.beat);
    sectionNow('tempo', tempo.running ? `${tempo.bpm.toFixed(0)} BPM${settings.tempo.dynamic ? ' · moves with you' : ''}` : 'stopped');
    const bar = settings.compose.beats_per_bar;
    const dots = document.querySelectorAll('.beat .dot');
    const on = ((beat % bar) + bar) % bar;
    const many = bar > 8; // too many to show: one dot lights on the first beat, and the text counts
    for (let i = dots.length; i < bar && !many; i++) dots[0].after(dots[0].cloneNode());
    dots.forEach((d, i) => {
      d.hidden = i >= (many ? 1 : bar);
      d.classList.toggle('on', tempo.running && on === i);
    });
    document.getElementById('tempo-readout').textContent =
      (tempo.running ? `${tempo.bpm.toFixed(1)} BPM · bar ${Math.floor(beat / bar) + 1}${many ? ` · beat ${on + 1} of ${bar}` : ''}` : 'stopped') +
      (tempo.note ? ` · ${tempo.note}` : '');
    renderCompose(engine.compose);
    window.wires?.levels(engine.wires || []);
    const rec = document.getElementById('record');
    rec.classList.toggle('on', !!recording);
    rec.textContent = recording ? '■ Stop recording' : '● Record';
    rec.title = recording || 'Record what the camera sees, for replay and tests';
  } catch (err) {
    document.getElementById('stats').textContent = 'disconnected';
  }
  setTimeout(poll, 250);
}

document.getElementById('panic').addEventListener('click', () => api('POST', '/api/panic'));
document.getElementById('find-cameras').addEventListener('click', findCameras);

document.getElementById('compose-preset').addEventListener('change', (e) => {
  if (!e.target.value) return;
  document.getElementById('progression').value = e.target.value;
  send('compose.progression', e.target.value);
  e.target.value = '';
});

// Tap tempo: the average of the last few intervals; a pause starts over.
let taps = [];
document.getElementById('tap').addEventListener('click', () => {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  taps = taps.slice(-6);
  if (taps.length >= 2) {
    const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
    send('tempo.bpm', Math.round(60000 / avg));
  }
});
document.getElementById('record').addEventListener('click', async (e) => {
  const on = !e.currentTarget.classList.contains('on');
  try {
    await api('POST', '/api/record', { on });
  } catch (err) {
    alert(err.message);
  }
});

(async () => {
  await loadMeta();
  settings = await api('GET', '/api/settings');
  bindSections();
  bindControls();
  render();
  poll();
  pollLive();
})();
