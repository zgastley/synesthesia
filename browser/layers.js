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
const add = make('button', { type: 'button', id: 'layer-add', className: 'btn', textContent: '+ Layer', title: 'Play another picture along with this one. It starts as a copy', onclick: () => layers.add() });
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

const thumbs = new Map(); // id → its small picture
function row(l, n) {
  const open = l === layers.front();
  const pic = thumbs.get(l.id) || make('canvas', { width: 128, height: 72 });
  thumbs.set(l.id, pic);
  const room = open ? state().sound.room : l.sound.room;
  const name = make('button', { type: 'button', className: 'layer-name', onclick: () => layers.select(l.id) }, make('i', { textContent: n }), pic, make('b', { textContent: l.name }), make('span', { textContent: room }));
  name.setAttribute('aria-expanded', open);
  const level = slider(l.level, `${l.name} level`, (v) => { l.level = v; layers.set(l.id, {}); });
  const e = make('div', { className: 'layer' }, name, toggle(l, 'muted', 'M', 'Mute'), toggle(l, 'solo', 'S', 'Solo'), level,
    make('button', { type: 'button', className: 'btn', textContent: '×', title: `Remove ${l.name}`, ariaLabel: `Remove ${l.name}`, onclick: () => layers.drop(l.id) }));
  e.classList.toggle('open', open);
  return e;
}

const play = make('button', { type: 'button', className: 'btn', onclick: () => $('play').click() });
const song = make('span', { className: 'song' });
const volume = slider(1, 'Overall volume', (v) => layers.volume(v));
const master = make('div', { className: 'layer master' }, make('b', { textContent: 'Master' }), play, song, volume);

let held = false; // a slider here: the rows stay as they are
for (const box of [above, below]) box.addEventListener('pointerdown', (e) => { held = e.target.matches('input'); });
for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { if (held) { held = false; draw(); } });

function draw() {
  const all = layers.list();
  const many = all.length > 1;
  document.body.classList.toggle('layered', many);
  above.hidden = below.hidden = !many;
  add.disabled = all.length >= layers.most;
  if (!many || held || document.activeElement?.matches('.layer input')) return;
  const s = state().settings;
  const beat = [...$('beat').options].find((o) => o.value === s.beat.style)?.textContent;
  song.textContent = [`${Math.round(s.tempo.bpm)} BPM`, `${$('root').selectedOptions[0]?.textContent || ''} ${s.harmony.scale}`.trim(), s.beat.style === 'off' ? 'no beat' : `${beat} beat`].join(' · ');
  volume.value = layers.volume();
  play.textContent = layers.paused() ? 'Play' : 'Pause';
  // On a phone they're all at the top, clear of the controls.
  const at = innerWidth < 1000 ? all.length : all.indexOf(layers.front());
  const rows = all.map((l, i) => row(l, i + 1));
  above.replaceChildren(master, ...rows.slice(0, at + 1));
  below.replaceChildren(...rows.slice(at + 1));
  for (const id of thumbs.keys()) if (!all.some((l) => l.id === id)) thumbs.delete(id);
}
setInterval(() => {
  const all = layers.list();
  if (all.length < 2 || document.hidden) return;
  play.textContent = layers.paused() ? 'Play' : 'Pause';
  for (const l of all) { const c = thumbs.get(l.id); if (c) layers.picture(l, c.getContext('2d'), c.width, c.height); }
}, 100);

window.layers = { draw };
})();
