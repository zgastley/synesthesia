# Security review before going online

By Claude, 2026-12-27, on `feature/v3`. Read the code for every way in, wrote attacks
for each (`qa/page-tests/hostile.mjs`), ran them against the version before and after,
and fixed what they found. This isn't an outside audit.

## What there is to attack

The website is only files: no server code, accounts, cookies, database or
analytics. Camera pictures and photos never leave the page. So a stranger has three
ways in: a **Share link**, a **settings file** or code someone is talked into
loading, and the **host** the files are served from.

## Found and fixed

| How bad | What | Now |
|---|---|---|
| High | A settings file could run its own script in the page: a color's name was put in as HTML. It was saved, so it ran again on every visit | Names go in as text, and the page's rules (below) stop such a script anyway |
| Medium | A link with 90,000 chords made every answer from the instrument about 370 ms late | At most 256 chords |
| Medium | A file with 5,000 colors made the page slow to answer (800 ms) | At most 64 colors, with names of 80 bytes |
| Low | The WebAssembly file held folder paths from the computer that built it | Built with `-trimpath`; `make site` fails if any are left |
| Low | Color ranges in a file weren't checked, and nonsense ones broke the Code view | Clamped with everything else in `Normalize` |
| Low | A link could set the tempo to follow another program's clock, which a page can't do | Put back to its own tempo |
| Low | Damaged saved data (a number where a list should be) broke part of the page | Ignored |
| Low | The desktop app's local server had no page rules, size limit on requests or timeouts | It has them |

## The page's own rules

`browser/_headers` and a tag in the page allow only the page's own files: no inline
scripts, no `eval`, no other sites, no frames. The camera is allowed for this page
only, and the microphone, location, payment and USB not at all. The tests check that
each is really blocked.

**Netlify and Cloudflare Pages read `_headers`. GitHub Pages doesn't**: there the tag
in the page still stops scripts and other sites, but not other sites framing the page.

## Tried, and held

- 17 bad links, among them HTML in every field, `__proto__`, wrong types, 50 MB
  squeezed into a small link, 90,000 nested lists, huge and negative numbers
- Broken saved data in every place the page keeps any
- 10.7 million random settings through the engine in a minute (`FuzzSettings`):
  no crash and no hang
- `govulncheck`: no known vulnerabilities in the desktop app or the website
- No passwords or keys in the code or its history
- The desktop server refuses other websites, borrowed domain names (DNS rebinding)
  and other local ports. The Ableton script listens on this computer only

## Left as it is

- `-addr` can open the desktop app's panel to the local network, and it has no login.
  Anyone on that network could then use it. The default is this computer only
- Any program on the same computer can talk to the Ableton script
- `style-src` and the rest cover the page, not the host: use a strong login and
  two-step sign-in on the hosting, domain and GitHub accounts
- Not tried: Safari, Firefox and real phones
