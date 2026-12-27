# Synesthesia

**Play it: [synesthesia.zachisntdead.com](https://synesthesia.zachisntdead.com)**

Color into music, in your browser. Draw shapes, use a photo or point a camera at
something colorful, and play what it sees.

Everything runs on your own device. Pictures and sound are never sent anywhere.

```sh
make browser-serve    # build, then open http://localhost:8091 (needs Go and Python 3)
```

## The website

- It starts in Track mode: everything in view sounds, position sets pitch, and movement bends and brightens the note
- **Wires** decide what movement does, as cables you drag in a patch bay, a list, or code to share: `red.height -> blue.brightness`, `distance(red, blue) -> echo 1..0`, `green.appears -> chord.next`, `any.thickness -> all.loudness` (`instrument/wires`). Any input can drive any output. In a DAW, wired loudness is CC 11, brightness CC 74, echo CC 12 and bend is pitch bend, all on channel 1 of the color's port
- **The canvas** it opens with is yours to change: add shapes, drag, resize and recolor them while the line plays them. Higher shapes play higher notes, and copies land on the beat. Saving a scene keeps the drawing
- Tap a color under the picture to turn it off or back on
- **Use a photo** instead of the camera: a playhead crosses it in time and plays what it reaches. Drag the picture or slider to scratch it like a record. Wires can read the line (`playhead.speed -> all.brightness`) or run by themselves (`wave(8) -> tempo 80..120`). Inputs mix with `+`: `wave(3) + red.height -> red.pitch`
- **Everything that shapes the music is on one screen**: sound, tempo, key, chords, how shapes play, timing, and what each color plays. Picking a scene lights up the controls it moved and says what it set
- **Eight sounds** (Dusk, Tape, Night, Timber, Frost, Sunday, Vinyl, Rain), each with its own instruments for every color and band part, plus Echo, Space and Wear. All made live in `browser/synth.js`, no samples
- **Scenes** set everything at once: four ready-made ones, plus your own. **Share** copies a link that carries the sound and wires (never the photo)
- **Code** shows everything as text: wires, music, sound, colors, canvas, band and camera settings. Edit a line and it plays; move a shape and its line changes. Copy it, save it as a file, or paste someone else's (`browser/sheet.js`)
- If the sound stops, the page says why under the picture, and restarts it if it has died
- Sound card: pick each color's sound, or send the notes to MIDI ports (Ableton) from Chrome or Edge. MIDI clock and Follow are desktop only
- Load and save the desktop app's `chromesthesia.json`
- The page is the desktop panel (`instrument/web/static`) plus `browser/` (camera, sounds, worker); `cmd/browser` is the Go side, compiled to WebAssembly
- `make browser` puts the static site in `dist/browser`. Camera access needs https anywhere but localhost
- **To put it online**, `make site` makes a smaller, minified copy in `dist/site` (`make site-serve` to try it). It has a `_headers` file with the security headers, which Netlify and Cloudflare Pages read; on other hosts, set the same ones yourself
- Every push to `main` tests the site and puts it on GitHub Pages (`.github/workflows/pages.yml`). Pages doesn't read `_headers`: the page's own rules still apply, but only a proxy such as Cloudflare can add the headers

## The desktop app

Still called Chromesthesia, its older name. The same instrument for playing a DAW: it watches the camera with OpenCV and sends each
color to its own MIDI port.

It needs Go, OpenCV 4 (not 5) and a DAW. On a Mac: `brew install opencv@4 pkg-config`,
and `make` finds it. Elsewhere, see the [GoCV setup guide](https://github.com/hybridgroup/gocv#how-to-install).
In the DAW, turn on **Track** for each color's port, and **Remote** for the effects port.
`live-remote-script` is an optional bridge to Ableton Live 11.

```
camera → vision → track → perform → voice → MIDI
```

- `instrument/vision`: finds colored blobs (HSV / LAB / hybrid)
- `instrument/pixels`: the same blob finding in plain Go, without OpenCV, for the browser version; a test in `vision` checks the two agree
- `instrument/track`: gives each object a stable ID and motion, with flicker hysteresis
- `instrument/perform`: all musical decisions. Play modes **Pulse** (notes on appear and movement), **Hold** (sustain, follow pitch) and **Track** (Hold + bend/slide, optional MPE)
- `instrument/voice`: the only code that sends notes; owns note lifecycle, MPE channels and grid-scheduled starts
- `instrument/clock`: the tempo clock. **Lead** (sets the BPM, sends MIDI clock + Start/Stop; optional dynamic tempo from motion) or **Follow** (locks to Ableton's MIDI clock). **Grid** timing snaps note starts and Repeat to its steps
- **Arrangement**: **Classic** (every color follows the shared Play settings) or **Band** (each color plays a role: Bass, Pad, Lead, Arp, Drum, Color tensions, or Off, each with its own register, timing, note length and more)
- **Compose**: a chord progression (`C Am F G7` or numerals like `I vi IV V`, `:2` for two bars) that changes on bar lines; each color plays a chord tone
- `instrument/settings`: one typed settings struct, saved to `chromesthesia.json` (colors imported from `color-config.json` on first run)
- `instrument/web`: control UI at http://localhost:8090

```sh
make run                                    # play live (q or Esc in the preview quits)
make run ARGS="-replay recordings/x.jsonl"  # replay a recorded session, no camera
make run ARGS=-mute                         # everything but MIDI output
make test                                   # includes "feel" tests over synthetic sessions
```

Use **● Record** in the UI to capture what the camera sees to `recordings/`. Recordings
replay through the exact same code, so they work as regression tests and for tuning settings
without the camera.

How it was designed and tested is in [reports](reports/README.md).

## License

Copyright (C) 2024-2026 [Zach Gastley](https://zachisntdead.com)

The code is free software under the [GNU Affero General Public License, version 3](LICENSE).
Use it, change it and share it, but if you pass on a changed version, or let people use
one over a network, you have to offer them its source under the same license.

The license is for the code. The name Synesthesia, "Zach Isn't Dead" and its artwork
(`browser/look/favicon-*.png`) aren't part of it, so please give your version its own.

What it's built on is in [licenses](licenses/README.md).
