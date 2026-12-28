# Reports

Design work, testing and measurements behind the browser instrument. Reports are
kept as they were delivered, so they describe the app on that day, not now.

Name new ones `YYYY-MM-DD-topic.md`, and say at the top who made it, how, and what
came of it. Leave out photos, camera recordings and anyone's saved settings.

## Design

- [What shape means to each instrument](design/2026-12-27-shape-per-instrument.md)
- [Sound packs: ambient and electronic, round 1](design/2026-12-27-sound-packs-ambient-1.md)
- [Sound packs: ambient and electronic, round 2](design/2026-12-27-sound-packs-ambient-2.md)
- [Sound packs: film and acoustic, round 1](design/2026-12-27-sound-packs-film-1.md)
- [Sound packs: film and acoustic, round 2](design/2026-12-27-sound-packs-film-2.md)
- [Sound packs: soul and lo-fi, round 1](design/2026-12-27-sound-packs-soul-1.md)
- [Sound packs: soul and lo-fi, round 2](design/2026-12-27-sound-packs-soul-2.md)
- [Sound packs: synths and club](design/2026-12-27-sound-packs-synth-club.md)
- [Sound packs: games and toys](design/2026-12-27-sound-packs-games-toys.md)
- [Sound packs: orchestra and bronze](design/2026-12-27-sound-packs-orchestra-bronze.md)

## Security

- [Before going online](security/2026-12-27-before-going-online.md)

## QA

- [QA: layers](qa/2026-12-28-layers.md)
- [QA: before going online](qa/2026-12-27-before-going-online.md)
- [QA: camera, photos and detection](qa/2026-12-27-camera-photos-detection.md)
- [QA: the code view](qa/2026-12-27-code-view.md)
- [QA: every music setting](qa/2026-12-27-music-settings.md)
- [QA: scenes, canvas, saving and sharing](qa/2026-12-27-scenes-canvas-saving-sharing.md)
- [QA: the new look, and GitHub Pages](qa/2026-12-27-new-look-and-pages.md)
- [QA: sound reliability](qa/2026-12-27-sound-reliability.md)

## Usability

- [Usability: a developer into code art, round 1](usability/2026-12-27-developer-1.md)
- [Usability: a developer into code art, round 2](usability/2026-12-27-developer-2.md)
- [Usability: a developer into code art, round 3](usability/2026-12-27-developer-3.md)
- [Usability: a musician curious about code, round 1](usability/2026-12-27-musician-1.md)
- [Usability: a musician curious about code, round 2](usability/2026-12-27-musician-2.md)
- [Usability: a musician curious about code, round 3](usability/2026-12-27-musician-3.md)
- [Usability: a musician curious about code, round 4](usability/2026-12-27-musician-4.md)
- [Usability: a live-visuals performer, round 1](usability/2026-12-27-performer-1.md)
- [Usability: a live-visuals performer, round 2](usability/2026-12-27-performer-2.md)
- [Usability: a product designer, round 1](usability/2026-12-27-product-designer-1.md)
- [Usability: a product designer, round 2](usability/2026-12-27-product-designer-2.md)
- [Usability: someone who stumbles in, on a live camera](usability/2026-12-27-stumbler-1-camera.md)
- [Usability: someone who stumbles in, round 1](usability/2026-12-27-stumbler-1.md)
- [Usability: someone who stumbles in, round 2](usability/2026-12-27-stumbler-2.md)
- [Usability: someone who stumbles in, round 3](usability/2026-12-27-stumbler-3.md)
- [Usability: a curious tinkerer, round 1](usability/2026-12-27-tinkerer-1.md)
- [Usability: a curious tinkerer, round 2](usability/2026-12-27-tinkerer-2.md)
- [Mobile: gestures and flow](usability/2026-12-27-mobile-gestures.md)
- [Mobile: accessibility and reach](usability/2026-12-27-mobile-accessibility.md)
- [Mobile: layout, and a picker for sounds](usability/2026-12-27-mobile-layout.md)

## Measurements

- [What each shape does, and clicks](measurements/2026-12-27-shapes.md)
- [The backing beat: levels and timing](measurements/2026-12-27-backing-beat.md)

## Page tests

`qa/page-tests` drives the built page in headless Chrome. GitHub runs them all on every
push to `main` and every pull request, and nothing goes online until they pass. To run
them here, which takes about 15 minutes, or only some:

    make site-test
    python3 reports/qa/run.py
    python3 reports/qa/run.py --only stack --only teach

`qa/run.py` lists what runs, and at which screen sizes. `qa/media` draws the photo and the
camera clip they look at. A few tests aren't on the list: `clicks`, `covered`,
`glitch-sounds`, `overload`, `shapes` and `soak` take long, need a busy computer, or
measure rather than pass or fail. To run one by itself:

    go run ./reports/qa/media WORK
    python3 browser/serve.py dist/site-test 18091
    node reports/qa/page-tests/overload.mjs WORK http://localhost:18091/ 1400x900 tag

`WORK` is any folder, for screenshots and browser profiles too. `shapes.mjs` also needs
`old-synth.js` in it, the version of `browser/synth.js` to compare with, must run from the
project folder, and takes its sounds from the tag: `fam-round,sub`.

- `hostile.mjs` attacks the page with links, files and broken saved data
- `monkey.mjs` plays at random; the tag's number is the seed: `mk7 45 camera`
- `soak.mjs` plays for minutes and watches for leaks: `so 5`
- `random.mjs` presses both Random buttons a few hundred times and checks what comes out
- `covered.mjs` checks MIDI timing with the page hidden, as it is behind a DAW: end with `camera` to use the camera
- `phone-camera.mjs` hides the video, as some phones do, and checks the camera can still be seen
- `phone-wires.mjs` wires things up with a finger, on a phone-sized screen: give it a size, such as `360x700`
- `phone-canvas.mjs` draws, scrolls, shares and records with a finger
- `packs.mjs` plays every sound in the app, with and without a band
- `tempo-movement.mjs` shakes a shape and checks that the tempo follows
- `ready-wires.mjs` stacks the ready-made wires, takes them out, and times the glitch
- `examples.mjs` plays every example, tries every mode on a drawing of your own, and goes back with Undo: end with `1`, `2` or `3`
- `code-panel.mjs` opens the code from the top of the page, edits it and undoes it
- `suggest.mjs` types code with real key presses and takes the suggestions, with Enter, Tab, arrows and taps
- `layers.mjs` plays several pictures at once, checks that they keep time, and measures up to eight
- `master.mjs` wires layers to each other and to the whole song, renames one, and goes back to a single layer
- `camera-start.mjs` measures real sound while a camera is slow, blocked, stops or never comes, and after the sound restarts (PART=2 for several layers, DARK=1 with a black camera picture)
- `overload.mjs` gives the computer more sound than it can work out, and checks that the page plays fewer notes and is heard again
- `rows.mjs` uses the layers' rows with a real mouse, keys and a finger: renaming, removing and Undo, focus
- `typed-and-gone.mjs` types code and opens another layer at once, and checks what a layer and Master offer
- `layers-session.mjs` checks that removed layers leave nothing running and stopping is silent (PART=2: scenes, links, reloads and MIDI with layers)
- `master-boxes.mjs` wires layers and their colors in Master's patch bay, with a mouse and a finger
- `layers-camera.mjs` plays a camera layer over a drawn one
- `two-windows.mjs` saves scenes from two windows and checks that none is lost
- `stack.mjs` reloads, saves, shares and undoes a stack of layers with a photo in it
- `stack-code.mjs` writes every layer as text, pastes it back, and makes mistakes in it
- `layer-examples.mjs` plays each of the layer examples and checks that every layer sounds
- `example-sources.mjs` picks examples from the camera and the canvas, and goes back with Undo
- `master-view.mjs` checks Master's tiles, what each row says, and whose beat a stack plays to
- `../webkit/check.py` runs the page in WebKit, as on an iPhone, and checks that finished notes and removed layers stop costing anything
- `pause.mjs` checks that the bars stop with the music and go on from there
- `teach.mjs` teaches it a color from a photo, names it, wires it, forgets it and brings it back
- `grays.mjs` checks that black, white and grays play, and that a photo's background doesn't
