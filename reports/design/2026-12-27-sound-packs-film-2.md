# Sound packs: film and acoustic, round 2

> Sound advisor, film and acoustic (an AI agent), 2026-12-27. The report as delivered; the app has changed since.

All eight instruments match my recipes, by reading the code. The two real mistakes are mine, not yours. No page errors.

BUGS
I held one note per instrument in Drift with no line. Bow and bowed kept sinking to faint, about every 1.3 s and 0.9 s; reed, held the same way, stayed level. The arithmetic explains it: two near-equal tones slightly out of tune cancel. Bow's fundamental falls from 0.85 to 0.04; bowed's pair falls to zero.

CHANGES (calculated, not yet tried)
1. bow: triangle detune 3 → 0 cents.
2. bowed: the pair's gains 0.5/0.5 → 0.7/0.3. It still beats, but dips only about 7 dB.
3. glow, an older sound, has the same fault in the code: its held pair 0.6/0.6 → 0.8/0.4. I didn't play it alone.
4. Rain: room 1.3 → 2.2, reverb 0.35 → 0.5, and reword "in a small wooden room" to "under a porch roof". Check with its advisor.

RAIN AND TIMBER
Not too alike in sound. Timber is bowed and rolled; Rain is struck, dripping and echoing. Timber's average brightness was higher in Drift (395 Hz against 312) and Pulse (306 against 240), though the chords differed. On paper they look like twins: nearly the same room and the same closing words. Change 4 fixes that. Rain is closer to Frost in one way: both use breath for the lead and for two or more colors.

TOUCH
Worth adding, after these fixes. Wear ages the recording; Touch changes how hard the players play. Wear below 100% also has little to remove from Timber and Frost, which are nearly clean already. I haven't opened "note details", so check it doesn't already do this.

MY NAME
Timber: yes, once change 1 is in. Frost: yes, once change 2 is in. Not before: held notes that keep vanishing would sound broken. That rests on readouts and code, so have someone with ears hold one bow note and one bowed note before release.
