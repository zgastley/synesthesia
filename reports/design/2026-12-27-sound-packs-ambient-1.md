# Sound packs: ambient and electronic, round 1

> Sound advisor, ambient and electronic (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

Ines here. I played all three packs in Drift and Band. I can't hear them: this comes from the code plus one 11-second "listen" each, about one pass of the line. No page errors.

1. CRITIQUE
Average brightness (Hz):
- Drift: Dusk 351, Tape 293, Night 379
- Band: Dusk 387, Tape 327, Night 393

Dusk: the best for Drift. Long, soft, coherent.
Tape: the clearest identity, best in Band. Weak in Drift: felt, bell and pluck are struck and fall to a quiet tail, so "held" notes mostly decay.
Night: suits Band; growl and ducking give it a job. In Drift it's barely brighter than Dusk. Likely reason: every bending note passes strip's 3200 Hz lowpass, hiding its 12 kHz top. Consider setting that cutoff per pack (Night 5500).

Overlap: Dusk and Night share glide, glow, wide and sub; Dusk and Tape share felt, bell and keys. Tape gives Orange and Green the same sound, Night gives Green and Violet the same.
Missing: bowed sounds, sustained breath, texture inside a note, and notes that change after two seconds.

2. NEW PACKS
Conventions: A = 0.4+0.6v. "tc" = setTargetAtTime constant. Use s.osc for pitched oscillators so bend and wobble work. Connect port.open to each lowpass's detune. Put control sources in held()'s list so they stop. FM depth in Hz = index × f.

ASH: "Bowed strings and crumbling loops, far away"
(Not "Dust": beside "Dusk" it will be misread.)
warmth 2.6, top 3800, wobble 14, echo 0.3, echoBeats 2.5, reverb 1.0, room 7, duck 0.1, hiss 0.002, drums 1.3
Parts: pad bow, lead horn, bass sub, arp loop, color glow, drum soot
Colors: Red horn, Orange loop, Yellow bow, Green bow, Cyan loop, Blue bow, Indigo sub, Violet horn

bow, "Bowed strings" (4 running)
- Saws at f, -7 and +8 cents, panned -0.5/+0.5, into lowpass Q 0.7.
- Cutoff starts at 1.2f, moves to min(1800, f×(2+2v)), tc 0.9.
- Sine LFO, random 0.15-0.3 Hz, ±250 cents on cutoff.
- Env: 0 to 0.09A, tc 0.45. Release 2.5. Near wide's loudness, darker.
- Sends: echo 0.2, reverb 0.9, duck.

loop, "Worn loop" (5 running)
- Triangle f at 1, saw f -6 cents at 0.3, into highpass 220 Hz, lowpass 900+900v, then a "crumble" gain (base 1).
- Crumble: one shared 10 s control buffer (8000 Hz sample rate), built once and looped, each note starting at a random offset, connected to that gain. Values are 0 with dips to -0.2 to -0.85, every 0.35-0.9 s: 15 ms down, 40-120 ms back. Last 0.5 s stays 0.
- Env: linear 0.03 to 0.12A, then tc 1 to 0.09A. Release 0.7. Near reed's level.
- Pan random ±0.5. Echo 0.8, reverb 0.6.

horn, "Far horn" (4 running)
- Sine carrier f, plus sine f +6 cents at 0.3 (unmodulated). Sine modulator at 1:1.
- Index 0.2, linear to 0.8+1.2v at 0.3 s, then tc 0.8 to 0.7: brightness arrives after loudness.
- Lowpass 1500, Q 0.5.
- Env: linear 0.18 to 0.13A, then tc 0.6 to 0.1A. Release 1.2. Near glide's loudness.
- Pan random ±0.25. Echo 0.5, reverb 1.

soot, "Drums: soot" (uses drum())
- kick [80, 40, 0.08, 0.55, 0.45], click 0
- snare bandpass 900 Q 0.6, snareLen 0.35, snareLevel 0.2, body 0
- hat bandpass 3000 Q 2.5, hatLen 0.015, hatLevel 0.18 (a crackle, not a hat)
- reverb 0.5

RAIN: "Clear mallets, breath and water in a small wooden room"
warmth 0.9, top 14000, wobble 0, echo 0.5, echoBeats 2, reverb 0.35, room 1.3, duck 0, hiss 0, drums 1.2
Parts: pad leaf, lead breath, bass clay, arp drop, color glass, drum brush
Colors: Red leaf, Orange breath, Yellow drop, Green reed, Cyan glass, Blue clay, Indigo sub, Violet breath

leaf, "Soft mallet" (3 running)
- Two sine carriers at f, ±3 cents, 0.6 each, panned ±0.4. One sine modulator at 4f feeds both.
- Index 1.4v, tc 0.07 to 0.08; from 0.5 s, tc 1.2 up to 0.4. It strikes, clears, then blooms: that's the point of it.
- Env: linear 0.005 to 0.14A, then tc 0.5 to 0.06A. Release 0.9. Slightly above glow.
- Echo 0.5, reverb 0.7.

breath, "Breath" (5 running)
- Sine f at 1, sine 2f at 0.05+0.1v.
- Looped noise into bandpass at f, Q 5, gain 3×sqrt(440/f), about 14 dB under the tone. Start that gain 1.6× higher, tc 0.3 down.
- Use a shared 5 s noise buffer; the 1 s one may audibly repeat. Connect hand.bend (if present) and port.bend to the bandpass detune.
- LFO 4.5 Hz on loudness, depth fading in from 0.6 s to ±12%.
- Env: linear 0.18 to 0.1A, hold. Release 0.5. Near reed's hold.
- Pan random ±0.3. Echo 0.6, reverb 0.7.

drop, "Water drops" (3 running)
- Sine from 0.7f, exponential to f in 0.03 s; own gain 1, tc 0.25 to 0.15.
- Sine 2f through a gain (base 0) driven at 0.45 by a shared 8 s looped "drip" buffer, random offset: hits every 0.25-1.1 s, height 0.3-1, 3 ms rise, decay tc 0.05-0.12, last 0.5 s at 0. It keeps dripping while held.
- Env: linear 0.004 to 0.11A. Release 0.6. Slightly above glass.
- Pan random ±0.6. Echo 1, reverb 0.5.

clay, "Clay bass" (2 running)
- Sine carrier, sine modulator 1:1. Carrier starts at 1.06f, tc 0.03 to f.
- Index 0.3+0.9v, tc 0.25 to 0.35, enough overtone for laptops.
- Env: linear 0.015 to 0.28×(0.55+0.45v), then tc 0.8 to 60%. Release 0.5. Just under round.
- Centered, no echo, reverb 0.15.

Both packs, extra notes: Band sent Yellow up to A#7. For the color part, halve f while above 1400 Hz.
Grays, White/Light/Dark/Black: Ash loop/bow/horn/sub; Rain drop/breath/reed/clay.

Test first: levels (calculated, not heard), and whether loop's dips read as worn tape or as a fault. If a fault, limit dips to -0.5.

3. ONE CONTROL: "Wear", beside Echo and Space
0-200%, 100% = the pack's own. Toward 0, blend to clean: wobble 0, hiss 0, warmth 1, top 14000. Toward 200, add wobble +12, hiss +0.004, warmth +1.5, and halve top. Echo and Space only set distance; Wear sets age. It gives dust and tape to every pack, using values setRoom already handles.

Aside: picking a scene moves the pack buttons down about 16 px. I misclicked because of it (those readings are discarded). Reserve that space.

Browser is still open. Bring me the build.
