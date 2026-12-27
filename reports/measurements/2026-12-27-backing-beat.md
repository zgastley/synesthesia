# The backing beat: levels and timing

Made by Claude, by playing the built page in headless Chrome and reading its
output meter for 3 to 4 seconds at a time. Nobody has listened to it yet.
Level 70%, Busy 60%, 90 BPM, the Dusk sound. Each figure is one reading, so
take differences under a decibel or two as chance.

| Playing | Average, dB | Peak, dB |
|---|---|---|
| The starting drawing, no beat | -20.1 | -10.2 |
| The drawing with boom bap | -21.6 | -8.5 |
| Boom bap alone | -23.7 | -9.8 |
| House alone | -22.2 | -8.5 |
| Half-time alone | -25.6 | -9.9 |
| Trap alone | -23.2 | -9.4 |
| Bossa alone | -23.6 | -7.9 |
| Brushes alone | -28.1 | -12.8 |
| Shaker alone | -39.3 | -11.5 |

Boom bap in each kit averaged -20.7 (machine) to -24.5 (skin), peaking at -6.4
to -9.5. Nothing reached 0 dB.

- **The shaker** first borrowed the kit's hat and measured -58.6 dB, too quiet to
  hear. It has a sound of its own now, the same in every kit.
- **Timing:** gaps between hits stayed within about 5 ms of each other from one
  bar to the next, as the page received them.
- **Melody in a photo with no line:** it used to play once and stop. Each object
  now repeats once a bar.

Page tests: `qa/page-tests/beat.mjs` and `qa/page-tests/melody.mjs`.
