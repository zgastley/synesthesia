// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// The built-in sounds, made with Web Audio. It plays the MIDI the desktop app
// would send to a synth, including pitch bend and slide (MPE or mod wheel).
// Each room has its own effects, and an instrument for each band role.
//
//   instruments → bus (pads and bass duck under the kick) ─┬→ tape → limiter → out
//                                      echo ← send ────────┤
//                                      reverb ← send ──────┘
'use strict';

const MAX_VOICES = 40;
const MOST_NOTES = 64; // in all layers, with those fading out
const FEWEST_NOTES = 8;
const rand = (lo, hi) => lo + Math.random() * (hi - lo);

const ROOMS = {
  Dusk: {
    warmth: 1.2, top: 9000, wobble: 2, echo: 0.42, echoBeats: 1.5, reverb: 0.85, room: 4.5, duck: 0.15, hiss: 0, drums: 1.6,
    about: 'Soft voices and glass in a big, dark hall', // under the choices
    sounds: { pad: 'choir', lead: 'felt', bass: 'sub', arp: 'glass', color: 'bell', drum: 'brush' },
    // What each color plays when it has no part: mostly sounds that hold, so
    // moving an object can bend and brighten them.
    colors: {
      Red: 'glide', Orange: 'keys', Yellow: 'reed', Green: 'choir', Cyan: 'glow', Blue: 'round',
      Indigo: 'sub', Violet: 'wide', White: 'glow', Light_Gray: 'choir', Dark_Gray: 'reed', Black: 'growl',
    },
  },
  Tape: {
    warmth: 2.2, top: 5200, wobble: 9, echo: 0.22, echoBeats: 0.75, reverb: 0.35, room: 1.8, duck: 0.3, hiss: 0.0035, drums: 1.8,
    about: 'Worn cassette: pianos, plucks and hiss',
    sounds: { pad: 'keys', lead: 'felt', bass: 'round', arp: 'pluck', color: 'bell', drum: 'dusty' },
    colors: {
      Red: 'felt', Orange: 'keys', Yellow: 'bell', Green: 'loop', Cyan: 'pluck', Blue: 'round',
      Indigo: 'round', Violet: 'reed', White: 'felt', Light_Gray: 'keys', Dark_Gray: 'reed', Black: 'sub',
    },
  },
  Night: {
    warmth: 1.6, top: 12000, open: 5500, wobble: 1, echo: 0.38, echoBeats: 0.75, reverb: 0.5, room: 2.8, duck: 0.65, hiss: 0, drums: 1.5,
    about: 'Bright synths, growling bass, wide and clean',
    sounds: { pad: 'wide', lead: 'glide', bass: 'growl', arp: 'pluck', color: 'glass', drum: 'machine' },
    colors: {
      Red: 'glide', Orange: 'pluck', Yellow: 'glass', Green: 'wide', Cyan: 'glow', Blue: 'growl',
      Indigo: 'sub', Violet: 'wide', White: 'glass', Light_Gray: 'glow', Dark_Gray: 'wide', Black: 'growl',
    },
  },
  Timber: {
    warmth: 1.3, top: 7500, open: 5000, wobble: 1, echo: 0.12, echoBeats: 1, reverb: 0.35, room: 1.1, duck: 0, hiss: 0, drums: 1.6,
    about: 'Marimba, bowed strings and hand drums',
    sounds: { pad: 'roll', lead: 'bow', bass: 'round', arp: 'thumb', color: 'reed', drum: 'skin' },
    colors: {
      Red: 'bow', Orange: 'roll', Yellow: 'reed', Green: 'roll', Cyan: 'thumb', Blue: 'bow',
      Indigo: 'sub', Violet: 'reed', White: 'thumb', Light_Gray: 'roll', Dark_Gray: 'reed', Black: 'round',
    },
  },
  Frost: {
    warmth: 1, top: 11000, open: 5000, wobble: 3, echo: 0.3, echoBeats: 2, reverb: 1, room: 6.5, duck: 0, hiss: 0, drums: 1.3,
    about: 'Bowed metal and breath, far off in the cold',
    sounds: { pad: 'bowed', lead: 'breath', bass: 'sub', arp: 'bolt', color: 'bell', drum: 'metal' },
    colors: {
      Red: 'breath', Orange: 'bolt', Yellow: 'bowed', Green: 'bowed', Cyan: 'breath', Blue: 'sub',
      Indigo: 'bowed', Violet: 'breath', White: 'bell', Light_Gray: 'bowed', Dark_Gray: 'breath', Black: 'sub',
    },
  },
  Sunday: {
    warmth: 1.9, top: 8500, wobble: 1, echo: 0.12, echoBeats: 1, reverb: 0.5, room: 2.2, duck: 0.1, hiss: 0.001, drums: 1.7,
    about: 'Church organ, warm bass and a live kit',
    sounds: { pad: 'organ', lead: 'shout', bass: 'finger', arp: 'keys', color: 'felt', drum: 'live' },
    colors: {
      Red: 'shout', Orange: 'keys', Yellow: 'felt', Green: 'organ', Cyan: 'glow', Blue: 'finger',
      Indigo: 'sub', Violet: 'choir', White: 'glow', Light_Gray: 'organ', Dark_Gray: 'choir', Black: 'sub',
    },
  },
  Vinyl: {
    warmth: 2.2, top: 7000, wobble: 4, echo: 0.12, echoBeats: 0.5, reverb: 0.2, room: 1, duck: 0.4, hiss: 0.0015, crackle: 0.02, drums: 1.8,
    about: 'Scratched soul: keys, flute, hard drums',
    sounds: { pad: 'wurli', lead: 'flute', bass: 'upright', arp: 'felt', color: 'bell', drum: 'break' },
    colors: {
      Red: 'flute', Orange: 'wurli', Yellow: 'reed', Green: 'choir', Cyan: 'glow', Blue: 'upright',
      Indigo: 'sub', Violet: 'wurli', White: 'glow', Light_Gray: 'choir', Dark_Gray: 'wurli', Black: 'sub',
    },
  },
  Rain: {
    warmth: 0.9, top: 14000, open: 6000, wobble: 0, echo: 0.5, echoBeats: 2, reverb: 0.5, room: 2.2, duck: 0, hiss: 0, drums: 1.2,
    about: 'Soft mallets and dripping water on a porch',
    sounds: { pad: 'breath', lead: 'leaf', bass: 'clay', arp: 'drop', color: 'glass', drum: 'brush' },
    colors: {
      Red: 'leaf', Orange: 'breath', Yellow: 'drop', Green: 'reed', Cyan: 'glass', Blue: 'clay',
      Indigo: 'sub', Violet: 'breath', White: 'drop', Light_Gray: 'breath', Dark_Gray: 'reed', Black: 'clay',
    },
  },
  Laser: {
    warmth: 1.4, top: 13000, open: 6500, wobble: 3, echo: 0.3, echoBeats: 1, reverb: 0.55, room: 2, duck: 0.35, hiss: 0, drums: 1.6,
    about: 'Synth brass, chugging bass, huge neon drums',
    sounds: { pad: 'blaze', lead: 'razor', bass: 'chug', arp: 'keys', color: 'bell', drum: 'gated' },
    colors: {
      Red: 'razor', Orange: 'blaze', Yellow: 'keys', Green: 'choir', Cyan: 'razor', Blue: 'chug',
      Indigo: 'chug', Violet: 'blaze', White: 'bell', Light_Gray: 'choir', Dark_Gray: 'blaze', Black: 'chug',
    },
  },
  Cellar: {
    warmth: 2, top: 6500, open: 4000, wobble: 2, echo: 0.65, echoBeats: 1.5, reverb: 0.45, room: 3.4, duck: 0.75, hiss: 0.0015, drums: 1.7,
    about: 'Dub chords, squelchy bass and deep echo',
    sounds: { pad: 'stab', lead: 'reed', bass: 'squelch', arp: 'organ', color: 'bolt', drum: 'club' },
    colors: {
      Red: 'reed', Orange: 'organ', Yellow: 'bolt', Green: 'stab', Cyan: 'loop', Blue: 'squelch',
      Indigo: 'sub', Violet: 'stab', White: 'bolt', Light_Gray: 'loop', Dark_Gray: 'organ', Black: 'squelch',
    },
  },
  Arcade: {
    warmth: 1.8, top: 8000, open: 5000, wobble: 1, echo: 0.3, echoBeats: 0.75, reverb: 0.2, room: 0.9, duck: 0.35, hiss: 0, drums: 1.5,
    about: 'Square waves, blips and crunchy drums',
    sounds: { pad: 'mosaic', lead: 'chip', bass: 'round', arp: 'blip', color: 'glass', drum: 'bits' },
    colors: {
      Red: 'chip', Orange: 'blip', Yellow: 'glass', Green: 'mosaic', Cyan: 'glow', Blue: 'round',
      Indigo: 'sub', Violet: 'choir', White: 'blip', Light_Gray: 'mosaic', Dark_Gray: 'choir', Black: 'growl',
    },
  },
  Attic: {
    warmth: 1.7, top: 7500, open: 4500, wobble: 4, echo: 0.15, echoBeats: 1, reverb: 0.45, room: 1.4, duck: 0, hiss: 0.0006, drums: 1.5,
    about: 'Music box, toy piano and tin drums',
    sounds: { pad: 'reed', lead: 'toy', bass: 'clay', arp: 'box', color: 'leaf', drum: 'tin' },
    colors: {
      Red: 'flute', Orange: 'toy', Yellow: 'box', Green: 'reed', Cyan: 'leaf', Blue: 'clay',
      Indigo: 'sub', Violet: 'glow', White: 'box', Light_Gray: 'toy', Dark_Gray: 'reed', Black: 'clay',
    },
  },
  Overture: {
    warmth: 1.1, top: 12500, open: 4500, wobble: 0, echo: 0.1, echoBeats: 1, reverb: 0.7, room: 3.4, duck: 0, hiss: 0, drums: 1.1,
    about: 'Strings, horns, harp and a great bass drum',
    sounds: { pad: 'strings', lead: 'horns', bass: 'strings', arp: 'harp', color: 'flute', drum: 'grand' },
    colors: {
      Red: 'horns', Orange: 'horns', Yellow: 'flute', Green: 'strings', Cyan: 'harp', Blue: 'strings',
      Indigo: 'sub', Violet: 'strings', White: 'harp', Light_Gray: 'flute', Dark_Gray: 'horns', Black: 'sub',
    },
  },
  Bronze: {
    warmth: 1.3, top: 10000, open: 5000, wobble: 1, echo: 0.25, echoBeats: 1.5, reverb: 0.4, room: 1.6, duck: 0, hiss: 0, drums: 1.5,
    about: 'Struck bronze, a lute and small gongs',
    sounds: { pad: 'glow', lead: 'lute', bass: 'upright', arp: 'gong', color: 'leaf', drum: 'gongs' },
    colors: {
      Red: 'lute', Orange: 'gong', Yellow: 'gong', Green: 'glow', Cyan: 'lute', Blue: 'upright',
      Indigo: 'gong', Violet: 'leaf', White: 'gong', Light_Gray: 'glow', Dark_Gray: 'leaf', Black: 'clay',
    },
  },
};

const SOUND_NAMES = {
  glide: 'Solo synth', reed: 'Reed', glow: 'Glow', choir: 'Soft voices', wide: 'Wide pad', keys: 'Electric piano',
  felt: 'Felt piano', pluck: 'Pluck', glass: 'Glass', bell: 'Bell', sub: 'Sub bass', round: 'Round bass', growl: 'Growl bass',
  roll: 'Rolled marimba', bow: 'Bowed string', thumb: 'Kalimba', breath: 'Breath', bowed: 'Bowed metal', bolt: 'Prepared piano',
  organ: 'Organ', shout: 'Solo organ', finger: 'Finger bass', wurli: 'Reed piano', flute: 'Flute', upright: 'Upright bass',
  leaf: 'Soft mallet', drop: 'Water drops', clay: 'Clay bass', loop: 'Worn loop',
  blaze: 'Synth brass', razor: 'Razor synth', chug: 'Chugging bass', stab: 'Dub chord', squelch: 'Squelch bass',
  chip: 'Game voice', mosaic: 'Square pad', blip: 'Blip', toy: 'Toy piano', box: 'Music box',
  strings: 'String section', horns: 'Horns', harp: 'Harp', gong: 'Struck bronze', lute: 'Lute',
  brush: 'Drums: brushes', dusty: 'Drums: dusty', machine: 'Drums: machine',
  skin: 'Drums: hands', metal: 'Drums: metal', live: 'Drums: live', break: 'Drums: break',
  gated: 'Drums: gated', club: 'Drums: club',
  bits: 'Drums: game', tin: 'Drums: tin toys',
  grand: 'Drums: orchestra', gongs: 'Drums: small gongs',
};

// Sounds by kind, as in the menu, and what an object's shape means to each. A
// circle always plays the sound as it is.
const FAMILIES = {
  Bass: { shape: 'Rounder is long and smooth; spikier is short and punchy.', sounds: ['round', 'sub', 'growl', 'finger', 'upright', 'clay', 'chug', 'squelch'] },
  Drums: { shape: 'Rounder drums boom; spikier ones crack.', sounds: ['brush', 'dusty', 'machine', 'skin', 'metal', 'live', 'break', 'gated', 'club', 'bits', 'tin', 'grand', 'gongs'] },
  'Pianos and keys': { shape: 'Rounder is a softer touch; spikier hits the keys harder.', sounds: ['felt', 'keys', 'wurli', 'bolt', 'toy'] },
  'Organs and solo synth': { shape: 'Corners pull out more stops: a triangle adds the 3rd, a star the 5th.', swells: 0.4, sounds: ['organ', 'shout', 'glide', 'razor', 'chip'] },
  'Voices and pads': { shape: 'Rounder is hazy and dark; spikier opens up bright.', swells: 0.4, sounds: ['choir', 'wide', 'loop', 'blaze', 'stab', 'mosaic'] },
  'Winds and strings': { shape: 'A smooth edge holds steady; a jagged one trembles.', swells: 0.4, sounds: ['flute', 'reed', 'breath', 'bow', 'bowed', 'strings', 'horns'] },
  'Bells and mallets': { shape: 'Rounder rings pure; spikier clangs like metal.', swells: 0.6, after: 0.3, sounds: ['bell', 'glass', 'glow', 'leaf', 'roll', 'box', 'gong'] },
  Plucks: { shape: 'Count the bumps: a triangle plucks three times, a star five.', sounds: ['pluck', 'thumb', 'drop', 'blip', 'harp', 'lute'] },
};
const familyOf = Object.fromEntries(Object.values(FAMILIES).flatMap((f) => f.sounds.map((id) => [id, f])));

const SOFT_CLIP = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 3));

// pulse is a game console's square wave, high for `width` of each turn, as
// harmonics for Synth.wave. Its top is rounded off, and nothing can alias.
const pulse = (width) => Object.fromEntries(Array.from({ length: 32 }, (_, i) => i + 1)
  .map((n) => [n, Math.abs(Math.sin(n * Math.PI * width)) / n / (1 + (n / 18) ** 2)]));
const PULSES = { thin: pulse(0.125), quarter: pulse(0.25), square: pulse(0.5) };

// A rising sawtooth through this is a pluck each time it starts over.
const PLUCKED = Float32Array.from({ length: 1025 }, (_, i) => Math.exp(-5 * i / 1024));

// Crowd is every note that can still be heard, in all layers: a note fades for
// seconds after it's let go, and costs as much as when it was held. Past what a
// computer can work out in time there is no sound at all, so there's a most.
class Crowd {
  constructor() {
    this.notes = new Set(); // oldest first
    this.most = MOST_NOTES;
  }

  // shed cuts notes until there are at most this many: first those that are
  // fading anyway, then the oldest, and the beat's last.
  shed(most) {
    const rank = (n) => (n.fading ? 0 : n.beat ? 2 : 1);
    const over = this.notes.size - most;
    if (over <= 0) return;
    for (const n of [...this.notes].sort((a, b) => rank(a) - rank(b)).slice(0, over)) {
      this.notes.delete(n);
      n.cut();
    }
  }
}

class Synth {
  constructor(ctx = new AudioContext({ latencyHint: 'interactive' }), to = ctx.destination, crowd = new Crowd()) {
    this.ctx = ctx;
    this.sounding = crowd;
    this.voices = new Map(); // "port/channel/note" → { stop(t) }
    this.ports = new Map(); // port → what wires do to it
    this.looks = new Map(); // object → its shape: { edge, ripple, spiky, tall }
    this.spiky = 0; // the shape of the note being started: 0 a circle, 1 a star, 2 at most
    this.beat = 0.5; // seconds
    this.shapely = 1; // how much outlines matter
    this.root = 0; // the key note shapes play around, or 0 in a band, whose bass part is already low
    this.solo = null; // the ports to hear, or null for all
    this.touches = new Map(); // "port/channel" → how that channel is bent and pressed
    this.kit = ROOMS.Dusk;
    this.noise = noise(ctx, 1);
    this.air = noise(ctx, 5); // long enough that a held breath or bow doesn't audibly repeat

    const node = (make, set = {}) => {
      const n = ctx[make]();
      this.parts?.push(n);
      // Working these out anew for each of 48,000 samples a second is most of
      // what a note costs, and 375 times sounds the same.
      if (make === 'createOscillator' || make === 'createBiquadFilter') n.detune.automationRate = 'k-rate';
      if (make === 'createBiquadFilter') for (const p of [n.frequency, n.Q, n.gain]) p.automationRate = 'k-rate';
      for (const [k, v] of Object.entries(set)) {
        if (n[k] instanceof AudioParam) n[k].value = v;
        else n[k] = v;
      }
      return n;
    };
    this.node = node;
    const always = this.always = []; // what never stops by itself
    this.parts = []; // all that's made here, for close

    this.bus = node('createGain'); // melodic parts and drums
    this.ducked = node('createGain'); // parts that make way for the kick
    this.drums = node('createGain'); // the backing beat, which keeps its level however much plays over it
    this.echoIn = node('createGain');
    this.reverbIn = node('createGain');
    this.mix = node('createGain');
    this.bus.connect(this.mix);
    this.ducked.connect(this.mix);

    // Echo: bounces left and right, darker each time.
    const [left, right] = [node('createDelay'), node('createDelay')];
    const dark = node('createBiquadFilter', { type: 'lowpass', frequency: 2200 });
    const thin = node('createBiquadFilter', { type: 'highpass', frequency: 250 });
    const again = this.again = node('createGain', { gain: 0.45 });
    this.echoAll = node('createGain', { gain: 0 }); // the echo wire: everything echoes, not just the usual sounds
    this.bus.connect(this.echoAll);
    this.ducked.connect(this.echoAll);
    this.drumsOut = node('createGain');
    this.drums.connect(this.drumsOut); // through the glitches once they've loaded
    this.drumsOut.connect(this.echoAll);
    this.echoAll.connect(this.echoIn);
    this.echoIn.connect(dark).connect(thin).connect(left);
    this.echoOut = node('createGain');
    this.echoOut.connect(this.mix);
    left.connect(node('createStereoPanner', { pan: -0.7 })).connect(this.echoOut);
    left.connect(right);
    right.connect(node('createStereoPanner', { pan: 0.7 })).connect(this.echoOut);
    right.connect(again).connect(dark);
    this.echoes = [left, right];
    left.connect(node('createGain', { gain: 0.3 })).connect(this.reverbIn);

    this.reverb = node('createConvolver');
    this.space = node('createGain');
    this.reverbIn.connect(this.reverb).connect(this.space).connect(this.mix);

    // Tape: gentle saturation, softened top, and slow pitch drift (wobble).
    this.drive = node('createGain');
    const shaper = node('createWaveShaper', { oversample: '2x' });
    shaper.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 1.5) / Math.tanh(1.5));
    this.trim = node('createGain'); // undoes the drive's loudness, keeping its color
    this.top = node('createBiquadFilter', { type: 'lowpass', Q: 0.5 });
    const low = node('createBiquadFilter', { type: 'highpass', frequency: 30 });
    const limiter = node('createDynamicsCompressor', { threshold: -8, ratio: 4, attack: 0.01, release: 0.2, knee: 8 });
    this.out = node('createGain', { gain: 0.9 });
    this.meter = node('createAnalyser');
    this.crowd = node('createGain');
    this.mix.connect(this.crowd).connect(this.drive).connect(shaper).connect(this.trim).connect(this.top).connect(low).connect(limiter)
      .connect(this.out).connect(this.meter).connect(to);
    this.drumsOut.connect(this.drive);
    this.wobble = node('createGain', { gain: 0 }); // cents, added to every oscillator
    for (const [rate, depth] of [[0.37, 0.7], [0.83, 0.3]]) {
      const lfo = node('createOscillator', { frequency: rate });
      lfo.connect(node('createGain', { gain: depth })).connect(this.wobble);
      lfo.start();
      always.push(lfo);
    }
    this.hiss = node('createGain', { gain: 0 });
    const hiss = node('createBufferSource', { buffer: this.noise, loop: true });
    hiss.connect(node('createBiquadFilter', { type: 'bandpass', frequency: 4500, Q: 0.4 })).connect(this.hiss).connect(this.mix);
    hiss.start();
    always.push(hiss);

    // A scratched record: the same pops each turn.
    this.crackle = node('createGain', { gain: 0 });
    const pops = node('createBufferSource', { buffer: scratches(ctx), loop: true });
    pops.connect(node('createBiquadFilter', { type: 'bandpass', frequency: 2500, Q: 0.5 })).connect(this.crackle).connect(this.mix);
    pops.start();
    always.push(pops);
    // Movements that notes share, as the players of one instrument would.
    this.turns = Object.fromEntries(Object.entries({ slow: 0.8, fast: 6.2, tremolo: 5.6, breath: 4.8 }).map(([name, rate]) => {
      const lfo = node('createOscillator', { frequency: rate });
      const later = node('createDelay', { maxDelayTime: 1, delayTime: 0.25 / rate }); // an organ's speaker: pitch and loudness peak apart
      lfo.connect(later);
      lfo.start();
      always.push(lfo);
      return [name, { now: lfo, later }];
    }));
    this.drips = drips(ctx);
    this.ride = cymbal(ctx);
    this.crumbs = crumbs(ctx);
    this.waves = {};

    this.limiter = limiter;
    this.scratch = null; // see loadScratch
    this.setRoom('Dusk', 90);
    this.fixed = this.parts;
    this.parts = null; // notes come and go by themselves
  }

  // close ends it for good, leaving the audio context to the others.
  close() {
    this.closed = true;
    this.silence();
    for (const w of [this.scratch, this.glitcher]) w?.port.postMessage('end');
    // All of it, one by one: a meter is worked out even when it leads nowhere,
    // with everything before it, and Safari goes on paying for that in full.
    for (const n of [...this.fixed, this.scratch, this.glitcher]) n?.disconnect();
    this.reverb.buffer = null;
    for (const s of this.always) s.stop();
    for (const c of this.touches.values()) { c.bend.stop(); c.press.stop(); }
    for (const p of this.ports.values()) for (const s of [p.loud, p.dark, p.open, p.edge, p.bend, p.heard]) s.stop();
  }

  // loadScratch puts the record (scratch.js) between the mix and the
  // speakers. Without it everything else still plays.
  async loadScratch() {
    await this.ctx.audioWorklet.addModule('scratch.js');
    if (this.closed) return;
    const node = new AudioWorkletNode(this.ctx, 'scratch', { outputChannelCount: [2] });
    this.limiter.disconnect(this.out);
    this.limiter.connect(node).connect(this.out);
    this.scratch = node;
  }

  // loadGlitch puts the glitches (glitch.js) on the beat, and only there.
  async loadGlitch() {
    await this.ctx.audioWorklet.addModule('glitch.js');
    if (this.closed) return;
    const node = new AudioWorkletNode(this.ctx, 'glitch', { outputChannelCount: [2] });
    this.drums.disconnect(this.drumsOut);
    this.drums.connect(node).connect(this.drumsOut);
    this.glitcher = node;
  }

  // breakUp plays a glitch, as asked for by package perform's beat.
  breakUp(code) {
    const kind = ['stutter', 'roll', 'reverse', 'stop', 'crush', 'chop'][code >> 4];
    this.glitcher?.port.postMessage({ kind, at: this.ctx.currentTime, step: 15 / (this.tempo || 60 / this.beat), steps: code & 15 });
  }

  // turn moves the record by hand: rate 1 is normal speed, negative is
  // backwards; mix is how much of the record is heard over the live sound.
  turn(rate, mix) {
    if (!this.scratch) return;
    const grabbed = mix !== null;
    if (grabbed !== this.grabbed) this.scratch.port.postMessage(grabbed ? 'grab' : 'let go');
    this.grabbed = grabbed;
    this.scratch.parameters.get('rate').value = rate;
    this.scratch.parameters.get('mix').value = mix ?? 0;
  }

  // wear is how old the recording sounds: 1 is the pack's own, 0 clean.
  setRoom(name, bpm, wear = 1) {
    const kit = ROOMS[name];
    if (!kit) return;
    const t = this.ctx.currentTime;
    if (kit !== this.kit || !this.reverb.buffer) {
      this.silence();
      this.reverb.buffer = roomSound(this.ctx, kit.room);
      this.kit = kit;
    }
    const [own, extra] = [Math.min(1, wear), Math.max(0, wear - 1)];
    const warmth = 1 + (kit.warmth - 1) * own + 1.5 * extra;
    this.drive.gain.setTargetAtTime(warmth, t, 0.05);
    this.trim.gain.setTargetAtTime(0.5 / warmth, t, 0.05);
    this.top.frequency.setTargetAtTime(14000 * (kit.top / 14000) ** own * 0.5 ** extra, t, 0.05);
    this.wobble.gain.setTargetAtTime(kit.wobble * own + 12 * extra, t, 0.05);
    this.hiss.gain.setTargetAtTime(kit.hiss * own + 0.004 * extra, t, 0.3);
    this.crackle.gain.setTargetAtTime((kit.crackle || 0) * (own + extra), t, 0.3);
    const beat = this.beat = 60 / bpm;
    for (const d of this.echoes) d.delayTime.setTargetAtTime(Math.min(1, kit.echoBeats * beat / 2), t, 0.05);
  }

  // setEffects is how much echo and space there is; 1 is the pack's own.
  setEffects(echo, space) {
    this.echoOut.gain.setTargetAtTime(echo, this.ctx.currentTime, 0.05);
    this.space.gain.setTargetAtTime(space, this.ctx.currentTime, 0.05);
  }

  // sound is what a color plays: the player's choice, or the band role's
  // instrument, or (no role) the pack's sound for that color.
  sound(color, role, choice) {
    if (INSTRUMENTS[choice]) return choice;
    return role ? this.kit.sounds[role] : this.kit.colors[color] || 'glow';
  }

  // touch is one channel's bend (cents) and press (0..1), which its notes
  // follow while they sound.
  touch(id) {
    let c = this.touches.get(id);
    if (!c) {
      c = { bend: this.node('createConstantSource', { offset: 0 }), press: this.node('createConstantSource', { offset: 0 }) };
      c.bend.start();
      c.press.start();
      this.touches.set(id, c);
    }
    return c;
  }

  // port is what wires do to everything on a port: loudness (0..1),
  // brightness (dark: cents below fully open; open: cents above normal; edge:
  // added overtones, for sounds with too few to filter) and bend (cents).
  portOf(name) {
    let p = this.ports.get(name);
    if (!p) {
      const source = (offset) => {
        const s = this.node('createConstantSource', { offset });
        s.start();
        return s;
      };
      p = { loud: source(1), dark: source(0), open: source(0), edge: source(0), bend: source(0), heard: source(this.levelOf(name)), meter: this.node('createAnalyser', { fftSize: 1024 }) };
      this.ports.set(name, p);
    }
    return p;
  }

  hears(port) { return !this.solo || this.solo.has(port); }
  // levelOf is a port's fader, 1 being normal, or nothing while others are solo.
  levelOf(port) { return this.hears(port) ? this.levels?.get(port) ?? 1 : 0; }
  // setLevels takes a Map from port to level, and which port is the beat's.
  setLevels(levels, beat) {
    this.levels = levels;
    this.beatPort = beat;
    this.fade();
  }
  fade() {
    for (const [name, p] of this.ports) p.heard.offset.setTargetAtTime(this.levelOf(name), this.ctx.currentTime, 0.015);
    this.makeRoom();
  }

  // setSolo plays only these ports (a Set), or everything (null).
  setSolo(ports) {
    this.solo = ports;
    this.fade();
  }

  // outlines tells notes the shapes of their objects. A camera's outlines
  // wobble, so they're evened out over a fifth of a second.
  outlines(objects) {
    const known = this.looks;
    const now = this.ctx.currentTime;
    this.looks = new Map();
    for (const o of objects) {
      const look = known.get(o.id) || { edge: 0, ripple: [], spiky: 0 };
      if (o.shape) {
        const keep = look.at === undefined ? 0 : Math.exp(-(now - look.at) / 0.2);
        look.edge = look.edge * keep + (1 - o.shape.round) * (1 - keep);
        look.ripple = o.shape.ripple.map((r, i) => (look.ripple[i] || 0) * keep + r * (1 - keep));
        look.spiky = spikiness(look);
        look.at = now;
      }
      look.tall = o.tall;
      this.looks.set(o.id, look);
    }
    for (const v of this.voices.values()) this.dress(v.dressed, this.looks.get(v.object), now);
  }

  // dress keeps a sounding note in step with its object. It only ever eases
  // parameters along: anything sudden clicks.
  dress(d, look, t) {
    if (!d || !look) return;
    const { swells = 1, after = 0 } = d.family;
    if (t >= d.start + after) {
      const loud = 1 - (1 - swells) * Math.min(1, this.shapely) * (1 - look.tall);
      if (Math.abs(loud - d.swell) > 0.03 || (loud === 1 && d.swell !== 1)) {
        d.swell = loud;
        d.loud.gain.setTargetAtTime(loud, t, after ? 0.15 : 0.05);
      }
    }
    const x = look.spiky * this.shapely;
    if (d.leans.length && Math.abs(x - d.x) > 0.08) {
      d.x = x;
      for (const [param, amount] of d.leans) param.setTargetAtTime(amount(x), t, 0.15);
    }
  }

  // lean sets a parameter by the shape's spikiness, now and as it changes.
  lean(param, t, amount) {
    param.setValueAtTime(amount(this.spiky), t);
    this.dressed.leans.push([param, amount]);
  }

  // follow makes a note's parameters track sources until letGo.
  follow(env, pairs) {
    for (const [from, to] of pairs) from.connect(to);
    const before = env.letGo;
    let gone = false;
    env.letGo = () => {
      if (gone) return;
      gone = true;
      before?.();
      if (!this.closed) for (const [from, to] of pairs) from.disconnect(to);
    };
  }

  // midi plays one message on the named instrument.
  midi(port, sound, status, note, vel, object, t = this.ctx.currentTime) {
    const kind = status & 0xf0;
    const channel = status & 0x0f;
    const id = `${port}/${channel}`;
    const key = `${id}/${note}`;
    if (kind === 0xe0 && channel === 0) {
      this.portOf(port).bend.offset.setTargetAtTime(((note | (vel << 7)) - 8192) / 8191 * 200, t, 0.03);
      return;
    }
    if (kind === 0xb0 && channel === 0 && note !== 1) {
      if (note === 20) { this.breakUp(vel); return; }
      const v = vel / 127;
      const p = this.portOf(port);
      if (note === 11) p.loud.offset.setTargetAtTime(v ** 1.5, t, 0.04);
      if (note === 74) { // the middle is normal
        p.dark.offset.setTargetAtTime(Math.min(0, vel - 64) / 64 * 7600, t, 0.05);
        p.edge.offset.setTargetAtTime(Math.max(0, vel - 64) / 63 * 0.06, t, 0.05);
        p.open.offset.setTargetAtTime((vel - 64) / 64 * 2400, t, 0.05);
      }
      if (note === 12) {
        this.echoAll.gain.setTargetAtTime(v * 0.7, t, 0.1);
        this.again.gain.setTargetAtTime(0.45 + 0.25 * v, t, 0.1);
      }
      return;
    }
    if (kind === 0xe0) {
      this.touch(id).bend.offset.setTargetAtTime(((note | (vel << 7)) - 8192) / 8191 * 4800, t, 0.03);
      return;
    }
    if (kind === 0xb0) {
      if (note === 74 || note === 1) this.touch(id).press.offset.setTargetAtTime(vel / 127, t, 0.06);
      return;
    }
    if (kind === 0x90 && vel > 0) {
      this.stop(key, t);
      if (this.voices.size >= MAX_VOICES) this.stop(this.voices.keys().next().value, t);
      const play = INSTRUMENTS[sound];
      if (!play) return;
      this.sounding.shed(this.sounding.most - 1);
      this.port = this.portOf(port);
      this.dressed = null;
      this.look = this.looks.get(object);
      this.spiky = (this.look?.spiky || 0) * this.shapely;
      this.family = familyOf[sound];
      this.hand = channel || this.touches.has(id) ? this.touch(id) : null; // what strip and osc make the note follow
      // No two hits quite alike.
      const v = Math.min(1, (vel / 127) * rand(0.88, 1.08));
      let pitch = note;
      while (pitch > 96) pitch -= 12; // above that it's piercing
      if (this.family === FAMILIES.Bass) { // shapes get a melody's notes, so bring them down to where a bass lives, about D2 to D3
        pitch -= 12 * Math.max(0, Math.round((this.root - 46) / 12));
        while (pitch > 50) pitch -= 12;
        while (pitch < 28) pitch += 12;
      }
      const made = this.made = { parts: [], undo: [], strips: 0 };
      this.parts = made.parts;
      const voice = play(this, t, 440 * 2 ** ((pitch - 69) / 12), v, note);
      this.parts = null;
      if (voice) this.voices.set(key, Object.assign(voice, { object, dressed: this.dressed }));
      this.makeRoom();
    } else if (kind === 0x80 || kind === 0x90) {
      this.stop(key, t);
    }
  }

  stop(key, t = this.ctx.currentTime) {
    const v = this.voices.get(key);
    v?.stop(t);
    if (v?.dressed?.note) v.dressed.note.fading = true;
    if (this.voices.delete(key)) this.makeRoom();
  }

  // tidy takes a finished note apart. Safari goes on working out all that's
  // connected, heard or not, until it next clears its memory, and on a phone
  // that can be minutes: by then the notes long gone cost more than those playing.
  tidy(made) {
    if (made.done) return;
    made.done = true;
    if (!this.closed) for (const undo of made.undo) undo();
    for (const n of made.parts) {
      n.disconnect();
      if (n.stop) try { n.stop(); } catch { /* it never started */ }
    }
    made.parts = made.undo = [];
  }

  silence() {
    for (const key of [...this.voices.keys()]) this.stop(key);
  }

  // makeRoom turns everything down a little as more notes hold, so a busy
  // scene gets fuller rather than louder and squashed. The beat isn't counted
  // or turned down.
  makeRoom() {
    const count = [...this.voices.keys()].filter((key) => { const port = key.split('/')[0]; return port !== this.beatPort && this.levelOf(port) > 0; }).length;
    this.crowd.gain.setTargetAtTime(1 / Math.sqrt(Math.max(1, count / 5)), this.ctx.currentTime, 0.15);
  }

  // strip is a voice's way out: loudness envelope, press (louder and
  // brighter as the object moves), pan, and effect sends.
  strip({ pan = 0, echo = 0, reverb = 0, duck = false }) {
    const env = this.node('createGain', { gain: 0 });
    const place = this.node('createStereoPanner', { pan });
    const wired = this.gain(0);
    const shade = this.node('createBiquadFilter', { type: 'lowpass', frequency: 18000, Q: 0.3 });
    const loud = this.gain(1);
    const heard = this.gain(0);
    wired.connect(shade).connect(loud).connect(heard).connect(place);
    this.dressed = { family: this.family, start: this.ctx.currentTime, loud, swell: 1, x: this.spiky, leans: [] };
    const { swells = 1, after = 0 } = this.family;
    if (this.look && !after) loud.gain.value = this.dressed.swell = 1 - (1 - swells) * Math.min(1, this.shapely) * (1 - this.look.tall);
    const edge = this.gain(0);
    env.connect(this.gain(15)).connect(this.node('createWaveShaper', { curve: SOFT_CLIP })).connect(edge).connect(wired);
    this.follow(env, [[this.port.loud, wired.gain], [this.port.dark, shade.detune], [this.port.heard, heard.gain], [this.port.edge, edge.gain]]);
    if (this.hand) {
      const { press } = this.hand;
      const tone = this.node('createBiquadFilter', { type: 'lowpass', frequency: this.kit.open || 3200, Q: 0.4 });
      const swell = this.gain(0.8);
      const [open, louder] = [this.gain(3600), this.gain(0.7)];
      open.connect(tone.detune);
      louder.connect(swell.gain);
      this.follow(env, [[press, open], [press, louder]]);
      env.connect(tone).connect(swell).connect(wired);
    } else {
      env.connect(wired);
    }
    place.connect(this.port === this.ports.get(this.beatPort) ? this.drums : duck ? this.ducked : this.bus);
    place.connect(this.port.meter);
    if (echo) place.connect(this.node('createGain', { gain: echo * this.kit.echo })).connect(this.echoIn);
    if (reverb) place.connect(this.node('createGain', { gain: reverb * this.kit.reverb })).connect(this.reverbIn);
    const { sounding, made } = this;
    made.strips++;
    const note = this.dressed.note = { beat: this.port === this.ports.get(this.beatPort), fading: false, cut: () => {
      for (const [key, v] of this.voices) if (v.dressed?.note === note) this.voices.delete(key);
      loud.gain.cancelScheduledValues(this.ctx.currentTime);
      loud.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008);
      setTimeout(() => { env.letGo(); this.tidy(made); }, 80);
    } };
    sounding.notes.add(note);
    const before = env.letGo;
    let gone = false;
    env.letGo = () => {
      if (gone) return;
      gone = true;
      before();
      sounding.notes.delete(note);
      if (--made.strips === 0) setTimeout(() => this.tidy(made), 300); // the last of it has died away by then
    };
    return env;
  }

  osc(t, type, freq, detune = 0) {
    const o = this.node('createOscillator', { type, frequency: freq, detune });
    // Let go with the note, or these would hold on to every one ever played.
    for (const from of [this.wobble, this.port.bend, this.hand?.bend]) {
      if (!from) continue;
      from.connect(o.detune);
      this.made.undo.push(() => from.disconnect(o.detune));
    }
    o.start(t);
    return o;
  }

  // bends makes a filter follow the note's bend, as its oscillators do.
  bends(env, filter) {
    this.follow(env, [this.wobble, this.port.bend, this.hand?.bend].filter(Boolean).map((from) => [from, filter.detune]));
    return filter;
  }

  gain(value) { return this.node('createGain', { gain: value }); }

  // held returns a voice that fades over `release` seconds when stopped.
  held(env, oscs, release, start) {
    oscs[0].addEventListener('ended', env.letGo);
    return {
      stop: (t) => {
        const at = Math.max(t, start + 0.03);
        env.gain.cancelScheduledValues(at);
        env.gain.setTargetAtTime(0, at, release / 5);
        for (const o of oscs) o.stop(at + release * 1.4);
      },
    };
  }

  // stops is an organ's extra pipes: the overtones an outline ripples at. A
  // triangle goes in and out three times, so it's the third.
  stops(t, f) {
    const levels = (this.look?.ripple || []).map((r, i) => (i ? r : 0));
    const sum = levels.reduce((a, b) => a + b, 0);
    if (!sum || !this.shapely) return null;
    const o = this.osc(t, 'sine', f);
    o.setPeriodicWave(this.ctx.createPeriodicWave(new Float32Array(9), Float32Array.from([0, ...levels.map((r) => r / sum)]), { disableNormalization: true }));
    return o;
  }

  // tremble shakes the pitch of a held note, more for a jagged edge.
  tremble(env, t, oscs) {
    const cents = this.gain(0);
    const ease = this.gain(0); // it comes in once the note has begun
    ease.gain.setTargetAtTime(1, t + 0.05, 0.05);
    this.follow(env, [[this.turns.breath.now, cents]]);
    cents.connect(ease);
    for (const o of oscs) ease.connect(o.detune);
    this.lean(cents.gain, t, (x) => Math.min(45, 28 * x));
  }

  // clang is what a spiky bell adds: two tones that don't belong.
  clang(t, f, env) {
    const x = this.spiky;
    return x > 0.05 ? this.tones(t, f, [[2.41, Math.min(0.5, 0.36 * x), 0.9], [3.89, Math.min(0.4, 0.28 * x), 0.5]], env) : [];
  }

  // strokes plucks again, quickly, once for each bump in the outline. rest and
  // fade are where the note goes between them; each runs at every stroke.
  strokes(t, env, peak, rest, fade, each) {
    const [most, bumps] = (this.look?.ripple || []).slice(1, 6).reduce((a, r, i) => (r > a[0] ? [r, i + 2] : a), [0.03, 1]);
    if (this.spiky < 0.1 || most <= 0.03) return;
    const gap = Math.max(0.08, Math.min(0.12, this.beat / 6));
    for (let k = 1; k < bumps; k++) {
      const at = t + k * gap;
      env.gain.setTargetAtTime(0.15 * peak, at - 0.012, 0.004);
      env.gain.setTargetAtTime(Math.min(0.95, 0.8 * this.shapely) * peak, at, 0.0015);
      env.gain.setTargetAtTime(rest, at + 0.008, fade);
      each?.(at);
    }
  }

  // punch is a bass note's loudness: the spikier, the sharper its start and
  // the sooner it falls back. held is what's left of the peak, and never nothing.
  punch(env, t, attack, peak, held, fade) {
    const x = this.spiky;
    const top = t + Math.max(Math.min(attack, 0.004), attack * 0.2 ** x);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak * Math.min(1.3, 1.15 ** x), top);
    env.gain.setTargetAtTime(peak * Math.max(Math.min(held, 0.22), held * 0.6 ** x), top, Math.max(0.09, fade * 0.2 ** x));
  }

  // dig opens a bass's filter at the start, and knock drops its pitch: more
  // for spikier shapes. All its waves drop together, or they'd cancel out.
  dig(filter, t, from, to, fade) {
    const x = this.spiky;
    filter.frequency.setValueAtTime(from * Math.min(4, 2.2 ** x), t);
    filter.frequency.setTargetAtTime(to, t, x ? Math.max(0.05, fade * 0.6 ** x) : fade);
  }

  knock(t, oscs) {
    if (this.spiky < 0.05) return;
    for (const o of oscs) {
      const rest = o.detune.value;
      o.detune.setValueAtTime(rest + Math.min(900, 500 * this.spiky), t);
      o.detune.setTargetAtTime(rest, t, 0.015);
    }
  }

  // tones is a struck sound built from sine partials that each fade at their
  // own speed, as on real strings and bars: [ratio, level, seconds]. The
  // first keeps a quiet tail, so an object that's still in view is never silent.
  tones(t, freq, partials, env, tail = false) {
    return partials.filter(([ratio]) => freq * ratio < 12000).map(([ratio, level, seconds], i) => {
      const o = this.osc(t, 'sine', freq * ratio, rand(-2, 2));
      const g = this.gain(level);
      g.gain.setTargetAtTime(tail && i === 0 ? level * 0.22 : 0, t + 0.01, seconds / 3);
      o.connect(g).connect(env);
      return o;
    });
  }

  burst(t, length, filter, level, env, buffer = this.noise) {
    const n = this.node('createBufferSource', { buffer });
    const g = this.gain(level);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    n.connect(this.node('createBiquadFilter', filter)).connect(g).connect(env);
    n.start(t, buffer === this.noise ? rand(0, 0.5) : 0, length + 0.05);
    return n;
  }

  // slam is a burst that stays loud, then shuts: a big room behind a gate.
  slam(t, length, filter, level, env) {
    const n = this.node('createBufferSource', { buffer: this.noise });
    const g = this.gain(level);
    g.gain.setValueAtTime(level, t);
    g.gain.linearRampToValueAtTime(level * 0.5, t + length);
    g.gain.setTargetAtTime(0, t + length, 0.008);
    n.connect(this.node('createBiquadFilter', filter)).connect(g).connect(env);
    n.start(t, rand(0, 0.5), length + 0.07);
    return n;
  }

  // wave is one oscillator holding several harmonics: { number: level }.
  wave(t, f, name, harmonics) {
    if (!this.waves[name]) {
      const real = new Float32Array(Math.max(...Object.keys(harmonics)) + 1);
      const imag = real.slice();
      for (const [n, level] of Object.entries(harmonics)) imag[n] = level;
      this.waves[name] = this.ctx.createPeriodicWave(real, imag, { disableNormalization: true });
    }
    const o = this.osc(t, 'sine', f);
    o.setPeriodicWave(this.waves[name]);
    return o;
  }

  // fm bends carriers with a sine at `ratio` times the note. Returns it, and
  // the gain that says how far, in Hz.
  fm(t, f, ratio, ...carriers) {
    const o = this.osc(t, 'sine', f * ratio);
    const depth = this.gain(0);
    o.connect(depth);
    for (const c of carriers) depth.connect(c.frequency);
    return [o, depth.gain];
  }

  // sway moves a parameter with one of the shared turns, by `amount`.
  sway(env, from, param, amount) {
    const g = this.gain(amount);
    g.connect(param);
    this.follow(env, [[from, g]]);
    return g.gain;
  }

  // breeze is noise that lasts as long as the note, for bows and breath.
  breeze(t) {
    const n = this.node('createBufferSource', { buffer: this.air, loop: true });
    n.start(t, rand(0, 4.9));
    return n;
  }

  // lfo is a slow wave for a note's own movement.
  lfo(t, rate, type = 'sine') {
    const o = this.node('createOscillator', { type, frequency: rate });
    o.start(t);
    return o;
  }

  thump(t, from, to, bend, length, level, env) {
    const o = this.node('createOscillator', { frequency: from });
    const g = this.gain(0);
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + bend);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.003);
    g.gain.setTargetAtTime(0, t + 0.02, length / 4);
    o.connect(g).connect(env);
    o.start(t);
    o.stop(t + length * 1.5);
    return o;
  }

  // makeWay ducks pads and bass for a moment under a kick.
  makeWay(t, v) {
    v *= Math.min(1, this.port.heard.offset.value); // no more than it's heard
    if (v < 0.01) return;
    const g = this.ducked.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - this.kit.duck * v, t, 0.008);
    g.setTargetAtTime(1, t + 0.07, 0.11);
  }
}

// Each instrument starts a note at time t and returns something to stop it
// with, or nothing if it ends by itself. v is loudness, 0..1.
const INSTRUMENTS = {
  // Soft voices: many slightly mistuned waves behind a slowly opening filter.
  choir: (s, t, f, v) => swell(s, t, f, v, { spread: 9, open: 1100, attack: 1.1, release: 3, level: 0.05, waves: 'triangle' }),
  // A wide analog-style pad.
  wide: (s, t, f, v) => swell(s, t, f, v, { spread: 14, open: 1500, attack: 0.35, release: 1.6, level: 0.065, waves: 'sawtooth' }),

  // Electric piano: one sine wave bending another, brighter when played harder.
  keys(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.25, 0.25), echo: 0.25, reverb: 0.6, duck: true });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.17 * (0.35 + v * 0.65), t + 0.006);
    env.gain.setTargetAtTime(0.045, t + 0.02, 1.4);
    const body = s.osc(t, 'sine', f);
    const bend = s.osc(t, 'sine', f, 3);
    const amount = s.gain(0);
    amount.gain.setValueAtTime(f * (0.5 + 1.5 * v), t);
    amount.gain.setTargetAtTime(f * 0.25, t, 0.35);
    bend.connect(amount).connect(body.frequency);
    body.connect(env);
    const tine = s.tones(t, f, [[7, 0.06 * v + Math.min(0.35, 0.22 * s.spiky), 0.25 * (1 + 1.5 * s.spiky)], [2, 0.12 * Math.min(3, 1.9 ** s.spiky), 1.2]], env);
    return s.held(env, [body, bend, ...tine], 0.5, t);
  },

  // A piano with felt between hammers and strings: dark, close, a bit of thud.
  felt(s, t, f, v) {
    const [second, upper] = [Math.min(2.2, 1.6 ** s.spiky), Math.min(6, 3 ** s.spiky)]; // a harder hammer
    const env = s.strip({ pan: Math.max(-0.4, Math.min(0.4, Math.log2(f / 330) * 0.25)), echo: 0.8, reverb: 0.7 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.21 * (0.3 + 0.7 * v), t + 0.009 * 0.5 ** s.spiky);
    const long = Math.min(5, 900 / f + 1);
    const oscs = s.tones(t, f, [
      [1, 1, long], [1.002, 0.35, long * 1.2], [2.001, (0.32 * v + 0.06) * second, long * 0.6],
      [3.004, 0.16 * v * upper, long * 0.4], [4.01, 0.08 * v * upper, long * 0.25], [5.02, 0.04 * v * upper, 0.3],
    ], env, true);
    s.burst(t, 0.045, { type: 'lowpass', frequency: 700 * 2 ** Math.min(1.5, s.spiky) }, 0.35, env);
    return s.held(env, oscs, 0.9, t);
  },

  // A single gliding voice with vibrato that arrives late, like a singer.
  glide(s, t, f, v) {
    const env = s.strip({ echo: 0.9, reverb: 0.6 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.085 * (0.4 + 0.6 * v), t + 0.03);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 2, frequency: 700 });
    filter.frequency.setValueAtTime(700, t);
    filter.frequency.linearRampToValueAtTime(1100 + 1500 * v, t + 0.12);
    filter.frequency.setTargetAtTime(900, t + 0.12, 0.4);
    const oscs = [s.osc(t, 'sawtooth', f, -5), s.osc(t, 'square', f, 5)];
    const vib = s.node('createOscillator', { frequency: 5.2 });
    const depth = s.gain(0);
    depth.gain.setTargetAtTime(14, t + 0.25, 0.2);
    vib.connect(depth);
    vib.start(t);
    const more = s.stops(t, f);
    if (more) {
      const pulled = s.gain(0);
      s.lean(pulled.gain, t, (x) => Math.min(0.55, 0.35 * x));
      more.connect(pulled).connect(env);
      oscs.push(more);
    }
    for (const o of oscs) {
      o.frequency.setValueAtTime((s.lastGlide || f), t);
      o.frequency.setTargetAtTime(f, t, 0.025);
      depth.connect(o.detune);
      if (o !== more) o.connect(filter);
    }
    s.lastGlide = f;
    s.follow(env, [[s.port.open, filter.detune]]);
    filter.connect(env);
    return s.held(env, [...oscs, vib], 0.35, t);
  },

  // A soft woodwind: hollow, with a little breath at the start.
  reed(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.4, 0.4), echo: 0.5, reverb: 0.6 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.13 * (0.4 + 0.6 * v), t + 0.07);
    env.gain.setTargetAtTime(0.09 * (0.4 + 0.6 * v), t + 0.07, 0.5);
    const oscs = [[1, 1], [3, 0.22], [5, 0.07], [2, 0.05]].filter(([n]) => f * n < 9000).map(([n, level]) => {
      const o = s.osc(t, 'sine', f * n, rand(-3, 3));
      o.connect(s.gain(level)).connect(env);
      return o;
    });
    s.burst(t, 0.12, { type: 'bandpass', frequency: Math.min(6000, f * 3), Q: 1 }, 0.12, env);
    s.tremble(env, t, oscs);
    return s.held(env, oscs, 0.35, t);
  },

  // A struck glow: a bell's start, then a pure tone that holds.
  glow(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.6, 0.6), echo: 0.7, reverb: 0.9 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.1 * (0.4 + 0.6 * v), t + 0.03);
    env.gain.setTargetAtTime(0.055 * (0.4 + 0.6 * v), t + 0.05, 1);
    const hold = [s.osc(t, 'sine', f, -4), s.osc(t, 'sine', f, 4)];
    hold.forEach((o, i) => o.connect(s.gain([0.8, 0.4][i])).connect(env)); // not equal, or they'd cancel out as they drift
    return s.held(env, [...hold, ...s.tones(t, f, [[2, 0.3, 1.5], [3.01, 0.12 * v, 0.6]], env), ...s.clang(t, f, env)], 1.2, t);
  },

  sub: (s, t, f, v) => low(s, t, f, v, { attack: 0.08, bite: 0, open: 300, release: 0.8, level: 0.3 }),
  round: (s, t, f, v) => low(s, t, f, v, { attack: 0.012, bite: 0.25, open: 380, release: 0.25, level: 0.3 }),
  growl: (s, t, f, v) => low(s, t, f, v, { attack: 0.012, bite: 0.5, open: 480, release: 0.2, level: 0.24 }),

  // A muted string.
  pluck(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.5, 0.5), echo: 0.8, reverb: 0.5 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.14 * (0.4 + 0.6 * v), t + 0.004);
    env.gain.setTargetAtTime(0.03 * (0.4 + 0.6 * v), t + 0.01, 0.16);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 1.5 });
    filter.frequency.setValueAtTime(600 + 2600 * v, t);
    filter.frequency.setTargetAtTime(350, t, 0.06);
    const level = 0.4 + 0.6 * v;
    s.strokes(t, env, 0.14 * level, 0.03 * level, 0.16, (at) => {
      filter.frequency.setTargetAtTime(0.85 * (600 + 2600 * v), at, 0.0015);
      filter.frequency.setTargetAtTime(350, at + 0.008, 0.06);
    });
    const oscs = [s.osc(t, 'sawtooth', f, -4), s.osc(t, 'triangle', f, 4)];
    for (const o of oscs) o.connect(filter);
    s.follow(env, [[s.port.open, filter.detune]]);
    filter.connect(env);
    return s.held(env, oscs, 0.3, t);
  },

  glass(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.6, 0.6), echo: 1, reverb: 0.9 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.08 * (0.4 + 0.6 * v), t + 0.012);
    return s.held(env, [...s.tones(t, f, [[1, 1, 1.4], [2, 0.25, 0.7], [3.01, 0.08, 0.3]], env, true), ...s.clang(t, f, env)], 1.2, t);
  },

  bell(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.6, 0.6), echo: 0.7, reverb: 1 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.06 * (0.4 + 0.6 * v), t + 0.004);
    return s.held(env, [...s.tones(t, f, [[1, 1, 3], [2.76, 0.2 * v, 1], [0.5, 0.4, 2.5]], env, true), ...s.clang(t, f, env)], 2.5, t);
  },

  // Marimba, rolled for as long as it's held: each stroke jumps up and falls.
  roll(s, t, f, v) {
    const env = s.strip({ pan: Math.max(-0.4, Math.min(0.4, Math.log2(f / 330) * 0.25)), echo: 0.3, reverb: 0.6 });
    const peak = 0.17 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.005);
    env.gain.setTargetAtTime(peak * 0.35, t + 0.005, 0.12);
    env.gain.setTargetAtTime(peak * 0.8, t + 0.15, 0.5);
    const strokes = s.lfo(t, rand(10.5, 13), 'sawtooth');
    const uneven = s.lfo(t, 0.6); // no hand is a clock
    uneven.connect(s.gain(0.7)).connect(strokes.frequency);
    const soft = s.node('createBiquadFilter', { type: 'lowpass', frequency: 80 });
    strokes.connect(soft);
    const bars = [[1, 1, 0.6, 0.1, 0.3], [4, 0.35 * v, 0.12 * v, 0.04, 0.12 * v], [9.9, 0.15 * v, 0.03 * v, 0.015, 0.03 * v]]
      .filter(([ratio]) => ratio === 1 || f * ratio < 6000).map(([ratio, hit, hold, fade, depth]) => {
        const o = s.osc(t, 'sine', f * ratio);
        const g = s.gain(hit);
        g.gain.setValueAtTime(hit, t);
        g.gain.setTargetAtTime(hold, t + 0.005, fade);
        const d = s.gain(0);
        d.gain.setValueAtTime(0, t + 0.15);
        d.gain.linearRampToValueAtTime(-depth, t + 0.4);
        soft.connect(d).connect(g.gain);
        o.connect(g).connect(env);
        return o;
      });
    s.burst(t, 0.03, { type: 'lowpass', frequency: 500 }, 0.25, env);
    return s.held(env, [...bars, ...s.clang(t, f, env), strokes, uneven], 0.35, t);
  },

  // A bowed string: it slides up into the note, and the bow's pressure wanders.
  bow(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.35, 0.35), echo: 0.2, reverb: 0.7 });
    const level = 0.075 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level / 2, t + 0.05);
    env.gain.linearRampToValueAtTime(level, t + 0.25);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.8 });
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.setTargetAtTime(900 + 1400 * v, t, 0.15);
    const press = s.gain(1);
    filter.connect(s.node('createBiquadFilter', { type: 'peaking', frequency: 280, Q: 2, gain: 6 }))
      .connect(s.node('createBiquadFilter', { type: 'peaking', frequency: 950, Q: 1.5, gain: 4 })).connect(press).connect(env);
    const oscs = [['sawtooth', 0, 0.7], ['triangle', 0, 0.5]].map(([type, cents, level]) => {
      const o = s.osc(t, type, f);
      o.detune.setValueAtTime(cents - 12, t);
      o.detune.setTargetAtTime(cents, t, 0.05);
      o.connect(s.gain(level)).connect(filter);
      return o;
    });
    const rosin = s.breeze(t);
    const scrape = s.gain(0.6);
    scrape.gain.setValueAtTime(0.6, t);
    scrape.gain.setTargetAtTime(0.2, t, 0.08);
    rosin.connect(s.node('createBiquadFilter', { type: 'bandpass', frequency: Math.min(3000, f * 4), Q: 1 })).connect(scrape).connect(env);
    const arm = s.lfo(t, rand(0.25, 0.4));
    arm.connect(s.gain(300)).connect(filter.detune);
    arm.connect(s.gain(0.12)).connect(press.gain);
    s.follow(env, [[s.port.open, filter.detune]]);
    s.tremble(env, t, oscs);
    return s.held(env, [...oscs, rosin, arm], 0.45, t);
  },

  // Kalimba: a metal tongue on a wooden box.
  thumb(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.45, 0.45), echo: 0.6, reverb: 0.5 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.15 * (0.4 + 0.6 * v), t + 0.002);
    s.strokes(t, env, 0.15 * (0.4 + 0.6 * v), 0.12 * (0.4 + 0.6 * v), 0.1);
    const oscs = s.tones(t, f, [[1, 1, Math.min(2.2, 500 / f + 0.6)], [2, 0.06, 0.5], [6.27, 0.25 * v * v, 0.12]], env, true);
    s.burst(t, 0.04, { type: 'bandpass', frequency: 380, Q: 3 }, 0.3, env);
    s.burst(t, 0.015, { type: 'bandpass', frequency: 2800, Q: 1 }, 0.12 * v, env);
    return s.held(env, oscs, 0.4, t);
  },

  // A breathy flute: half tone, half air.
  breath(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.4, 0.4), echo: 0.5, reverb: 0.9 });
    const level = 0.1 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.09);
    env.gain.setTargetAtTime(level * 0.8, t + 0.09, 0.5);
    const waver = s.gain(1);
    waver.connect(env);
    const vib = s.lfo(t, 4.6);
    const late = s.gain(0);
    late.gain.setValueAtTime(0, t + 0.5);
    late.gain.linearRampToValueAtTime(1, t + 1.2);
    vib.connect(late);
    late.connect(s.gain(0.12)).connect(waver.gain);
    const cents = s.gain(5);
    late.connect(cents);
    const oscs = [[1, 1], [2, 0.1 + 0.25 * v * v], [3, 0.06 * v]].filter(([n]) => f * n < 12000).map(([n, level]) => {
      const o = s.osc(t, 'sine', f * n);
      cents.connect(o.detune);
      o.connect(s.gain(level)).connect(waver);
      return o;
    });
    const air = s.breeze(t);
    air.connect(s.bends(env, s.node('createBiquadFilter', { type: 'bandpass', frequency: f, Q: 12 }))).connect(s.gain(6 * Math.sqrt(440 / f))).connect(waver);
    const chiff = s.gain(0.4);
    chiff.gain.setValueAtTime(0.4, t);
    chiff.gain.setTargetAtTime(0.12, t, 0.06);
    air.connect(s.node('createBiquadFilter', { type: 'bandpass', frequency: 2500, Q: 0.8 })).connect(chiff).connect(waver);
    s.tremble(env, t, oscs);
    return s.held(env, [...oscs, air, vib], 0.4, t);
  },

  // Bowed metal: two tones beating slowly, with overtones that bloom late.
  bowed(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.6, 0.6), echo: 0.3, reverb: 1 });
    const level = 0.085 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level * 0.35, t + 0.04); // so short notes speak
    env.gain.setTargetAtTime(level, t + 0.04, 0.4);
    const beat = rand(0.5, 1.1) / 2;
    const oscs = [s.osc(t, 'sine', f - beat), s.osc(t, 'sine', f + beat)];
    // Not equal, or they'd cancel out each time they drift apart.
    oscs.forEach((o, i) => o.connect(s.gain([0.7, 0.3][i])).connect(env));
    const pitched = [...oscs];
    if (f * 4 < 9000) {
      const high = s.osc(t, 'sine', f * 4);
      const bloom = s.gain(0);
      bloom.gain.setTargetAtTime(0.2 * v, t, 0.8);
      high.connect(bloom).connect(env);
      const hair = s.breeze(t);
      const scrape = s.gain(0.5);
      scrape.gain.setValueAtTime(0.5, t);
      scrape.gain.setTargetAtTime(0.15, t, 0.3);
      hair.connect(s.bends(env, s.node('createBiquadFilter', { type: 'bandpass', frequency: f * 4, Q: 20 }))).connect(scrape).connect(env);
      oscs.push(high, hair);
      pitched.push(high);
    }
    s.tremble(env, t, pitched);
    return s.held(env, oscs, 2.5, t);
  },

  // A piano with bolts between its strings: some notes ring, some clank.
  bolt(s, t, f, v, note) {
    const env = s.strip({ pan: Math.max(-0.4, Math.min(0.4, Math.log2(f / 330) * 0.25)), echo: 0.7, reverb: 0.7 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.15 * (0.4 + 0.6 * v), t + 0.003);
    const [a, b, k] = [[2.42, 4.17, 1], [2.09, 3.62, 1], [3.01, 5.4, 0.35]][note % 3]; // the last is muted
    const long = Math.min(2.4, 500 / f + 0.7);
    const hard = Math.min(6, 3 ** s.spiky);
    const oscs = s.tones(t, f, [
      [1, 1, long * k], [1.006, 0.5, 0.8 * long * k], [a, 0.3 * v * Math.min(2.2, 1.6 ** s.spiky), 0.5 * k], [b, 0.22 * v * hard, 0.22 * k], [6.6, 0.1 * v * v * hard, 0.1 * k],
    ], env, true);
    s.burst(t, 0.06, { type: 'bandpass', frequency: 1900, Q: 4 }, 0.25 * v, env);
    return s.held(env, oscs, 0.6, t);
  },

  // Organ through a slowly turning speaker.
  organ(s, t, f, v) {
    const env = s.strip({ reverb: 0.6, duck: true });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.06 * (0.6 + 0.4 * v), t + 0.002);
    const o = s.wave(t, f / 2, 'organ', { 1: 0.2, 2: 1, 3: 0.3, 4: 0.6, 6: 0.35, 8: 0.15 });
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.5, frequency: 1400 + 1800 * v });
    const turn = s.gain(1);
    const place = s.node('createStereoPanner');
    s.sway(env, s.turns.slow.now, turn.gain, 0.12);
    s.sway(env, s.turns.slow.now, place.pan, 0.3);
    s.sway(env, s.turns.slow.later, o.detune, 4);
    s.follow(env, [[s.port.open, filter.detune]]);
    o.connect(filter).connect(turn).connect(place).connect(env);
    const more = s.stops(t, f);
    if (more) {
      const pulled = s.gain(0);
      s.lean(pulled.gain, t, (x) => Math.min(0.9, 0.6 * x));
      s.sway(env, s.turns.slow.later, more.detune, 4);
      more.connect(pulled).connect(filter);
    }
    s.burst(t, 0.012, { type: 'bandpass', frequency: 2500 }, 0.8, env);
    return s.held(env, more ? [o, more] : [o], 0.12, t);
  },

  // Organ, driven: grit when played hard, and the speaker spins up.
  shout(s, t, f, v) {
    const env = s.strip({ pan: 0.1, echo: 0.4, reverb: 0.6 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.09, t + 0.006);
    const o = s.wave(t, f / 2, 'shout', { 1: 0.7, 2: 1, 3: 0.8 });
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.7, frequency: 2600 });
    const turn = s.gain(1);
    s.sway(env, s.turns.fast.now, turn.gain, 0.15);
    const spin = s.sway(env, s.turns.fast.later, o.detune, 0);
    spin.setValueAtTime(0, t);
    spin.setTargetAtTime(9, t + 0.4, 0.3);
    s.follow(env, [[s.port.open, filter.detune]]);
    o.connect(s.gain(0.09 + 0.24 * v)).connect(s.node('createWaveShaper', { curve: SOFT_CLIP })).connect(filter).connect(turn).connect(env);
    const more = s.stops(t, f);
    if (more) {
      const pulled = s.gain(0);
      s.lean(pulled.gain, t, (x) => Math.min(0.4, 0.3 * x));
      more.connect(pulled).connect(filter);
    }
    return s.held(env, [o, ...(more ? [more] : []), ...s.tones(t, f, [[3, 0.35 * v, 0.35]], env)], 0.15, t);
  },

  // Electric bass, plucked: harder is brighter, and slides in.
  finger(s, t, f, v) {
    const env = s.strip({ duck: true });
    const level = 0.28 * (0.5 + 0.5 * v);
    s.punch(env, t, 0.004, level, 0.6, 0.7);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 1.2 });
    s.dig(filter, t, 350 + 1500 * v, 420, 0.12);
    s.follow(env, [[s.port.open, filter.detune]]);
    const oscs = [s.osc(t, 'sine', f), s.osc(t, 'sawtooth', f)];
    s.knock(t, oscs);
    if (v > 0.7 && s.spiky < 0.05) for (const o of oscs) { o.detune.setValueAtTime(-35, t); o.detune.linearRampToValueAtTime(0, t + 0.04); }
    oscs[0].connect(s.gain(0.9)).connect(env);
    oscs[1].connect(filter).connect(s.gain(0.4)).connect(env);
    s.burst(t, 0.03, { type: 'lowpass', frequency: 900 }, 0.25, env);
    return s.held(env, oscs, 0.12, t);
  },

  // Reed piano: round when soft, barks when hard.
  wurli(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.15, 0.15), echo: 0.2, reverb: 0.4, duck: true });
    const peak = 0.15 * (0.3 + 0.7 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.003);
    env.gain.setTargetAtTime(peak * 0.35, t + 0.003, 1.1);
    const shake = s.gain(1);
    s.sway(env, s.turns.tremolo.now, shake.gain, 0.15);
    const reed = s.osc(t, 'sine', f);
    const [bend, depth] = s.fm(t, f, 2, reed);
    depth.setValueAtTime(2 * f * (0.4 + 2 * v * v) * Math.min(1, Math.sqrt(500 / f)), t);
    depth.setTargetAtTime(2 * f * 0.35, t, 0.22);
    reed.connect(shake).connect(env);
    return s.held(env, [reed, bend, ...s.tones(t, f, [[2, 0.15, 1.2], ...(s.spiky ? [[5, Math.min(0.5, 0.32 * s.spiky), 0.25 * (1 + 1.5 * s.spiky)]] : [])], shake)], 0.25, t);
  },

  // A flute that scoops into the note, with vibrato that comes later.
  flute(s, t, f, v) {
    const env = s.strip({ pan: -0.15, echo: 0.5, reverb: 0.6 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.1 * (0.4 + 0.6 * v), t + 0.06);
    const o = s.wave(t, f, 'flute', { 1: 1, 2: 0.28, 3: 0.08, 4: 0.03 });
    o.detune.setValueAtTime(-30, t);
    o.detune.linearRampToValueAtTime(0, t + 0.06);
    const vib = s.sway(env, s.turns.breath.now, o.detune, 0);
    vib.setValueAtTime(0, t);
    vib.setTargetAtTime(9, t + 0.35, 0.25);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.5, frequency: Math.max(1.5 * f, 900 + 2200 * v) });
    s.follow(env, [[s.port.open, filter.detune]]);
    o.connect(filter).connect(env);
    const air = s.breeze(t);
    air.connect(s.node('createBiquadFilter', { type: 'bandpass', frequency: 2 * f, Q: 3 })).connect(s.gain(0.05 + 0.05 * v)).connect(env);
    s.tremble(env, t, [o]);
    return s.held(env, [o, air], 0.2, t);
  },

  // Upright bass: a thud, then the note opens up.
  upright(s, t, f, v) {
    const env = s.strip({ reverb: 0.08, duck: true });
    const level = 0.32 * (0.55 + 0.45 * v);
    s.punch(env, t, 0.006, level, 0.35, 0.9);
    const string = s.osc(t, 'sine', f);
    const [bend, depth] = s.fm(t, f, 1, string);
    depth.setValueAtTime(f * (0.3 + 1.2 * v), t);
    depth.setTargetAtTime(0.15 * f, t, 0.15);
    depth.setTargetAtTime(0.5 * f, t + 0.35, 0.4);
    s.knock(t, [string, bend]);
    string.connect(env);
    s.burst(t, 0.03, { type: 'lowpass', frequency: 300 }, 0.3, env);
    return s.held(env, [string, bend], 0.18, t);
  },

  // A soft mallet: it strikes, clears, then blooms.
  leaf(s, t, f, v) {
    const env = s.strip({ echo: 0.5, reverb: 0.7 });
    const level = 0.4 + 0.6 * v;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.14 * level, t + 0.005);
    env.gain.setTargetAtTime(0.06 * level, t + 0.005, 0.5);
    const pair = [-1, 1].map((side) => {
      const o = s.osc(t, 'sine', f, 3 * side);
      o.connect(s.gain(0.6)).connect(s.node('createStereoPanner', { pan: 0.4 * side })).connect(env);
      return o;
    });
    const [bend, depth] = s.fm(t, f, 4, ...pair);
    depth.setValueAtTime(1.4 * v * f, t);
    depth.setTargetAtTime(0.08 * f, t, 0.07);
    depth.setTargetAtTime(0.4 * f, t + 0.5, 1.2);
    return s.held(env, [...pair, bend, ...s.clang(t, f, env)], 0.9, t);
  },

  // Water: a drop, then more for as long as it's held.
  drop(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.6, 0.6), echo: 1, reverb: 0.5 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.11 * (0.4 + 0.6 * v), t + 0.004);
    s.strokes(t, env, 0.11 * (0.4 + 0.6 * v), 0.088 * (0.4 + 0.6 * v), 0.1);
    const body = s.osc(t, 'sine', f);
    body.frequency.setValueAtTime(0.7 * f, t);
    body.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    const fall = s.gain(1);
    fall.gain.setValueAtTime(1, t);
    fall.gain.setTargetAtTime(0.22, t, 0.25);
    body.connect(fall).connect(env);
    const high = s.osc(t, 'sine', 2 * f);
    const each = s.gain(0);
    const drips = s.node('createBufferSource', { buffer: s.drips, loop: true });
    drips.connect(s.gain(0.3)).connect(each.gain);
    drips.start(t, rand(0, 7.9));
    high.connect(each).connect(env);
    return s.held(env, [body, high, drips], 0.6, t);
  },

  // A tape loop played so often that bits of it are falling off.
  loop(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.5, 0.5), echo: 0.8, reverb: 0.6 });
    const level = 0.4 + 0.6 * v;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.12 * level, t + 0.03);
    env.gain.setTargetAtTime(0.09 * level, t + 0.03, 1);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', frequency: 900 + 900 * v });
    const thin = s.node('createBiquadFilter', { type: 'highpass', frequency: 220 });
    const worn = s.gain(1);
    const gaps = s.node('createBufferSource', { buffer: s.crumbs, loop: true });
    gaps.connect(worn.gain);
    gaps.start(t, rand(0, 9.9));
    const oscs = [s.osc(t, 'triangle', f), s.osc(t, 'sawtooth', f, -6)];
    const buzz = s.gain(0.3);
    s.lean(buzz.gain, t, (x) => Math.min(1, 0.3 + 0.45 * x));
    oscs[0].connect(thin);
    oscs[1].connect(buzz).connect(thin);
    s.follow(env, [[s.port.open, filter.detune]]);
    s.lean(filter.detune, t, opens);
    thin.connect(filter).connect(worn).connect(env);
    return s.held(env, [...oscs, gaps], 0.7, t);
  },

  // Bass like a hand on a clay pot.
  clay(s, t, f, v) {
    const env = s.strip({ reverb: 0.15 });
    const level = 0.28 * (0.55 + 0.45 * v);
    s.punch(env, t, 0.015, level, 0.6, 0.8);
    const pot = s.osc(t, 'sine', f);
    pot.frequency.setValueAtTime(1.06 * f, t);
    pot.frequency.setTargetAtTime(f, t, 0.03);
    const [bend, depth] = s.fm(t, f, 1, pot);
    depth.setValueAtTime((0.3 + 0.9 * v) * f, t);
    depth.setTargetAtTime(0.35 * f, t, 0.25);
    s.knock(t, [pot, bend]);
    pot.connect(env);
    return s.held(env, [pot, bend], 0.5, t);
  },

  // Synth brass: it scoops up to the note, and the filter blares, then settles.
  blaze(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.2, 0.2), echo: 0.25, reverb: 0.7, duck: true });
    const level = 0.15 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.035);
    env.gain.setTargetAtTime(level * 0.8, t + 0.035, 0.5);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 2 });
    filter.frequency.setValueAtTime(Math.max(350, f), t);
    filter.frequency.setTargetAtTime(Math.max(1200 + 2600 * v, 2 * f), t, 0.06);
    filter.frequency.setTargetAtTime(Math.max(900 + 700 * v, 1.5 * f), t + 0.22, 0.45);
    // Far from equal, or they'd cancel out as they drift.
    const oscs = [[0, 0.7, -0.25], [9, 0.25, 0.7]].map(([cents, amount, pan]) => {
      const o = s.osc(t, 'sawtooth', f);
      o.detune.setValueAtTime(cents - 40, t);
      o.detune.setTargetAtTime(cents, t, 0.03);
      o.connect(s.gain(amount)).connect(s.node('createStereoPanner', { pan })).connect(filter);
      return o;
    });
    s.follow(env, [[s.port.open, filter.detune]]);
    s.lean(filter.detune, t, opens);
    filter.connect(env);
    return s.held(env, oscs, 0.45, t);
  },

  // A thin, bright lead. A sawtooth less a late copy of itself is a pulse, and
  // moving the copy changes its width.
  razor(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.15, 0.15), echo: 0.8, reverb: 0.5 });
    const level = 0.145 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.012);
    env.gain.setTargetAtTime(level * 0.8, t + 0.012, 0.4);
    const saw = s.osc(t, 'sawtooth', f);
    const late = s.node('createDelay', { delayTime: Math.min(0.05, 0.27 / f) });
    const width = s.lfo(t, rand(0.3, 0.45));
    width.connect(s.gain(Math.min(0.02, 0.1 / f))).connect(late.delayTime);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 1.5 });
    filter.frequency.setValueAtTime(Math.max(1800 + 2800 * v, 2 * f), t);
    filter.frequency.setTargetAtTime(Math.max(1400 + 1300 * v, 1.5 * f), t, 0.25);
    saw.connect(filter);
    saw.connect(late).connect(s.gain(-0.7)).connect(filter); // not all of it, so no bend can cancel the note
    const vib = s.sway(env, s.turns.breath.now, saw.detune, 0);
    vib.setValueAtTime(0, t);
    vib.setTargetAtTime(11, t + 0.4, 0.25);
    s.follow(env, [[s.port.open, filter.detune]]);
    filter.connect(env);
    const more = s.stops(t, f);
    if (more) {
      const pulled = s.gain(0);
      s.lean(pulled.gain, t, (x) => Math.min(0.8, 0.5 * x));
      more.connect(pulled).connect(env);
    }
    return s.held(env, more ? [saw, width, more] : [saw, width], 0.25, t);
  },

  // Bass that chugs in eighths for as long as it's held. Only its
  // overtones move, so the low end stays put.
  chug(s, t, f, v) {
    const env = s.strip({ duck: true });
    s.punch(env, t, 0.005, 0.27 * (0.55 + 0.45 * v), 0.6 / (0.55 + 0.45 * v), 0.6);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 4 });
    s.dig(filter, t, 500 + 1600 * v, 480 + 200 * v, 0.09);
    // The upper octave is quiet, or it would cancel every other overtone as it drifts.
    const oscs = [[1, 'sine', 0.85], [1, 'sawtooth', 0.38], [2, 'sawtooth', 0.08]].map(([ratio, type, amount]) => {
      const o = s.osc(t, type, f * ratio, ratio === 2 ? 5 : 0);
      o.connect(s.gain(amount)).connect(type === 'sine' ? env : filter);
      return o;
    });
    const eighth = s.beat / 2;
    const pump = s.lfo(t + eighth / 2, 1 / eighth, 'sawtooth'); // half a turn late, so it jumps on the eighths
    const soft = s.node('createBiquadFilter', { type: 'lowpass', frequency: 60 });
    const hit = s.gain(0.8);
    pump.connect(soft).connect(s.gain(-1200)).connect(filter.detune);
    soft.connect(s.gain(-0.45)).connect(hit.gain);
    s.follow(env, [[s.port.open, filter.detune]]);
    s.knock(t, oscs);
    filter.connect(hit).connect(env);
    return s.held(env, [...oscs, pump], 0.12, t);
  },

  // A dub chord in one note: the overtones a chord would share, struck, then
  // left to open slowly in the dark.
  stab(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.35, 0.35), echo: 1, reverb: 0.8, duck: true });
    const level = 0.09 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.004);
    env.gain.setTargetAtTime(level * 0.4, t + 0.03, 0.14);
    env.gain.setTargetAtTime(level * 0.6, t + 0.6, 1);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 6 });
    filter.frequency.setValueAtTime(Math.max(700 + 1500 * v, 2 * f), t);
    filter.frequency.setTargetAtTime(Math.max(450, 1.2 * f), t + 0.02, 0.1);
    filter.frequency.setTargetAtTime(Math.max(900, 2 * f), t + 0.6, 1.5);
    const oscs = [[0, 0.8], [-11, 0.22]].map(([cents, amount]) => {
      const o = s.wave(t, f, 'stab', { 1: 0.8, 2: 0.55, 3: 0.6, 4: 0.35, 6: 0.4, 8: 0.2, 9: 0.2, 12: 0.2 });
      o.detune.value = cents;
      o.connect(s.gain(amount)).connect(filter);
      return o;
    });
    s.follow(env, [[s.port.open, filter.detune]]);
    s.lean(filter.detune, t, opens);
    filter.connect(env);
    return s.held(env, oscs, 0.5, t);
  },

  // A squelch: a sharply tuned filter that snaps shut, then wanders, driven
  // hard. The sine under it keeps it a bass.
  squelch(s, t, f, v) {
    const env = s.strip({ echo: 0.12, duck: true });
    s.punch(env, t, 0.005, 0.29 * (0.55 + 0.45 * v), 0.6 / (0.55 + 0.45 * v), 0.7);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 15 });
    s.dig(filter, t, 550 + 1900 * v, 460, 0.16);
    const oscs = [s.osc(t, 'sine', f), s.osc(t, 'sawtooth', f)];
    oscs[0].connect(s.gain(0.8)).connect(env);
    oscs[1].connect(s.gain(0.22)).connect(filter).connect(s.node('createWaveShaper', { curve: SOFT_CLIP })).connect(s.gain(0.3)).connect(env);
    const hand = s.lfo(t, rand(0.12, 0.2)); // on the filter's knob
    hand.connect(s.gain(600)).connect(filter.detune);
    s.follow(env, [[s.port.open, filter.detune]]);
    s.knock(t, oscs);
    return s.held(env, [...oscs, hand], 0.12, t);
  },

  // A game's singing voice: a square wave, thin at first, then full, with
  // vibrato that comes late. It steps between notes where glide slides.
  chip(s, t, f, v) {
    const env = s.strip({ pan: 0.05, echo: 0.6, reverb: 0.5 });
    const level = 0.1 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level * 1.25, t + 0.006);
    env.gain.setTargetAtTime(level, t + 0.006, 0.12);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.5, frequency: Math.max(1.5 * f, 1800 + 2200 * v) });
    s.follow(env, [[s.port.open, filter.detune]]);
    const [full, thin] = [s.wave(t, f, 'quarter', PULSES.quarter), s.wave(t, f, 'thin', PULSES.thin)];
    const [filled, bite] = [s.gain(0.3), s.gain(1.2)];
    filled.gain.setTargetAtTime(1, t + 0.02, 0.04);
    bite.gain.setTargetAtTime(0, t + 0.02, 0.04);
    full.connect(filled).connect(filter);
    thin.connect(bite).connect(filter);
    thin.stop(t + 0.5); // long gone by then
    const cents = s.gain(0);
    cents.gain.setTargetAtTime(11, t + 0.3, 0.2);
    s.follow(env, [[s.turns.fast.now, cents]]);
    cents.connect(full.detune);
    const more = s.stops(t, f);
    if (more) {
      const pulled = s.gain(0);
      s.lean(pulled.gain, t, (x) => Math.min(0.55, 0.35 * x));
      cents.connect(more.detune);
      more.connect(pulled).connect(filter);
    }
    filter.connect(env);
    return s.held(env, more ? [full, more] : [full], 0.18, t);
  },

  // Square waves that keep changing width, and a quiet octave twinkling on
  // the sixteenths. The two widths run in step, so they never cancel out.
  mosaic(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.3, 0.3), echo: 0.2, reverb: 0.8, duck: true });
    env.gain.setValueAtTime(0, t);
    env.gain.setTargetAtTime(0.082 * (0.5 + 0.5 * v), t, 0.1);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.6 });
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.setTargetAtTime(Math.max(1.2 * f, 650 + 600 * v), t, 0.25);
    s.follow(env, [[s.port.open, filter.detune]]);
    s.lean(filter.detune, t, opens);
    const drift = s.lfo(t, rand(0.16, 0.3));
    const oscs = [['square', 0.5, 0.35], ['thin', 0.9, -0.6]].map(([name, middle, amount]) => {
      const o = s.wave(t, f, name, PULSES[name]);
      const share = s.gain(middle);
      drift.connect(s.gain(amount)).connect(share.gain);
      o.connect(share).connect(filter);
      return o;
    });
    const high = s.osc(t, 'triangle', 2 * f);
    const twinkle = s.gain(0.1);
    const steps = s.lfo(t, 2 / s.beat, 'square');
    steps.connect(s.node('createBiquadFilter', { type: 'lowpass', frequency: 25 })).connect(s.gain(0.08)).connect(twinkle.gain);
    high.connect(twinkle).connect(filter);
    filter.connect(env);
    return s.held(env, [...oscs, high, drift, steps], 1.1, t);
  },

  // A blip: it hops up an octave, then rings on quietly as something rounder.
  blip(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.5, 0.5), echo: 0.9, reverb: 0.5 });
    const level = 0.4 + 0.6 * v;
    const bright = Math.max(2 * f, 1500 + 3000 * v);
    const dull = Math.max(1.2 * f, 700);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.14 * level, t + 0.004);
    env.gain.setTargetAtTime(0.035 * level, t + 0.03, 0.13);
    const o = s.wave(t, f, 'square', PULSES.square);
    const hop = (at) => {
      o.frequency.setValueAtTime(f / 2, at);
      o.frequency.setValueAtTime(f, at + 0.028);
    };
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.8, frequency: bright });
    filter.frequency.setValueAtTime(bright, t);
    filter.frequency.setTargetAtTime(dull, t + 0.03, 0.09);
    hop(t);
    s.strokes(t, env, 0.14 * level, 0.035 * level, 0.13, (at) => {
      hop(at);
      filter.frequency.setTargetAtTime(0.85 * bright, at, 0.0015);
      filter.frequency.setTargetAtTime(dull, at + 0.03, 0.09);
    });
    s.follow(env, [[s.port.open, filter.detune]]);
    o.connect(filter).connect(env);
    return s.held(env, [o], 0.25, t);
  },

  // Toy piano: little hammers on steel rods, and a lot of wood. Each rod was
  // cut by hand, so each key is a few cents out, always by the same amount.
  toy(s, t, f, v, note) {
    const env = s.strip({ pan: Math.max(-0.4, Math.min(0.4, Math.log2(f / 330) * 0.25)), echo: 0.4, reverb: 0.6 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.16 * (0.4 + 0.6 * v), t + 0.002);
    const long = Math.min(2, 400 / f + 0.6);
    const hard = Math.min(4, 2.4 ** s.spiky);
    const rod = f * 2 ** ((note * 5 % 9 - 4) / 1200);
    const oscs = s.tones(t, rod, [
      [1, 1, long], [2.98, 0.28 * (0.4 + 0.6 * v) * Math.min(2, 1.5 ** s.spiky), long * 0.6],
      [5.43, 0.16 * v * hard, 0.3], [8.9, 0.07 * v * hard, 0.12],
    ], env, true);
    s.burst(t, 0.035, { type: 'bandpass', frequency: 850, Q: 2 }, 0.35, env);
    s.burst(t, 0.012, { type: 'bandpass', frequency: 3200, Q: 1 }, 0.14 * v, env);
    return s.held(env, oscs, 0.35, t);
  },

  // Music box: the pin plucks once a beat for as long as it's held, slower
  // and slower as the spring runs down, though it never quite stops.
  box(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.45, 0.45), echo: 0.5, reverb: 0.8 });
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.12 * (0.4 + 0.6 * v), t + 0.003);
    const every = Math.max(0.4, Math.min(0.9, s.beat));
    const comb = s.gain(1);
    comb.gain.setValueAtTime(1, t);
    comb.gain.setTargetAtTime(0.12, t + 0.005, 0.28);
    const pins = s.lfo(t + every / 2, 1 / every, 'sawtooth'); // half a turn late, so it first starts over at `every`
    pins.frequency.setTargetAtTime(0.55 / every, t + 2 * every, 5);
    const again = s.gain(0);
    again.gain.setValueAtTime(0, t + every / 2);
    again.gain.linearRampToValueAtTime(0.65, t + 0.9 * every);
    pins.connect(s.node('createWaveShaper', { curve: PLUCKED })).connect(s.node('createBiquadFilter', { type: 'lowpass', frequency: 90, Q: 0.5 }))
      .connect(again).connect(comb.gain);
    const tines = [[1, 1], [2, 0.38], [3, 0.12 * v]].filter(([n]) => f * n < 9000).map(([n, level]) => {
      const o = s.osc(t, 'sine', f * n);
      o.connect(s.gain(level)).connect(comb);
      return o;
    });
    comb.connect(env);
    s.burst(t, 0.012, { type: 'bandpass', frequency: 4200, Q: 1.5 }, 0.2 * v, env);
    return s.held(env, [...tines, ...s.tones(t, f, [[6.27, 0.16 * v, 0.12]], env), ...s.clang(t, f, env), pins], 0.9, t);
  },

  // A string section: three players, two of them never quite with the first.
  // A jagged shape makes the bows tremble too.
  strings(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.2, 0.2), echo: 0.2, reverb: 0.8 });
    const level = 0.16 * (0.4 + 0.6 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level * 0.6, t + 0.05); // so short notes speak
    env.gain.linearRampToValueAtTime(level, t + 0.4);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.5 });
    filter.frequency.setValueAtTime(600, t);
    filter.frequency.setTargetAtTime(1300 + 1700 * v, t, 0.18);
    s.follow(env, [[s.port.open, filter.detune]]);
    const bows = s.gain(1);
    filter.connect(s.node('createBiquadFilter', { type: 'peaking', frequency: 480, Q: 1, gain: 3 })).connect(bows).connect(env);
    // The first is much the loudest, or they'd cancel out as they drift.
    const oscs = [[0, 0, 0.85], [-8, -0.7, 0.26], [7, 0.7, 0.2]].map(([cents, pan, share]) => {
      const o = s.osc(t, 'sawtooth', f, cents);
      o.connect(s.gain(share)).connect(s.node('createStereoPanner', { pan })).connect(filter);
      return o;
    });
    const deep = Math.min(1, 0.7 * Math.log2(220 / f)); // below A3 the cellos and basses join in, or it would be too thin to play the bass part
    if (deep > 0.05) {
      const basses = s.osc(t, 'sine', f);
      basses.connect(s.gain(0.5 * deep)).connect(bows);
      oscs.push(basses);
    }
    s.sway(env, s.turns.breath.now, oscs[1].detune, 6);
    s.sway(env, s.turns.breath.later, oscs[2].detune, 6);
    const rosin = s.breeze(t);
    const scrape = s.gain(0.4);
    scrape.gain.setValueAtTime(0.4, t);
    scrape.gain.setTargetAtTime(0.1, t, 0.1);
    rosin.connect(s.node('createBiquadFilter', { type: 'bandpass', frequency: Math.min(3500, f * 5), Q: 0.8 })).connect(scrape).connect(bows);
    s.lean(s.sway(env, s.turns.tremolo.now, bows.gain, 0), t, (x) => Math.min(0.45, 0.3 * x));
    s.tremble(env, t, oscs);
    return s.held(env, [...oscs, rosin], 0.7, t);
  },

  // Horns: the harder they're blown, the brighter, and pressing blows harder.
  horns(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.3, 0.1), echo: 0.2, reverb: 0.9 });
    const level = 0.18 * (0.35 + 0.65 * v);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.07);
    env.gain.setTargetAtTime(level * 0.8, t + 0.07, 0.3);
    const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.8 });
    const dark = Math.max(320, 1.6 * f);
    filter.frequency.setValueAtTime(0.7 * dark, t);
    filter.frequency.linearRampToValueAtTime(Math.min(7000, dark * (1 + 2.8 * v * v)), t + 0.09);
    filter.frequency.setTargetAtTime(Math.min(5000, dark * (0.8 + 1.5 * v)), t + 0.09, 0.25);
    s.follow(env, [[s.port.open, filter.detune]]);
    if (s.hand) {
      const blow = s.gain(1500);
      blow.connect(filter.detune);
      s.follow(env, [[s.hand.press, blow]]);
    }
    const oscs = [[0, 0.8], [6, 0.2]].map(([cents, share]) => {
      const o = s.osc(t, 'sawtooth', f, cents);
      o.detune.setValueAtTime(cents - 40, t); // lips find the note
      o.detune.setTargetAtTime(cents, t, 0.025);
      o.connect(s.gain(share)).connect(filter);
      return o;
    });
    filter.connect(env);
    s.tremble(env, t, oscs);
    return s.held(env, oscs, 0.35, t);
  },

  // Harp: soft fingers near the middle of a long string.
  harp: (s, t, f, v) => string(s, t, f, v, {
    name: 'harp', harmonics: { 1: 1, 2: 0.5, 3: 0.3, 4: 0.12, 5: 0.1, 6: 0.04 }, level: 0.135, rest: 0.3, fade: Math.min(1.1, 200 / f + 0.25),
    open: 4 + 5 * v, close: 1.8, dull: 0.35, finger: [0.03, { type: 'lowpass', frequency: 900 }, 0.12], release: 1.1, echo: 0.3, reverb: 0.8,
  }),

  // Lute: a plectrum near the bridge, on pairs of strings over a small body.
  lute: (s, t, f, v) => string(s, t, f, v, {
    name: 'lute', harmonics: { 1: 0.6, 2: 0.7, 3: 0.62, 4: 0.48, 5: 0.32, 6: 0.15, 8: 0.12, 9: 0.18, 10: 0.2, 11: 0.17, 12: 0.1 }, level: 0.12, rest: 0.25, fade: Math.min(0.45, 60 / f + 0.15),
    open: 7 + 9 * v, close: 3, dull: 0.1, finger: [0.014, { type: 'bandpass', frequency: 3000, Q: 1 }, 0.5 * v], release: 0.35, echo: 0.5, reverb: 0.5, pair: 6, twang: 30,
  }),

  // Struck bronze: a bar when it's high, a gong that blooms when it's low. Two
  // tones a few beats a second apart make it shimmer.
  gong(s, t, f, v) {
    const env = s.strip({ pan: rand(-0.5, 0.5), echo: 0.4, reverb: 0.8 });
    const big = Math.max(0, Math.min(1, Math.log2(420 / f) / 1.5)); // 0 from G#4 up, 1 from D3 down
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.1 * (0.4 + 0.6 * v), t + 0.003 + 0.02 * big);
    const ring = 1 + 2.5 * big;
    const pair = [[0, 1], [2.2 + 1.6 * (1 - big), 0.24]].map(([apart, share]) => {
      const o = s.osc(t, 'sine', f + apart);
      const g = s.gain(share);
      g.gain.setTargetAtTime(share * 0.4, t + 0.02, ring);
      o.connect(g).connect(env);
      return o;
    });
    const metal = s.tones(t, f, big > 0.5
      ? [[1.52, 0.16, 1.6], [2.03, 0.3 * v, 2.4], [2.74, 0.22 * v, 1.4], [4.2, 0.16 * v * v, 0.7]]
      : [[2.76, 0.32 * v, 0.8], [5.4, 0.2 * v * v, 0.3]], env);
    s.burst(t, 0.025, { type: 'bandpass', frequency: 1200 + 1400 * (1 - big), Q: 1 }, 0.25 * v, env);
    return s.held(env, [...pair, ...metal, ...s.clang(t, f, env)], 1.8, t);
  },

  // Drum kits. General MIDI numbers: 36 kick, 37 rim, 38 snare, 42 hat, 46 open hat, 70 shaker.
  brush: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [95, 44, 0.05, 0.4, 0.42], click: 0, snare: { type: 'bandpass', frequency: 2400, Q: 0.5 }, snareLen: 0.22, snareLevel: 0.12, body: 0,
    hat: { type: 'bandpass', frequency: 6500, Q: 0.7 }, hatLen: 0.06, hatLevel: 0.05, reverb: 0.35,
  }),
  dusty: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [130, 50, 0.045, 0.3, 0.62], click: 0.12, snare: { type: 'bandpass', frequency: 1700, Q: 0.6 }, snareLen: 0.16, snareLevel: 0.36, body: 0.2,
    hat: { type: 'bandpass', frequency: 7000, Q: 0.9 }, hatLen: 0.045, hatLevel: 0.12, reverb: 0.15,
  }),
  machine: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [170, 46, 0.05, 0.42, 0.7], click: 0.2, snare: { type: 'highpass', frequency: 1300, Q: 0.5 }, snareLen: 0.18, snareLevel: 0.24, body: 0.14,
    hat: { type: 'highpass', frequency: 8500, Q: 0.7 }, hatLen: 0.035, hatLevel: 0.1, reverb: 0.22,
  }),
  skin: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [120, 72, 0.03, 0.28, 0.5], click: 0.06, snare: { type: 'bandpass', frequency: 1500, Q: 1.2 }, snareLen: 0.07, snareLevel: 0.2, body: 0.28, skin: [330, 255, 0.02, 0.1],
    hat: { type: 'bandpass', frequency: 5200, Q: 1.2 }, hatLen: 0.07, hatLevel: 0.07, reverb: 0.12,
  }),
  metal: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [78, 48, 0.08, 0.7, 0.45], click: 0, snare: { type: 'bandpass', frequency: 3800, Q: 0.8 }, snareLen: 0.38, snareLevel: 0.07, body: 0,
    hat: { type: 'bandpass', frequency: 7800, Q: 14 }, hatLen: 0.09, hatLevel: 0.25, reverb: 0.6,
  }),
  live: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [110, 58, 0.03, 0.22, 0.6], click: 0.08, snare: { type: 'bandpass', frequency: 2100 * (0.7 + 0.5 * v), Q: 0.45 }, snareLen: 0.2, snareLevel: 0.3, body: v < 0.4 ? 0 : 0.26,
    rattle: [0.11, { type: 'highpass', frequency: 4500 }, 0.12 * v], hat: { type: 'highpass', frequency: 6500 }, hatLen: 0.04 + 0.05 * v, hatLevel: 0.22, cymbal: true, reverb: 0.3,
  }),
  break: (s, t, f, v, n) => drum(s, t + (n === 38 ? 0.012 : n === 42 ? rand(0, 0.006) : 0), v, n, { // a little behind the beat
    kick: [150, 62, 0.035, 0.2, 0.75], click: 0.16, snare: { type: 'bandpass', frequency: 1250, Q: 0.8 }, snareLen: 0.13, snareLevel: 0.42, body: 0.32,
    rattle: [0.008, { type: 'bandpass', frequency: 3200 }, 0.3 * v], hat: { type: 'bandpass', frequency: 5200, Q: 1.1 }, hatLen: 0.05, hatLevel: 0.11, grit: 0.3 + 0.4 * v, reverb: 0.1,
  }),
  gated: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [190, 52, 0.04, 0.3, 0.68], click: 0.28, snare: { type: 'bandpass', frequency: 1900, Q: 0.5 }, snareLen: 0.12, snareLevel: 0.3, body: 0.3, skin: [260, 165, 0.05, 0.2],
    gate: [0.24, { type: 'bandpass', frequency: 1500, Q: 0.4 }, 0.13], hat: { type: 'highpass', frequency: 7500 }, hatLen: 0.05, hatLevel: 0.3, cymbal: true, reverb: 0.3,
  }),
  club: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [210, 48, 0.035, 0.5, 0.68], click: 0.1, snare: { type: 'bandpass', frequency: 1300, Q: 1.1 }, snareLen: 0.2, snareLevel: 0.8, body: 0, clap: 1.4,
    hat: { type: 'highpass', frequency: 9000 }, hatLen: 0.06, hatLevel: 0.09, reverb: 0.25,
  }),
  bits: (s, t, f, v, n) => drum(s, t, v, n, { // driven until its waves are nearly square
    kick: [260, 52, 0.07, 0.24, 0.95], click: 0.05, snare: { type: 'bandpass', frequency: 1900, Q: 0.5 }, snareLen: 0.14, snareLevel: 1, body: 0.2, skin: [420, 190, 0.04, 0.06],
    hat: { type: 'bandpass', frequency: 6000, Q: 0.8 }, hatLen: 0.04, hatLevel: 0.4, cymbal: true, grit: 0.7, reverb: 0.08,
  }),
  tin: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [165, 84, 0.03, 0.2, 0.55], click: 0.1, snare: { type: 'bandpass', frequency: 2900, Q: 1.4 }, snareLen: 0.09, snareLevel: 0.3, body: 0.24, skin: [520, 430, 0.02, 0.09],
    rattle: [0.13, { type: 'bandpass', frequency: 5200, Q: 2 }, 0.16 * v], hat: { type: 'bandpass', frequency: 6800, Q: 6 }, hatLen: 0.08, hatLevel: 0.7, cymbal: true, reverb: 0.2,
  }),
  grand: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [92, 41, 0.07, 0.75, 0.68], click: 0.07, snare: { type: 'bandpass', frequency: 2000, Q: 0.4 }, snareLen: 0.36, snareLevel: 0.24, body: 0.2, skin: [260, 190, 0.02, 0.14],
    rattle: [0.16, { type: 'highpass', frequency: 3800 }, 0.1 * v], hat: { type: 'highpass', frequency: 5500 }, hatLen: 0.16, hatLevel: 0.16, cymbal: true, reverb: 0.55,
  }),
  gongs: (s, t, f, v, n) => drum(s, t, v, n, {
    kick: [135, 64, 0.04, 0.42, 0.55], click: 0.05, snare: { type: 'bandpass', frequency: 1650, Q: 9 }, snareLen: 0.3, snareLevel: 0.5, body: 0.21, skin: [470, 395, 0.09, 0.34],
    hat: { type: 'bandpass', frequency: 6100, Q: 22 }, hatLen: 0.12, hatLevel: 0.3, reverb: 0.3,
  }),
};

// spikiness sums up a shape: 0 for a circle, about 0.2 for a square, 0.5 for a
// triangle and 1 for a star. Ragged things, as cameras see, ripple in many ways
// at once, and count for less than a clear shape does.
function spikiness({ edge, ripple }) {
  const r = ripple.slice(1).map((v) => Math.max(0, v - 0.04));
  const sum = r.reduce((a, b) => a + b, 0);
  const clear = Math.max(0, Math.min(1, ((sum ? Math.max(...r) / sum : 0) - 0.25) / 0.35));
  return Math.min(1, edge / 0.74) * (0.5 + 0.5 * clear);
}

// opens is how far a spiky shape opens a pad's filter, in cents.
const opens = (x) => Math.min(2400, 1370 * x);

function swell(s, t, f, v, { spread, open, attack, release, level, waves }) {
  const env = s.strip({ reverb: 0.8, duck: true });
  env.gain.setValueAtTime(0, t);
  env.gain.setTargetAtTime(level * (0.5 + 0.5 * v), t, attack / 2.5);
  const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.6 });
  filter.frequency.setValueAtTime(open * 0.35, t);
  filter.frequency.setTargetAtTime(open * (0.7 + 0.5 * v), t, attack);
  const drift = s.node('createOscillator', { frequency: rand(0.07, 0.16) }); // never quite still
  const depth = s.gain(open * 0.25);
  drift.connect(depth).connect(filter.frequency);
  drift.start(t);
  const oscs = [-1, -0.45, 0.4, 1].map((side) => {
    const o = s.osc(t, waves, f, side * spread + rand(-1.5, 1.5));
    o.connect(s.node('createStereoPanner', { pan: side * 0.8 })).connect(filter);
    return o;
  });
  s.follow(env, [[s.port.open, filter.detune]]);
  s.lean(filter.detune, t, opens);
  if (waves === 'triangle') { // these have little up there to let through
    const bright = s.gain(0);
    s.lean(bright.gain, t, (x) => Math.min(0.9, 0.6 * x));
    const saw = s.osc(t, 'sawtooth', f);
    saw.connect(bright).connect(filter);
    oscs.push(saw);
  }
  filter.connect(env);
  return s.held(env, [...oscs, drift], release, t);
}

// string is one plucked string, or a pair tuned close together: bright where
// it's plucked, then darker as it rings.
function string(s, t, f, v, { name, harmonics, level, rest, fade, open, close, dull, finger, release, echo, reverb, pair = 0, twang = 0 }) {
  const env = s.strip({ pan: Math.max(-0.45, Math.min(0.45, Math.log2(f / 330) * 0.3)), echo, reverb });
  const peak = level * (0.4 + 0.6 * v);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.003);
  env.gain.setTargetAtTime(peak * rest, t + 0.006, fade);
  const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 0.6 });
  const [bright, dark] = [Math.min(9000, f * open), Math.max(500, Math.min(5000, f * close))];
  filter.frequency.setValueAtTime(bright, t);
  filter.frequency.setTargetAtTime(dark, t + 0.004, dull);
  s.strokes(t, env, peak, peak * rest, fade, (at) => {
    filter.frequency.setTargetAtTime(0.85 * bright, at, 0.0015);
    filter.frequency.setTargetAtTime(dark, at + 0.008, dull);
  });
  s.follow(env, [[s.port.open, filter.detune]]);
  const oscs = (pair ? [[0, 0.75], [pair, 0.25]] : [[0, 1]]).map(([cents, share]) => {
    const o = s.wave(t, f, name, harmonics);
    o.detune.setValueAtTime(cents + twang * v, t); // a hard pluck stretches the string
    o.detune.setTargetAtTime(cents, t, 0.03);
    o.connect(s.gain(share)).connect(filter);
    return o;
  });
  filter.connect(env);
  s.burst(t, ...finger, env);
  return s.held(env, oscs, release, t);
}

function low(s, t, f, v, { attack, bite, open, release, level }) {
  const env = s.strip({ duck: true });
  s.punch(env, t, attack, level * (0.55 + 0.45 * v), 0.55 / (0.55 + 0.45 * v), 0.8);
  const filter = s.node('createBiquadFilter', { type: 'lowpass', Q: 1 });
  const dig = 0.5 + 0.7 * v; // harder is brighter
  s.dig(filter, t, open * (1 + 2 * bite) * dig, open * dig, 0.15);
  const oscs = [s.osc(t, 'sine', f)];
  oscs[0].connect(env);
  // Overtones, so it can be heard on laptop and phone speakers.
  const upper = s.osc(t, bite ? 'sawtooth' : 'triangle', bite ? f : f * 2, 4);
  s.follow(env, [[s.port.open, filter.detune]]);
  upper.connect(s.gain(bite || 0.18)).connect(filter).connect(env);
  oscs.push(upper);
  s.knock(t, oscs);
  return s.held(env, oscs, release, t);
}

function drum(s, t, v, note, k) {
  s.hand = null; // drums don't bend
  // Spikier is tighter, higher at the start and a touch louder, to make up for it.
  const x = s.spiky;
  const shorter = (long, least) => Math.max(Math.min(long, least), long * 0.6 ** x);
  const higher = (filter, most) => ({ ...filter, frequency: Math.max(filter.frequency, Math.min(most, filter.frequency * 1.3 ** x)) });
  const louder = Math.min(1.35, 1.15 ** x);
  const env = s.strip({ pan: note === 42 || note === 46 ? 0.2 : 0, reverb: note === 36 ? 0.04 : k.reverb });
  env.gain.setValueAtTime(v * s.kit.drums, t);
  let to = env;
  if (k.grit) { // the whole kit through a hot preamp
    to = s.gain(k.grit);
    to.connect(s.node('createWaveShaper', { curve: SOFT_CLIP })).connect(s.node('createBiquadFilter', { type: 'lowpass', frequency: 6000 })).connect(s.gain(0.6)).connect(env);
  }
  let last;
  if (note === 36) {
    const [from, down, drop, long, level] = k.kick;
    last = s.thump(t, from * 1.3 ** x, down, drop, shorter(long, 0.14), level * Math.min(1.25, 1.1 ** x), to);
    if (k.click + x) s.burst(t, 0.012, { type: 'bandpass', frequency: 2500, Q: 0.7 }, k.click + 0.1 * x, to);
    s.makeWay(t, v);
  } else if (note === 38) {
    const snare = higher(k.snare, 5000);
    if (k.clap) for (const late of [0, 0.011, 0.021]) s.burst(t + late, 0.012, snare, k.clap * louder, to); // hands never land together
    last = s.burst(t + (k.clap ? 0.031 : 0), shorter(k.snareLen, 0.07) * rand(0.9, 1.1), snare, k.snareLevel * louder, to);
    if (k.gate) last = s.slam(t, shorter(k.gate[0], 0.1), higher(k.gate[1], 5000), k.gate[2] * louder, to); // it ends last
    if (k.body) s.thump(t, ...(k.skin || [230, 170, 0.03, 0.12]), k.body, to);
    if (k.rattle) s.burst(t, ...k.rattle, to);
  } else if (note === 37) { // the stick on the rim
    last = s.thump(t, 1150, 820, 0.006, 0.05, 0.22, to);
    s.burst(t, 0.018, { type: 'bandpass', frequency: 2600, Q: 2 }, 0.3, to);
  } else if (note === 70) { // a shaker, the same in every kit: beads leave one side, then land on the other
    s.burst(t, 0.03, { type: 'bandpass', frequency: 5200, Q: 0.8 }, 0.22, to);
    last = s.burst(t + 0.022, 0.07, { type: 'bandpass', frequency: 7200, Q: 0.7 }, 0.5, to);
  } else if (note === 46) { // the hat, open
    last = s.burst(t, Math.max(0.16, Math.min(0.32, k.hatLen * 5)), k.hat, k.hatLevel, to, k.cymbal ? s.ride : undefined);
  } else {
    last = s.burst(t, shorter(k.hatLen, 0.025) * rand(0.7, 1.3), higher(k.hat, 10000), k.hatLevel * louder, to, k.cymbal ? s.ride : undefined);
  }
  last.addEventListener('ended', env.letGo);
}

// scratches is one turn of a scratched record.
function scratches(ctx) {
  const buf = ctx.createBuffer(1, 1.8 * ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let k = 0; k < 12; k++) {
    const [at, level] = [Math.floor(rand(0, 1.79) * ctx.sampleRate), rand(0.1, 1)];
    for (let i = 0; i < 0.001 * ctx.sampleRate; i++) d[at + i] = level * (Math.random() * 2 - 1);
  }
  return buf;
}

// drips is how loud a dripping sound is over eight seconds.
function drips(ctx) {
  const rate = 8000;
  const buf = ctx.createBuffer(1, 8 * rate, rate);
  const d = buf.getChannelData(0);
  for (let at = rand(0.25, 1.1); at < 7.2; at += rand(0.25, 1.1)) {
    const [level, fade] = [rand(0.3, 1), rand(0.05, 0.12)];
    for (let i = 0; i < 0.6 * rate; i++) {
      const x = i / rate;
      const v = level * (x < 0.003 ? x / 0.003 : Math.exp(-(x - 0.003) / fade));
      const j = Math.floor(at * rate) + i;
      if (j < d.length) d[j] = Math.max(d[j], v);
    }
  }
  return buf;
}

// crumbs is how far a worn tape's loudness drops, over ten seconds.
function crumbs(ctx) {
  const rate = 8000;
  const buf = ctx.createBuffer(1, 10 * rate, rate);
  const d = buf.getChannelData(0);
  for (let at = rand(0.35, 0.9); at < 9.3; at += rand(0.35, 0.9)) {
    const [depth, back] = [rand(0.2, 0.5), rand(0.04, 0.12)];
    for (let i = 0; i < (0.015 + back) * rate; i++) {
      const x = i / rate;
      d[Math.floor(at * rate) + i] = -depth * (x < 0.015 ? x / 0.015 : 1 - (x - 0.015) / back);
    }
  }
  return buf;
}

// cymbal is metal: a little noise, and square waves that don't agree.
function cymbal(ctx) {
  const buf = ctx.createBuffer(1, 0.3 * ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0);
  const tones = [205, 304, 370, 523, 540, 800];
  for (let i = 0; i < d.length; i++) {
    const ring = tones.reduce((sum, f) => sum + (i * f / ctx.sampleRate % 1 < 0.5 ? 1 : -1), 0) / tones.length;
    d[i] = 0.15 * (Math.random() * 2 - 1) + 0.85 * ring;
  }
  return buf;
}

function noise(ctx, seconds) {
  const buf = ctx.createBuffer(1, seconds * ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

// roomSound is a reverb: noise that fades out and loses its brightness on the
// way, different in each ear.
function roomSound(ctx, seconds) {
  const rate = ctx.sampleRate;
  const n = Math.floor(seconds * rate);
  const wait = Math.floor(0.018 * rate);
  const buf = ctx.createBuffer(2, n + wait, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let smooth = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      const bright = 0.05 + 0.4 * (1 - x) ** 3;
      smooth += bright * (Math.random() * 2 - 1 - smooth);
      d[i + wait] = smooth * Math.exp(-6 * x) * Math.min(1, i / (0.01 * rate));
    }
  }
  return buf;
}
