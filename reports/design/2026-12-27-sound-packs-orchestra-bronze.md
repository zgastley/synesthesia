# Sound packs: orchestra and bronze

> Sound designer, orchestra and bronze (an AI agent), 2026-12-27. The report as delivered; the app has changed since. Tested in simulated phones and offline renders, not on a real phone or by ear.
>
> What came of it: Overture and Bronze were added. In the app Overture was about 6 dB louder than the rest with a full band, so its low strings and drums were turned down.

Two packs are ready to paste: **Overture** and **Bronze**, with 5 new instruments and 2 drum kits. I can't hear. Everything below comes from offline Chrome renders, and items marked EAR need a person. The project is untouched and nothing I started is still running.

**Code:** pack.js
- `>>>` / `<<<` comments mark each block to paste and where it goes. The `FAMILIES` additions are a plain list just above the instruments.
- `build.mjs` in the same folder does the merge automatically. `test.mjs` there reruns the measurements.
- In the merged copy, every sound that a pack uses has an instrument, a label and a family. I didn't run the merged file in the app itself.

## Packs
- **Overture**: "A film orchestra: strings, horns, harp and a great bass drum" (60 characters). It has a big hall and a clean top end, for slow scenes and long held shapes. It reuses flute and sub bass.
- **Bronze**: "Struck bronze, a lute and small gongs in a stone courtyard" (58 characters). It is closer and more percussive, for repeated notes and patterns. It reuses glow, soft mallet, upright bass and clay bass, and claims no tradition.

## New sounds
| id | Label | Family | What it is |
|---|---|---|---|
| `strings` | String section | Winds and strings | Three unequal players plus bow noise. Cellos and basses fade in below A3, so it can carry the bass part. A star also makes the bows tremble. |
| `horns` | Horns | Winds and strings | Brighter when played harder or pressed. |
| `harp` | Harp | Plucks | Soft and long-ringing. |
| `lute` | Lute | Plucks | Paired strings plucked near the bridge, with a small pitch twang. |
| `gong` | Struck bronze | Bells and mallets | A bar when high, a gong when low, with a slow shimmer. |
| `grand` | Drums: orchestra | Drums | Great bass drum, long snare, cymbal tap. |
| `gongs` | Drums: small gongs | Drums | Hand drum, small gong, finger cymbal. |

`harp` and `lute` share one new helper, `string()`.

## Measurements
These are single dry notes. Loudness is the loudest 100 ms, in dB. "Hold" is the lowest to highest level from 1 s to 6 s.

| Sound (MIDI notes) | Peak | Loudness | Hold | Circle → star |
|---|---|---|---|---|
| strings 36/60/84 | .23/.14/.11 | -16/-24/-25 | 1.8/3.3/3.6 dB | pitch swing 4–8 → 48–56 cents |
| horns 41/58/77 | .17/.15/.14 | -23/-23/-24 | about 2.5–3 dB | swing 4 → 52–56 cents |
| harp 40/64/91 | .18/.18/.19 | -20/-20/-21 | settles about 10 dB down | 1 → 5–6 strokes |
| lute 43/60/81 | .27/.27/.28 | -21/-21/-23 | settles about 10–14 dB down | 1 → 5 strokes at 60 |
| gong 43/64/88 | .14/.14/.14 | -23/-23/-23 | 6–7 dB, fading and shimmering | brightness 108→120, 353→403, 1411→1611 Hz |

- **Siblings at note 60:**
  - Winds: bow -22, flute -24, bowed -30.
  - Plucks: pluck -20, thumb -21, drop -25.
  - Bells: glow -23, roll -22, bell -28.
  - Basses at note 36: sub -14, upright -15.
- **Pitch:** within 2 cents everywhere, including after a 2-semitone bend.
- **Clicks:** none found. High-frequency energy at release, while bending, and while the outline flips between circle and star stays close to the steady note's own level.
- **Release:** every note reaches silence.
- **Drum kits:** kick loudness is -5.6 (`grand`) and -8.3 (`gongs`), against -6.2 to -9.8 for live, metal, skin and machine. Snares are -18.5 and -16.9, against -17 to -20 for live, skin and machine.
- **CPU, 30 notes for 6 s:** horns, harp and lute take 0.72–0.77 s and gong 1.03 s, against 1.15 s for bow and 1.33 s for choir. Strings take 1.43 s, the heaviest I timed.

**Fixed while testing:**
- Strings were 14 dB too quiet for a bass part.
- Strings and horns wavered more than they should.
- The small gong was too loud.
- Harp was too loud next to the other plucks.

## Known weaknesses
- For winds and plucks, a star is not brighter than a circle. The family rules ask for tremble and strokes, so that is what changes. Horns and harp brightness is flat.
- Strings get about 5 dB quieter between C3 and G3, where the low players fade out. EAR.
- Strings above C6 waver by up to 3.6 dB from one 0.1 s to the next, as the players drift. EAR: a real section, or a chorus pedal?
- Harp and lute only ring on quietly while held.
- The automatic stroke count misreads low lute and all held winds, so I trust it only for harp and mid-range lute.
- `grand`'s circle kick peaks at 0.88 dry, close to machine's 0.91. A star reaches 0.97.

## Needs human ears
1. Do the strings and horns pass for an orchestra, or do they sound like synths? This is the biggest risk.
2. Do low gong chords turn muddy or sour? If so, lower the 1.52 partial first.
3. Does the small gong's falling pitch sound like bronze or like a tom?
4. Is the lute's pick too sharp on high notes? If so, lower `finger`'s `0.5 * v`.
5. Are Overture's strings, used for both pad and bass, too thick in Band?
