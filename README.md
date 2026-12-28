<div align="center">

# Synesthesia

🟥 🟧 🟨 🟩 🟦 🟪

**A browser instrument that plays colors.**

[**Play it in your browser →**](https://synesthesia.zachisntdead.com)

<img src="docs/playing.gif" width="720" alt="A line sweeps across colored shapes, and each one lights up as it plays">

</div>

I started this in 2024 by pointing a webcam at colors and asking it which notes they were.
In October 2025 it was in a show, Ars Machina at South River Art Studios, where people built
pictures out of felt and it played them through Ableton. This version runs in a web page and
has its own sounds, so you don't need Ableton unless you want it.

Give it a drawing, a photo or your camera and it plays the colors it finds. Your camera and
photos stay on your device.

**Jump to:** [Playing](#playing) · [Wires](#wires) · [Layers](#layers) · [Saving and sharing](#saving-and-sharing) · [Into Ableton or another DAW](#into-ableton-or-another-daw) · [Running it yourself](#running-it-yourself) · [Desktop app](#the-desktop-app) · [When it goes wrong](#when-it-goes-wrong)

## Playing

Open the page and press play. A line crosses the canvas and plays whatever it touches.

- Higher up is a higher note.
- Each color has its own instrument.
- The outline matters too. A star is harsher than a circle, and a triangle on a pluck
  sound plucks three times.

Drag things around, or press **Random** under the canvas for a new drawing. **Undo** brings
yours back.

Safari, Firefox and phones haven't been properly tested yet. If something's off, try Chrome.

### Canvas, camera or photo

**Canvas** is where you start. Drag a shape up from the bar, pull its corner to resize it, or
pick a color to repaint it. **Copy** adds another one a few beats along. **Lock shapes** keeps
them still, so dragging anywhere pulls the line back and forth like a record.

**Camera** plays whatever you hold up. Bright, solid colors in decent light work best. It looks
for color, not hands or faces. It will also play your orange wall. To stop that, click the orange square under the picture. Black, white and
grays play too, so do the same if a shadow or a shirt gets in the way.

**Teach** makes a color out of anything you tap in a photo or on camera. Press it, then tap your
hand and it follows your hand. Your face is close to the same color, so keep it out of the picture
or it plays too. **Only this** turns everything else down. What you teach gets its own row under
**Sound**, where you can rename it or forget it, and its own name in wires. A layer can learn six.

**Photo** plays a picture from your computer, and you can scratch that too.

**Line** turns the line on or off. Without it the whole picture plays at once, which is how the
camera starts.

### Changing the music

**Modes** are how shapes play. Each has its own sound, tempo, chords and drum beat, and leaves
your drawing and wires alone:

| | |
|---|---|
| Drift | Each shape holds its note |
| Band | Each color is a player: chords, bass, melody |
| Pulse | Short notes that repeat in time |
| Pluck | One short note for each shape |
| Chords | Each shape is a whole chord |
| Drums | Big shapes thump, small ones tick |

**Examples** are whole pieces, with a drawing and wires. They open the canvas and replace yours,
and **Undo** goes back, through several if you've tried a few. In Record player, hold the picture
and pull it back and forth, like a DJ with a record.

The **Camera** examples turn your camera on. Theremin plays higher on the right and louder at the
top, and Dance floor has drums that get busier as you move. After you pick any example you can
switch it to the canvas, camera or a photo.

**+ Layer** has examples with several pictures at once, wired to each other. More on those
[below](#layers).

Tempo, key and chords are under **Music**, along with how long shapes play and whether notes
wait for the beat. Turn on **Follow movement** beside the tempo and the music speeds up as things
move, which works best on camera. The drum beat is at the bottom of the same box. Each
mode brings one, and if you pick another or turn it off, yours stays when you change mode. Choose
**Your own…** to type a pattern.

**Sound**, under the picture, has 14 sets of instruments. Open the list, or step through them with the
arrows while it plays. You can also change what each color plays. Its **Mixer** tab is where you go when the drums eat everything. Color detection, writing
your own chords and MIDI are in **More settings**.

### Keys

| Key | Does |
|---|---|
| Space | Play and pause |
| F | Freeze the line where it is |
| M | Mute |
| R | Record a video |
| 1 to 9 | Pick a mode, then an example |
| Arrows, Delete, Cmd/Ctrl+Z | Nudge, remove and undo on the canvas |

## Wires

<div align="center">
<img src="docs/wires.png" width="560" alt="The patch bay, with cables from things in the picture to things you hear">
</div>

Wires connect what's in the picture to what you hear. Raise something red and the blue
sound gets brighter, if that's what you want red to do.

Drag from a dot on the left to a dot on the right. On a phone, tap one and then the other. **Random** makes some up for you, and
**Undo** brings yours back.

The buttons above them are ready-made wires, like **Pump** and **Glitch**. Stack as many as you like.
Each adds to what you have, and pressing it again takes out only its own.

Each wire is also a line of text, under **</> Code** at the top of the page:

```
red.height -> blue.brightness
playhead.speed -> all.brightness 0.5..1
wave(8) -> tempo 80..120
distance(red, blue) -> echo 1..0
green.appears -> chord.next
every(3) -> beat.glitch 0..0.7
```

The numbers at the end are the range. `1..0` runs it backwards.

| Wires can read | |
|---|---|
| `height` `across` `size` `speed` `roundness` | A color, or `any` for the biggest thing in view |
| `thickness` | How tall a shape is where the line crosses it |
| `distance(red, blue)` | How far apart two colors are |
| `appears` `leaves` `touch(red, blue)` | Something happening. It jumps, then fades |
| `playhead.across` `playhead.speed` | The line, and how fast you're scratching |
| `wave(8)` | Nothing in the picture. It goes up and down every 8 beats |
| `every(3)` | Nothing in the picture. It jumps on the beat every 3 beats, then fades |

| Wires can change | |
|---|---|
| `pitch` `loudness` `brightness` `bend` | A color, or `all` of them |
| `echo` `tempo` `chord.next` | Everything |
| `beat.busy` `beat.loudness` `beat.swing` `beat.glitch` `beat.fill` | The drums, if they're on |

Join inputs with `+` to mix them, like `wave(3) + red.height -> red.pitch`.

The code has everything else in it as well: the drawing, the chords, the mixer. Edit a
line and you hear the change.

It suggests what could come next as you type: **Enter** or **Tab** takes a suggestion, **Escape**
closes the list. Click a value, like the beat's, to see its choices, or press **Ctrl+Space** (or
**Alt+Down**) and go through them with the arrow keys: each one plays, and **Escape** puts yours back.

## Layers

<div align="center">
<img src="docs/layers.png" width="720" alt="Master open above three layers, with their pictures in tiles, each with its own line and name">
</div>

**+ Layer** at the top puts another picture on top of the one you have, and they all play
together in time. You can have up to eight. Each has its own canvas, camera or photo, mode, sounds
and wires, so you can loop a drawing under your camera, or put drums under chords.

It can start blank, with an empty canvas, or as a copy of the open layer. Click a row to open or close it. Each row has mute
(**M**), solo (**S**), a level, a pencil to rename it and **×** to remove it. **Undo** brings a
removed one back for 30 seconds.

**Master** is the whole song. Tempo, key, chords and the drum beat live there, because every layer
shares them. Open it to see every layer's picture at once, each in its own tile. Click one to open that layer.

Each row shows its layer's mode and example. Open the layer to change them. The beat comes from the layer with the drums: pick Drum machine over Moonrise and everything plays to
Drum machine's. If you've set the beat yourself, it stays, and you can still take the example's with
one click.

Master has wires too, and they can go from one layer to another. Use the layer's name for all of
it, or add a color for just that one:

```
layer_1.height -> layer_2.loudness
layer_2_red.appears -> chord.next
layer_3.across -> beat.busy
wave(8) -> layer_1.brightness
```

With more than one layer, wires to `tempo`, `chord.next` and the beat go in Master.

To hear what layers are for, start from one of the four under **+ Layer → Layer examples**: Rain on the hills, Block
party, Slow and fast, or Play along, which leaves a layer for your camera.

Layers are still there after a reload, photos too. A camera stays off until you open its layer.

## Saving and sharing

- **+ Save this** keeps a scene in your browser. With several layers, **+ Save this layer** keeps the
  open one and **+ Save all layers** keeps the lot. Clear your browser data and they're gone.
- **Share** copies a link with your sound, wires and drawing in it, for every layer. Photos are left out.
- **Record** makes a video of the picture with its sound.
- **</> Code → Save as a file** downloads everything except photos as text, every layer included. **Open a file**, next to it,
  loads it again.

## Into Ableton or another DAW

The page can send MIDI, so you can play your own instruments with it. You need **Chrome or
Edge**. Each color goes out on its own MIDI port, and the ports have to exist first.

### 1. Make the ports

Make one for each color you want, with these names:

`red` `orange` `yellow` `green` `cyan` `blue` `indigo` `violet` `Beat`

**Mac:** open **Audio MIDI Setup**, choose **Window → Show MIDI Studio** and double-click
**IAC Driver**. Tick **Device is online**, then add the ports with **+**.

**Windows:** install [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html), type
each name and press **+**.

You don't need all nine. A color with no port stays quiet, and the page tells you which
ones it couldn't find.

### 2. Point the page at them

Open **More settings** at the bottom of the page. In the **Sound** box in there (not the one
under the picture), set **Play through** to **MIDI ports**, and allow MIDI when your browser
asks. The built-in sounds turn off while this is on.

### 3. Set up the tracks

In Ableton Live:

1. In **Settings → Link, Tempo & MIDI** (**Preferences** in older versions), turn on **Track** for each port's input.
2. Make a MIDI track for each color. Set **MIDI From** to that color's port and **Monitor** to **In**.
3. Put an instrument on it.
4. Press play on the page.

In another DAW it's the same idea: one track per port, listening all the time.

### 4. Decide about MPE

When **Shapes play** is set to **Held notes that bend**, which is how the page starts, each
object gets its own MIDI channel so two red things can bend separately. This is called MPE. If
your instrument supports it, turn on **MPE** for the ports in Live too.

If it doesn't, or notes sound wrong, untick **More settings → Play → MPE**. The checkbox only
shows up with that setting. Everything else sends notes on channel 1.

### What gets sent

| From | MIDI |
|---|---|
| Shapes | Notes, on the color's port |
| Movement, with **Held notes that bend** | Pitch bend, plus CC 74 and pressure with MPE, or CC 1 without |
| A wire to `loudness` | CC 11 |
| A wire to `brightness` | CC 74 |
| A wire to `echo` | CC 12, on every color's port |
| A wire to `bend` | Pitch bend |
| The beat | Notes on `Beat`: kick 36, snare 38, rim 37, hat 42, open hat 46, shaker 70 |

Wires always send on channel 1. To put one on a knob in Live, turn on **Remote** for that
port and use MIDI Map (Cmd/Ctrl+M).

Some things to know before a show:

- Your DAW can cover the page. In Chrome the timing stays steady while it's hidden. Don't
  minimize it or let the computer sleep, since I haven't tested either.
- Layers share the ports: red in layer 1 and red in layer 2 both go out on `red`.
- It doesn't send MIDI clock. Set the same tempo in both. The [desktop app](#the-desktop-app) does send clock.
- **Record** has no sound while you're using MIDI ports. Record the audio in your DAW.
- The mixer's color sliders, Mute and Solo still work. The overall volume, Echo, Space, Wear and
  the drum glitches don't, since those belong to the built-in sound.

## Running it yourself

You need [Go](https://go.dev/dl/) 1.27 or newer, Python 3 and `make`. On Windows, use WSL,
because the Makefile needs `cp`, `sed` and other Unix tools.

```sh
git clone https://github.com/zgastley/synesthesia.git
cd synesthesia
make browser-serve
```

Then open <http://localhost:8091>. Use `localhost` and not your computer's IP address, or
the browser won't let it have the camera or MIDI.

| Command | Does |
|---|---|
| `make browser` | Builds a readable copy into `dist/browser` |
| `make site` | Builds the small version that goes online, into `dist/site`. Needs `perl`, and downloads two build tools the first time |
| `make site-serve` | Builds that and serves it at <http://localhost:8092> |
| `make test-site` | Runs the tests that don't need OpenCV |
| `make test` | Runs all the Go tests. Needs OpenCV |

To put up your own copy, change the addresses in `browser/head.html`, then upload `dist/site`
to anything that serves files over HTTPS. There's no server part. `_headers` has the security
headers for hosts that read it, like Netlify and Cloudflare Pages.

GitHub Pages ignores `_headers`, but everything else works there. Set Pages to deploy from
GitHub Actions, and `.github/workflows/pages.yml` tests, builds and publishes every push to `main`.

### Where things are

| Folder | What's in it |
|---|---|
| `browser/` | Canvas, camera, scenes, recording, and every sound (`synth.js`, no samples) |
| `instrument/` | The Go part. Finds colors, follows them and decides what to play |
| `instrument/web/static/` | The control panel and the patch bay |
| `cmd/browser/` | The Go part compiled to WebAssembly for the page |
| `cmd/chromesthesia/` | The desktop app |
| `reports/` | Test results and sound design notes |

## The desktop app

This is the older sibling, still called Chromesthesia. It has no sounds of its own. It
watches the camera with OpenCV and plays your DAW, and it can send MIDI clock or follow
Ableton's.

On a Mac:

```sh
brew install opencv@4 pkg-config
make run
```

It has to be OpenCV 4, because GoCV doesn't support 5 yet. On other systems, start with the
[GoCV setup guide](https://github.com/hybridgroup/gocv#how-to-install).

It needs the same MIDI ports as the website, so [make those first](#1-make-the-ports), then turn
on **Track** for each one in your DAW. The controls are at <http://localhost:8090>. To quit,
press Q or Esc in the camera window.

For Ableton Live 11 there's also a script that picks instruments from inside the app. The
**Ableton** section of the controls has the steps.

```sh
make run ARGS=-mute                         # no MIDI out
make run ARGS="-replay recordings/x.jsonl"  # play back a recorded session, no camera
```

## When it goes wrong

| Problem | Try |
|---|---|
| No sound | Look at the bottom of the picture, where the page says why it's quiet. Then check Mute and your system volume. If you're using MIDI ports, the sound comes from your DAW |
| It says the computer can't keep up | It's playing fewer notes so the sound doesn't cut out. Close other programs, remove a layer, or switch off colors you don't need |
| The camera won't start | Allow it in the browser's site settings, and close other apps using it |
| Everything is playing at once | Switch off colors you don't need. Then raise **More settings → Detection → Smallest object** |
| A color isn't found | More light. Then check it isn't switched off |
| "No MIDI port for: red" | The port is missing or named something else. Names have to contain the color |
| MIDI is blocked | Allow MIDI for the page in the browser's site settings, then choose **MIDI ports** again |
| MIDI notes come in late or in clumps | Reload the page to get the latest version. If it still happens, keep the page visible beside your DAW |
| Notes bend all over the place | Untick **MPE**, or use an instrument that supports it |

If it's still broken, [open an issue](https://github.com/zgastley/synesthesia/issues) and say
which browser you're using.

## License

Copyright (C) 2024-2026 [Zach Gastley](https://zachisntdead.com). The code is under the
[AGPL, version 3](LICENSE). You can use, change and share it. If you hand out a changed version, or
put one online for people to use, you have to share its source under the same license.

The name Synesthesia, "Zach Isn't Dead" and the artwork (`browser/look/favicon-*.png`)
aren't included, so call yours something else.

The other people's work in here is listed in [licenses](licenses/README.md).
