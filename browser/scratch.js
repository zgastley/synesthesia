// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The record under the player's hand. Sound passes through it while it keeps
// the last few seconds; when the playhead is grabbed, those play back at the
// hand's speed, forwards or backwards, over the live sound.
class Scratch extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rate', defaultValue: 0, minValue: -5, maxValue: 5, automationRate: 'k-rate' }, // 1 = normal speed
      { name: 'mix', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, // how much record, not live
    ];
  }

  constructor() {
    super();
    this.size = Math.round(sampleRate * 3);
    this.tape = [new Float32Array(this.size), new Float32Array(this.size)];
    this.end = 0; // next place to record
    this.filled = 0;
    this.held = false;
    this.back = 0; // how far behind the newest sound the needle is, in samples
    this.rate = this.mix = this.hiss = 0;
    this.port.onmessage = ({ data }) => {
      if (data === 'end') this.ended = true;
      if (data === 'grab' && !this.held) this.back = 0;
      this.held = data === 'grab';
    };
  }

  // The needle bounces off both ends of what's been recorded, so there's
  // never a gap or a click however far it's pushed.
  at(tape, back) {
    const n = Math.max(2, this.filled - 2);
    let b = Math.abs(back) % (2 * n);
    if (b > n) b = 2 * n - b;
    const p = this.end - 2 - b + 2 * this.size;
    const i = Math.floor(p);
    const f = p - i;
    return tape[i % this.size] * (1 - f) + tape[(i + 1) % this.size] * f;
  }

  process([input], [output], { rate, mix }) {
    const n = output[0].length;
    for (let i = 0; i < n; i++) {
      this.rate += (rate[0] - this.rate) * 0.002; // a hand has weight
      this.mix += (mix[0] - this.mix) * 0.004;
      if (this.held || this.mix > 0.001) this.back -= this.rate;
      const speed = Math.abs(this.rate);
      this.hiss += (Math.random() * 2 - 1 - this.hiss) * Math.min(0.6, 0.08 + speed * 0.15);
      const needle = Math.min(1, speed * 4); // a still record is silent
      for (let c = 0; c < output.length; c++) {
        const live = input[c]?.[i] ?? input[0]?.[i] ?? 0;
        const record = this.mix > 0.001 ? this.at(this.tape[c & 1], this.back) * needle * 1.15 + this.hiss * needle * 0.035 : 0;
        output[c][i] = live * (1 - this.mix) + record * this.mix;
        if (!this.held && this.mix <= 0.001) this.tape[c & 1][this.end] = live;
      }
      if (!this.held && this.mix <= 0.001) {
        this.end = (this.end + 1) % this.size;
        this.filled = Math.min(this.size, this.filled + 1);
      }
    }
    return !this.ended; // else it would run for as long as the page is open
  }
}
registerProcessor('scratch', Scratch);
