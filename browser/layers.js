// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The layers' rows: a master one, then each layer, stacked as in a music
// program. The open layer's row has the rest of the page under it. With one
// layer there are no rows, only a button to add another.
(() => {
'use strict';
const $ = (id) => document.getElementById(id);
const { layers, state } = window.platform;
const make = (tag, set = {}, ...inside) => { const e = Object.assign(document.createElement(tag), set); e.append(...inside); return e; };

const [above, below] = ['above', 'below'].map((id) => make('section', { id: `layers-${id}`, hidden: true }));
above.setAttribute('aria-label', 'Layers');
document.querySelector('.browser header').after(above);
document.querySelector('.browser main').after(below);
const add = make('button', { type: 'button', id: 'layer-add', className: 'btn', textContent: '+ Layer', title: 'Play another picture along with this one. It starts as a copy', onclick: async () => { await layers.add(); fold(false); } });
$('code-open').before(add);

const toggle = (l, key, text, title) => {
  const b = make('button', { type: 'button', className: 'btn', textContent: text, title, onclick: () => layers.set(l.id, { [key]: !l[key] }) });
  b.dataset.key = key;
  b.setAttribute('aria-pressed', !!l[key]);
  b.setAttribute('aria-label', `${title} ${l.name}`);
  return b;
};
const slider = (value, label, oninput) => {
  const s = make('input', { type: 'range', min: 0, max: 1, step: 0.01, value });
  s.setAttribute('aria-label', label);
  s.oninput = () => oninput(Number(s.value));
  return s;
};

let folded = false; // every row is closed, Master's too
// fold closes what's open, or with false opens it again.
async function fold(on) {
  folded = on;
  if (on) { await layers.openSong(false); scrollTo(0, 0); }
  draw();
}

const thumbs = new Map(); // id → its small picture
function row(l) {
  const open = !folded && l === layers.front() && !layers.song()?.open;
  const pic = thumbs.get(l.id) || make('canvas', { width: 128, height: 72 });
  thumbs.set(l.id, pic);
  const room = l === layers.front() ? state().sound.room : l.sound.room;
  const name = make('button', { type: 'button', className: 'layer-name', title: `${open ? 'Close' : 'Open'} ${l.name}`, onclick: async () => { if (open) { fold(true); return; } await (l === layers.front() ? layers.openSong(false) : layers.select(l.id)); fold(false); } }, make('i', { textContent: open ? '▾' : '▸' }), make('i', { textContent: l.id }), pic, naming === l.id ? '' : make('b', { textContent: l.name }), make('span', { textContent: l !== layers.front() && l.from === 'camera' ? (layers.cameraOn() ? `${room} · camera on` : 'Camera is off until you open this layer') : room }));
  name.setAttribute('aria-expanded', open);
  const level = slider(l.level, `${l.name} level`, (v) => { l.level = v; layers.set(l.id, {}); });
  const e = make('div', { className: 'layer' }, name, naming === l.id ? nameBox(l) : make('button', { type: 'button', className: 'btn layer-edit', textContent: '✎', title: `Rename ${l.name}`, ariaLabel: `Rename ${l.name}`, onclick: () => { naming = l.id; draw(); } }), toggle(l, 'muted', 'M', 'Mute'), toggle(l, 'solo', 'S', 'Solo'), level,
    make('button', { type: 'button', className: 'btn', textContent: '×', title: `Remove ${l.name}`, ariaLabel: `Remove ${l.name}`, onclick: () => layers.drop(l.id) }));
  e.classList.toggle('open', open);
  return e;
}

let naming = 0;
function nameBox(l) {
  const box = make('input', { type: 'text', value: l.name, maxLength: 20, className: 'layer-rename' });
  box.setAttribute('aria-label', 'Layer name');
  const done = async (ok) => {
    if (!naming) return;
    naming = 0;
    const why = ok ? await layers.rename(l.id, box.value) : '';
    if (why) { $('notice').textContent = why; $('notice').hidden = false; clearTimeout($('notice').timer); $('notice').timer = setTimeout(() => { $('notice').hidden = true; }, 5000); }
    draw();
  };
  box.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
  box.onblur = () => done(true);
  return box;
}

const play = make('button', { type: 'button', className: 'btn', onclick: () => $('play').click() });
const song = make('span', { className: 'song' });
const volume = slider(1, 'Overall volume', (v) => layers.volume(v));
const arrow = make('i');
const wired = make('span');
const title = make('button', { type: 'button', className: 'layer-name', title: 'The whole song: tempo, key, chords, beat, and wires between layers', onclick: async () => { if (!folded && layers.song()?.open) { fold(true); return; } await layers.openSong(true); fold(false); } }, arrow, make('b', { textContent: 'Master' }), song, wired);
const master = make('div', { className: 'layer master' }, title, play, volume);
$('wires').querySelector('summary').after(make('p', { id: 'song-about', className: 'muted', textContent: 'Master’s wires hear every layer. Drag from a dot on the left to one on the right: from a layer, or one color in it, to the whole song or to another layer.' }));

let held = false; // a slider here: the rows stay as they are
for (const box of [above, below]) box.addEventListener('pointerdown', (e) => { held = e.target.matches('input'); });
for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { if (held) { held = false; draw(); } });

function draw() {
  const all = layers.list();
  const many = all.length > 1;
  document.body.classList.toggle('layered', many);
  if (!many) folded = false;
  document.body.classList.toggle('folded', folded);
  above.hidden = below.hidden = !many;
  add.disabled = all.length >= layers.most;
  if (!many || held || (naming && document.querySelector('.layer-rename')) || document.activeElement?.matches('.layer input')) return;
  const s = state().settings;
  const beat = [...$('beat').options].find((o) => o.value === s.beat.style)?.textContent;
  song.textContent = [`${Math.round(s.tempo.bpm)} BPM`, `${$('root').selectedOptions[0]?.textContent || ''} ${s.harmony.scale}`.trim(), s.beat.style === 'off' ? 'no beat' : `${beat} beat`].join(' · ');
  volume.value = layers.volume();
  play.textContent = layers.paused() ? 'Play' : 'Pause';
  // On a phone they're all at the top, clear of the controls.
  const open = !folded && !!layers.song()?.open;
  arrow.textContent = open ? '▾' : '▸';
  title.setAttribute('aria-expanded', open);
  master.classList.toggle('open', open);
  const n = layers.song().wires.split('\n').filter((x) => x.split('#')[0].includes('->')).length;
  wired.textContent = n ? `${n} wire${n > 1 ? 's' : ''}` : 'no wires yet';
  const at = innerWidth < 1000 || folded ? all.length : open ? -1 : all.indexOf(layers.front());
  const rows = all.map(row);
  above.replaceChildren(master, ...rows.slice(0, at + 1));
  below.replaceChildren(...rows.slice(at + 1));
  document.querySelector('.layer-rename')?.focus();
  for (const id of thumbs.keys()) if (!all.some((l) => l.id === id)) thumbs.delete(id);
}
setInterval(() => {
  const all = layers.list();
  if (all.length < 2 || document.hidden) return;
  play.textContent = layers.paused() ? 'Play' : 'Pause';
  for (const l of all) { const c = thumbs.get(l.id); if (c) layers.picture(l, c.getContext('2d'), c.width, c.height); }
}, 100);

// The code needs something open to be about.
$('code-open').addEventListener('click', () => { if (folded) fold(false); }, true);

window.layers = { draw };
})();
