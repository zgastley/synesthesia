# QA: sound reliability

> QA tester (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

AUDIO RELIABILITY (qa5): final report, cut short. No repo files were changed. I give function names because I didn't keep line numbers.

**Conditions**
- The lid closed at 00:42 and the Mac slept on and off from then on. Runs marked [sink] came after that. They used Chrome's deviceless output (`sinkId: none`), because the real output clock had frozen.
- Bugs 1 and 2 gave the same result on real output and on [sink].
- Bugs 1 and 2 were driven through `platform.change()`, the function the Code tab uses, not by clicking.

## 1. Bugs

**1. Sound keeps playing after Pause, with no sign of stopping.** Measured 4 times (2 real output, 2 [sink]). Very sure.
- **Steps:** play the canvas with a line (4 bars). Press Pause. About 0.1 s later, while the record is still winding down, change "Line crosses in" to "No line" via the Code path.
- **Expected:** silence within about half a second.
- **Actual:** RMS 0.08-0.14 and peak up to 0.44 in the window 3-5 s after the change. It was still at that level (RMS 0.09-0.13) 10-12 s after, when I stopped measuring. The button says "Play", and the engine still holds 1-2 notes. The record is stuck at mix 1, rate about 0.4.
- **Cause (from code):** with the scan at 0, `nextPicture()` stops calling `deck.step()`. That call is the only thing that finishes the wind-down (`synth.turn`) and sends the panic. The sound watchdog skips paused pages, so nothing cleans up.
- **Where:** browser/platform.js, `change()`, `setPaused()`, `nextPicture()`, `deck.step()`.

**2. Play is silent after switching to "No line" while paused.** Measured 4 times (2 real, 2 [sink]). Very sure. This is my best candidate for "sometimes it just stops making noise".
- **Steps:** play with a line, Pause, wait 2 s, switch to "No line" via the Code path, press Play.
- **Expected:** sound at once.
- **Actual:** peak exactly 0 for the whole first 1.1 s, with 10 notes held. The watchdog then rebuilt the audio, and the log shows "quiet" about 1-2 s after Play. Sound returned at RMS 0.09-0.11.
- **Cause (from code):** a paused record sits at mix 1, rate 0, which is silent. Only the dropdown's own `onchange` and `closeCamera()` clear it with `turn(0, null)`. `change()` doesn't.
- **Inferred, not tested:**
  - `applyScene()` has the same gap, so saved scenes and shared links with "No line" should do it too.
  - It could be permanent when no note is held as the watchdog checks (short notes, no repeat), because that case never triggers a restart.
- **Suggested fix for 1 and 2:** whenever the scan becomes 0 by any route, call `turn(0, null)`, clear `deck.stopping`, and send a panic if paused.

**3. After any audio restart, wired levels are lost, which can cause a sudden loud jump.** [sink] The before/after change was seen once for each of three wires, and each stayed wrong in the next pass. Sure of the defect.
- **Steps:** "No line", Drift, wire `red.height -> all.loudness 0.2..0.3`. Force `platform.debug.restartSound()`, the function the watchdog calls.
- **Expected:** the same loudness afterwards.
- **Actual:** RMS 0.015 to 0.088 (about +15 dB). Port loudness went from 0.14 to 1 and stayed there. Brightness (-6650 cents to 0) and bend (192 cents to 0) were lost the same way. The bend run finished close to a sleep, so give it less weight.
- **Cause (from code):** the engine sends a wired value only when it changes. Its `sent` map isn't cleared by `Engine.Reset()`, so the new synth is never told. A wire that keeps moving corrects itself.
- **Where:** instrument/engine/wires.go `sendWire`, engine.go `Reset`, platform.js `restartSound`.
- **Inferred:** switching between MIDI output and built-in sounds should go stale the same way.

**4. A brightness wire near 0 makes high held notes practically silent.** Seen live in 2 runs [sink], and offline.
- **Steps:** "No line", key note C5, one green shape near the top, wire `green.height -> all.brightness 0..0.02`.
- **Actual:** note 84 fell to RMS 0.0002-0.0004 at its lowest. The page showed no explanation.
- **Offline (one render per case):** 13 of 20 instruments fell below the watchdog's 0.0003 "silent" level at note 84 or 96 with brightness 0. Examples at note 96: solo synth 6e-6, soft voices 3e-6.
- **Where:** synth.js `midi()`, CC 74, up to -7600 cents on an 18 kHz lowpass. This may be a design choice, but it is a way to lose sound.

## Every way I found it could go silent
| Way | Evidence |
|---|---|
| "No line" set while paused (bug 2) | measured 4 times |
| Brightness wire near 0 on high notes (bug 4) | live twice, plus offline |
| Browser holds audio until a real click | seen once: a scripted click left it "suspended" |
| Loudness wire at 0 (the page has a message for this) | code only |
| Mute is remembered across reloads (the page shows "Muted") | code only |
| Audio context closed: the page only tries to resume it and never rebuilds it | code only |
| Worker crash needs a page reload. A hung worker gets a message but no recovery | code only |
| Hidden page: freeze detection adds 250 ms per timer tick, not real time, so throttled timers delay recovery | code only |
| Steady hiss or crackle (Tape, Sunday, Vinyl) may keep the level above 0.0003 and hide missing notes from the watchdog | code only, level not measured |
| Over 40 notes: the oldest is cut while the engine still thinks it sounds | code only |
| MIDI output chosen with no matching port | code only |
| Damaged saved sound settings are loaded unchecked | code only |

Repeat restarts for the same reason aren't written to the sound log (`if (why !== watch.why)`). A log showing one restart may therefore hide many. Code only.

## 2. Levels
Real output, start canvas, one 7 s run per cell. Each cell is RMS / peak.

| Sound | Drift | Band | Pulse | Scratch |
|---|---|---|---|---|
| Dusk | .078/.308 | .110/.434 | .092/.462 | .096/.344 |
| Tape | .084/.281 | .079/.282 | .092/.304 | .095/.265 |
| Night | .080/.268 | .105/.378 | .088/.352 | .082/.291 |
| Timber | .056/.235 | .078/.384 | .058/.265 | .057/.235 |
| Frost | .083/.311 | .103/.445 | .087/.333 | not kept |
| Sunday | .079/.275 | .076/.308 | .081/.318 | not kept |
| Vinyl | .070/.231 | .098/.294 | .074/.278 | .078/.245 |
| Rain | .060/.243 | .108/.425 | .085/.413 | .075/.282 |

- The highest peak was 0.462, well under clipping. In every cell I have, 0 notes were held and output was 0 about 1.5 s after Pause, with no silent stretches and no NaN.
- Two of my runs overlapped and spoiled 8 cells. I reran those alone, and the table shows the reruns.
- Scratch with Frost and Sunday ran, but I never read those two rows.

## 3. Held up fine
- **Ordinary Pause:** nothing hung in the 30 cells above.
- **Switching sound or scene:** no hang or silence. I didn't check the moment of switching for clicks.
- **NaN and extreme notes:** no NaN offline in 20 of 29 melodic instruments, notes 0-96, normal and dark. At normal brightness all stayed above the watchdog level, except Bell at note 12 (2.8e-4, borderline).
- **Watchdog restarting healthy quiet notes:** looked possible from the numbers, but didn't happen in three live runs of about 14 s.
- **Audio nodes:** 114 while playing and 102 after Pause, one short session. This is not a leak test.

## Left out because of sleep
After the sleep the audio clock was frozen while the context said "running". A bare AudioContext and a freshly started Chrome froze too, so I don't count it against the app. The app kept rebuilding its audio, but recovery after a normal wake is untested.

## 4. Not tested
- 80 shapes, fastest repeats, tempo 20 and 300, wires driving everything at once.
- Echo, space and wear at both ends; echo runaway.
- Clicks on very short notes, or when the reverb is swapped.
- Suspending or closing the context on purpose, errors inside a note, NaN sent to a live filter.
- Main-thread and worker stalls, hidden page, output device change, clean sleep and wake.
- Long random play, memory and CPU growth, timing drift, delay from line to note.
- Camera and photo sound, MIDI output, the drum kits offline, and 9 melodic instruments offline (shout, finger, wurli, flute, upright, leaf, drop, clay, loop).
- Bugs 1 and 2 by clicking a saved scene or opening a shared link. Do this first.
