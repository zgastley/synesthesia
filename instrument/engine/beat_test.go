// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"math"
	"slices"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/wires"
)

// beatRig is an empty picture with a beat, at 120 BPM: a sixteenth is 125 ms.
func beatRig(t *testing.T, edit func(*settings.Settings)) *rig {
	return newRig(t, func(s *settings.Settings) {
		s.Beat.Style, s.Beat.Busy = "boombap", 0.6
		edit(s)
	})
}

// steps lists where a drum landed, in sixteenths.
func steps(r *rig, note byte) (at []float64) {
	for _, m := range r.out.noteOns() {
		if m.port == "Beat" && m.b[1] == note {
			at = append(at, m.at.Sub(t0).Seconds()*8)
		}
	}
	return at
}

func near(got, want []float64) bool {
	return slices.EqualFunc(got, want, func(a, b float64) bool { return math.Abs(a-b) < 0.03 })
}

var nothing = func(int) []scene.Blob { return nil }

func TestBeatPlaysUnderAnEmptyPicture(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) {})
	r.run(seconds(1.95), nothing)
	if got := steps(r, 36); !near(got, []float64{0, 7, 10}) {
		t.Errorf("kicks at %v", got)
	}
	if got := steps(r, 38); !near(got, []float64{4, 12}) {
		t.Errorf("snares at %v", got)
	}
}

func TestBeatOffAndPausedAreSilent(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) { s.Beat.Style = settings.BeatOff })
	r.run(seconds(1), nothing)
	r2 := beatRig(t, func(s *settings.Settings) {})
	r2.eng.Paused = true
	r2.run(seconds(1), nothing)
	if n := len(r.out.noteOns()) + len(r2.out.noteOns()); n != 0 {
		t.Errorf("%d hits", n)
	}
}

// Whatever the length of the bar, each starts with its first kick.
func TestBeatFitsAnyBar(t *testing.T) {
	for _, beats := range []int{1, 3, 5, 7, 11, 32} {
		r := beatRig(t, func(s *settings.Settings) { s.Beat.Busy, s.Compose.BeatsPerBar = 0, beats })
		r.run(seconds(float64(beats)+0.2), nothing) // two bars, and the start of the third
		got := steps(r, 36)
		for bar := range 3 {
			if !slices.ContainsFunc(got, func(at float64) bool { return math.Abs(at-float64(bar*beats*4)) < 0.03 }) {
				t.Errorf("%d beats: bar %d has no first kick in %v", beats, bar+1, got)
			}
		}
	}
	if s := newRig(t, func(s *settings.Settings) { s.Compose.BeatsPerBar = 13 }).store.Get(); s.Compose.BeatsPerBar != 13 {
		t.Errorf("13 beats became %d", s.Compose.BeatsPerBar)
	}
}

func TestBeatBusyAddsParts(t *testing.T) {
	last := 0
	for _, busy := range []float64{0, 0.3, 0.6, 1} {
		r := beatRig(t, func(s *settings.Settings) { s.Beat.Busy = busy })
		r.run(seconds(1.95), nothing)
		if n := len(r.out.noteOns()); n <= last {
			t.Errorf("busy %g has %d hits, no more than %d", busy, n, last)
		} else {
			last = n
		}
	}
}

func TestBeatSwing(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) {
		s.Beat.Style, s.Beat.Swing, s.Beat.Hat, s.Beat.Kick = settings.BeatOwn, 1, "xx", ""
	})
	r.run(seconds(0.48), nothing)
	if got := steps(r, 42); !near(got, []float64{0, 4.0 / 3, 2, 10.0 / 3}) {
		t.Errorf("fully swung hats at %v", got)
	}
}

func TestOwnBeatStartsAgainEachBar(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) {
		s.Compose.BeatsPerBar = 3
		s.Beat.Style, s.Beat.Kick, s.Beat.Snare, s.Beat.Hat = settings.BeatOwn, "X... .", "", "nonsense!"
	})
	r.run(seconds(2.9), nothing)
	if got := steps(r, 36); !near(got, []float64{0, 5, 10, 12, 17, 22}) {
		t.Errorf("a pattern of five in bars of twelve: %v", got)
	}
}

func TestWiresPlayTheBeat(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) { s.Wires = "red.height -> beat.busy\nblue.appears -> beat.fill" })
	r.run(seconds(1.95), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.95, 100)} })
	if got := steps(r, 38); len(got) != 0 {
		t.Errorf("red is at the bottom, but there are snares at %v", got)
	}
	r.run(seconds(2.2), func(int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.5, 0.95, 100), blob("Blue", 0.2, 0.5, 100)}
	})
	if got := steps(r, 38); len(got) < 8 {
		t.Errorf("a fill of %d snares", len(got))
	}
	if got := steps(r, 46); !near(got, []float64{32}) {
		t.Errorf("it should land on the bar line, not %v", got)
	}
}

// Dropping every note, as changing sounds does, leaves no hole in the beat.
func TestBeatSurvivesPanic(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) { s.Beat.Style, s.Beat.Hat = settings.BeatOwn, "x" })
	for i := range seconds(1.95) {
		if i%25 == 12 {
			r.eng.Reset()
		}
		r.step()
	}
	at := steps(r, 42)
	for i := 1; i < len(at); i++ {
		if d := at[i] - at[i-1]; d < 0.9 || d > 1.1 {
			t.Fatalf("hats at %v", at)
		}
	}
	if len(at) != 16 {
		t.Errorf("%d hats", len(at))
	}
}

func TestAlignKeepsTheBar(t *testing.T) {
	c := clock.New(120, t0)
	at := t0.Add(5 * 1e9) // beat 10: two beats into the third bar
	c.Align(at, 0, 4)
	if b := c.Beat(at); math.Mod(b, 4) != 0 || math.Abs(b-10) > 2 {
		t.Errorf("beat %g", b)
	}
	c.Align(at, 29.5, 4)
	if b := c.Beat(at); math.Abs(math.Mod(b, 4)-1.5) > 1e-9 {
		t.Errorf("beat %g isn't 1.5 into a bar", b)
	}
}

// A photo with no line crossing it never changes, so a melody has to repeat by
// itself. With a line, the line brings its notes.
func TestMelodyRepeatsInAStillPicture(t *testing.T) {
	for _, c := range []struct {
		name        string
		line        *wires.Playhead
		least, most int
	}{{"no line", nil, 7, 10}, {"frozen line", &wires.Playhead{X: 0.5}, 7, 10}, {"moving line", &wires.Playhead{X: 0.5, Speed: 1}, 2, 2}} {
		r := newRig(t, func(s *settings.Settings) {
			s.Arrangement = "band"
			s.Band.Roles = map[string]string{"Red": settings.RoleLead, "Blue": settings.RoleLead}
		})
		r.eng.Steady, r.eng.Playhead = true, c.line
		r.run(seconds(8), func(int) []scene.Blob { // four bars
			return []scene.Blob{blob("Red", 0.3, 0.5, 100), blob("Blue", 0.7, 0.5, 100)}
		})
		if n := len(r.out.noteOns()); n < c.least || n > c.most {
			t.Errorf("%s: %d notes in four bars, want %d to %d", c.name, n, c.least, c.most)
		}
	}
}

// glitches lists when the beat broke, in sixteenths, and how.
func glitches(r *rig) (at []float64, kinds, lengths []int) {
	for _, m := range r.out.log {
		if m.port == "Beat" && m.b[0] == 0xB0 && m.b[1] == 20 {
			at = append(at, m.at.Sub(t0).Seconds()*8)
			kinds, lengths = append(kinds, int(m.b[2])>>4), append(lengths, int(m.b[2])&15)
		}
	}
	return at, kinds, lengths
}

func TestBeatGlitches(t *testing.T) {
	count := func(amount float64, kind string) (int, []int) {
		r := beatRig(t, func(s *settings.Settings) { s.Beat.Glitch, s.Beat.GlitchKind = amount, kind })
		r.run(seconds(16), nothing) // eight bars
		at, kinds, lengths := glitches(r)
		for i, a := range at {
			if off := math.Abs(a - math.Round(a)); off > 0.03 || int(math.Round(a))%2 != 0 {
				t.Errorf("a glitch off the eighths, at %.2f", a)
			}
			if i > 0 && a < at[i-1]+float64(lengths[i-1])-0.1 {
				t.Errorf("a glitch at %.2f, before the last was over", a)
			}
		}
		return len(at), kinds
	}
	none, _ := count(0, "mix")
	some, _ := count(0.3, "mix")
	most, kinds := count(1, "mix")
	if none != 0 || some < 2 || some > 16 || most < 2*some {
		t.Errorf("glitches: %d at 0%%, %d at 30%%, %d at 100%%", none, some, most)
	}
	slices.Sort(kinds)
	if got := len(slices.Compact(kinds)); got < 4 {
		t.Errorf("a mix used only %d kinds", got)
	}
	if _, kinds := count(1, "crush"); slices.ContainsFunc(kinds, func(k int) bool { return k != 4 }) {
		t.Errorf("asked for crush, got %v", kinds)
	}
}

// A wire that jumps breaks the beat on the next sixteenth.
func TestWireBreaksTheBeat(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) { s.Wires = "red.appears -> beat.glitch" })
	r.run(seconds(4), func(i int) []scene.Blob {
		if i < 63 {
			return nil
		}
		return []scene.Blob{blob("Red", 300, 300, 100)}
	})
	at, _, _ := glitches(r)
	if len(at) == 0 || at[0] < 8.4 || at[0] > 9.1 {
		t.Errorf("glitches at %v, want the first on 9, just after red appears at 8.4", at)
	}
}

// every(3) breaks the beat right on every third beat, at any speed.
func TestEveryFewBeatsBreaksTheBeat(t *testing.T) {
	for _, bpm := range []float64{60, 120, 200} {
		r := beatRig(t, func(s *settings.Settings) {
			s.Wires = "every(3) -> beat.glitch 0..0.7"
			s.Tempo.BPM = bpm
		})
		r.run(seconds(20), nothing)
		at, _, _ := glitches(r)
		on := 0
		for _, n := range at { // in sixteenths at 120 BPM
			if math.Abs(math.Remainder(n*bpm/120, 12)) < 0.1 {
				on++
			}
		}
		if want := int(bpm/60*20/3) - 1; on < want {
			t.Errorf("at %v BPM %d of %v were on a third beat, want %d", bpm, on, at, want)
		}
		if len(at) > on {
			t.Errorf("at %v BPM: %d glitches for %d on the beat", bpm, len(at), on)
		}
	}
}

// A beat started while a hit is dying away doesn't take the rest of it for a
// new one.
func TestStartingTheBeatAfterAHit(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) {
		s.Wires = "every(4) -> beat.glitch 0..1"
		s.Beat.Style = settings.BeatOff
	})
	r.run(seconds(2.15), nothing) // a hit at 2 s
	if err := r.store.Update(func(s *settings.Settings) { s.Beat.Style = "boombap" }); err != nil {
		t.Fatal(err)
	}
	r.run(seconds(3), nothing)
	at, _, _ := glitches(r)
	if len(at) == 0 || math.Abs(at[0]-32) > 0.1 {
		t.Errorf("glitches at %v, want the first on 32", at)
	}
}

// A glitch wire held up high keeps breaking the beat; only a hit does it once.
func TestHeldGlitchKeepsGoing(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) { s.Wires = "red.across -> beat.glitch 1..1" })
	r.run(seconds(8), func(int) []scene.Blob { return []scene.Blob{blob("Red", 300, 300, 100)} })
	if at, _, _ := glitches(r); len(at) < 8 {
		t.Errorf("only %d glitches in four bars: %v", len(at), at)
	}
}

// A DAW that crashes, or a cable that's pulled, sends no Stop: its pulses just
// end. The beat ends with them, and comes back when they do.
func TestBeatStopsWhenTheClockItFollowsDoes(t *testing.T) {
	r := beatRig(t, func(s *settings.Settings) { s.Tempo.Mode = settings.TempoFollow })
	r.step() // starts following
	r.eng.Clock.ExtStart(r.now())
	next := r.now()
	hits := func(secs float64, pulses bool) int {
		before := len(r.out.noteOns())
		for range seconds(secs) {
			for ; pulses && !next.After(r.now()); next = next.Add(time.Minute / 120 / clock.PPQ) {
				r.eng.Clock.ExtTick(next)
			}
			r.step()
		}
		return len(r.out.noteOns()) - before
	}
	if n := hits(4, true); n < 10 {
		t.Fatalf("%d hits in two bars of someone else's clock", n)
	}
	hits(0.6, false) // what was lined up already
	if n := hits(4, false); n != 0 {
		t.Errorf("%d hits after the pulses ended", n)
	}
	next = r.now()
	if n := hits(4, true); n < 10 {
		t.Errorf("%d hits in two bars once they were back", n)
	}
}
