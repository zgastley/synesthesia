// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Runs the Go program off the page's main thread, so drawing never delays
// notes and detection never freezes the page.
'use strict';
importScripts('wasm_exec.js');

// Notes played by a picture wait until its objects have been sent, so the page
// knows the shape of each one's object.
let held = null;
self.onMidi = (port, status, a, b, object) => {
  const m = { type: 'midi', port, status, a, b, object };
  if (held) held.push(m); else postMessage(m);
};
function objects(play, more) {
  held = [];
  try {
    postMessage({ type: 'objects', ...more, ...JSON.parse(play()) });
  } finally {
    const notes = held;
    held = null;
    for (const m of notes) postMessage(m);
  }
}

const crash = (error) => postMessage({ type: 'crash', error });
const get = (url) => fetch(url, { cache: 'no-cache' }).then((r) => {
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
});

const commands = {
  frame: (m) => objects(() => chroma.frame(new Uint8Array(m.pixels), m.w, m.h, m.from, m.to, m.speed, m.paused), { camera: true }),
  photo: (m) => chroma.photo(new Uint8Array(m.pixels), m.w, m.h, m.drawing),
  scan: (m) => objects(() => chroma.scan(m.from, m.to, m.speed, m.paused)),
  peek: (m) => postMessage({ type: 'peek', at: m.at, isNew: m.isNew, ...JSON.parse(chroma.peek(m.at)) }),
  api: (m) => postMessage({ type: 'reply', id: m.id, ...JSON.parse(chroma.api(m.method, m.url, m.body || '')) }),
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
