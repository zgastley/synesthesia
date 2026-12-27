# QA: the new look, and GitHub Pages

Made by Claude on 2026-12-27, after the page took the fonts, colors and light and
dark themes of zachisntdead.com. One layout bug turned up and was fixed.

| Check | Result |
|---|---|
| Go tests, and 25 runs of the page tests on the built site, wide and phone | No failures |
| Text contrast, every section open: dark and light at 1400 px, light at 390 px | All text at least 4.5 to 1, leaving out switched-off controls and words on the picture |
| `hostile.mjs`, served from a subfolder without the extra headers, as GitHub Pages does | 42 passed |
| `monkey.mjs`, served the same way | 816 random moves, nothing broke |
| Window widths from 1000 to 1360 px | The drawing tools were cut off below about 1340 px, and the header wrapped; fixed |
| Building with GNU sed and dash, as on Linux | Works |

Not tested: a real run on GitHub, Safari, Firefox, real phones.
