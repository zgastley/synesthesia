# Sound packs: games and toys

> Sound designer, games and toys (an AI agent), 2026-12-27. The report as delivered; the app has changed since. Tested in simulated phones and offline renders, not on a real phone or by ear.
>
> What came of it: Arcade and Attic were added.

Two packs, Arcade and Attic, are written and pass my offline render checks. I can't hear them: everything below is measured or read from code.

**File:** `pack.js`
- Six labelled parts say where each goes in `synth.js`. Existing functions and `drum()` don't change; the only edit to existing lines is adding ids to the `FAMILIES` lists.
- `build.mjs` beside it splices that exact text into a copy, `synth.js`, which is what I tested.

## Packs
- **Arcade**: "Singing square waves, blips and crunchy drums from an old game". Dry, forward and pumping, for hooks and busy scenes. Parts: mosaic, chip, round, blip, glass, bits.
- **Attic**: "A music box, a toy piano and tin drums, found under the roof". Small and slightly wobbly, for slow, tender scenes. Parts: reed, toy, clay, box, leaf, tin.

## New instruments (5) and kits (2)
- **chip**, "Game voice" (Organs and solo synth): a square wave, thin at first, then full, with late vibrato. It steps between notes where `glide` slides. Corners add stops.
- **mosaic**, "Square pad" (Voices and pads): slowly changing pulse width, plus a quiet octave twinkling on sixteenths. Its two waves run in step, so they can't cancel.
- **blip**, "Blip" (Plucks): hops up an octave, then rings on quietly. A triangle strikes three times, a star five.
- **toy**, "Toy piano" (Pianos and keys): steel rods and wooden knock. Each key is up to 4 cents out, always by the same amount.
- **box**, "Music box" (Bells and mallets): while held, it re-plucks once a beat, slowing as the spring runs down, but never stopping.
- **bits**, "Drums: game"; **tin**, "Drums: tin toys".

## Measurements
Dry notes at velocity 100. Loudness is the loudest 100 ms at notes 48 / 67 / 91. Brightness is the spectral centre at note 67.

| Sound | Peak | Loudness, dB | Siblings at 67, dB | Held 2–6 s, against loudest | Pitch error, cents | Circle → star, Hz |
|---|---|---|---|---|---|---|
| chip | 0.21 | -22.7 / -22.6 / -22.8 | -28.4 to -20.3 | -2.0 to -1.5 dB | 0.1 | 779 → 1066 |
| mosaic | 0.16 | -24.7 / -24.7 / -24.8 | -29.1 to -21.4 | -1.7 to +1.0 dB | ≤0.2 | 471 → 694 |
| blip | 0.14 | -21.6 / -21.5 / -21.3 | -24.6 to -19.7 | about -10 dB, flat | ≤0.3 | adds strokes, not brightness |
| toy | 0.19 | -20.2 / -20.3 / -20.7 | -20.7 to -15.3 | about -12 dB tail | ≤3.9 (intended) | 434 → 505 |
| box | 0.14 | -23.2 / -23.1 / -23.1 | -28.2 to -22.3 | -16 to -7 dB (plucks) | 0.0 | 449 → 538 |

- **Clicks:** I found none.
  - After release, chip, mosaic and blip are no rougher than while sounding.
  - toy and box show a small kink on low notes, about -90 dB, the same as felt, thumb and glass.
  - Notes stopped after 30 ms start like full ones.
- **Bend and press:** a two-semitone bend lands within 1 cent on all five, and press brightens them all.
- **Aliasing:** strays are at least 79 dB down for chip and blip up to note 96. For mosaic they are about 60 dB down, probably its own movement.
- **CPU** (30 held voices, 5 s of sound): blip 500 ms, chip 541, toy 700, mosaic 886, box 915. Existing sounds take 543 to 1118.
- **Drums, loudest 30 ms:** all four fall within the range of existing kits.
  - Kicks: bits -4.3 dB, tin -6.6.
  - Snares: bits -11.4, tin -13.9.
- **Whole band through each room:** Arcade -16.6 dB, Attic -17.7. Existing packs run -17.9 to -16.1.

**Fixed along the way:** mosaic's level sagged on high notes and a star barely opened it. The bits snare was too loud and too much like a tom, and the tin hats were too quiet.

## Known weaknesses
- mosaic barely responds to shape on low notes (251 → 275 Hz at note 48).
- chip barely brightens for a star on very high notes, because the added stop is filtered out.
- box and mosaic take their tempo when the note starts, so a tempo change mid-note isn't followed. box drifts off the beat on purpose.
- The bits snare gets duller, not crisper, for a star (1228 → 555 Hz), because its noise shortens and its body doesn't. Several existing kits do this too.
- I used the fifth instrument on the pad, so Arcade borrows `round` for bass, which Tape and Timber also use. A stepped-triangle chip bass is the obvious next addition.
- I didn't test an outline changing shape mid-note, or wires. Both use the existing hooks.

## Needs human ears, most doubtful first
1. blip's octave hop: charming or cheap, especially a star's five in a row. If cheap, delete the two `hop` calls.
2. mosaic's twinkle over long holds. If it nags, lower both `0.1` and `0.08`.
3. box running down against a steady beat.
4. Whether toy sounds like a toy piano rather than a kalimba.
5. chip's edge on phone speakers. If harsh, lower the `1800` in its filter.
6. The bits kick's long pitch drop.

I made no project edits and ran no server; the headless Chromes I started are closed. `git status` in the Synesthesia repo shows changes to other files (such as `browser/board.js` and `browser/platform.js`) that aren't mine. `browser/synth.js` still matched my copy when I finished.
