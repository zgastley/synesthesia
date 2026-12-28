# Mobile: gestures and flow

> Mobile reviewer, gestures and flow (an AI agent), 2026-12-27. The report as delivered; the app has changed since. Tested in simulated phones and offline renders, not on a real phone or by ear.
>
> What came of it: The canvas, wires, sharing and recording fixes were made. Pinch to resize, a camera flip button and a Perform mode were not.

**1. Verdict**

The flow is strong: one obvious Play, a picture that stays in view, and a tap-scroll-tap patch bay that works. Drawing by touch has one real bug (small shapes resize when you mean to move them), and landscape, feedback and getting things off the phone need work.

Labels:
- **Observed**: headless Chrome with touch emulation at 390x844, 360x740 and 844x390.
- **Code**: read, not run.
- **Safari**: known iOS behavior I couldn't check.

No real phone was used.

**2. Findings, most valuable first**

**1. A selected small shape can't be moved; it stretches. (Observed, all three sizes)**
- The first drag from the middle of the red circle moved it. The second changed it from 62x62 to 162x122.
- The resize zone is a 35px radius around the corner. On 7 of the 11 opening shapes (all the small ones) the shape's own middle is inside it. New shapes start selected at 66x66, so they have it too.
- Fix, `board.js:225`, first line of `hit` after `const s`: `if (s && Math.abs(x-s.x) <= s.w*.6 && Math.abs(y-s.y) <= s.h*.6) return { i: this.picked };`
- I patched this into the page: the middle moves, the corner still resizes.

**2. You can't scroll from the canvas. (Observed)**
- The sticky block is 312 of 844px (309 of 740). A vertical swipe on the canvas does nothing, even on empty space or with shapes locked. Camera and photo already allow it in CSS.
- Fix: `#frame.board #overlay { touch-action: pan-y }`, plus a non-passive `touchstart` listener on `#overlay` that calls `preventDefault()` when shapes are unlocked and `board.hit(...)` finds one.
- Prototyped: shapes still drag vertically, empty space scrolls, sideways still scratches. Check this one on a real iPhone.

**3. Landscape wastes the screen. (Observed)**
- The picture is 263x148 in the middle of an 844px screen, and the sticky block takes 220 of 390px.
- Fix, prototyped, after the existing phone rules:
```
@media (min-width:640px) and (max-width:999px) and (max-height:500px){
 body.browser{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:start}
 .browser header,#legal,#private{grid-column:1/-1}
 #stage>:not(#screen,#private),#desk>*,#wires,#more-settings{grid-column:2;margin-left:0}
 #screen{grid-column:1;grid-row:2/span 40;--wide:min(100%,62vh*var(--ar,1.7778))}
}
```
- The picture becomes 410x231 with controls scrolling beside it. The left block is 366px tall, so use about 50vh to leave room for Safari's bars.

**4. A recording is hard to keep on an iPhone. (Observed + Safari)**
- `#take` appears below the sticky block. When I recorded while scrolled down, it landed at y = -438, so there was no visible confirmation.
- "Saved to your downloads" is also the wrong idea on iOS, where people expect Photos or a share sheet.
- Fix: on phones, move `#take` inside `#screen`. In `record.js:73`, if `navigator.canShare?.({files:[f]})`, skip `link.click()` and show a primary "Save or share" button that calls `navigator.share({files:[f]})`. It needs its own tap.

**5. Share only copies a link, and only from the top of the page. (Observed + Safari)**
- The notice pushes the picture down about 86px.
- Safari may refuse the clipboard write because it comes after an `await`; the fallback is a raw text box.
- Fix, `scenes.js:423`: on touch, call `navigator.share({title, url})` when available, ignore `AbortError`, otherwise copy. Show the notice as a fixed toast at the bottom.

**6. Picking up a wire says almost nothing. (Observed)**
- After tapping Red's dot, the far side stays bright and the dot turns green, but the caption still reads "Tap a dot on each side…". It sits below the bay, often off screen.
- `follow()` (`patch.js:365`) only speaks when the target changes, so the first tap is silent.
- Fix: at the end of `lift()`, when armed, say "Red picked up. Tap a dot under What you hear, or tap here to cancel." On phones, make `.patch-say` `position: sticky; bottom: 0` with a background while armed.

**7. A new wire's settings open out of sight. (Observed)**
- After joining Red to Echo, the settings opened at y = 940 on an 844px screen.
- Fix: say "Red → Echo connected", with Settings (scrolls to `.wire-edit`) and Undo buttons in that same caption. Don't auto-scroll; people often make several wires in a row.

**8. Two fingers fight over a shape. (Observed)**
- A pinch on the blue hill made it jump 143 units sideways and 86 up, with no resize.
- Smallest fix, `platform.js:1036`: ignore a `pointerdown` when `!e.isPrimary`, and ignore moves from other pointers.
- Better: with a shape picked, scale it by the change in finger distance, as one undo step.

**9. Your finger hides what you're placing. (Observed)**
- A new shape is about 37px wide and sits exactly under the finger when dragged from the tray.
- Fix, `platform.js:718`: for touch, draw the ghost 44px higher, and use the same offset in `over()` and in the drop.

**10. Edit buttons are small, and destructive ones sit beside safe ones. (Observed)**
- − and + are 27x32, colors 30x30, shapes 32x32, headphone buttons 24x24. Clear is 4px from Undo.
- Fix under `pointer: coarse`: 40px minimum for `#smaller`, `#bigger` and `#add-shapes .btn`; 36px for `.paint` and `.solo`. Order the last row Random, Lock shapes, Start over, Clear. Keep Undo beside Delete.

**11. The sticky block grows with two cameras. (Observed with two fake cameras)**
- `#which-camera` pushes Record onto a third row, taking the block from 284 to 323px.
- Fix: on touch, replace the menu with one 34px flip icon that switches front and back. If the menu stays, cap it at `max-width: 60px`.

**12. iPhone sound and zoom. (Safari; code confirms nothing handles them)**
- The silent switch can mute web audio, so the first Play may seem broken. In `wakeSynth`, add `if (navigator.audioSession) navigator.audioSession.type = 'playback'`, then test it with the camera on.
- Safari zooms in on fields under 16px. `.scene-name` is 14px and gets focus right after "+ Save this". Set text and number inputs to 16px on touch.
- Add `touch-action: manipulation` to buttons, so quick taps on Tap or + don't zoom.

**3. What must not change**
- The big Play button, and the opening drawing that sounds good at once.
- The sticky picture with Play and Record in reach.
- Drag empty space to scratch, tap to jump.
- Shapes dragged up from the tray, with tap-to-add as the easy way.
- Undo after Random and Clear, with no "are you sure".
- Tap, scroll, tap in Wires. The 44x36 dots work, and a swipe doesn't drop the wire.

**4. One bigger idea**

A **Perform** mode: one button hides everything except the picture, Play, Record and four scene chips, full width, with shapes locked and the screen kept awake (`navigator.wakeLock`). On a phone, editing and playing compete for the same space, and this gives playing its own screen. It would reuse the lock and scenes already there.

Scripts and screenshots are in `ios`. No project files were changed.
