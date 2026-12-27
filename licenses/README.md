# Other people's work in this project

This project's own license is [LICENSE](../LICENSE). It builds on the work below,
whose license texts are in this folder. They have to go along with any copy of a
program that contains them.

| What | Used by | License | Text |
|---|---|---|---|
| Go runtime and standard library, `wasm_exec.js` | the website and the desktop app | BSD 3-Clause | [go.txt](go.txt) |
| [Fraunces](https://github.com/undercasetype/Fraunces) and [Sora](https://github.com/sora-xor/sora-font), the fonts | the website | SIL Open Font License 1.1 | [fraunces.txt](fraunces.txt), [sora.txt](sora.txt) |
| [gomidi/midi](https://gitlab.com/gomidi/midi) | desktop app | MIT | [gomidi.txt](gomidi.txt) |
| [gomidi/rtmididrv](https://gitlab.com/gomidi/rtmididrv) | desktop app | MIT | [rtmididrv.txt](rtmididrv.txt) |
| [RtMidi](https://github.com/thestk/rtmidi), inside rtmididrv | desktop app | MIT, with a request to send changes back | [rtmidi.txt](rtmidi.txt) |
| [GoCV](https://gocv.io) | desktop app | Apache 2.0 | [gocv.txt](gocv.txt) |
| [OpenCV](https://opencv.org) 4 | desktop app | Apache 2.0 | [opencv.txt](opencv.txt) |

The build puts this project's license, Go's and the fonts' in `licenses.txt`, which
the website links to. None of the other rows are in the website. A packaged desktop app
would need all of them, and those of the libraries its OpenCV was built with.

`make site` also runs esbuild and garble to make the files. No code of theirs is
meant to end up in the website.

The built-in sounds are made in code, with no samples. The page brings
its own fonts and loads nothing from other sites.

Ableton and Ableton Live are trademarks of Ableton AG. This project isn't made or
endorsed by them.
