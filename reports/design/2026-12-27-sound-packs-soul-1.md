# Sound packs: soul and lo-fi, round 1

> Sound advisor, soul and lo-fi (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

Marcus here. I can't hear it. This comes from listen readings in Band, Pulse and Drift, plus the code. No files changed; browser left open.

1. CRITIQUE
Dusk: good for slow, held notes. Tape: best keys; right for sketches. Night: hooks and pumping synths.

Overlap: over ten seconds of Band (about one pass), brightness averaged roughly 411, 402 and 413 Hz for Dusk, Tape and Night. In Pulse, "bright" Night (266) read darker than Dusk (300). Felt leads two packs, pluck arps two.

Bass: one recipe with three settings. Loudness never opens the filter, so digging in only gets louder. Growl has no drive or later movement, so it won't growl.

Drums: also one recipe. Loudness changes only volume, and every hat is filtered noise. Worse, each shape gives one hit: Yellow on Drums played one snare per pass; Red played one snare, three hats, no kick. Only kicks trigger ducking, so it never happened. No kit fixes that; Drums needs a repeating pattern.

Check: Yellow's extra notes hit D7 and A#7. That's piercing, and A#7 isn't in C major.

Missing: organ, a barking electric piano, breath, bass with fingers on it, drums with a room.

2. NEW PACKS
Rules: send every new filter's detune to s.port.open, as pluck does. Make pitched oscillators with s.osc. "To X, tau Y" means setTargetAtTime. Release is held()'s number. Bursts are extra but end at once.

SUNDAY: "Church organ, warm bass and a live kit in a wooden room"
warmth 1.9, top 8500, wobble 1, echo 0.12, echoBeats 1, reverb 0.5, room 2.2, duck 0.1, hiss 0.001, drums 1.7
Parts: pad organ, lead shout, bass finger, arp keys, color felt, drum live
Red shout, Orange keys, Yellow felt, Green organ, Cyan glow, Blue finger, Indigo sub, Violet choir

Shared rotary speaker, built once: sine LFOs at 0.8 Hz (slow) and 6.2 Hz (fast). Each feeds fixed gains for loudness and pitch; delay the pitch feed a quarter cycle (0.31 s, 0.04 s). Attach notes with follow().

organ, "Organ" (4 nodes)
- One oscillator at f/2 with a cached PeriodicWave. Harmonics: 1=0.2, 2=1, 3=0.3, 4=0.6, 6=0.35, 8=0.15. The weak first one keeps chords off the bass.
- Then lowpass Q 0.5 at 1400+1800v, tremolo gain, panner, env.
- Slow rotary: loudness ±0.12, pitch ±4 cents, pan ±0.3.
- Attack 0.008, flat hold, release 0.12. Level 0.10*(0.6+0.4v), a little under wide.
- Click: burst 0.008 s, bandpass 2500, level 0.08.
- Echo 0, reverb 0.6, duck.

shout, "Solo organ" (6 nodes)
- Same method. Harmonics: 1=0.7, 2=1, 3=0.8.
- Then gain 0.2+0.55v, SOFT_CLIP shaper, lowpass 2600 Q 0.7, tremolo gain, env. Loudness adds grit.
- Percussion: tones [[3, 0.35v, 0.35]].
- Fast rotary pitch ±9 cents through a per-note gain: 0 until 0.4 s, then to 1, tau 0.3. Loudness ±0.15 from the start.
- Attack 0.006, flat, release 0.15. Level 0.07, about glide.
- Pan 0.1, echo 0.4, reverb 0.6.

finger, "Finger bass" (5 nodes)
- Sine f at 0.9. Sawtooth f through lowpass Q 1.2, then gain 0.4.
- Filter starts at 350+1500v, to 420, tau 0.12.
- When v>0.7, start 35 cents flat and reach pitch in 0.04 s.
- Attack 0.008, to 60%, tau 0.7, release 0.12. Level 0.28*(0.5+0.5v), just under round.
- Burst 0.02 s, lowpass 900, level 0.12.
- Center, no sends, duck.

live, "Drums: live"
- kick [110,58,0.03,0.22,0.6], click 0.08
- snare bandpass 2100*(0.7+0.5v), Q 0.45, len 0.2, level 0.3, body 0.26 (skip body below v 0.4: ghost notes). Add wires: highpass 4500 burst, 0.11 s, level 0.12v.
- hat: replace noise with a cached 0.3 s buffer: half noise, half the average of square waves at 205, 304, 370, 523, 540 and 800 Hz. Highpass 6500, len 0.04+0.05v, level 0.09.
- reverb 0.3

DUST: "A scratched soul record: barking keys, flute, upright bass, hard drums"
Tape is soft and wobbly; this is dry, forward and hits.
warmth 2.2, top 7000, wobble 4, echo 0.12, echoBeats 0.5, reverb 0.2, room 1.0, duck 0.4, hiss 0.0015, drums 1.8
Echo, reverb and room sit below your current ranges on purpose.
Parts: pad wurli, lead flute, bass upright, arp felt, color bell, drum break
Red flute, Orange wurli, Yellow reed, Green choir, Cyan glow, Blue upright, Indigo sub, Violet wurli
Crackle, a new room value: one looping 1.8 s buffer (one turn of a 33 rpm record), 12 random 1 ms pops at 0.1 to 1, bandpass 2500 Q 0.5, gain 0.02 into mix.

wurli, "Wurlitzer" (6 nodes)
- Sine f, frequency-modulated by sine 2f. That gives odd overtones: reed, not tine.
- Depth in Hz = 2f*index. Index starts at (0.4+2v²)*min(1, sqrt(500/f)), to 0.35, tau 0.22. Soft is round, hard barks.
- Tones [[2, 0.15, 1.2]].
- Tremolo gain: shared 5.6 Hz sine, ±0.15, not panned.
- Attack 0.003, peak 0.15*(0.3+0.7v), to 35% of peak, tau 1.1, release 0.25. Just under keys.
- Pan random ±0.15, echo 0.2, reverb 0.4, duck.

flute, "Flute" (6 nodes)
- One oscillator, PeriodicWave harmonics 1, 0.28, 0.08, 0.03, through lowpass Q 0.5 at max(1.5f, 900+2200v).
- Breath: looped noise, bandpass 2f Q 3, gain 0.05+0.05v.
- Start 30 cents flat, reach pitch in 0.06 s.
- Vibrato: shared 4.8 Hz sine through a gain, 0 until 0.35 s, then to 9 cents, tau 0.25.
- Attack 0.06, hold, release 0.2. Level 0.10*(0.4+0.6v), like glow.
- Pan -0.15, echo 0.5, reverb 0.6.

upright, "Upright bass" (3 nodes)
- Sine f modulated by sine f. Depth starts at f*(0.3+1.2v), to 0.15f, tau 0.15; from 0.35 s back up to 0.5f, tau 0.4. That bloom is the "mwah".
- Attack 0.006, to 35%, tau 0.9, release 0.18. Level 0.32*(0.55+0.45v), about round.
- Burst 0.03 s, lowpass 300, level 0.3.
- Center, reverb 0.08, duck.

break, "Drums: break"
- kick [150,62,0.035,0.2,0.75], click 0.16
- snare bandpass 1250 Q 0.8, len 0.13, level 0.42, body 0.32; add crack: bandpass 3200, 0.008 s, level 0.3v. Play the snare 12 ms late; that's the pocket.
- hat bandpass 5200 Q 1.1, len 0.05, level 0.11, 0 to 6 ms late
- Whole kit through gain 0.3+0.4v, SOFT_CLIP, lowpass 6000. Match dusty's loudness afterward.
- reverb 0.1

Grays, both packs: White as Cyan, Light Gray as Green, Dark Gray as Violet, Black as Indigo.

3. ONE CONTROL
"Dirt", beside Echo and Space, 0 to 200% (d = 0 to 2): warmth*(0.5+0.5d), top*2^(0.6*(1-d)), hiss*d, crackle*d. Echo and Space only say where the band is; Dirt says what it was recorded on. Your trim already offsets most of the loudness.

Build wurli, finger and break first. Those tell us if we've left cheesy behind.
