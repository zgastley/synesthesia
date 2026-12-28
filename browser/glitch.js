// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Glitches on the beat. The drums pass through while this keeps their last few
// seconds; a glitch plays some of that back wrong for a moment, in time, and
// then the beat carries on where it would have been.
const EDGE = 96; // samples to fade over, so cuts don't click

class Glitch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.round(sampleRate * 6);
    this.tape = [new Float32Array(this.size), new Float32Array(this.size)];
    this.now = 0; // samples so far
    this.fx = null;
    this.wet = 0;
    this.held = [0, 0];
    // { kind, at, step, steps }: a kind below, when it starts, how long a
    // sixteenth is in seconds, and how many it lasts.
    this.port.onmessage = ({ data }) => {
      if (data === 'end') { this.ended = true; return; }
      const step = Math.max(64, Math.round(data.step * sampleRate));
      const late = Math.max(0, Math.min(sampleRate / 10, Math.round((currentTime - data.at) * sampleRate)));
      this.fx = { kind: data.kind, start: this.now - late, step, len: Math.min(step * data.steps, sampleRate * 3) };
      this.wet = 0;
    };
  }

  // was is what played at a time, which can fall between two samples.
  was(c, t) {
    if (t < 0 || t > this.now || t < this.now - this.size + 2) return 0;
    const i = Math.floor(t);
    const a = this.tape[c][i % this.size];
    return i + 1 > this.now ? a : a + (this.tape[c][(i + 1) % this.size] - a) * (t - i);
  }

  // wrong is the glitch's sound, e samples in.
  wrong(c, e, live) {
    const { kind, start, step, len } = this.fx;
    const slice = (size, rate = 1) => { // the start, over and over
      const p = (e % size) * rate;
      return this.was(c, start + p) * Math.min(1, (e % size) / EDGE, (size - (e % size)) / EDGE);
    };
    switch (kind) {
      case 'stutter': return e < step ? live : slice(step);
      case 'roll': { // shorter and higher each time
        if (e < step) return live;
        const third = Math.min(2, Math.floor((e - step) / Math.max(1, len - step) * 3));
        return slice(step / 2 ** (third + 1), 1 + third * 0.12);
      }
      case 'reverse': return this.was(c, start - e) * Math.min(1, e / EDGE);
      case 'stop': return this.was(c, start + e * (1 - e / len / 2)) * Math.min(1, (len - e) / (len / 6));
      case 'chop': { const p = e % step; return live * Math.max(0, Math.min(1, (step / 2 - p) / EDGE)); }
      case 'crush':
        if (e % 14 === 0) this.held[c] = Math.round(live * 14) / 14;
        return this.held[c];
      default: return live;
    }
  }

  process([input], [output]) {
    for (let i = 0; i < output[0].length; i++, this.now++) {
      for (let c = 0; c < 2; c++) this.tape[c][this.now % this.size] = input[c]?.[i] ?? input[0]?.[i] ?? 0;
      const e = this.fx ? this.now - this.fx.start : 0;
      if (this.fx) this.wet = e >= this.fx.len - EDGE ? this.wet - 1 / EDGE : Math.min(1, this.wet + 1 / EDGE);
      if (this.fx && e >= this.fx.len) this.fx = null;
      for (let c = 0; c < output.length; c++) {
        const live = this.tape[c & 1][this.now % this.size];
        output[c][i] = this.fx ? live + (this.wrong(c & 1, e, live) - live) * Math.max(0, this.wet) : live;
      }
    }
    return !this.ended; // as in scratch.js
  }
}
registerProcessor('glitch', Glitch);
