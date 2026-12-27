# QA: camera, photos and detection

> QA tester (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

# QA2, Pictures: final report

I was cut off before finishing. This covers what I measured before then, with no reruns since.

**The owner is right.** The core size limits are accurate, but several things override them, delay them or misreport them.

**How sure I am**
- **[2x]**: reproduced at least twice.
- **[1x]**: one run only. Several of these also match the code, and I say so.
- **[code]**: read in the source, not run.

**How I tested**
- I used known shapes on canvas, on generated photos, and on a synthetic 30 fps camera (1280x720).
- Sliders were mostly moved by script events, not a real mouse.
- "Plays" means the engine marked the shape as sounding or sent a note. I did not judge it by ear.
- Partway through, audio froze in my browser, and another tester's browser showed the same frozen clock. From the solid-photo tests onward I faked the audio clock and level. The camera "Quiet" messages in bugs 6 and 7 came before that, with real audio.
- Line numbers are from the repo at bc34726 and are approximate.

## 1. Settings by source

| Setting | Canvas | Photo | Camera |
|---|---|---|---|
| **Smallest object** | **Works.** Shapes of 0.58–0.61% play at 0.5%. Not swept finely. | **Works.** At 1% it plays 1.05% and up, not 0.95%. At 0.5%, 0.60% and up. At 2%, 3% but not 2.00%. Same in both directions. | **Works.** New shapes start at about 1.05x the limit (1.25x at 0.1%). Playing ones stop at 0.5x. Moving the slider over a 1% shape: stops at 1%, starts at 0.95%. |
| **Largest object** | **Misleading** (bugs 4, 5) | **Misleading** (bugs 4, 5) | **Works for new shapes:** they play up to 1.00x at 2, 8, 30 and 70%. Lowering it silenced a 10% shape at 9.6%. A shape that grows while playing keeps going to about 62% whatever the limit; the panel doesn't say so. |
| **Detail** | Not tested | **Full is the worst choice** (bug 2) | **Fast and Balanced work.** Smallest square found: 7px and 4px. Smallest disk: 8px and 6px. **Full drops to Fast** (bug 1). |
| **Response** | Greyed out, with a reason | Same | **Works.** 1, 3, 10, 30 frames gave about 50, 115–170, 350–380 and 1000–1030 ms. |
| **Release** | Greyed out, with a reason | Same | **Works.** 1, 5, 15, 30 frames gave about 50–60, 180–200, 515–545 and 1015–1080 ms. Shorter gaps caused no new note, apart from one 29-frame gap at 30. |
| **Voices per color** | **Works** (1, 2, 3, no limit) | **Works.** 150 specks: 150, 16 and 3 sounding for no limit, 16 and 3. | **Works up to 40 objects, then overridden** (bug 3) |
| **Colors on/off** | Works, also while paused | All-off works | All-off and back on works; all 8 returned. The message is wrong (bug 7). |

## 2. Bugs, most serious first

**1. On camera, "Full" ends up as Fast, and the advice for undoing it doesn't work.**
- **Steps:** Camera, Detail = Full, wait about 4 seconds.
- **Expected:** more detail than Balanced, or a fall back to Balanced.
- **Actual:** it works at 1280 wide, then drops to 640. Balanced (960) ran steadily at about 35 ms on the same machine. The section header still says "Full". The note says "Choose it again to give it another try", but choosing Full again did nothing.
- **Sure:** the drop [2x], on a machine busy with other testers. Choosing again [1x]; the code retries only when the value changes, and a real menu sends no change event for the same option.
- **Where:** `browser/platform.js` ~879–888; text in `browser/desk.js` ~141.

**2. On photos, "Full" finds fewer small objects than Balanced or Fast.**
- **Steps:** load a photo with small red squares, Smallest at minimum, switch Detail.
- **Expected:** Full finds the smallest.
- **Actual, smallest square found:**

| Photo width | Fast | Balanced | Full |
|---|---|---|---|
| 1280 | 6px | 5px | 7px |
| 4000 | 16px | 16px | 20px |

- **Sure:** [2x]; a second layout at 1280 and 3000 wide agreed.
- **Where:** `instrument/pixels/pixels.go` ~64–67. Speckle removal doubles above 1150 px wide. Photos are also capped at 1280 (`platform.js` ~739).

**3. On camera, the 41st object silences most of the others.**
- **Steps:** Voices = no limit, Smallest = 0.05%, show 40 red squares of 0.3%, then 41.
- **Expected:** 41 play.
- **Actual:** 40 gave 40 sounding; 41 gave 4, and 60 gave 4. With 42 in six colors, 24 played. With 60 of 0.09%, none did, though 36 of them all played. Nothing on screen explains it.
- **Sure:** four crowded pictures in one run, and the code matches. The limits are fixed at 40 objects, 4 per color and 0.1% of the picture, overriding both Voices and Smallest.
- **Where:** `instrument/scene/declutter.go` ~8–13.

**4. A photo or canvas filled with one color is silent, and the panel says that can't happen.**
- **Steps:** open a solid red photo with Largest = 8%.
- **Expected:** it plays; the panel says "On a drawing or photo nothing is too large".
- **Actual:** silence, with "Quiet: the line isn't on a color", even with no line. An 88% band plays; a 92% band doesn't. Setting Largest to 100% makes the solid photo play. A canvas filled by one square was also silent.
- **Sure:** solid photo [2x]; band and canvas [1x].
- **Where:** 90% cap in `cmd/browser/main.go` ~164; text in `desk.js` ~140.

**5. On canvas and photos, Largest does nothing in the starting setup, though the panel says it sets loudness.**
- **Steps:** notes from Height (the default), a 3% square, move Largest from 4% to 100%.
- **Expected:** loudness changes.
- **Actual:** note strength stays at 68. Left to right is the same. It changes (114 to 69) only with "Color and size" or "Color only".
- **Sure:** [2x] on photos. Canvas is [code], same path.
- **Where:** `velocity` in `instrument/perform/perform.go` ~528; `desk.js` ~140.

**6. Something covering more than about 60% of the camera gets the wrong explanation.**
- **Steps:** Largest 8%, show a new red area covering 62% or more.
- **Expected:** "Red fills too much of the picture", as shown at 55% and 59%.
- **Actual:** "there's no color in view" at 62, 75 and 97%.
- **Sure:** three sizes in one run; the code matches.
- **Where:** `MaxTracked` and `Reach` in `instrument/settings/settings.go` ~89–93. Larger shapes are dropped before the "too big" check.

**7. With every color off, the message blames the picture.**
- **Expected:** "all colors are off".
- **Actual:** "the line isn't on a color" on canvas and photo, "there's no color in view" on camera.
- **Sure:** seen once on each of the three sources.
- **Where:** `whyQuiet` in `platform.js` ~1062.

**8. A shape sitting in the empty corner of a bigger same-colored shape's box is silent.**
- **Steps:** on canvas, blue hill at 400,500 (330x130), blue circle at 130,420 (46).
- **Expected:** both play.
- **Actual:** only the hill is outlined and plays. A red circle in the same place plays, and so does the blue one moved clear. Paused, both blues are listed, so paused and playing disagree.
- **Sure:** [1x] each way; the code matches.
- **Where:** `AbsorbFragments` in `instrument/track/track.go`. `peek` in `main.go` doesn't apply it.

**9. Pushing Smallest above Largest permanently raises Largest, and the panel can show a wrong number.**
- **Steps:** Largest 2%, Smallest 5%, then Smallest back to 0.5%.
- **Expected:** Largest returns to 2%, or you're told.
- **Actual:** Largest stays at 5.1%. Dragging Largest down to 1% while Smallest is 5% shows "1%" while 5.1% is in use, until the slider loses focus.
- **Sure:** [1x]; the code matches.
- **Where:** `settings.go` ~248; `render()` in `instrument/web/static/app.js` skips the focused control.

**10. Nothing changes while you keep dragging a slider.**
- **Expected:** the picture and sound follow the drag.
- **Actual:** no updates reached the settings in about 2 seconds of continuous movement. The final value was applied correctly after stopping. The number beside the slider is written to move straight away [code], so it can look broken mid-drag.
- **Sure:** [1x] with scripted events 30 ms apart. My real-mouse attempt was spoiled by an overlapping test. The code restarts a 60 ms timer on every movement.
- **Where:** `send()` in `app.js`, just after line 40.

**11. Changing Smallest silences a camera shape that had grown past Largest.**
- **Steps:** Largest 8%, grow a playing shape to 12%, move Smallest from 0.5% to 0.4%.
- **Expected:** no effect on it.
- **Actual:** it stops and stays off as "too big".
- **Sure:** [1x]; the code matches.
- **Where:** `instrument/engine/engine.go` ~133–143. Either limit changing re-checks both.

## 3. Color accuracy
Tested on photos only, one run each.

- **Where each color starts (full strength):** Red 339°, Orange 22°, Yellow 43°, Green 70°, Cyan 171°, Blue 202°, Indigo 261°, Violet 302°. These held at every strength and brightness that was detected. Green covers about 100°.
- **Hard cutoffs:** nothing below about 47% saturation or 28% brightness is seen. No message says "too pale" or "too dark".
- **Not seen at all:** pink, pale yellow, tan, beige, mint, sky blue, lavender, lilac, slate, very dark green, very dark navy.
- **The page's own Violet swatch (#ee82ee) isn't detected.** It falls just under the saturation cutoff.
- **Surprising readings:** magenta and purple read as Indigo; hot pink and plum as Violet; coral and salmon as Red; brown and all three skin tones as Orange; olive as Yellow; teal as Cyan.
- **All 8 canvas paints read correctly** plain, at 50% brightness, in mild warm light, at 60% contrast, and with still-picture noise up to 50.

| Lighting | What went wrong |
|---|---|
| 30% brightness, or 40% contrast | Only Orange and Yellow survive |
| 25% brightness, or 50% white haze | Nothing is seen |
| Strong warm lamp | Cyan→Green, Indigo→Violet, Violet→Red |
| Cool light | Indigo→Blue, Violet→Indigo |
| Overexposed | Orange→Yellow, Violet→Indigo |

**Handled well**
- 3x3, 200x6000, 6000x200, 48-megapixel and transparent pictures were all found. A 1x1 picture isn't.
- Text, fake PNG, empty and SVG files each gave a clear message.
- 80 canvas shapes all played.
- Two circles 4px apart stay separate; overlapping ones merge into one.

## 4. Not tested, or not settled
- **Camera noise and flicker.** One run suggested many extra notes from still shapes (16 clean, 96 and 140 with noise, over 8 seconds). Another test overlapped it and the reruns never finished. Treat it as a lead, not a finding.
- **A page freeze, once.** The page stopped responding during the odd-photo tests. I couldn't tie it to a photo. Frozen audio, with the app restarting its sound over and over, is a possible cause but unproven.
- **Whether a brief slowdown drops Balanced to Fast.** One 0.9-second stall did not.
- **[code] Picking a scene probably resets Voices per color but not Response or Release**, though all three sit under Fine-tuning. Not run.
- **Not reached:** the supplied photos (iMac, Mac, Sonoma, colored blocks), rapid source switching mid-play, reload, a real camera, one-pixel lines (4px was the thinnest found; I tried 3px and up), Detail on canvas, color accuracy on camera, outline position accuracy, tapping the in-view color chips, and phone-sized screens. The 108-megapixel photo loaded without an error, but I didn't confirm it was detected.

I changed nothing in the repository.
