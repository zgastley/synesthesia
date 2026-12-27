# QA before going online

By Claude, 2026-12-27, on `feature/v3`. Every page test and Go test against the
minified build with its security headers, plus three new kinds of test. All in
headless Chrome on a Mac, with a stand-in camera clip.

## New tests

- **`monkey.mjs`** clicks, drags, types and presses keys at random, about 12 moves a
  second, and after every 8 moves checks that the engine answers, the sound is whole and
  doesn't clip, no value was lost, and the page still fits. It reloads now and then
  and checks that everything was remembered. The tag's number picks the moves, though
  timing varies a little from run to run
- **`soak.mjs`** plays for minutes with the beat, glitches and five wires going, and
  watches memory, elements, notes and answering time
- **`hostile.mjs`** is in the [security review](../security/2026-12-27-before-going-online.md)

## Found and fixed

| What | How it showed |
|---|---|
| Deleting a scene while its name was being typed broke the page until a reload | random play |
| Saving a scene while another was being named was an error | random play |
| In the patch bay, by keyboard: a color going away while a cable was held left dots that did nothing but fail | random play |
| An example wire clicked just as the picture changed between canvas and camera did nothing | random play |
| A nonsense color range in a settings file broke the Code view | hostile |
| A number saved where the open sections are kept broke the page | hostile |

## Results

- Six random runs after the fixes, on phone, tablet and desktop sizes, two of them on the
  camera: 3,656 moves and 15 reloads, nothing wrong. Then eight more, from 360 to 1,920 wide:
  7,056 moves, nothing wrong
- Five minutes on the canvas and five on the camera: memory level at 6.6 MB, no notes
  piling up, answers in 15 ms or less
- The minified build is no slower: 16 ms a picture, against 18 for the plain one

## Not tried

Safari and Firefox, real phones and fingers, real cameras and light, MIDI to a real
program, playing for hours, and how any of it sounds to a person.
