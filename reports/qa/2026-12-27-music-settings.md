# QA: every music setting

> QA tester (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

# QA report: MUSIC area (cut short by the usage limit)

**Coverage is partial.** I tested the canvas well in Drift and Pulse, and Band only lightly. Camera, reload, Undo, tap, Keep and the band-part editor were not tested. Two scripts covering much of that were queued, but I never saw any output from them.

**How to read the evidence**
- **TWICE**: seen in two separate runs or two contexts.
- **ONCE**: measured one time. Your brief says to report only bugs reproduced twice, so treat these as strong leads.
- **CODE**: read in the source, not observed.
- I give function names, not line numbers, because I can't check line numbers now.
- "All at once" means Line crosses in = "No line: all at once".

## 1. Settings

| Setting | Verdict | Evidence |
|---|---|---|
| Tempo slider | Works at 120 | ONCE: the readout said 120.0, and a 2-bar line took 4.00 s. I set 40 but never saw the results for 40, 240 or 112. Scene tempos of 90, 112 and 92 were all in use as shown. |
| Key | Works | ONCE: C2, F2, C4 and C6 moved the held notes to matching registers. |
| Scale (Chords = None) | Works | ONCE: all 11 scales chosen, and the held notes fitted each one. It is grayed out while chords are on outside a band, with a reason shown. |
| Chords | Works | ONCE each: Dreamy, Pop, Minor and None gave the right notes. Choosing chords also overwrites the scale (bug 7). |
| Next chord | Works for 1 and 2 bars | ONCE: at 90 BPM, chords changed about every 2.7 s and 5.3 s. For 4 bars I saw one change. For 8 bars my 14 s window was too short to show one. |
| Notes come from | Pitch works, loudness doesn't (bug 1) | All four choices gave different notes, with chords on and off. |
| Shapes play | Works, one misleading label (bug 4) | Held, bend, short and band could all be chosen and left. Repeat came back after leaving Band. |
| Notes land | Works, with a conflict (bug 6) | ONCE: with 1/8, 1/16 and 1/32, notes were within 2–3 ms of the grid. "Right away" was off the grid, as expected. |
| Repeat, notes on the grid | Works | ONCE: notes in 9 s, from 4 per beat down to every bar: 670, 350, 183, 103, 51. |
| Repeat, "Right away" | 4 per beat fails (bug 3) | ONCE: 355, 337, 184, 101, 51. |
| Line crosses in | Works in 4/4 only (bug 5) | 2 bars, 4 bars and "No line" were right. 8 bars not tested. |
| Echo | Works | TWICE on Dusk, ONCE on Vinyl: the tail grew at each step from 0 to 100 to 200%. Dusk, 0.3–0.6 s after a note: 0.014, 0.040, 0.077. |
| Space | Not proven | ONCE each on Dusk and Vinyl: differences were small and inconsistent. My measurement was too rough to call it broken. |
| Wear | Not proven | ONCE on Dusk: no clear trend. The Vinyl run didn't finish. |
| Note length | Works | ONCE: 20, 100 and 180 ms measured 20–21, 100 and 180. At 2000 ms, notes are cut by the next repeat of the same shape. |
| Notes per color | 1 and 3 work, 8 unclear | ONCE: at 8, a 2 s listen caught no notes. Unexplained; needs a retest. |
| Voices per color | Works | ONCE: 0, 1, 2 and 16 gave 4, 1, 2 and 4 red notes. |
| Movement to retrigger | Works | ONCE: dragging a shape gave 1 note at 0, 13 at 4% and 1 at 30%. |
| MPE | Works | ONCE: off put every note on one channel; on gave shapes of the same color separate channels. |
| Smallest / Largest object | Has an effect, hint is wrong (bug 8) | ONCE: Smallest at 5% left only blue and green. |
| Response / Release | Grayed on canvas | A reason is shown. Not tested on camera. |

**The "Color only grays out the field" complaint:** I did not reproduce it on the canvas in Drift. I chose Color only in several runs and could always change it again. I did not try it on camera. CODE: in Band, "Color only" and "Color and size" are disabled options, and in Band on camera the whole field is disabled (`browser/desk.js`, `draw()`).

I saw no page errors in the runs where I checked.

## 2. Bugs, most serious first

**1. "Height" plays at different loudness depending on what was chosen before it.** ONCE, and the code explains it. Confidence: high.
- Steps: fresh page, Play, Line = No line, Chords = None. Set Notes come from to Color only, then back to Height.
- Expected: the same as Height before.
- Actual: the pitches match but the loudness changes. Blue went from 24 to 116, green from 29 to 124, orange from 105 to 66. Going to Left to right and then Height puts it back.
- Cause: Height sets only `height_pitch` and leaves the old `note_mode` (`desk.js`, `notes-from` onchange). `velocity()` in `instrument/perform/perform.go` uses height for loudness only when `note_mode` is `spatial`, and size otherwise.

**2. In Drift, a shape you drag stays out of tune after you let go.** ONCE (still bent 3 s later), and the code explains it. Confidence: high on the behavior. Whether it's intended is your call, but it is the default scene.
- Steps: Drift, Line = No line, Next chord = 8 bars. Drag the yellow circle down about 195 px and let go.
- Expected: it settles on a chord note.
- Actual: the note moved to G3 but stayed bent by -200 cents, so it sounds as F3 against Cmaj7.
- Cause: when the pitch changes, `Step()` in `perform.go` retunes the note but doesn't reset `playX`, the point that `express()` measures the bend from.
- CODE: the camera should do the same when things move sideways. Not tested.

**3. "4 per beat" repeats at about half speed with "Right away".** ONCE, and the code explains it. Confidence: high.
- Steps: Pulse (112 BPM), No line, Notes land = Right away, Repeat = 4 per beat.
- Expected: a note every 134 ms from each shape.
- Actual: mostly every 270 ms, 355 notes in 9 s against 670 on the grid. It's almost the same as 2 per beat.
- Cause: `pulse()` in `perform.go` drops repeats that come sooner than Gap (default 150 ms), so this should affect tempos above 100 BPM. The Gap hint says "Mostly for the camera", which hides the cause.

**4. "Short notes, repeating" doesn't repeat when chosen from Drift.** Seen in two contexts (with the line, and all at once), in one run. Confidence: high.
- Steps: Drift, then Shapes play = Short notes, repeating.
- Actual: Repeat stays Off. All at once, 8 s gave one burst of 10 notes.
- Fix: turn Repeat on with that choice, or rename it.

**5. The line and the bar counter assume 4 beats in a bar.** Seen at two values in one run. Confidence: high.
- Steps: tempo 120, Line = 2 bars, More settings > Beats per bar = 3, then 7.
- Actual: the line takes about 4 s each time, which is 2.67 bars at 3 beats and 1.14 bars at 7. At 4 beats it is right.
- Cause: `deck.step()` in `browser/platform.js` uses a fixed number of beats. CODE: the "bar N" readout and beat dots in `app.js` `poll()` also divide by 4, and Repeat "Every bar" is always 4 beats.

**6. "On the beat" lets notes land off the beat when Repeat is faster.** ONCE. Confidence: medium; this is two settings fighting.
- Steps: Pulse (Repeat = 2 per beat), Notes land = On the beat.
- Actual: notes land on the 1/8 grid. Nothing on screen says Repeat wins.

**7. Choosing chords overwrites your scale.** Partly seen ONCE: after the Minor chords and then None, the scale stayed Minor instead of the earlier Major. CODE: every preset forces Major or Minor (`desk.js`, `chords` onchange), so a scale such as Blues would be lost. May be intended.

**8. The Largest object hint is wrong on a drawing.** It says the setting "only sets how loud things are". ONCE: in Color and size, moving both size sliders also shifted octaves (red C5 to C3). CODE: with Height on a fresh page, it doesn't affect loudness at all.

### From the code only, worth checking
- In Band, the note says "the scale steers the melody", but plain numerals (vi, IV) take their roots from the scale, so changing it should change the chords too (`theory/chord.go`, `parseRoman`).
- The drum number boxes accept 0–127, but the built-in kits play anything other than 36 or 38 as a hat (`synth.js`, `drum()`).
- With Dynamic tempo or a tempo wire on, the Tempo slider isn't disabled, though something else sets the tempo.
- The color sound rows don't redraw while one of their menus has focus, so they could show old values (`platform.js`, `renderSounds()`).

## 3. Not tested
- **Camera**: every setting.
- **Persistence**: reload, Undo, changes while paused, scene switches mid-change.
- **Tempo**: Tap, Keep, Dynamic with Slowest / Fastest / Sensitivity, and the extremes.
- **Sound**: six of the 8 sounds, color on/off, part and sound per color.
- **Band**: every part setting (register, grid, length, repeat, choices, level, pattern, drum notes). I only heard Band play.
- **Chords**: writing your own, bad text, `:2`, the other presets, and how Beats per bar affects chord changes.
- **Other**: Bend range, Gap as a slider, 8-bar line, photos.

**Test conditions**
- Partway through, the audio clock froze in newly started test browsers. The app logged that it restarted the sound, but it stayed frozen. I think that was the machine, not the app, but I can't prove it.
- After that I used my own copy of the browser script, in my scratch folder, with Chrome's audio output disabled. The note-length, retrigger, stuck-bend and echo/space/wear results come from it.
- An earlier browser session also stopped responding, cause unknown.
- I ran `caffeinate` during the last scripts to keep the Mac awake.
- I changed nothing in the repository.

**Retest first:** bugs 1, 2 and 3 (each needs a second reproduction), then the camera and the band-part editor.
