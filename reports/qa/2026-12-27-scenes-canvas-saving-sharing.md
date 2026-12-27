# QA: scenes, canvas, saving and sharing

> QA tester (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

QA report: STATE. Frozen build v9, headless Chrome, mostly 1400x900.

This is written from output I had already read. I was cut off, and the scratchpad is gone. Labels: **[2x]** = reproduced at least twice, or in two or more variants. **[1x]** = seen once. **[code]** = inferred from the source only. You asked for only twice-reproduced bugs, so treat [1x] items as leads to confirm. Function names are reliable; I did not verify exact line numbers unless I give one.

## 1. Bugs, most serious first

**1. Picking the same scene twice destroys Undo and the unsaved work. [2x]**
- Steps: set Echo to 170%, click Pulse, click Pulse again (or double-click it), then click Undo in the scene card.
- Expected: back to the 170% mix.
- Actual: still Pulse, and the Undo button is gone. After the first pick the page had promised "That replaced your echo; Undo brings it back."
- Confidence: high. Seen with two slow clicks and with two clicks 120 ms apart.
- Cause: `apply()` in browser/scenes.js overwrites the only `before` snapshot every time, even when the scene is already active.

**2. Deleting or pressing Undo while dragging a shape damages the canvas.**
- a) **[2x]** Hold a shape and move it, press Delete or Backspace, keep moving. The next shape in the list is overwritten by the dragged one. Seen with the yellow circle (a red circle vanished) and the violet square (the cyan star vanished). In the yellow case, two canvas Undos restored everything.
- b) **[1x]** Press Cmd+Z mid-drag and keep moving. The shape ends up moved with 0 undo steps left, so the move can't be undone.
- c) **[1x]** Press a number key for a saved scene mid-drag. The scene opens with its first shape replaced by the dragged one (the blue hill was lost from the canvas).
- Confidence: high for a, good for b and c.
- Cause: in browser/board.js, `remove()`, `undo()` and `open()` never clear `this.drag`, and `move()` writes to `this.shapes[d.i]` by its old index.

**3. Space doesn't pause after clicking most buttons; it presses that button again. [2x]**
- Steps: press Play, click Mute with the mouse, press Space.
- Expected: pause, as the header says ("Space plays and pauses").
- Actual: it keeps playing and Mute toggles. After clicking "Add a star", each Space adds another star. Canvas and Lock shapes also failed to pause.
- Space did work after the Echo slider, the playhead slider and a menu choice.
- Confidence: high in this browser, using simulated key events. Worth one check by hand.
- Likely cause: the Space handler in browser/platform.js skips when the focused button matches `:focus-visible`. Chrome appears to turn that on at the keypress, even for a button focused by mouse.

**4. A Share link can permanently replace unsaved work.**
- a) **[1x, supported by code]** With unsaved changes, open a Share link, then reload. The shared canvas and sound stay, "Go back to mine" is gone, and canvas Undo is disabled. The old work was not recoverable. The snapshot lives only in memory, while the shared version is written to storage.
- b) **[1x, supported by code]** Open a link over unsaved work, pick Band, then click "Go back to mine". You get the shared version, not yours. It shares the single `before` with scene Undo.
- c) **[1x, error captured]** Open a link, click the scene Undo (this restores correctly), then click the still-visible "Go back to mine". Nothing happens, and the page throws `TypeError: Cannot read properties of null (reading 'scene')` at `goBack`, scenes.js:116, called from scenes.js:340.
- Cause: `goBack()` and `open()` in browser/scenes.js.

**5. Undo for a deleted scene disappears at the next redraw. [2x, several variants]**
- Steps: delete one of your scenes, then do any of these: change Echo, add a shape, open the camera, or reload.
- Expected: some lasting way to get it back.
- Actual: "Deleted… Undo" goes away and the scene is lost. After changing Echo, a button labelled "Undo" remained and the scene was still missing. From the code, that button is the older scene-switch Undo, which is misleading.
- Pressing Play did not remove it.
- Cause: the Delete handler in `draw()`, scenes.js. It adds the Undo by hand, and the next `draw()` replaces it.

**6. The wires Undo survives a scene change and then overwrites the new scene's wires. [1x]**
- Steps: from Drift, choose an example wire set, pick Band, then click Undo in the Wires card.
- Expected: no stale Undo, or no effect on Band.
- Actual: Band's wires are replaced by Drift's old ones, and the scene line says "You changed: wires".
- Cause: `before` in instrument/web/static/wires.js is not cleared when a scene is applied.

**7. A Share link pasted into a tab already on the page does nothing. [1x, supported by code]**
- Expected: it opens. Actual: no change and no message, though it worked after a reload.
- I set the address by script. The code only reads the link at startup, and I saw no `hashchange` listener.

**8. A Share link with a stray character at the end is ignored without a message. [2x: `%` and `%20`]**
- Truncated or garbled links do say "broken or incomplete" and leave your work alone.
- A trailing full stop should fail the same way **[code]**.
- Cause: the strict pattern `^#scene=([\w-]+)$` in `open()`, scenes.js.

**9. Loading a settings file replaces unsaved settings with no Undo. [1x]**
- More settings → Settings file → Load reloads the page and offers no way back.
- The file also leaves out shapes, room, echo and other effects, chosen color sounds, and line speed. A Tape / 170% echo / one-star setup came back as Dusk / 100% / the default drawing. That may be intended, since it matches the desktop file, but the page doesn't say so.

**10. Clicking a scene straight from the open name box loses the click. [1x]**
- Steps: "+ Save this", then click Band without pressing Enter. The name is kept, but Band isn't selected; a second click works.
- Likely cause: leaving the box redraws the scene buttons before the click finishes.

**11. Some damaged stored values break the page on every load. [1x each]**
- Stored sound with an unknown room, or `colors: null`: the scene row is empty and errors appear in `renderSounds` (platform.js) and sheet.js.
- An unreadable `activeKey` in the remembered scene: the scene row is empty.
- Unlikely today, but renaming or removing a room later would trigger the first one.

**12. Full storage loses work silently. [1x]**
- With storage filled, "+ Save this" looked successful. After reload the scene, echo and canvas changes were gone. No warning was shown.

## 2. What held

**Random monkey:** only one run finished with results I read: 69 random steps, not the hundreds you asked for. No page errors. It raised three flags:
- Two were mistakes in my checks.
- The third was a newly saved scene that wasn't shown as selected just before a reload but was afterwards. The name box may still have been open; I didn't resolve it.

I started two longer runs (desktop and 390x844) and never saw their results.

**Deliberate checks that passed, mostly once each:**
- Ten mixed canvas edits undid exactly, step by step.
- Undoing a scene pick (first pick only) restored the canvas, including unsaved edits.
- Canvas Undo stayed separate for each saved scene.
- Saved scenes, their order, the "You changed" line and Mute survived a reload.
- Lock stopped dragging and recoloring of existing shapes.
- While paused, drags moved the playhead by the right amount, and clicks and the slider landed correctly.
- Keys 1–5 picked the right scenes.
- An 80-shape Share link round-tripped exactly.
- Shapes stopped at the canvas edges and could be grabbed again.
- Resizing the window to phone size mid-drag worked, with no sideways scroll.
- Emoji, HTML, long and blank scene names were safe.
- Ten bad settings files were refused without changing anything.
- Most corrupt-storage cases fell back to defaults.

**Camera, photo and wires Builder were partly covered:**
- Builder: every "What you do" option matched its wire, Remove worked, and all three canvas/photo example sets undid exactly.
- Photo: picking a saved scene left the photo and the canvas alone.
- Camera: it opened, "Open its drawing" worked, and a reload returned to the canvas intact.

## 3. Confusing, but not broken
- A duplicate scene name is refused without a word, on save and on rename. So are "constructor" and "__proto__".
- At 80 shapes the Add buttons still look active but do nothing.
- Recoloring a shape to its own color, or clearing an empty canvas, uses up an Undo step.
- Undoing a delete puts the scene at the end of the row, which changes its number key. A scene named "42" jumps ahead of your other scenes.
- There are up to three buttons called "Undo" (canvas, scene, wires), each undoing something different.

## 4. Not tested, or not settled
- **Sound is unconfirmed.** Most `listen` samples were silent, with the audio reported as suspended, closed or "frozen, so it was restarted". That includes the one camera sample, and photo and unmuted playback while audio was "running". It could be headless Chrome or machine load, so I'm not calling it a bug, but someone should check it by ear.
- Phone size beyond the one resize, and touch input.
- Two real tabs open at once.
- Builder menus other than "What you do", the camera example wires, and the "use colors in this picture" button.
- The links in the "You changed / It set" line, and Tap and Keep tempo.
- Scenes updated while on camera or a photo.
- The Code view, except indirectly.

**Fix first:** 1, 2, 4 and 5 lose people's work, and 3 breaks the main shortcut.
