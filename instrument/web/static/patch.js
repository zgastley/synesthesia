// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The patch bay: the same wires as the list and the code, drawn as cables from
// what's in the picture to what's heard. wires.js reads and writes the text and
// passes what this needs in as host.
'use strict';
window.makePatch = (box, host) => {
const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};
const div = (className, ...parts) => { const e = document.createElement('div'); e.className = className; e.append(...parts); return e; };
const [left, right, caption] = [div('patch-side in'), div('patch-side out'), document.createElement('p')];
const board = svgEl('svg', { 'aria-label': 'Wires' });
caption.className = 'patch-say muted';
const bay = div('patch-bay', left, board, right);
const tool = (className, onclick) => { const b = document.createElement('button'); Object.assign(b, { type: 'button', className: `btn ${className}`, onclick }); return b; };
const all = tool('patch-all', () => {
  const those = tops().filter((n) => n.more);
  const to = !those.every((n) => open.has(n.el.dataset.node));
  for (const n of those) { if (to) open.add(n.el.dataset.node); else open.delete(n.el.dataset.node); showOpen(n); }
  place();
});
// Tidy up puts the boxes back in two columns; pressing it again undoes that.
let messy = null;
const tidy = tool('patch-tidy', () => { const was = host.layout(); host.setLayout(messy || {}); messy = messy ? null : was; place(); });
box.append(div('patch-tools', all, tidy), bay, caption);

let list = [];
let nodes = []; // {el, side, socks: [{key, def, el, dot, value}], within: a layer's box, for its colors}
const tops = () => nodes.filter((n) => !n.within);
let cables = new Map(); // a wire's line → its drawing
let drag = null; // a cable's loose end
let moving = null; // a box
let stale = false; // the wires changed while a cable was being dragged
const open = new Set(); // nodes showing every socket
const inputs = (w) => [w, ...(w.plus || [])];

// ---- what there is to connect ----

const input = (def, label) => ({ key: host.source(def), def, label, moment: host.isMoment(def.in) });
const output = (def, label) => ({ key: host.outText(def), def, label, moment: host.steps(def.out) });

function sides() {
  const { colors, seen, photo, line } = host.scene();
  const wired = new Set(list.flatMap((w) => [...inputs(w).flatMap((i) => [i.a, i.b]), w.target]));
  const shown = colors.filter((c) => wired.has(c.name) || (c.enabled && (!photo || !seen.length || seen.includes(c.name))));
  const reads = ['height', 'across', 'size', ...(photo ? [] : ['speed']), 'roundness', ...(line ? ['thickness'] : []), 'appears', 'leaves'];
  const label = (i) => (line && { appears: 'Line reaches it', leaves: 'Line leaves it' }[i]) || host.label(i);
  // In Master each layer is a box, with its colors inside.
  const layer = new Map(host.scene().song ? shown.filter((c) => c.port.endsWith('/')).map((c) => [c.port, c]) : []);
  const box = (c, socks) => {
    const its = layer.get(`${c.port.split('/')[0]}/`);
    if (!its) return { id: c.name, name: host.pretty(c.name), rgb: c.rgb, socks };
    if (its === c) return { id: c.name, name: host.pretty(c.name), socks };
    return { id: c.name, name: host.pretty(c.name), short: host.pretty(c.name.slice(its.name.length + 1)), rgb: c.rgb, socks, within: its.name };
  };
  const reading = (a) => reads.map((i) => input({ in: i, a }, label(i)));
  const first = shown.filter((c) => c.enabled).map((c) => c.name);
  const [a, b] = [...new Set([...seen.filter((c) => first.includes(c)), ...first])];
  const from = [
    ...(line || wired.has('playhead') ? [{ id: 'line', name: 'The line', socks: [input({ in: 'across', a: 'playhead' }, 'Position'), input({ in: 'speed', a: 'playhead' }, 'Scratching')] }] : []),
    { id: 'wave', name: 'Waves', first: 3, socks: host.waves.map((beats) => input({ in: 'wave', beats }, host.waveText(beats))) },
    { id: 'every', name: 'On the beat', first: 3, socks: host.every.map((beats) => input({ in: 'every', beats }, host.waveText(beats))) },
    { id: 'any', name: 'Anything', socks: reading('any') },
    ...shown.map((c) => box(c, reading(c.name))),
    ...(b && !photo ? [{ id: 'pair', name: 'Two colors', socks: ['distance', 'touch'].map((i) => input({ in: i, a, b }, `${host.label(i)}: ${host.pretty(a)}, ${host.pretty(b)}`)) }] : []),
  ];
  // Whatever a wire reads gets a socket, even if it wouldn't be offered here.
  for (const i of list.flatMap(inputs)) {
    if (from.some((n) => n.socks.some((s) => s.key === host.source(i)))) continue;
    const pair = host.isPair(i.in);
    const id = host.isTimed(i.in) ? i.in : pair ? 'pair' : i.a === 'playhead' ? 'line' : i.a;
    let n = from.find((x) => x.id === id);
    if (!n) from.push(n = { id, name: pair ? 'Two colors' : host.pretty(id), socks: [] });
    n.socks.push(input(i, host.isTimed(i.in) ? host.waveText(i.beats) : pair ? `${host.label(i.in)}: ${host.pretty(i.a)}, ${host.pretty(i.b)}` : label(i.in)));
  }
  const sound = (target) => ['brightness', 'loudness', 'pitch', 'bend'].map((out) => output({ out, target }, host.label(out)));
  const to = [
    { id: 'all', name: 'Every sound', socks: sound('all') },
    ...shown.map((c) => box(c, sound(c.name))),
    { id: 'echo', name: 'Echo', single: true, socks: [output({ out: 'echo' }, 'Echo')] },
    { id: 'tempo', name: 'Tempo', single: true, socks: [output({ out: 'tempo' }, 'Tempo')] },
    { id: 'chord', name: 'Next chord', single: true, socks: [output({ out: 'chord.next' }, 'Next chord')] },
    { id: 'beat', name: 'Beat', off: host.beatOff() && 'off', socks: ['beat.busy', 'beat.loudness', 'beat.swing', 'beat.glitch', 'beat.fill'].map((out) => output({ out }, host.label(out))) },
  ];
  if (host.scene().apart) return [from, to.filter((n) => !['tempo', 'chord', 'beat'].includes(n.id))]; // those are in Master
  // For the whole song, what only it can change comes first.
  if (host.scene().song) to.sort((a, b) => ['tempo', 'chord', 'beat', 'echo'].includes(b.id) - ['tempo', 'chord', 'beat', 'echo'].includes(a.id));
  return [from, to];
}

function nodeEl(n, side) {
  const el = div('node');
  el.dataset.node = `${side} ${host.token(n.id)}`;
  n.first = n.socks[n.first || 0].key; // what the node itself stands for
  const used = new Set(side === 'in' ? list.flatMap(inputs).map(host.source) : list.map(host.outText));
  const dotFor = (s, words) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = `jack${s.moment ? ' moment' : ''}`;
    dot.dataset.key = s.key;
    dot.setAttribute('aria-label', words);
    return dot;
  };
  const by = n.socks.find((s) => s.key === n.first);
  const name = document.createElement(n.single ? 'span' : 'button');
  name.className = 'name';
  if (n.rgb) name.append(host.square(n.rgb));
  name.append(n.short || n.name);
  const head = div('head', name);
  head.dataset.key = n.first;
  if (n.off) head.append(Object.assign(document.createElement('span'), { className: 'value', textContent: n.off }));
  const words = (s) => (side === 'in' ? `From ${n.name}: ${s.label}` : `To ${n.name}${n.single ? '' : `: ${s.label}`}`);
  const headDot = dotFor(by, words(by));
  head.append(headDot);
  el.append(head);
  if (n.single) {
    by.el = head;
    by.dot = headDot;
    by.value = Object.assign(document.createElement('span'), { className: 'value' });
    headDot.before(by.value);
    headDot.classList.toggle('used', used.has(by.key));
  } else {
    name.type = 'button';
    name.title = 'Show everything it has';
    name.prepend(Object.assign(document.createElement('span'), { className: 'chevron' }));
    name.onclick = () => {
      const id = el.dataset.node;
      if (open.has(id)) open.delete(id); else open.add(id);
      showOpen({ el });
      place();
    };
    for (const s of n.socks) {
      s.value = Object.assign(document.createElement('span'), { className: 'value' });
      s.dot = dotFor(s, words(s));
      s.dot.classList.toggle('used', used.has(s.key));
      s.el = div(`sock${used.has(s.key) ? ' used' : ''}`, Object.assign(document.createElement('span'), { textContent: s.label }), s.value, s.dot);
      s.el.dataset.key = s.key;
      el.append(s.el);
    }
  }
  if (n.within) el.classList.add('inner');
  if (n.socks.some((s) => used.has(s.key))) el.classList.add('wired');
  const node = { el, side, id: n.id, name: n.name, socks: n.socks, more: !n.single, within: n.within };
  showOpen(node);
  return node;
}
function showOpen({ el }) {
  const is = open.has(el.dataset.node);
  el.classList.toggle('open', is);
  el.querySelector('button.name')?.setAttribute('aria-expanded', is);
}

const sockOf = (side, key) => { for (const n of nodes) if (n.side === side) { const s = n.socks.find((x) => x.key === key); if (s) return { ...s, node: n }; } return null; };

// ---- cables ----

const curve = (a, b) => {
  const bend = Math.max(30, Math.abs(b.x - a.x) * 0.5);
  return `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`;
};
function middle(dot) {
  const [r, o] = [dot.getBoundingClientRect(), bay.getBoundingClientRect()];
  return { x: r.x + r.width / 2 - o.x, y: r.y + r.height / 2 - o.y };
}
// Dark colors would vanish against the board.
const lit = (rgb) => { const up = Math.max(0.2, (150 - Math.max(...rgb)) / 255); return `rgb(${rgb.map((v) => Math.round(v + (255 - v) * up)).join(' ')})`; };
const colorOf = (i) => { const c = host.scene().colors.find((x) => x.name === i.a); return c ? lit(c.rgb) : i.a === 'any' ? 'var(--text)' : '#a9b1bf'; };

function cable(w) {
  const g = svgEl('g', { class: 'cable', 'data-line': w.line, tabindex: 0, role: 'button' }, board);
  const says = host.sentence(w).map((e) => e.textContent).join(' ');
  g.setAttribute('aria-label', `${says}. Press Enter to change it, Delete to remove it`);
  const mix = !!w.plus?.length;
  const lengths = [...inputs(w).map((i) => ({ i, to: mix ? 'joint' : 'end' })), ...(mix ? [{ to: 'end', from: 'joint' }] : [])].map((l) => {
    const color = l.i ? colorOf(l.i) : 'var(--text)';
    const paths = ['hit', 'base', 'glow', 'pulse'].map((c) => svgEl('path', { class: c, pathLength: 1 }, g));
    for (const p of paths) p.style.stroke = color;
    return { ...l, paths, glow: paths[2] };
  });
  const joint = mix && svgEl('g', { class: 'joint' }, g);
  if (joint) { svgEl('circle', { r: 8 }, joint); svgEl('path', { d: 'M-4,0 H4 M0,-4 V4' }, joint); }
  g.onmouseenter = () => { if (!drag) say(...host.sentence(w), ...(cables.get(w.line)?.on ? [] : [` · ${host.waiting(w)}`])); };
  g.onmouseleave = () => { if (!drag) say(); };
  g.onclick = () => host.edit(w.line);
  g.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') host.edit(w.line);
    else if (e.key === 'Delete' || e.key === 'Backspace') host.remove(w);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  g.onpointerdown = (e) => {
    if (e.button || drag || moving) return;
    e.preventDefault();
    grab(w, lengths.findIndex((l) => l.paths.includes(e.target)), e);
  };
  return { w, g, joint, lengths, on: null, at: 0 };
}

// place draws every cable between where its sockets are now.
function place() {
  if (!bay.offsetWidth || !nodes.length) return;
  arrange();
  put(all, tops().every((n) => !n.more || open.has(n.el.dataset.node)) ? 'Close all' : 'Open all');
  tidy.hidden = narrow() || !messy && !Object.keys(host.layout()).length;
  put(tidy, messy ? 'Put them back' : 'Tidy up');
  cablesOnly();
}
function cablesOnly() {
  for (const c of cables.values()) {
    const end = sockOf('out', host.outText(c.w));
    const starts = inputs(c.w).map((i) => sockOf('in', host.source(i)));
    if (!end || starts.some((s) => !s)) continue;
    const to = middle(end.dot);
    const from = starts.map((s) => middle(s.dot));
    const mid = c.joint && { x: from[0].x + (to.x - from[0].x) * 0.6, y: (from.reduce((n, p) => n + p.y, 0) / from.length + to.y) / 2 };
    Object.assign(c, { from, mid, to });
    c.lengths.forEach((l, k) => { for (const p of l.paths) p.setAttribute('d', curve(l.from ? mid : from[k], l.to === 'joint' ? mid : to)); });
    if (mid) c.joint.setAttribute('transform', `translate(${mid.x} ${mid.y})`);
  }
}
new ResizeObserver(() => place()).observe(bay);

// ---- where the boxes are ----

const GAP = 5;
const spare = () => bay.clientWidth - nodes[0].el.offsetWidth; // how far across a box can go
const spotOf = (n) => { const [r, o] = [n.el.getBoundingClientRect(), bay.getBoundingClientRect()]; return { x: r.x - o.x, y: r.y - o.y }; };

// Across a phone there's only room for the two columns.
const narrow = () => bay.clientWidth < 400;

// arrange puts the boxes where the player left them: across as a share of the
// room there is, so it still fits in another window. Boxes that would overlap,
// because one has been opened or is new, move down.
function arrange() {
  bay.classList.toggle('narrow', narrow());
  const layout = narrow() ? {} : host.layout();
  const free = Object.keys(layout).length > 0;
  bay.classList.toggle('free', free);
  if (!free) {
    for (const n of tops()) n.el.style.left = n.el.style.top = '';
    bay.style.height = '';
    return;
  }
  const room = spare();
  const wide = nodes[0].el.offsetWidth;
  const top = left.firstChild.offsetHeight + 6;
  const spots = tops().filter((n) => n !== moving?.node || !moving.moved).map((n) => {
    const at = layout[n.el.dataset.node];
    return { n, x: at ? at[0] / 100 * room : n.side === 'in' ? 0 : room, y: at ? Math.max(top, at[1]) : Infinity, h: n.el.offsetHeight };
  }).sort((a, b) => a.y - b.y);
  const down = [];
  for (const s of spots) {
    const near = down.filter((d) => Math.abs(d.x - s.x) < wide);
    if (s.y === Infinity) s.y = Math.max(top, ...near.map((d) => d.y + d.h + GAP)); // a box nobody has placed goes last
    for (const d of near.sort((a, b) => a.y - b.y)) if (s.y < d.y + d.h + GAP && d.y < s.y + s.h + GAP) s.y = d.y + d.h + GAP;
    down.push(s);
    s.n.el.style.left = `${s.x}px`;
    s.n.el.style.top = `${s.y}px`;
  }
  const lowest = Math.max(0, ...down.map((d) => d.y + d.h), moving?.moved ? moving.y + moving.node.el.offsetHeight : 0);
  bay.style.height = `${lowest + 14}px`;
}

function startMoving() {
  moving.moved = true;
  messy = null;
  const room = spare();
  const layout = host.layout();
  // The first one moved leaves the columns, so everything else stays put.
  moving.layout = Object.keys(layout).length ? { ...layout } : Object.fromEntries(tops().map((n) => { const { x, y } = spotOf(n); return [n.el.dataset.node, [Math.round(x / room * 100), Math.round(y)]]; }));
  host.setLayout(moving.layout);
  moving.node.el.classList.add('moving');
  bay.classList.add('dragging');
}
function moveTo(e) {
  const o = bay.getBoundingClientRect();
  const room = spare();
  const free = (v) => Math.max(0, Math.min(room, v));
  moving.x = free(e.clientX - o.x - moving.dx);
  // It catches when it lines up with another box.
  const line = tops().filter((n) => n !== moving.node).map((n) => spotOf(n).x).find((x) => Math.abs(x - moving.x) < 7);
  if (line !== undefined) moving.x = free(line);
  moving.y = Math.max(left.firstChild.offsetHeight + 6, e.clientY - o.y - moving.dy);
  place();
  moving.node.el.style.left = `${moving.x}px`;
  moving.node.el.style.top = `${moving.y}px`;
  cablesOnly();
}
function putBox(keep) {
  const { node, moved, x, y, layout } = moving;
  moving = null;
  if (!moved) return;
  node.el.classList.remove('moving');
  bay.classList.remove('dragging');
  if (keep) host.setLayout({ ...layout, [node.el.dataset.node]: [Math.round(x / spare() * 100), Math.round(y)] });
  swallow(100);
  if (stale) draw(list); else place();
}
bay.addEventListener('pointerdown', (e) => {
  const head = e.target.closest('.head, .node .sock');
  if (!head || narrow() || e.target.closest('.jack') || e.button || drag || moving) return;
  const node = tops().find((n) => n.el.contains(head));
  if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
  const r = node.el.getBoundingClientRect();
  moving = { node, dx: e.clientX - r.x, dy: e.clientY - r.y, x0: e.clientX, y0: e.clientY, moved: false };
});

function pulse(c) {
  for (const l of c.lengths) {
    const p = l.paths[3];
    p.classList.remove('go');
    void p.getBoundingClientRect(); // start again if it's still going
    p.classList.toggle('late', l.from === 'joint');
    p.classList.add('go');
  }
}

const TOUCH = matchMedia('(pointer: coarse)').matches;
const HINT = TOUCH ? 'Tap a dot on each side to connect them, or drag between them. Tap a name to see everything it has. Tap a wire for its settings.' : 'Drag from dot to dot to connect, as many as you like from each. Drag a wire to move its nearest end or pull it off, or click it for its settings. Drag a box to move it.';
const say = (...parts) => caption.replaceChildren(...(parts.length ? parts.flatMap((p) => [p, ' ']) : [HINT]));

// hold says something on a phone where it can be seen, at the bottom of the screen.
let made = null; // the wire just made, for a few seconds
function hold(...parts) { say(...parts); caption.classList.add('hold'); }
function rest() {
  caption.classList.toggle('hold', !!made);
  if (!made) { say(); return; }
  const link = (text, onclick) => Object.assign(tool('', onclick), { textContent: text });
  say(made, link('Settings', () => { forget(); document.querySelector('#wires .wire-edit')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }), link('Undo', () => { forget(); document.getElementById('wires-undo').click(); }));
}
function forget() { clearTimeout(forget.timer); made = null; rest(); }
function boast(text) { made = text; clearTimeout(forget.timer); forget.timer = setTimeout(() => { if (!drag) forget(); else made = null; }, 7000); }

// ---- dragging ----

const loose = svgEl('path', { class: 'loose' });
const NAMES = { in: 'out', out: 'in' };
const nameOf = (s) => `${s.node.name}${s.label === s.node.name ? '' : `: ${s.label}`}`;

// begin starts a cable. side and key are the end that stays where it is. For a
// wire there is already, w, input k's other end comes loose.
function begin(side, key, x, y, w = null, k = 0) {
  const sock = sockOf(side, key);
  drag = { side, sock, w, k, x, y, x0: x, y0: y, moved: false, armed: false, over: null };
  loose.style.stroke = w ? colorOf(inputs(w)[k]) : side === 'in' ? colorOf(sock.def) : 'var(--text)';
  return drag;
}
// unplug takes hold of one end of a wire.
const unplug = (w, end, k, e) => (end === 'out'
  ? begin('in', host.source(inputs(w)[k]), e.clientX, e.clientY, w, k)
  : begin('out', host.outText(w), e.clientX, e.clientY, w, k));
// grab takes hold of the end nearest to where a cable was pressed.
function grab(w, k, e) {
  const c = cables.get(w.line);
  const o = bay.getBoundingClientRect();
  const far = (p) => Math.hypot(p.x + o.x - e.clientX, p.y + o.y - e.clientY);
  if (c.lengths[k]?.from === 'joint') unplug(w, 'out', 0, e);
  else if (c.mid || far(c.from[0]) < far(c.to)) unplug(w, 'in', Math.max(0, k), e);
  else unplug(w, 'out', 0, e);
}
function lift() { // it has really started
  drag.moved = true;
  bay.classList.add('dragging', `to-${NAMES[drag.side]}`);
  if (drag.armed && TOUCH) hold(`${nameOf(drag.sock)} picked up. Tap a dot under ${drag.side === 'in' ? 'What you hear' : 'In the picture'}, or tap here to cancel.`);
  board.append(loose);
  const c = drag.w && cables.get(drag.w.line);
  if (c) for (const l of c.mid ? [drag.side === 'in' ? c.lengths.at(-1) : c.lengths[drag.k]] : c.lengths) l.paths.forEach((p) => p.classList.add('lifted'));
  follow();
}
// under finds what a cable let go here would join.
function under(x, y) {
  const at = document.elementFromPoint(x, y);
  if (!at || !bay.contains(at)) return null;
  const want = NAMES[drag.side];
  const el = at.closest('[data-node]');
  if (el) {
    const n = nodes.find((m) => m.el === el);
    if (n.side !== want) return null;
    const row = at.closest('.head, .sock') || el.firstChild;
    return { sock: sockOf(want, row.dataset.key), row, node: n };
  }
  const c = drag.side === 'in' && !drag.w && cables.get(Number(at.closest('.cable')?.dataset.line));
  if (!c || inputs(c.w).length > 3 || inputs(c.w).some((i) => host.source(i) === drag.sock.key)) return null;
  return { cable: c };
}
function follow() {
  const o = bay.getBoundingClientRect();
  const here = { x: drag.x - o.x, y: drag.y - o.y };
  const was = drag.over;
  const over = drag.over = under(drag.x, drag.y);
  if (was?.row !== over?.row || was?.cable !== over?.cable) {
    bay.querySelectorAll('.over').forEach((e) => e.classList.remove('over'));
    (over?.row || over?.cable?.g)?.classList.add('over');
    // Resting on a name opens it, so any of its sockets can be reached.
    clearTimeout(drag.spring);
    const el = over?.node?.el;
    if (el && over.row === el.firstChild && !el.classList.contains('open')) {
      const mine = drag;
      drag.spring = setTimeout(() => { if (drag === mine) { el.classList.add('open'); place(); follow(); } }, 450);
    }
    const [from, to] = drag.side === 'in' ? [drag.sock, over?.sock] : [over?.sock, drag.sock];
    if (over?.cable) say(`Mix ${nameOf(drag.sock)} into this wire`);
    else if (drag.w) say(over ? `Move it to ${nameOf(over.sock)}` : drag.side === 'out' && drag.w.plus?.length ? 'Let go here to take it out of the mix' : 'Let go here to remove this wire');
    else say(`${from ? nameOf(from) : '…'} → ${to ? nameOf(to) : '…'}`);
  }
  const end = over?.sock ? middle(shownDot(over)) : here;
  const c = drag.w && cables.get(drag.w.line);
  if (c) loose.setAttribute('d', drag.side === 'in' ? curve(c.mid || c.from[0], end) : curve(end, c.mid || c.to));
  else {
    const start = middle(shownDot({ sock: drag.sock, node: drag.sock.node }));
    loose.setAttribute('d', drag.side === 'in' ? curve(start, end) : curve(end, start));
  }
}
// A socket that isn't showing is reached by its node's own dot.
const shownDot = ({ sock, node }) => [sock.dot, node.el.querySelector('.head .jack')].find((d) => d.offsetWidth) || node.el.parentElement?.closest('.node')?.querySelector('.head .jack') || sock.dot;

function finish() {
  const { side, w, k, over, head } = drag;
  let { sock } = drag;
  stop();
  swallow(100);
  if (over?.cable) host.mix(over.cable.w, sock.def);
  else if (w && side === 'out') {
    if (!over) host.from(w, k, null);
    else if (over.sock.key !== host.source(inputs(w)[k])) host.from(w, k, over.sock.def);
  } else if (w && !over) host.remove(w);
  else if (w && over.sock.key !== host.outText(w)) host.move(w, over.sock.def);
  else if (!w && over) {
    // A box's own dot stands for the first thing it has. If that's wired to the
    // other end already, it's for the next that isn't.
    const free = (node, now) => {
      const other = side === 'in' ? sock.key : over.sock.key;
      const taken = (s) => list.some((x) => !x.plus?.length && host.source(x) === other && host.outText(x) === s.key);
      return (taken(now) && node.more && node.socks.map((s) => ({ ...s, node })).find((s) => !taken(s))) || now;
    };
    if (side === 'in' && over.row?.matches('.head')) over.sock = free(over.node, over.sock);
    else if (side === 'out' && head) sock = free(sock.node, sock);
    if (TOUCH) boast(`${nameOf(side === 'in' ? sock : over.sock)} → ${nameOf(side === 'in' ? over.sock : sock)} connected.`);
    host.connect(...(side === 'in' ? [sock.def, over.sock.def] : [over.sock.def, sock.def]));
    rest();
  }
}
function stop() {
  clearTimeout(drag?.spring);
  drag = null;
  loose.remove();
  bay.classList.remove('dragging', 'to-in', 'to-out');
  bay.querySelectorAll('.over, .lifted').forEach((e) => e.classList.remove('over', 'lifted'));
  nodes.forEach(showOpen); // close what the drag opened
  rest();
  if (stale) draw(list); else place();
}

bay.addEventListener('pointerdown', (e) => {
  const dot = e.target.closest('.jack');
  if (!dot || e.button || drag || moving) return;
  e.preventDefault(); // no selecting text
  if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
  const side = dot.closest('.patch-side').classList.contains('in') ? 'in' : 'out';
  // A dot always starts a new wire, however many it has. To move or remove one
  // that's there, drag the wire itself.
  begin(side, dot.dataset.key, e.clientX, e.clientY).head = !!dot.closest('.head');
});
// A finger wobbles more than a mouse.
const strayed = (e, x, y) => Math.hypot(e.clientX - x, e.clientY - y) > (e.pointerType === 'touch' ? 10 : 4);
// roll scrolls the page while a cable is held near the top or bottom of it by a
// finger, which can't scroll and drag at once.
function roll() {
  if (!drag?.finger || !drag.moved) return;
  const top = Math.max(0, document.getElementById('screen')?.getBoundingClientRect().bottom || 0); // the picture stays on top
  const by = drag.y > innerHeight - 50 ? 7 : drag.y < top + 30 ? -7 : 0;
  const was = scrollY;
  if (by) { scrollBy(0, by); if (scrollY !== was) follow(); }
  requestAnimationFrame(roll);
}
let tap = null; // where a finger went down while a cable waits for its other end
window.addEventListener('pointermove', (e) => {
  if (moving) {
    if (!moving.moved && strayed(e, moving.x0, moving.y0)) startMoving();
    if (moving.moved) moveTo(e);
    return;
  }
  if (!drag || tap) return;
  if (!bay.checkVisibility()) { stop(); return; } // the board went away from under it
  [drag.x, drag.y] = [e.clientX, e.clientY];
  if (!drag.moved && strayed(e, drag.x0, drag.y0)) {
    lift();
    if (e.pointerType === 'touch') { drag.finger = true; roll(); }
  }
  else if (drag.moved) follow();
});
window.addEventListener('pointerup', (e) => {
  if (moving) { putBox(true); return; }
  if (tap) {
    const { x, y } = tap;
    tap = null;
    if (drag?.armed && !strayed(e, x, y)) putDown(e);
    return;
  }
  if (!drag || drag.armed) return;
  if (drag.moved) { finish(); return; }
  // Just a click. On a wire that's for its settings; on a dot it picks up a new
  // wire, and the next click puts it down.
  if (drag.w) { drag = null; return; }
  drag.armed = true;
  lift();
});
// A finger that's moving a cable or a box isn't scrolling the page.
bay.addEventListener('touchmove', (e) => { if ((drag && !drag.armed) || moving?.moved) e.preventDefault(); }, { passive: false });
window.addEventListener('pointercancel', () => {
  if (tap) { tap = null; return; } // it was a scroll, so the cable keeps waiting
  if (moving) putBox(false); if (drag) stop();
});
function putDown(e) {
  [drag.x, drag.y] = [e.clientX, e.clientY];
  follow();
  finish();
  swallow(500);
}
window.addEventListener('pointerdown', (e) => {
  if (!drag?.armed) return;
  if (!bay.checkVisibility()) { stop(); return; }
  e.stopPropagation();
  if (e.pointerType === 'touch') { tap = { x: e.clientX, y: e.clientY }; return; } // it may be a scroll, to reach the other end
  e.preventDefault();
  putDown(e);
}, true);
let until = 0; // the click that ends a drag isn't for what's under it
function swallow(ms) { until = performance.now() + ms; }
window.addEventListener('click', (e) => { if (e.detail && performance.now() < until) { until = 0; e.preventDefault(); e.stopPropagation(); } }, true);
// From the keyboard: Enter on one dot, then on another.
bay.addEventListener('click', (e) => {
  const dot = e.detail === 0 && e.target.closest('.jack');
  if (!dot) return;
  const side = dot.closest('.patch-side').classList.contains('in') ? 'in' : 'out';
  if (drag?.armed && side !== drag.side) {
    const sock = sockOf(side, dot.dataset.key);
    if (sock) drag.over = { sock };
    finish();
    return;
  }
  if (drag) stop(); // which may redraw everything, without this dot
  const r = sockOf(side, dot.dataset.key)?.dot.getBoundingClientRect();
  if (!r) return;
  begin(side, dot.dataset.key, r.x + r.width / 2, r.y + r.height / 2).armed = true;
  lift();
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) { e.stopPropagation(); stop(); } }, true);

// ---- drawing ----

function draw(next) {
  list = next;
  if (drag || moving?.moved) { stale = true; return; }
  moving = null;
  stale = false;
  const at = document.activeElement;
  const spot = bay.contains(at) && (at.closest('.cable') ? `.cable[data-line="${at.dataset.line}"]` : at.closest('[data-node]') && `[data-node="${CSS.escape(at.closest('[data-node]').dataset.node)}"] ${at.className.includes('jack') ? `.jack[data-key="${CSS.escape(at.dataset.key)}"]` : '.name'}`);
  const [from, to] = sides();
  nodes = [...from.map((n) => nodeEl(n, 'in')), ...to.map((n) => nodeEl(n, 'out'))];
  const title = (text) => Object.assign(document.createElement('h3'), { textContent: text });
  for (const n of nodes) if (n.within) nodes.find((x) => x.side === n.side && x.id === n.within).el.append(n.el);
  left.replaceChildren(title('In the picture'), ...tops().filter((n) => n.side === 'in').map((n) => n.el));
  right.replaceChildren(title('What you hear'), ...tops().filter((n) => n.side === 'out').map((n) => n.el));
  board.replaceChildren();
  const was = cables;
  cables = new Map(list.map((w) => [w.line, cable(w)]));
  for (const [line, c] of cables) {
    c.g.classList.toggle('chosen', line === host.editing());
    const old = was.get(line);
    if (old && host.source(old.w) === host.source(c.w)) c.at = old.at; // so it doesn't pulse for being redrawn
  }
  place();
  rest();
  levels(last);
  if (spot) bay.querySelector(spot)?.focus({ preventScroll: true });
}

let last = [];
const share = (v) => `${Math.round(v * 100)}%`;
const put = (e, text) => { if (e && e.textContent !== text) e.textContent = text; };
// levels lights the cables by how far along each wire is. The browser version
// calls it with every picture.
function levels(readings) {
  last = readings;
  if (!bay.offsetWidth || !cables.size) return;
  const by = new Map(readings.map((r) => [r.line, r]));
  const heard = new Map(); // output → levels, which average
  for (const [line, c] of cables) {
    const r = by.get(line);
    const at = r ? Math.max(0, Math.min(1, r.at)) : 0;
    const hit = host.isHit(c.w);
    const on = !!r || hit;
    if (c.on !== on) c.g.classList.toggle('waiting', !(c.on = on));
    if (hit ? at > c.at + 0.3 : host.steps(c.w.out) && at > 0.55 && c.at <= 0.55) pulse(c);
    c.at = at;
    const glow = (hit ? 0 : at).toFixed(2);
    if (c.glow !== glow) for (const l of c.lengths) l.glow.style.opacity = c.glow = glow;
    if (!r && !hit && !c.w.plus?.length) heard.set(`in ${host.source(c.w)}`, [0]); // nothing there to read
    if (!r) continue;
    if (!hit && !c.w.plus?.length) heard.set(`in ${host.source(c.w)}`, [at]);
    if (!host.steps(c.w.out)) { const k = `out ${host.outText(c.w)}`; heard.set(k, [...(heard.get(k) || []), r.level]); }
  }
  for (const n of nodes) {
    for (const s of n.socks) {
      const v = heard.get(`${n.side} ${s.key}`);
      const mean = v && v.reduce((a, b) => a + b, 0) / v.length;
      put(s.value, !v ? '' : Math.abs(mean) > 1 ? `${Math.round(mean)} BPM` : share(mean));
    }
  }
}

return { draw, levels };
};
