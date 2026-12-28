# Mobile: accessibility and reach

> Mobile reviewer, accessibility and ergonomics (an AI agent), 2026-12-27. The report as delivered; the app has changed since. Tested in simulated phones and offline renders, not on a real phone or by ear.
>
> What came of it: The scrolling, naming, landscape and sound list fixes were made. Buttons went to about 40 px, not 44, to keep the pinned picture small. Showing hover help on touch is still to do.

**1) Verdict**

The layout works in portrait and labels mostly read well, but two bugs change the music when someone is only scrolling, and 15 sliders have no name for a screen reader. Fix those first, then landscape, then target sizes: 230 of 256 controls are under 44x44, though only 22 are under 24.

[M] = measured in headless Chrome with touch. [C] = read from code. [S] = known Safari behavior I couldn't check. No real phone or screen reader was used, and I didn't load a photo.

**2) Measured failures (390x844 unless noted)**

| Element | Now | Needed |
|---|---|---|
| `#freeze #stop #mute` | 34x34, gap 4 | 44, gap 8 |
| `#play`, `#line`, tabs, `#film`, chips | 34 high | 44 |
| `#theme #github` | 30x34 | 44 |
| `#scrub` | 26 high, 2 above Play | 44 |
| Shape buttons / `.paint` | 32x32 / 30x30, gap 4 | 44 |
| `#smaller #bigger` | 28x32 | 44 |
| `.solo` / `.square-btn` | 24x24, gap 3 / 30x30 | 44 |
| Color sound selects | 50x34 (36x34 at 360), about 24 px for the name | full name |
| Mixer faders | 18 wide | about 33 fits |
| Inner summaries (Fine-tuning, etc.) | 20 high | 44 |
| `#seen` buttons | 22-24 high | 44 |
| Patch dots | 44x36 | nearly there |
| Selects, text inputs, `#wires-code` | 14 px | 16 px |
| `small`, `#file-note` (mixer text also 11 px in CSS) | 11 px | 12 px |
| `--danger` as error text, dark | 3.49 on card | 4.5 |
| `.chip` when off (White) | 3.99 dark, 3.11 light | 4.5 |
| Button and select borders | about 1.5 | 3 (advisory where text identifies the control) |
| Pinned picture, 844x390 | 220 of 390 px | much less |
| 195 px wide (200% zoom) | page is 224 wide, Photo cut off | no sideways scroll |

**3) Findings, by harm**

CSS goes at the end of `browser/style.css`. "Tried" means I injected it into the served page.

1. **Scrolling changes sliders. [M]** A swipe up starting on Tempo scrolled the page and moved 90 to 205. Echo and Space jumped too. iOS may differ [S]. Tried: Tempo stays at 90, sideways drags still work.
```js
let held=null;
addEventListener('pointerdown',e=>{held=e.pointerType!=='mouse'&&e.target.matches?.('input[type=range]')?[e.target,e.target.value]:null},true);
addEventListener('pointercancel',()=>{if(!held)return;const [el,v]=held;held=null;if(el.value===v)return;el.value=v;for(const t of ['input','change'])el.dispatchEvent(new Event(t,{bubbles:true}))},true);
```

2. **Scrolling from "Colors in view" switches a color off. [M]** A swipe starting on Red turned Red off, because `platform.js` toggles on `pointerdown` (about line 1323). Keep the color and x/y on pointerdown, clear them on `pointercancel`, and call `toggleColor` on window `pointerup` if it moved under 10 px. Tried: a swipe no longer toggles. The tap reached the toggle call, but I couldn't run it from outside the module.

3. **15 sliders and the Chords menu have no accessible name. [M]** `<output>` comes first in the label, so the label names the output instead. Tried: none left unnamed.
```js
for(const l of document.querySelectorAll('label:has(output)')){const c=l.querySelector('input,select');if(c&&!c.hasAttribute('aria-label'))c.setAttribute('aria-label',l.firstChild.textContent.trim())}
```
Run it after `platform.js` builds the desk.

4. **Landscape is mostly picture. [M]** Put it beside the controls. Tried at 844x390 and 844x330: the picture and its buttons fit (363 and 322 px). The `#sound-more` line is untried.
```css
@media (max-width:999px) and (max-height:480px) and (orientation:landscape){
 body.browser{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-content:start}
 .browser header{grid-column:1/-1}
 body.browser :is(#stage,main,#desk)>*,#legal{grid-column:2}
 #beat-here{display:none}
 #sound-more{grid-template-columns:1fr 1fr}
 body.browser #screen{grid-column:1;grid-row:3/span 40;align-self:start;--wide:min(100%,(100svh - 140px)*var(--ar,1.7778))}
}
```

5. **Typing: zoom, and little room.** iOS zooms fields under 16 px [S]. The code box starts at y=316, under the pinned picture [M], so a keyboard leaves a thin strip. The size is in item 6. Unpin while typing (tried on the code box):
```css
@media (max-width:999px){body.browser:has(textarea:focus,input[type=text]:focus,input[type=number]:focus) #screen{position:static}}
```

6. **Small targets.** Tried at 390. The page grows about 25% and the pinned area 20 px. If that's too much, do the stage bar, solo and color squares first.
```css
@media (pointer:coarse),(max-width:480px){
 .browser .btn,.browser .chip-btn,#stage-bar .btn.icon,#tools .btn,#theme,#github{min-height:44px;min-width:44px}
 .browser select,.browser input[type=text],.browser input[type=number],.browser textarea{min-height:44px;font-size:16px}
 .browser input[type=range]:not([data-strip]){height:44px;margin:0}
 .browser .strip input[type=range]{width:100%} .strip i{pointer-events:none}
 .solo,.square-btn{width:44px;height:44px}
 #add-shapes .btn{display:grid;place-items:center}
 #colors-card>summary{min-height:56px}
 .paint{position:relative;width:32px;height:32px;margin:6px 0}
 .paint::after{content:'';position:absolute;inset:-8px -4px}
 #seen button,.browser .more>summary,#wires-snippets button{min-height:44px}
}
```
`#scrub` stays 26 high, because its ID rule wins. Raising it adds to the pinned height.

7. **Sound names are cut to two or three letters. [M]** `@media (max-width:480px){#color-sounds{grid-template-columns:minmax(0,1fr)}}`. Tried: full names show.

8. **Focus order doesn't match the screen. [M]** Sound is read before Start from. When `innerWidth<1000`, run `$('colors-card').before($('scene-card'))` at startup. Tried: the visual order is unchanged.

9. **Mixer reset doesn't suit touch. [M]** "Double-click a fader" fired no dblclick from two taps, and the taps moved it to 35%. Reset on two `pointerup`s within 350 ms, and say "Double-tap" on touch (untried).

10. **Help that touch never shows. [M/C]** 77 visible `title`s at 390. The ones that matter: Line, Freeze, Lock shapes, both Keep buttons, Solo, and why Repeat or Scale is dimmed. Show the dimmed reasons as `<small class="why">`, and use `#tools-hint` for Lock shapes. Drop "(F)", "(press 1)" and "hold Shift" on touch.

11. **Contrast and tiny text.** `.wires-errors li,#wires-values .wrong{color:light-dark(#b80000,#ff8a80)}`, `.chip{opacity:.7}`, `.browser small,.strip,.strip output{font-size:12px}`. Untried. Check the mixer, where "100%" labels already touch.

12. **200% zoom.** `@media (max-width:300px){#screen{position:static!important}#stage-bar .tabs{flex:1 1 100%}#stage-bar .tabs .btn{flex:1;padding-inline:2px}}`. Tried: overflow drops from 224 to 207, not to zero.

Reach: once scrolled, Play sits about 250 px from the top, a stretch one-handed. I'd leave it, since staying beside the picture is worth more.

**4) Passes, keep**

- Pinch zoom isn't blocked by the viewport tag. No sideways scroll at 390 or 844.
- No `viewport-fit=cover`, so Safari keeps content clear of the notch itself [S]. Don't add it without safe-area padding.
- Main text 15:1 or better, muted 9:1 or better, in both themes.
- All buttons are named. Pressed states are set, and status regions made no changes in 5 seconds of playing.
- Patch dots are 44 wide and names aren't cut. The picture never covers controls that are scrolled clear of it.
- Dragging on the canvas while playing doesn't scroll the page.
- Reduced motion covers the wire pulse and record blink [C].
- Share is a one-line notice, not a dialog. Code is a tab in Wires.

Scripts, screenshots and the full CSS (`fix.css`) are in `access`. All Chromes are closed.
