# Sound packs: film and acoustic, round 1

> Sound advisor, film and acoustic (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

I played all three packs in Drift and Pulse. I judged from loudness/brightness readouts and the code, not by ear; levels below are calculated. No page errors, no files changed, browser open.

1. CRITIQUE
- Dusk: best for Drift; its voices really hold.
- Tape: most personality, best for chords and beats, but felt, bell and pluck fade under a held line.
- Night: best for repeated notes. It claims "bright", but averaged 372 Hz in Drift (Dusk 367) and was lowest in Pulse (280; Dusk 294, Tape 313).
- Overlap: Dusk and Night share Red, Cyan, Indigo and Violet; Dusk and Tape share lead and extra notes; Tape and Night share the arp.
- Missing: wood, skin, bowing, breath. Noise only marks note starts, so nothing sounds physically kept going.

2. PACKS
Conventions:
- L = 0.4+0.6v. "a→b, c" = setTargetAtTime, constant c. tones() partials are [ratio, level, seconds].
- Pass looping noise and LFOs to held(), pitched oscillator first.
- Loop a new 5 s noise buffer from a random point; the 1 s one will audibly repeat through narrow filters.
- Connect port.open to bow's lowpass, as pluck does.

TIMBER: "Marimba, bowed strings and hand drums in a small wooden room"
warmth 1.3, top 7500, wobble 1, echo 0.12, echoBeats 1, reverb 0.35, room 1.1, duck 0, hiss 0, drums 1.6
Parts: pad roll, lead bow, bass round, arp thumb, color reed, drum skin
Colors: Red bow, Orange roll, Yellow reed, Green roll, Cyan thumb, Blue bow, Indigo sub, Violet reed

roll, "Rolled marimba" (5 running + burst)
- Sines 1, 4, 9.9 (skip above 6 kHz), each with a gain: 1→0.6, 0.1; 0.35v→0.12v, 0.04; 0.15v→0.03v, 0.015.
- Roll: sawtooth LFO, rand(10.5,13) Hz, through lowpass 80 Hz, into those gains at -0.3, -0.12v, -0.03v (negative: each stroke jumps up, then falls). Depth 0 until 0.15 s, full by 0.4 s, so short notes are single hits. A 0.6 Hz sine moves the LFO rate ±0.7 Hz.
- Env: 0 to 0.17L in 5 ms; →0.35 of peak, 0.12; from 0.15 s →0.8 of peak, 0.5. Release 0.35. Holds near glow's level.
- Burst 0.03 s, lowpass 500, level 0.25. Pan as felt. Echo 0.3, reverb 0.6.

bow, "Bowed string" (4)
- Sawtooth f (gain 0.7), triangle f +3 cents (0.5), both starting 12 cents flat, →0, 0.05. No vibrato: it makes synth strings cheesy.
- Lowpass Q 0.8: 500→900+1400v Hz, 0.15. Then peaking 280 Hz Q 2 +6 dB and 950 Hz Q 1.5 +4 dB.
- Noise loop, bandpass min(3000,4f) Q 1, gain 0.6→0.2, 0.08, into env.
- Bow pressure: sine LFO rand(0.25,0.4) Hz, ±300 cents on the lowpass, ±12% on a gain before env.
- Env: 0 to half of 0.075L in 0.05 s, full by 0.25 s. Release 0.45. Just under glide. Pan rand ±0.35. Echo 0.2, reverb 0.7.

thumb, "Kalimba" (3 + 2 bursts)
- long = min(2.2, 500/f+0.6). tones [1,1,long], [2,0.06,0.5], [6.27,0.25v²,0.12], tail on.
- Bursts: 0.04 s bandpass 380 Q 3 level 0.3; 0.015 s bandpass 2800 Q 1 level 0.12v.
- Env: 0 to 0.15L in 2 ms. Release 0.4. Under felt. Pan rand ±0.45. Echo 0.6, reverb 0.5.

skin, "Drums: hands", via drum()
- kick [120,72,0.03,0.28,0.5], click 0.06; snare bandpass 1500 Q 1.2, len 0.07, level 0.2, body 0.28; hat bandpass 5200 Q 1.2, len 0.07, level 0.07; reverb 0.12.
- Make the snare thump's fixed 230,170,0.03,0.12 an optional key; here 330,255,0.02,0.1.

FROST: "Bowed metal, breath and prepared piano, far away in cold air"
warmth 1, top 11000, wobble 3, echo 0.3, echoBeats 2, reverb 1, room 6.5, duck 0, hiss 0, drums 1.3
Parts: pad bowed, lead breath, bass sub, arp bolt, color bell, drum metal
Colors: Red breath, Orange bolt, Yellow bowed, Green bowed, Cyan breath, Blue sub, Indigo bowed, Violet breath

breath, "Breathy flute" (5)
- Sines 1, 2, 3 at 1, 0.1+0.25v², 0.06v.
- One noise loop into two bandpasses: f, Q 12, gain 6*sqrt(440/f); 2500 Hz, Q 0.8, gain 0.4→0.12, 0.06.
- Sine LFO 4.6 Hz, fading in 0.5 to 1.2 s: ±5 cents, ±12% level.
- Env: 0 to 0.1L in 0.09 s, →0.8 of peak, 0.5. Release 0.4. Near reed. Pan rand ±0.4. Echo 0.5, reverb 0.9.

bowed, "Bowed metal" (4)
- Sines f-b/2 and f+b/2, b = rand(0.5,1.1) Hz, 0.5 each: slow beating.
- Sine 4f, 0→0.2v, 0.8: harder notes bloom late.
- Noise loop, bandpass 4f Q 20, gain 0.5→0.15, 0.3. Skip both 4f layers above 9 kHz.
- Env: 0 to 0.35 of 0.085L in 0.04 s (so Pulse speaks), →full, 0.4. Release 2.5. Between glow's peak and hold. Pan rand ±0.6. Echo 0.3, reverb 1.

bolt, "Prepared piano" (5 + burst)
- long = min(2.4, 500/f+0.7). tones [1,1,long], [1.006,0.5,0.8*long], [A,0.3v,0.5], [B,0.22v,0.22], [6.6,0.1v²,0.1], tail on.
- A,B by note % 3: 2.42,4.17 / 2.09,3.62 / 3.01,5.4 with all times x0.35 (muted).
- Burst 0.06 s bandpass 1900 Q 4 level 0.25v. Env: 0 to 0.15L in 3 ms. Release 0.6. Under felt. Pan as felt. Echo 0.7, reverb 0.7.

metal, "Drums: metal", via drum()
- kick [78,48,0.08,0.7,0.45], click 0; snare bandpass 3800 Q 0.8, len 0.38, level 0.07, body 0; hat bandpass 7800 Q 14, len 0.09, level 0.25; reverb 0.6.

3. ONE CONTROL
Touch, soft to hard, beside Echo and Space. For x from 0 to 1, raise v to the power 4^(0.5-x) before the instrument gets it. Most instruments turn v into tone as well as loudness, so one slider changes how the whole group plays.

Build roll, bow and breath first; they fill the biggest gap.
