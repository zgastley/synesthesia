// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Runs the Go program off the page's main thread, so drawing never delays
// notes and detection never freezes the page.
'use strict';
importScripts('wasm_exec.js');

// Notes played by a picture wait until its objects have been sent, so the page
// knows the shape of each one's object.
let held = null;
self.onMidi = (port, status, a, b, object, layer) => {
  const m = { type: 'midi', port, status, a, b, object, layer };
  if (held) held.push(m); else postMessage(m);
};
function objects(play, more) {
  held = [];
  try {
    const found = play();
    if (found) postMessage({ type: 'objects', layer: front, ...more, ...JSON.parse(found) });
  } finally {
    const notes = held;
    held = null;
    for (const m of notes) postMessage(m);
  }
}

// Layers behind the one on show play by themselves, on the same clock.
let front = 1;
const behind = new Set();
let spent = { ms: 0, steps: 0, most: 0, since: 0 };
let stepping = 0;
function timed(fn) {
  const from = performance.now();
  fn();
  const took = performance.now() - from;
  spent.ms += took;
  spent.steps++;
  spent.most = Math.max(spent.most, took);
}
function stepAll() {
  for (const id of behind) {
    timed(() => objects(() => chroma.step(id), { layer: id, behind: true }));
  }
  const now = performance.now();
  if (now - spent.since > 1000) {
    postMessage({ type: 'load', share: spent.ms / (now - spent.since), most: spent.most, steps: spent.steps });
    spent = { ms: 0, steps: 0, most: 0, since: now };
  }
}
function step() {
  clearInterval(stepping);
  stepping = behind.size ? setInterval(stepAll, 20) : 0;
}

const crash = (error) => postMessage({ type: 'crash', error });
const get = (url) => fetch(url, { cache: 'no-cache' }).then((r) => {
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
});

const commands = {
  frame: (m) => objects(() => chroma.frame(new Uint8Array(m.pixels), m.w, m.h, m.from, m.to, m.speed, m.paused), { camera: true }),
  behind: (m) => {
    if (m.layer !== front) timed(() => objects(() => chroma.behind(m.layer, new Uint8Array(m.pixels), m.w, m.h), { layer: m.layer, behind: true }));
    postMessage({ type: 'seen', layer: m.layer });
  },
  photo: (m) => chroma.photo(new Uint8Array(m.pixels), m.w, m.h, m.drawing),
  scan: (m) => objects(() => chroma.scan(m.from, m.to, m.speed, m.paused)),
  peek: (m) => postMessage({ type: 'peek', layer: front, at: m.at, isNew: m.isNew, ...JSON.parse(chroma.peek(m.at)) }),
  learn: (m) => postMessage({ type: 'reply', id: m.id, ...JSON.parse(chroma.learn(new Uint8Array(m.pixels), m.w, m.h, m.x, m.y)) }),
  api: (m) => postMessage({ type: 'reply', id: m.id, ...JSON.parse(chroma.api(m.method, m.url, m.body || '')) }),
  // 0 is the song itself, which leads the rest.
  add: (m) => { chroma.add(m.id); behind.add(0).add(m.id); step(); },
  song: (m) => postMessage({ type: 'reply', id: m.id, ...JSON.parse(chroma.song(m.method, m.url, m.body || '')) }),
  front: (m) => { chroma.front(m.id, m.beats); behind.add(front); behind.delete(m.id); front = m.id; step(); },
  again: () => chroma.again(),
  rest: (m) => chroma.rest(m.on, m.beat),
  play: (m) => chroma.play(m.on, m.beat, m.beats),
  picture: (m) => chroma.picture(m.layer, new Uint8Array(m.pixels), m.w, m.h, m.drawing),
  rebuild: (m) => {
    const got = JSON.parse(chroma.rebuild(m.body));
    if (!got.error) {
      const { front: next, layers } = JSON.parse(m.body);
      behind.clear();
      front = next;
      if (layers.length > 1) for (const l of [{ id: 0 }, ...layers]) if (l.id !== front) behind.add(l.id);
      step();
    }
    postMessage({ type: 'reply', id: m.id, ...got });
  },
  drop: (m) => { chroma.drop(m.id); behind.delete(m.id); if (behind.size === 1) behind.clear(); step(); },
  cameraNote: (m) => chroma.cameraNote(m.text),
};

// The first message is always start; everything else waits for it.
let ready;
async function start({ saved }) {
  const go = new Go();
  const [bytes, colors] = await Promise.all([
    get('chromesthesia.wasm').then((r) => r.arrayBuffer()),
    get('color-config.json').then((r) => r.text()),
  ]);
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
  go.run(instance).then(() => crash('The instrument stopped.'));
  const problem = chroma.start(saved, colors);
  if (problem) throw new Error(problem);
}

self.onmessage = async ({ data }) => {
  if (data.type === 'start') {
    ready = start(data);
    ready.catch((err) => crash(String(err.message || err)));
    return;
  }
  if (data.type === 'later') { setTimeout(() => postMessage(data), data.ms); return; }
  try { await ready; } catch { return; }
  commands[data.type](data);
};
