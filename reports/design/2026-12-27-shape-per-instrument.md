# What shape means to each instrument

> Sound designer (an AI agent), 2026-12-27. The report as delivered; the app has changed since.
>
> **Built**, with these changes after measuring: the solo organ’s and soft voices’ additions are quieter than specified, because they got too loud at 200%. The electric pianos’ extra tones last longer and the worn loop gets more buzz, because the changes barely registered. Results: `../measurements/2026-12-27-shapes.md`.

**Basis.** I read synth.js, shape.go, worker.js, platform.js and cmd/browser/main.go. I simulated 11 sounds, the stops on one organ note, and part of the drums offline, with approximated filters. "Sim" marks those numbers. Nothing here has been heard. "EAR" marks what the user should judge.

## Do these first

**1. Send shapes before notes.** The new-object delay is only message order. In `worker.js`, `chroma.frame` and `chroma.scan` call `onMidi` while running, and `objects` is posted after they return.
- Queue `onMidi` messages during those two calls. Post `objects` first, then the queue in order, using `finally` so a crash can't lose note-offs.
- MIDI sent outside those calls (timer ticks) posts directly, as now.
- This should let every rule be set at note start. If a look is still missing, use x = 0, today's sound.

**2. Use one number, x, in every rule.**
```
r = ripple.map(v => max(0, v - 0.04))
clean = max(r[1..7]) / sum(r[1..7])        // 0 if the sum is 0
regular = clamp((clean - 0.25) / 0.35, 0, 1)
p = min(1, edge / 0.74) * (0.5 + 0.5 * regular)
x = p * shapely                             // 0..2
```
- At 100%: circle 0, square about 0.22, triangle about 0.51, star 1.
- `regular` is the camera protection. Named shapes have one dominant ripple. An L-shape, my stand-in for a ragged object, has several and lands near 0.67 instead of 1. The 0.25/0.35 thresholds need checking on real camera outlines.
- At x = 0 every formula below gives today's sound, so a circle is the stock sound.
- In `outlines()`, average edge and ripple per object (time constant about 0.2 s; take the first sighting raw).

**3. Remove the live waveshaper.** Delete `into`, `corners`, their two filters and the shaper from `strip`, and the curve swap from `dress`. That removes the swap clicks and saves about 6 nodes a voice. `overtones()` can go. Keep `port.edge` and its SOFT_CLIP shaper: they belong to wires.

**4. Live hook.** An instrument may set `s.dressed.lean = (x, t) => …` after `strip`. Call it once at note start and again only when x has moved more than 0.08. It may only call `setTargetAtTime` on AudioParams.

## Families, in menu order

These change the provisional SOUND_GROUPS, because one rule must fit each whole group.

| Group | Sounds | UI sentence |
|---|---|---|
| Pianos & keys | felt, keys, wurli, bolt | Rounder is a softer touch; spikier hits the keys harder. |
| Organs & solo synth | organ, shout, glide | Corners pull out more stops: a triangle adds the 3rd, a star the 5th. |
| Voices & pads | choir, wide, loop | Rounder is hazy and dark; spikier opens up bright. |
| Winds & strings | flute, reed, breath, bow, bowed | A smooth edge holds steady; a jagged one trembles. |
| Bells & mallets | bell, glass, glow, leaf, roll | Rounder rings pure; spikier clangs like metal. |
| Plucks | pluck, thumb, drop | Count the bumps: a triangle plucks three times, a star five. |
| Bass | sub, round, growl, finger, upright, clay | Rounder is long and smooth; spikier is short and punchy. |
| Drums | all seven kits | Rounder drums boom; spikier ones crack. |

**Code unlike its family**
- `glow` and `roll` hold after the strike.
- `drop` already repeats by itself.
- `bolt` is already clanky.
- `choir` is made of triangle waves, so opening its filter alone does almost nothing.
- `reed` has no lasting breath noise, so "breathier" would need new nodes.
- `glide` is a lead, not an organ.
- `bowed` is played as a pad but has no filter.

## Rules

v, f and level are as in the code. "Start" means fixed for that note.

| Family | Rule | When |
|---|---|---|
| Keys | **felt**: 2nd partial × min(2.2, 1.6^x); 3rd to 5th × min(6, 3^x); attack 0.009 × 0.5^x s; thud filter 700 × 2^min(x, 1.5) Hz. **bolt**: partial `a` × min(2.2, 1.6^x); `b` and 6.6 × min(6, 3^x). **keys**: 7f tine level 0.06v + min(0.35, 0.22x); 2f × min(3, 1.9^x). **wurli**: add partial [5, min(0.5, 0.32x), 0.25 s]. Leave FM depths alone. | Start |
| Organs | One extra oscillator at f with a PeriodicWave: harmonics 2..8 = r[n-1] / sum(r). Its gain is min(0.9, 0.6x) into the filter (organ), the same into the filter after the shaper (shout), or min(0.55, 0.35x) straight to env (glide). It must follow glide's portamento and vibrato. No oscillator if sum(r) = 0. | Wave: start. Gain: live, 0.15 s |
| Pads | `filter.detune` = min(2400, 1370x) cents, in `swell()` and `loop`. **choir** also gets a sawtooth at f into the filter, gain min(1.5, 0.9x). | Live, 0.15 s |
| Winds | One gain from `s.turns.breath.now` to every pitched oscillator's detune: min(45, 28x) cents, starting at t + 0.05, on top of today's vibrato. | Live, 0.15 s |
| Bells | If x > 0.05, add to `tones`: [2.41, min(0.5, 0.36x), 0.9 s] and [3.89, min(0.4, 0.28x), 0.5 s]. Same pair for all five, tail off. | Start |
| Plucks | n = the strongest of ripples 2..6 if x > 0.1 and that r > 0.03, else 1. Extra strokes k = 1..n-1, every beat/6 (held to 0.08–0.12 s). On env: target 0.15 × peak from 12 ms before (tc 4 ms); at the stroke, target min(0.95, 0.8 × shapely) × peak (tc 1.5 ms); 8 ms later, back to the note's own decay. **pluck**: also reset its filter to 85% of its start. | Start |
| Bass | See below. | Start |
| Drums | See below. | Start |

**Plucks.** Store the beat length in `setRoom`. `thumb` and `drop` have a flat env, so they return to peak × 0.8 rather than a decay. `held()` already cancels strokes that haven't happened yet.

**Bass** (`low`, `finger`, `upright`, `clay`):
- attack a × 0.2^x, at least min(a, 0.004) s
- peak × min(1.3, 1.15^x)
- sustain, as a share of the original peak: max(min(own, 0.22), own × 0.6^x)
- decay time constant max(0.09, own × 0.2^x) s
- opening filter frequency × min(4, 2.2^x), and its time constant max(0.05, own × 0.6^x), for `low` and `finger`
- pitch drop: detune starts at min(900, 500x) cents and falls to 0 with tc 0.015 s

Put the drop on **every** pitched oscillator, modulators included. On the sine alone, growl lost about 4 dB in the sim because its two waves partly cancelled. `finger` already automates detune when v > 0.7, so choose one or the other there.

**Drums** (`drum()`):
- **Kick:** start pitch × 1.3^x; length max(min(own, 0.14), own × 0.6^x); level × min(1.25, 1.1^x); click + 0.1x. The end pitch stays, so the low end stays.
- **Snare:** length × 0.6^x, at least 0.07 s; filter × 1.3^x up to 5 kHz; level × min(1.35, 1.15^x). Body and rattle unchanged.
- **Hat:** the same, but at least 0.025 s and up to 10 kHz.
- Never lower a filter already above its cap, or lengthen a sound already below its minimum.

## Tall

- **Organs, pads, winds:** keep the swell (40% at least). Use a dead zone of 0.03 and tc 0.05 s.
- **Bells and mallets:** full level at the strike. After 0.3 s follow `tall`, down to 60% at least, tc 0.15 s. This suits `roll` and `glow`.
- **Keys, plucks, bass, drums:** ignore it. The note starts at the shape's thin edge, so today the attack is the part that gets turned down. This also drops the bass dip to 75%.

## Long-held notes

- **Bass** settles to a floor and stays: about 8 dB under its peak for a star at 100%, 12 dB at 200% (sim).
- **Plucks** play their strokes once, then keep today's quiet tail.
- **Bells** lose the clang and keep the pure tone.
- Don't re-pluck held notes automatically. Repeats already do that.

## Checks, circle to star at 100% (200% in brackets)

Measure one dry note at fixed velocity with `rand` fixed. "Loudness" is the loudest 100 ms.

| Family | Measure | Expect |
|---|---|---|
| Bass | Level at 0.3–0.4 s against loudest 100 ms | round −1 → −6 dB (−11) |
| Bass | Loudness change; fundamental | within 1 dB; still the strongest partial after 50 ms |
| felt | Spectral centre, first 170 ms, at 330 Hz | 349 → 403 Hz (510); loudness +0.5 dB (+1.7) |
| keys, wurli | Level at 7f; at 5f | clearly up; the centre moves only 4–8% |
| Bells | Level at 2.41f against f | none → about −9 dB (−6) |
| Pads | wide: centre at 1 s. choir: 2f against f | 615 → 793 Hz (862). −60 → −17 dB (−14) |
| Organs | Level at 3f, 4f or 5f for triangle, square, star | that one rises; loudness +1 dB (+2) |
| Winds | Peak pitch swing added | 0 → ±28 cents (±45) |
| Plucks | Onsets in a 5 ms envelope | 1, 4, 3, 5 for circle, square, triangle, star |
| Kick | Time to fall 20 dB | machine 0.26 → 0.17 s (0.10); loudness within 1.2 dB |
| Snare, hat | Time to fall 20 dB | about a third shorter; up to 3 dB quieter at 200% |

Also:
- Repeat the 16-star wobble test. Clicks should match Shape 0%.
- Check that Shape 0% matches today's Shape 0% output.

## Risks and candour

- **Camera "clipping".** Your measurement (13 clicks/s, none at 0%, peaks near half scale) points to curve swaps, not overload. The user's guess is close: it's the outlines changing every frame, more than their being irregular. Item 3 removes that cause; confirm it on a real camera.
- **Plucks are the boldest idea. EAR.** They may clutter a busy picture. The default 300 ms pulse fits only about three strokes. In the sim, strokes stood out by only 1.5–5 dB, so they may need a deeper dip. If it annoys, use the bass rule without the pitch drop.
- **Keys are the subtlest family. EAR.** `bolt` hardly needs shape. I avoided raising FM depth because the fundamental comes and goes unpredictably.
- **Bass pitch drop. EAR.** Too much sounds like a tom. If so, halve 500 first.
- **Bells. EAR.** The clang is deliberately out of tune. If chords turn sour, lower 0.36 and 0.28.
- **Winds.** They tremble in step because they share one LFO. 45 cents is wide, and short pulses barely show it.
- **Hats.** The effect is small. I'd accept that.
- **Not needed:** box width and height.
- **MIDI output** gets none of this.

**Build order:** the first section, then bass, drums and keys, then pads, winds and organs, then bells and plucks.

**Repo state.** By mistake one of my shell commands created an empty file, `instrument/scene/zz_nope`, and deleted it at once. Nothing remains of it. The `browser/platform.js` change in git status is not mine. The simulations are `sim.js`, `sim2.js`, `sim3.js` and `ripple.js` in `(scratch folder, not kept)/sounddesign/`.
