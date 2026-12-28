# Sound packs: synths and club

> Sound designer, synths and club (an AI agent), 2026-12-27. The report as delivered; the app has changed since. Tested in simulated phones and offline renders, not on a real phone or by ear.
>
> What came of it: Laser and Cellar were added.

Two packs, five instruments and two kits are finished and render cleanly offline. **I can't hear.** Everything below is measured; items marked EAR need a person. I didn't edit the project, and everything I started is stopped.

**Code:** `pack.js`
It has seven blocks marked BEGIN/END, each saying where it goes. `build.mjs` beside it pastes them into a copy of today's `synth.js`; that built copy is what I tested.

## Packs
- **Laser**: "Big synth brass, a chugging bass and huge drums, all neon". For bold chords and driving, repeated bass. It shares no part or color sound with Night. It borrows keys, bell and choir from the other packs.
- **Cellar**: "Dub chords, a squelching bass and club drums, deep in echo". Dark, with long echo and heavy ducking under the kick; for sparse pictures and slow lines. Reed is the lead, for a melodica feel. It also borrows organ, bolt, loop and sub.

## New sounds
- `blaze`, "Synth brass" (Voices and pads): scoops up to the note, and the filter blares, then settles.
- `razor`, "Razor synth" (Organs and solo synth): a pulse wave whose width drifts, with late vibrato.
- `chug`, "Chugging bass" (Bass): the overtones pulse in eighths while held; the low end stays steady.
- `stab`, "Dub chord" (Voices and pads): one note with chord-like overtones, struck, then slowly reopening. It adds no out-of-key notes.
- `squelch`, "Squelch bass" (Bass): a sharp, driven filter over a clean sine.
- `gated`, "Drums: gated": the snare's noise stays loud, then shuts.
- `club`, "Drums: club": deep kick and a three-hit clap.

The kits need one new method, `slam()`, and a small edit to `drum()`'s snare branch.

## Measurements
Each instrument was tested at three pitches (MIDI 48/64/84, bass 31/40/50), dry, at velocity 100. Loudness is the loudest 100 ms, roughly ear-weighted. "Steady" is the loudness range from 1 to 6 s of a held note. Brightness is the average frequency in the first 0.2 s at the middle pitch.

| Sound | Peak | Loudness, dB | Steady, dB | Pitch error | Circle → star, Hz |
|---|---|---|---|---|---|
| blaze | .11–.12 | −27 to −26 | 2.5–2.8 | 0–2 cents | 1785 → 3107 |
| stab | .17–.22 | −27 to −26 | 4–5.5 | 0 | 981 → 1527 |
| *wide* | .12–.14 | −30 to −26 | 5–9 | up to 8 | 956 → 1638 |
| razor | .15 | −25 to −23 | 1.7–1.9 | 0 | 1780 → 1759 (see below) |
| *glide* | .12–.13 | −24 to −22 | 6–8 | up to 6 | 1289 → 1295 |
| chug | .18 | −27 to −19 | 1.5–2.1 | 0 | 343 → 567 |
| squelch | .17 | −27 to −19 | 1.0–1.1 | 0 | 495 → 971 |
| *growl* | .19 | −26 to −18 | 5 | up to 2 | 271 → 485 |

*Italics: existing siblings.*

- **Razor's shape rule** adds overtones rather than brightness, like glide. A star raises energy above the 4th overtone by about 5 dB.
- **Clicks:** none found at release, on 60 ms notes, or when bending. Every new voice falls to silence. Razor's start is about 27 dB brighter above 9 kHz than glide's. I read that as its open filter, not a click. EAR.
- **Drums:** kick peaks are 0.63 for both, against machine's 0.64. The gated snare is 4 dB louder than machine's, about level with break's. The club clap is 3 dB quieter than machine's snare. A 200% star at full velocity peaks at 0.94.
- **CPU, 32 voices:** new sounds took 544–703 ms to render 4 s, against 485–831 ms for the existing ones I timed.
- **Whole band through each room:** Laser −17.5 dB and Cellar −17.4 dB, against Night −17.4 dB.
- **Existing sounds** are unchanged, apart from a tiny difference on the break snare that also appears between two renders of the original.

**Fixed along the way:** chug's upper octave was cancelling every other overtone; squelch went dark for seconds at a time; the clap was too quiet; the club kick went over full scale.

## Known weaknesses
- Chug's pulse starts with the note and uses the tempo at that moment. A tempo change mid-note, or a note that starts off the beat, puts it out of step.
- Stab dips after its strike, then swells back, so it is the least steady of the five.
- I tested offline only: not in the running app, on a real camera, or on phone speakers.

## EAR, most important first
1. Is razor fizzy? If so, lower 1800 and 2800 in its filter.
2. Does chug's pulse groove or nag? Its depth is the −0.45.
3. Is squelch's filter sharpness (Q 15) fun or annoying?
4. Does stab read as a dub chord?
5. Does the clap sound like hands, and does the gated snare sound big or just noisy?
6. Is Cellar's echo (0.65, the highest of any pack) muddy in busy pictures?

**Separate finding:** `shapes.mjs` samples brightness in 3% steps, which can miss overtones, so its "centre" figures are unreliable. I used a full spectrum instead.
