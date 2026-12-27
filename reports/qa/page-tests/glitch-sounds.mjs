// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Runs browser/glitch.js by itself: each glitch is what it says, ends in time,
// and leaves the beat untouched outside it. node glitch-sounds.mjs <path to glitch.js>
import { readFileSync } from 'fs';
let G;
globalThis.sampleRate = 48000; globalThis.currentTime = 0;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = {}; } };
globalThis.registerProcessor = (_, c) => { G = c; };
(0, eval)(readFileSync(process.argv[2], 'utf8'));
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const step = 6000, at = 48000, steps = 4;
// A drum every eighth, each at its own pitch.
const dry = Float32Array.from({ length: 48000 * 3 }, (_, i) => Math.sin(i * 2 * Math.PI * (100 + 40 * (Math.floor(i / 12000) % 5)) / 48000) * Math.exp(-(i % 12000) / 2500) * 0.6);
const run = (kind) => {
  const g = new G(), out = new Float32Array(dry.length);
  for (let i = 0; i + 128 <= dry.length; i += 128) {
    currentTime = i / 48000;
    if (kind && i === Math.floor(at / 128) * 128) g.port.onmessage({ data: { kind, at: currentTime, step: step / 48000, steps } });
    const o = [new Float32Array(128), new Float32Array(128)];
    g.process([[dry.subarray(i, i + 128), dry.subarray(i, i + 128)]], [o]);
    out.set(o[0], i);
  }
  return out;
};
const rms = (a, from, to) => Math.sqrt(a.subarray(from, to).reduce((s, v) => s + v * v, 0) / (to - from));
const same = (a, b, from, to) => { for (let i = from; i < to; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return false; return true; };
const last = Math.floor((dry.length) / 128) * 128;
ok('nothing changes without one', same(run(), dry, 0, last));
for (const kind of ['stutter', 'roll', 'reverse', 'stop', 'crush', 'chop']) {
  const o = run(kind), end = at + step * steps;
  ok(`${kind}: clean before and after`, same(o, dry, 0, at - 128) && same(o, dry, end + 1, last));
  let diff = 0, jump = 0; for (let i = at; i < end; i++) { diff += (o[i] - dry[i]) ** 2; if (kind !== 'crush') jump = Math.max(jump, Math.abs(o[i] - o[i - 1])); }
  ok(`${kind}: changes the sound`, Math.sqrt(diff / (end - at)) > 0.02, String(Math.sqrt(diff / (end - at))));
  ok(`${kind}: no clicks, not too loud`, jump < 0.09 && o.every((v) => Number.isFinite(v) && Math.abs(v) < 0.75), String(jump));
}
const st = run('stutter'); const s0 = Math.floor(at / 128) * 128;
ok('stutter repeats itself', same(st, st.map((_, i) => st[i + step] ?? 0), s0 + step + 200, s0 + 2 * step - 200));
const ch = run('chop'); ok('chop has gaps', rms(ch, s0 + step / 2 + 200, s0 + step - 200) < 1e-4);
console.log('bad ' + bad);
