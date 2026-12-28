# Mobile: layout, and a picker for sounds

> Mobile reviewer, layout and polish (an AI agent), 2026-12-27. The report as delivered; the app has changed since. Tested in simulated phones and offline renders, not on a real phone or by ear.
>
> What came of it: Most of it was made, the sound picker included. The two menu names it wanted shorter were left alone.

**1. Verdict**
In portrait the order is right and the sticky picture earns its space. The real losses are cut-off sound names, dead space and dimmed controls. Landscape is the one layout that doesn't work: the picture and its bar take 56% of the height, with about 275 px empty on each side of the picture.

Everything here was seen in headless Chrome emulation, not on a real phone. I injected the CSS for findings 1–5, 8 and 9 and the picker into the served page and re-measured. Items marked *untested* were not tried. Working prototype: `proto.css` and `proto.mjs`; screenshots there are `p-*.png`.

**Portrait at 390x844:** the page is 2248 px tall (2279 at 360x740).

| Section | Starts at |
|---|---|
| Tools | 373 |
| Scenes | 602 |
| Sound | 859 |
| Music | 1360 |
| Wires | 2062 |

One firm 400 px swipe travelled about 700 px, so Sound is about one swipe away and Wires two. The sticky block is 312 px (37%), or 309 px (42%) at 360x740. With the fixes below the page is about 1940 px, or about 2000 with the privacy line kept.

**2. Findings, ranked**

1. **Landscape (844x390).** The sticky block is 220 px, leaving 170 px for controls. Put the picture left and the controls right. Tested: the picture grows from 263 to 390 px wide and all its controls stay visible.
```css
@media (max-width:999px) and (max-height:500px) and (orientation:landscape){
 body.browser{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
 body.browser>header{grid-column:1/-1}
 #stage>*,#scene-card,#knobs,#colors-card,#wires,#more-settings,#legal{grid-column:2;margin-left:0}
 #stage>#screen{grid-column:1;grid-row:2/span 20;--wide:min(100%,(100vh - 124px)*var(--ar,1.7778))}
 #tools{margin-top:10px}
 #beat-here .muted{display:none}
}
```
Wires also starts open here (1216 px), because the check is `innerWidth < 700`. Use `Math.min(innerWidth, innerHeight) < 500 || innerWidth < 700` (*untested*).

2. **Color sounds can't be read.** Each select is 50 px wide and shows "Sol", "Ree", "Glo". At ≤480 px use `.browser #color-sounds{grid-template-columns:minmax(0,1fr)}`. It costs 144 px, and every name then fits.

3. **Six dead beat controls.** With Beat off, Kit, Busy, Swing, Level, Glitch and Glitch kind still show, dimmed. At ≤480 px: `#beat-row:has(#beat option[value=off]:checked) .knob.idle{display:none}`.

4. **Uneven gaps in Music.** `.browser label{margin-bottom:9px}` beats `.knob{margin:0}`, so some rows sit further apart than others. At ≤999 px: `.browser .knob,.browser .knob label{margin-bottom:0}`. With finding 3, Music drops from 694 to 434 px.

5. **Blank space in Scenes.** An empty `#scene-tools` holds 66 px, and "Scratch" wraps alone.
   - ≤999 px: `#scene-tools:empty{display:none}`
   - ≤480 px: `#scenes .chip-btn{padding:3px 8px}`
   - The card drops from 249 to 143 px. At 360 px "Scratch" still wraps.
   - Cost: the cards below move down when the first scene is picked. The scene chips don't move.

6. **Camera errors appear off-screen.** The Camera button is sticky but `#problem` isn't. Scrolled to 900, I saw no message after a refusal. Where `#stage-bar` moves into `#screen`, also append `#problem` and `#asleep` (*untested*). The message also stayed after tapping Canvas and Play, so clear `#problem` in `$('draw').onclick` (*untested*). The "Saved…" note after recording has the same placement problem.

7. **The bar grows a third row with the camera menu.** Un-hiding `#which-camera` by hand made the bar 120 px instead of 81, and the sticky block 351. I'm inferring that phones with several cameras show this menu. At ≤999 px: `#film span{display:none}` and `#which-camera{flex:1 1 0;min-width:0}`. In the prototype this brought the bar back to 81 px with a 127 px menu. Give `#film` an `aria-label`.

8. **Beat dots.** At 360 px they wrap onto their own line (bar 94 px). Put `#beat-here` right after `#line` when `innerWidth < 1000`, and set `.tabs{order:1} #film{order:2} #which-camera{order:3}` inside `#stage-bar`. The bar is then 81 px at both widths.

9. **Edges.**
   - The picture touches the header line (0 px gap). Add `#screen{margin-top:10px}` at ≤999 px; it scrolls away.
   - The footer sits 2 px from the edge, because a later `#legal{margin:0 2px}` overrides the phone rule. Move that line above the media block.
   - On phones, end `#private` after "stay on this device." The rest is keyboard shortcuts.

10. **Clipped words in Music** (*untested*). "Held notes that bend" and "A part per color (band)" are cut. Rename the options "Held, and bend" and "A part per color".

**Bottom bar: no.** Play, the source and Record are already sticky under the picture. A second fixed bar would take more height and sit by the phone's home gesture. **Start closed:** Wires and More settings only, as now. The header is fine. Both themes held up in the screens I checked.

**3. Sound picker**
Best: a button that opens a list in place, with previous/next arrows beside it.
- **Not a native select.** It can't show a description under each name, and I expect phone pickers to cover the picture and close after each choice.
- **Not a floating dropdown.** On desktop the card is inside `#stage`, which has `overflow-y:auto`, so it would be clipped.
- **In place:** the list replaces the sliders and color rows while open. The picture stays in view, every tap plays at once, and the list stays open. The arrows step through packs without opening it.

Replace the `data-knob="sound"` line with:
```html
<div id="room-box">
 <div id="room-row" data-knob="sound">
  <button id="room-pick" class="btn" type="button" aria-expanded="false" aria-controls="rooms"><span></span><i class="chevron"></i></button>
  <button class="btn step" type="button" data-step="-1" aria-label="Previous sound"><i class="chevron"></i></button>
  <button class="btn step" type="button" data-step="1" aria-label="Next sound"><i class="chevron"></i></button>
 </div>
 <div id="rooms" role="group" aria-label="Sounds" hidden>
  <!-- each: <button type="button" class="room" data-room="Dusk" aria-pressed="true"><b>Dusk</b><span>about</span></button> -->
  <button id="rooms-done" class="btn" type="button">Done</button>
 </div>
</div>
```
```css
#room-row{display:grid;grid-template-columns:minmax(0,1fr) 34px 34px;gap:5px;border-radius:6px}
#room-row .btn{padding:4px 9px;background:var(--bg)}
#room-row .step{display:grid;place-items:center;padding:0}
#room-row .step[data-step="-1"] .chevron{rotate:135deg}
#room-pick{display:flex;align-items:center;justify-content:space-between;font-weight:600}
#room-pick .chevron{rotate:45deg}
#room-pick[aria-expanded=true] .chevron{rotate:225deg}
#rooms{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 6px;margin-top:6px}
.room{min-width:0;padding:3px 9px;background:none;border:1px solid transparent;border-radius:6px;color:var(--text);font:inherit;line-height:1.35;text-align:left;cursor:pointer}
.room b,.room span{display:block}
.room b{font-weight:600}
.room span{color:var(--muted);font-size:12px}
.room:hover{border-color:var(--line)}
.room[aria-pressed=true]{background:var(--accent);color:var(--on-accent)}
.room[aria-pressed=true] span{color:inherit}
#sounds-pane.picking>:not(#room-box){display:none}
#rooms-done{display:none}
@media (pointer:coarse),(max-width:480px){
 #room-row{grid-template-columns:minmax(0,1fr) 44px 44px}
 #room-row .btn,.room{min-height:44px}
 #rooms-done{display:block;grid-column:1/-1;margin-top:4px}
}
@media (max-width:480px){#rooms{grid-template-columns:minmax(0,1fr)}}
```
**Behavior**
- `#room-pick` toggles `#rooms.hidden`, `.picking` on `#sounds-pane`, and `aria-expanded`.
- Tapping a pack calls `platform.pickRoom(room)` then `draw()`. Tapping the chosen one, or Done, closes the list. Arrows wrap around.
- Add Escape to close and return focus to `#room-pick` (*untested*).
- In `scenes.js` `draw()`, change `#rooms button` to `#rooms [data-room]`, and set the button's name there too.
- Keep `data-knob="sound"` on the row, not the box, or the whole list flashes on every pick.
- Keep `#room-about` below; it also says which colors keep their own sound.

**Text:** keep every `about` to about 45 characters. Six of today's eight overflow one line at 390 px, seven at 360. These fit:
- Tape "Worn cassette: pianos, plucks and hiss"
- Night "Bright synths, growling bass, wide and clean"
- Timber "Marimba, bowed strings and hand drums"
- Frost "Bowed metal and breath, far off in the cold"
- Sunday "Church organ, warm bass and a live kit"
- Vinyl "Scratched soul: keys, flute, hard drums"
- Rain "Soft mallets and dripping water on a porch"

**Size with 14 packs (6 were placeholders):** closed is one row, 44 px on phone and 28 on desktop. Open, the list is 682 px on phone, about 10 packs visible under the picture. On desktop it is 299 px in two columns, but at 1280x800 the last rows need a scroll inside the left panel.

**4. Don't change**
- The sticky picture with Play, source and Record attached.
- Section order, and Sound starting open.
- The big Play button over a ready-made drawing.
- "It set: …" links with Undo, and the flash on changed controls.
- Colors lighting up as they sound.
- The type, both palettes, and the dark patch bay in light mode.
