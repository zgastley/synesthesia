# Usability: a product designer, round 1

> Tester playing a product designer (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

**Noor, round 1.** The browser tool worked and the page threw no errors. My browser is still open. "Hear" means what `listen` reported.

**1. First 10 seconds**
The picture is a score, the line reads it, and the right side decides how it sounds. Big Play, obvious. My model was: scene = recipe, sound = instruments, wires = automation. It mostly held.

**2. Scenes, sounds, wires**
- **Scenes:** clear. The sentence, "It set: ..." and green highlights tell me where to look. Drift, Band and Pulse gave very different note patterns. Scratch was closer to Drift.
- **Sounds:** the notes stayed the same and only the loudness and brightness readings shifted, modestly. All the color instruments change, but nothing highlights and the note only says "sound Tape". The SOUND box also holds tempo, key, chords and timing, which these buttons don't touch.
- **Wires:** readable sentences with live meters, the best part. "10% to 100% (from code)" is jargon.
- **My edits:** Band overwrote them all. It listed what it set, not that my work was lost. Undo restored everything I checked. Switching sound kept my hand-picked red drums, which is good, but silent.

**3. Promote, demote, merge, rename, delete**
- **Promote:** "Notes come from", because it decides pitch. Bars per chord, too.
- **Merge:** More settings > Play repeats the main screen in other words: Arrangement/Mode = "Shapes play", Timing = "Notes land". It also mentions a "Band card" I never found.
- **Rename:** the SOUND box, split into "Sound" (buttons, echo, space, colors) and "Music" (tempo, key, chords, timing).
- **Demote:** Builder/Code switch.
- **Delete:** the second "higher things play higher notes" checkbox, and "1 to 9 pick a scene" when there are four.

**4. Density**
- **1400x900:** about right. Everything but More settings fits without scrolling. Loose spots: the Scene card (about 145px for two lines) and full-width wire rows. Editing one wire pushes the rest off screen.
- **Phone (390x844):** the pinned picture is good. But Sound starts at about 810px, Colors about 1290, Wires about 1630. Play scrolls away.

**5. Problems**
1. **ANNOYING (nearly a blocker):** I want Repeat to keep what I picked. I chose Every 1/16, raised tempo from 90 to 162, and it became Every 1/8, described as "167 ms". Happened twice. I can't trust a control that changes itself.
2. **ANNOYING:** I want Colors to highlight when a sound or scene changes them. From Drift, Scratch switched Red from Solo synth to Felt piano, but its list never mentioned color sounds.
3. **ANNOYING:** I want one vocabulary. With "Higher = higher note" on, More settings said "Position (left→right pitch, height = loudness)". Those contradict each other.
4. **ANNOYING:** I want Sound and Music separated, because the buttons look like they own every control beneath them.
5. **NICE TO HAVE:** I want to be told about side effects. After I turned Green off, my "line reaches Green" wire became "reaches Blue", and Green stayed off across scenes, unmentioned. On camera, the yellow block was boxed and played as Orange.

**6. Score: 7/10**
Biggest gain: split Sound from Music, with Colors beside Sound, and highlight every control a tap changes. The hand-holding would then teach the controls instead of replacing them.

**Not tested:** Share, MIDI, chord writing, building a wire from scratch, the other two wire examples.
