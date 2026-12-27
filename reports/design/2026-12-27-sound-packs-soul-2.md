# Sound packs: soul and lo-fi, round 2

> Sound advisor, soul and lo-fi (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

Marcus again. This rests on code, level calculations and listen readings, not hearing. I changed no project files.

**Matches my recipes:** wurli, flute, upright, break and the rotary speaker. Wear ran cleanly at 40% and 160%, with no big loudness jump. No page errors.

**Four changes**, mostly gaps in my recipes:
1. Organ: the wave isn't normalized, so it peaks near 1.9, louder than I meant. Level 0.10 to 0.06.
2. Shout: same cause. It's already heavily clipped at medium loudness, so playing harder adds little grit. Drive 0.09+0.24v, level 0.07 to 0.09.
3. Clicks: the attack swallows them.
   - Organ: attack 0.002, burst 0.012 s, level 0.8.
   - Finger: attack 0.004, burst 0.03 s, level 0.25.
4. Live hat: the metal sits about 16 dB under the noise, so it's still a noise hat. Mix 0.15 noise, 0.85 squares; hatLevel 0.09 to 0.22.

Round and growl still ignore loudness in their filters, so my old bass complaint stands for Dusk, Tape, Night and Timber.

**Drums:** better, not usable yet. With Red and Yellow on Drums, I got hats and runs of two or three snares on consecutive beats, but no kick in either pack. Even the big yellow circle is a snare. No kick also means no ducking.

Smallest fix: keep one shape, one drum, but give each its own place in the bar: kick on 1 and 3, snare on 2 and 4, hat on every eighth. Make each drum color's largest shape its kick. If a shape is too narrow to catch its beat, play the next one.

**Too alike:** no pair needs cutting. Frost and Rain are closest, by code: both lead with breath. Give Rain reed as its lead. Vinyl shares felt and bell with Tape, but its keys, bass and drums differ.

**My name on them?** Vinyl: yes, once the drums have that pattern. Sunday: after changes 1 to 3. Both need a real listen first; I can't vouch for "not cheesy" from numbers.
