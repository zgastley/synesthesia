// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"image"
	"math"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// These tests feed synthetic camera frames through the same Process call the
// live loop uses and check the MIDI that comes out. They encode how the
// instrument should feel, so a change that breaks the feel fails here instead
// of in front of the camera.

const (
	fw, fh = 1280, 720
	fps    = 60
)

var t0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

type msg struct {
	at   time.Time
	port string
	b    []byte
}

// clockOut records messages with the frame time they were sent at.
type clockOut struct {
	now time.Time
	log []msg
}

func (c *clockOut) Send(port string, b []byte) error {
	c.log = append(c.log, msg{c.now, port, append([]byte(nil), b...)})
	return nil
}

func (c *clockOut) filter(status byte) []msg {
	var out []msg
	for _, m := range c.log {
		if m.b[0]&0xF0 == status {
			out = append(out, m)
		}
	}
	return out
}

func (c *clockOut) noteOns() []msg { return c.filter(0x90) }

type rig struct {
	t     *testing.T
	store *settings.Store
	eng   *Engine
	out   *clockOut
	frame int
}

func newRig(t *testing.T, edit func(*settings.Settings)) *rig {
	s := settings.Defaults()
	s.Colors = []settings.Color{
		{Name: "Red", Enabled: true, Port: "red", RGB: [3]int{255, 0, 0}},
		{Name: "Blue", Enabled: true, Port: "blue", RGB: [3]int{0, 0, 255}},
	}
	if edit != nil {
		edit(&s)
	}
	store := settings.NewStore(s, "")
	out := &clockOut{}
	eng := New(store, out)
	eng.Clock = clock.New(s.Tempo.BPM, t0) // beat 0 at the first frame
	return &rig{t: t, store: store, eng: eng, out: out}
}

func (r *rig) now() time.Time {
	return t0.Add(time.Duration(r.frame) * time.Second / fps)
}

// step processes one frame containing blobs. Between frames it ticks the
// voice manager every millisecond, as the live app's ticker does, so
// scheduled (grid) notes start at their exact times.
func (r *rig) step(blobs ...scene.Blob) {
	now := r.now()
	if r.frame > 0 {
		for t := now.Add(-time.Second/fps + time.Millisecond); t.Before(now); t = t.Add(time.Millisecond) {
			r.out.now = t
			r.eng.Voices.Tick(t)
		}
	}
	r.out.now = now
	r.eng.Process(scene.Frame{Time: now, Width: fw, Height: fh, Blobs: blobs}, now)
	r.frame++
}

// run processes n frames; blobsAt returns the blobs for frame i of the run.
func (r *rig) run(n int, blobsAt func(i int) []scene.Blob) {
	for i := range n {
		r.step(blobsAt(i)...)
	}
}

// blob is a square of the given side (px) centered at (x, y) in frame
// fractions.
func blob(color string, x, y float64, side int) scene.Blob {
	cx, cy := int(x*fw), int(y*fh)
	return scene.Blob{
		Color: color,
		Rect:  image.Rect(cx-side/2, cy-side/2, cx+side/2, cy+side/2),
		Area:  float64(side * side),
	}
}

func seconds(s float64) int { return int(s * fps) }

// A blob flickering at the detection threshold (missing every third frame)
// is one object: one note-on while it's around, one note-off after it leaves.
func TestFlickerIsOneNote(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) { s.Play.Mode = settings.ModeHold })
	r.run(seconds(2), func(i int) []scene.Blob {
		if i%3 == 2 {
			return nil
		}
		return []scene.Blob{blob("Red", 0.5, 0.5, 150)}
	})
	r.run(seconds(0.5), func(int) []scene.Blob { return nil })

	if on, off := len(r.out.noteOns()), len(r.out.filter(0x80)); on != 1 || off != 1 {
		t.Fatalf("flickering blob: %d note-ons, %d note-offs; want 1 and 1", on, off)
	}
}

// Pulse: a still object plays when it appears and then stays quiet.
func TestPulseStillObjectPlaysOnce(t *testing.T) {
	r := newRig(t, nil)
	r.run(seconds(3), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.3, 0.5, 150)} })
	if n := len(r.out.noteOns()); n != 1 {
		t.Fatalf("still object played %d notes; want 1", n)
	}
}

// Pulse: a moving object keeps playing, never faster than the gap.
func TestPulseMovementRetriggers(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.GapMs = 150
		s.Play.MoveThreshold = 0.04
	})
	n := seconds(2)
	r.run(n, func(i int) []scene.Blob {
		x := 0.1 + 0.7*float64(i)/float64(n) // 0.35 frame-widths/sec
		return []scene.Blob{blob("Red", x, 0.5, 150)}
	})
	ons := r.out.noteOns()
	if len(ons) < 6 {
		t.Fatalf("moving object played %d notes in 2s; want it to keep playing", len(ons))
	}
	for i := 1; i < len(ons); i++ {
		if gap := ons[i].at.Sub(ons[i-1].at); gap < 150*time.Millisecond {
			t.Fatalf("notes %d and %d only %v apart; gap is 150ms", i-1, i, gap)
		}
	}
}

// Pulse with Repeat: two still objects that appear together must not keep
// pulsing in unison.
func TestRepeatDoesNotPulseInUnison(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) { s.Play.RepeatMs = 500 })
	r.run(seconds(3), func(int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.3, 0.5, 150), blob("Blue", 0.7, 0.5, 150)}
	})
	times := map[string][]time.Time{}
	for _, m := range r.out.noteOns() {
		times[m.port] = append(times[m.port], m.at)
	}
	if len(times["red"]) < 4 || len(times["blue"]) < 4 {
		t.Fatalf("both objects should repeat: red %d, blue %d", len(times["red"]), len(times["blue"]))
	}
	shared := 0
	for _, a := range times["red"][1:] { // the first notes legitimately coincide
		for _, b := range times["blue"][1:] {
			if a.Equal(b) {
				shared++
			}
		}
	}
	if shared > 0 {
		t.Fatalf("%d repeats landed on the same frame; objects should have their own clocks", shared)
	}
}

// Hold: the note sustains and glides an octave down when the object grows
// into the large size range.
func TestHoldFollowsSize(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) { s.Play.Mode = settings.ModeHold })
	// 90px ≈ 0.9% of the frame: bottom third of the 0.5%–8% range on its log
	// scale; 260px ≈ 7.3%: top third.
	r.run(seconds(1), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 90)} })
	r.run(seconds(1), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 260)} })
	// Size is smoothed, so a sudden jump glides through the middle octave.
	ons := r.out.noteOns()
	if len(ons) < 2 || len(ons) > 3 {
		t.Fatalf("got %d note-ons; want the first note plus a glide down (via the middle octave)", len(ons))
	}
	for i := 1; i < len(ons); i++ {
		if ons[i].b[1] >= ons[i-1].b[1] {
			t.Fatalf("notes %v should only go down as the object grows", ons)
		}
	}
	if first, last := ons[0].b[1], ons[len(ons)-1].b[1]; int(first)-int(last) != 24 {
		t.Fatalf("small→large should end two octaves down (top to bottom size band): %d → %d", first, last)
	}
	if len(r.eng.Voices.Sounding()) != 1 {
		t.Fatal("exactly one note should still be sounding")
	}
}

// Hold: changing the root re-pitches held notes immediately.
func TestHoldFollowsRootChange(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) { s.Play.Mode = settings.ModeHold })
	still := func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 150)} }
	r.run(seconds(0.5), still)
	if err := r.store.Update(func(s *settings.Settings) { s.Harmony.Root += 2 }); err != nil {
		t.Fatal(err)
	}
	r.run(2, still)
	ons := r.out.noteOns()
	if len(ons) != 2 || ons[1].b[1] != ons[0].b[1]+2 {
		t.Fatalf("root +2 should re-pitch the held note up 2; note-ons=%v", ons)
	}
}

// Switching modes releases everything the old mode was holding.
func TestModeSwitchReleases(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) { s.Play.Mode = settings.ModeHold })
	still := func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 150)} }
	r.run(seconds(0.5), still)
	if err := r.store.Update(func(s *settings.Settings) { s.Play.Mode = settings.ModePulse }); err != nil {
		t.Fatal(err)
	}
	r.step(still(0)...)
	if len(r.out.filter(0x80)) != 1 {
		t.Fatal("held note should be released on mode switch")
	}
	// The object is still in view, so it plays right away in the new mode.
	if len(r.out.noteOns()) != 2 {
		t.Fatalf("object in view should play in the new mode immediately; note-ons=%d", len(r.out.noteOns()))
	}
}

// Track + MPE: two objects of the same color (same port) get their own
// channels, and only the one drifting sideways is bent.
func TestTrackDriftBendsOwnChannel(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Mode = settings.ModeTrack
		s.Play.MPE = true
	})
	n := seconds(1)
	r.run(n, func(i int) []scene.Blob {
		x := 0.2 + 0.2*float64(i)/float64(n)
		return []scene.Blob{blob("Red", x, 0.3, 150), blob("Red", 0.8, 0.7, 150)}
	})
	ons := r.out.noteOns()
	if len(ons) != 2 || ons[0].b[0] == ons[1].b[0] {
		t.Fatalf("two red objects should sound on two different channels: %v", ons)
	}
	bent := map[byte]bool{}
	for _, m := range r.out.filter(0xE0) {
		if int(m.b[1])|int(m.b[2])<<7 > 8192+100 {
			bent[m.b[0]&0x0F] = true
		}
	}
	chA, chB := ons[0].b[0]&0x0F, ons[1].b[0]&0x0F
	if len(bent) != 1 || !(bent[chA] || bent[chB]) {
		t.Fatalf("exactly one of channels %d/%d (the mover) should bend up: %v", chA, chB, bent)
	}
}

// Voice limit: of six red objects only the three largest sound, and the
// small ones never do.
func TestVoiceLimitKeepsLargest(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Mode = settings.ModeHold
		s.Play.MaxVoicesPerColor = 3
	})
	sides := []int{100, 260, 110, 240, 120, 250} // three small specks, three props
	r.run(seconds(1), func(int) []scene.Blob {
		var bs []scene.Blob
		for i, side := range sides {
			bs = append(bs, blob("Red", 0.1+0.15*float64(i), 0.5, side))
		}
		return bs
	})
	if n := len(r.eng.Voices.Sounding()); n != 3 {
		t.Fatalf("%d sounding; want the voice limit of 3", n)
	}
	if n := len(r.out.noteOns()); n != 3 {
		t.Fatalf("%d note-ons; the small objects should never have played", n)
	}
	big := map[uint64]bool{}
	for _, o := range r.eng.Objects() {
		if o.Area > 0.05 {
			big[o.ID] = true
		}
	}
	for _, v := range r.eng.Voices.Sounding() {
		if !big[v.Key.Object()] {
			t.Fatalf("voice %d is a small object", v.Key)
		}
	}
}

// Voice limit: two similar-sized objects competing for one slot don't
// trade it back and forth as their sizes wobble.
func TestVoiceLimitDoesNotFlap(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Mode = settings.ModeHold
		s.Play.MaxVoicesPerColor = 1
	})
	r.run(seconds(2), func(i int) []scene.Blob {
		a, b := 200, 205 // b slightly bigger on alternate frames
		if i%2 == 0 {
			a, b = 205, 200
		}
		return []scene.Blob{blob("Red", 0.3, 0.5, a), blob("Red", 0.7, 0.5, b)}
	})
	if n := len(r.out.noteOns()); n != 1 {
		t.Fatalf("%d note-ons; the first object should keep the slot", n)
	}
}

// Repeat turned on while objects are already in view (e.g. a static image)
// starts repeating them, still on separate clocks.
func TestRepeatTurnedOnLater(t *testing.T) {
	r := newRig(t, nil)
	still := func(int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.3, 0.5, 150), blob("Blue", 0.7, 0.5, 150)}
	}
	r.run(seconds(1), still)
	if err := r.store.Update(func(s *settings.Settings) { s.Play.RepeatMs = 400 }); err != nil {
		t.Fatal(err)
	}
	before := len(r.out.noteOns())
	r.run(seconds(2), still)
	after := r.out.noteOns()[before:]
	perPort := map[string]int{}
	at := map[time.Time]int{}
	for _, m := range after {
		perPort[m.port]++
		at[m.at]++
	}
	if perPort["red"] < 4 || perPort["blue"] < 4 {
		t.Fatalf("both objects should repeat every 400ms once Repeat is on: %v", perPort)
	}
	for when, n := range at {
		if n > 1 {
			t.Fatalf("%d objects repeated on the same frame (%v)", n, when)
		}
	}
}

// onStep reports whether t is on a grid step of stepMs from t0 (1ms slack
// for the ticker).
func onStep(t time.Time, stepMs int64) bool {
	ms := t.Sub(t0).Milliseconds()
	return ms%stepMs == 0 || ms%stepMs == stepMs-1
}

// Grid: notes from a moving object start exactly on 1/16 steps, at most one
// per step.
func TestGridNotesLandOnSteps(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Timing = settings.TimingGrid
		s.Play.GridDiv = 4 // 1/16 at 120 BPM = 125ms
		s.Play.MoveThreshold = 0.02
	})
	n := seconds(2)
	r.run(n, func(i int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.1+0.7*float64(i)/float64(n), 0.5, 150)}
	})
	ons := r.out.noteOns()
	if len(ons) < 8 {
		t.Fatalf("moving object played only %d grid notes", len(ons))
	}
	steps := map[int64]bool{}
	for _, m := range ons {
		if !onStep(m.at, 125) {
			t.Fatalf("note at %v isn't on a 1/16 step", m.at.Sub(t0))
		}
		step := m.at.Sub(t0).Milliseconds() / 125
		if steps[step] {
			t.Fatalf("two notes from one object in step %d", step)
		}
		steps[step] = true
	}
}

// Grid Repeat: two still objects repeat every 1/8 on the grid, interlocking
// on different 1/16 steps instead of hitting together.
func TestGridRepeatInterlocks(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Timing = settings.TimingGrid
		s.Play.GridDiv = 4
		s.Play.RepeatBeats = 0.5 // 1/8 = 250ms
	})
	r.run(seconds(3), func(int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.3, 0.5, 150), blob("Blue", 0.7, 0.5, 150)}
	})
	times := map[string][]time.Time{}
	for _, m := range r.out.noteOns() {
		if !onStep(m.at, 125) {
			t.Fatalf("%s note at %v off the grid", m.port, m.at.Sub(t0))
		}
		times[m.port] = append(times[m.port], m.at)
	}
	for port, ts := range times {
		if len(ts) < 10 {
			t.Fatalf("%s repeated only %d times in 3s at 1/8", port, len(ts))
		}
		for i := 2; i < len(ts); i++ { // after the entry note, every 250ms
			if d := ts[i].Sub(ts[i-1]); d < 249*time.Millisecond || d > 251*time.Millisecond {
				t.Fatalf("%s repeats %v apart; want 250ms", port, d)
			}
		}
	}
	red := map[int64]bool{}
	for _, at := range times["red"][1:] {
		red[at.Sub(t0).Milliseconds()/125] = true
	}
	for _, at := range times["blue"][1:] {
		if red[at.Sub(t0).Milliseconds()/125] {
			t.Fatalf("red and blue repeat on the same step (%v); they should interlock", at.Sub(t0))
		}
	}
}

// Grid Hold: a new object's note enters on the next step.
func TestGridHoldEntersOnStep(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Mode = settings.ModeHold
		s.Play.Timing = settings.TimingGrid
		s.Play.GridDiv = 2 // 1/8 = 250ms
	})
	r.run(seconds(0.1), func(int) []scene.Blob { return nil })
	r.run(seconds(1), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 150)} })
	ons := r.out.noteOns()
	if len(ons) != 1 || !onStep(ons[0].at, 250) {
		t.Fatalf("held note should start once, on a 1/8 step: %v", ons)
	}
}

// Following a stopped DAW: grid notes play freely instead of waiting forever.
func TestGridWithStoppedClockPlaysFree(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Timing = settings.TimingGrid
		s.Tempo.Mode = settings.TempoFollow
	})
	r.run(seconds(0.5), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 150)} })
	if len(r.out.noteOns()) != 1 {
		t.Fatal("with no clock running, the object should still play")
	}
}

// Dynamic tempo: motion speeds the clock up, stillness lets it settle.
func TestDynamicTempoFollowsMotion(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Tempo.Dynamic = true
		s.Tempo.MinBPM, s.Tempo.MaxBPM = 80, 160
	})
	n := seconds(6)
	r.run(n, func(i int) []scene.Blob { // fast back-and-forth sweep
		x := 0.5 + 0.35*math.Sin(float64(i)/8)
		return []scene.Blob{blob("Red", x, 0.5, 150), blob("Blue", 1-x, 0.5, 150)}
	})
	fast := r.eng.Clock.BPM()
	r.run(seconds(12), func(int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.5, 0.5, 150), blob("Blue", 0.5, 0.2, 150)}
	})
	slow := r.eng.Clock.BPM()
	if fast < 140 || slow > 85 {
		t.Fatalf("tempo should rise with motion and settle when still: moving %v, still %v", fast, slow)
	}
}

// composeRig: compose mode with one chord per 4/4 bar at 120 BPM (2s bars).
func composeRig(t *testing.T, edit func(*settings.Settings)) *rig {
	return newRig(t, func(s *settings.Settings) {
		s.Compose.Enabled = true
		s.Compose.Progression = "C Am F G"
		s.Play.NoteMode = settings.NoteSingle
		if edit != nil {
			edit(s)
		}
	})
}

// Compose + Hold: colors play chord tones, and held notes move to the next
// chord exactly on each bar line.
func TestComposeHoldFollowsChordsOnBarLines(t *testing.T) {
	r := composeRig(t, func(s *settings.Settings) { s.Play.Mode = settings.ModeHold })
	still := func(int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.3, 0.5, 150), blob("Blue", 0.7, 0.5, 150)}
	}
	r.run(seconds(8.2), still)

	// Red is color 0 (chord root), Blue color 1 (the third). At 8s the
	// progression loops back to C.
	want := map[string][]byte{
		"red":  {60, 57, 65, 55, 60}, // C4, A3, F4, G3, C4
		"blue": {64, 60, 69, 59, 64}, // E4, C4, A4, B3, E4
	}
	got := map[string][]byte{}
	for _, m := range r.out.noteOns() {
		got[m.port] = append(got[m.port], m.b[1])
		if m.at.After(t0.Add(100*time.Millisecond)) && !onStep(m.at, 2000) {
			t.Fatalf("%s changed at %v, not on a bar line", m.port, m.at.Sub(t0))
		}
	}
	for port, notes := range want {
		if string(got[port]) != string(notes) {
			t.Fatalf("%s played %v; want %v", port, got[port], notes)
		}
	}
}

// Compose + Grid: a note scheduled onto a bar line uses that bar's chord.
func TestComposeGridNoteOnBarLineUsesNewChord(t *testing.T) {
	r := composeRig(t, func(s *settings.Settings) {
		s.Play.Timing = settings.TimingGrid
		s.Play.RepeatBeats = 1 // every beat
	})
	r.run(seconds(2.5), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 150)} })
	for _, m := range r.out.noteOns() {
		ms := m.at.Sub(t0).Milliseconds()
		want := byte(60) // C during bar 1
		if ms >= 2000 {
			want = 57 // A3 from the bar line on
		}
		if m.b[1] != want {
			t.Fatalf("note at %dms is %d; want %d", ms, m.b[1], want)
		}
	}
}

// Compose + Pulse: each chord change re-articulates still objects.
func TestComposePulseReplaysOnChordChange(t *testing.T) {
	r := composeRig(t, nil)
	r.run(seconds(4.2), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 150)} })
	var notes []byte
	for _, m := range r.out.noteOns() {
		notes = append(notes, m.b[1])
	}
	if string(notes) != string([]byte{60, 57, 65}) {
		t.Fatalf("still object played %v; want one note per chord: C4, A3, F4", notes)
	}
}

// A progression that doesn't parse reports why, and notes fall back to the
// scale instead of stopping.
func TestComposeBadProgression(t *testing.T) {
	r := composeRig(t, func(s *settings.Settings) { s.Compose.Progression = "C Xm7 G" })
	r.run(seconds(0.5), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, 150)} })
	if st := r.eng.Status().Compose; st.Error == "" {
		t.Fatal("status should explain the bad progression")
	}
	if len(r.out.noteOns()) != 1 {
		t.Fatal("notes should still play from the scale")
	}
}

// Size → loudness spreads evenly on a log scale, so a range from fingertip to
// most of the frame still gives small, medium and large objects distinct
// velocities.
func TestWideSizeRangeSpreadsVelocity(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Detection.MinArea, s.Detection.MaxArea = 0.0001, 0.9
	})
	// ~0.03%, ~1.2%, ~30% of the frame, each appearing on its own.
	for _, side := range []int{16, 105, 525} {
		r.run(seconds(0.3), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.5, 0.5, side)} })
		r.run(seconds(0.3), func(int) []scene.Blob { return nil })
	}
	var vels []int
	for _, m := range r.out.noteOns() {
		vels = append(vels, int(m.b[2]))
	}
	if len(vels) != 3 || vels[1]-vels[0] < 20 || vels[2]-vels[1] < 20 {
		t.Fatalf("velocities %v; want small, medium and large clearly apart", vels)
	}
}

// Notes per color: one red object swept left → right in Hold glides up
// through red's notes (C D E F in C major).
func TestNotesPerColorPlaysAMelody(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Mode = settings.ModeHold
		s.Play.NoteMode = settings.NoteSingle
		s.Play.NotesPerColor = 4
	})
	n := seconds(2)
	r.run(n, func(i int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.05+0.9*float64(i)/float64(n), 0.5, 150)}
	})
	var notes []byte
	for _, m := range r.out.noteOns() {
		notes = append(notes, m.b[1])
	}
	if string(notes) != string([]byte{60, 62, 64, 65}) {
		t.Fatalf("sweep played %v; want red's four notes C4 D4 E4 F4", notes)
	}
}

// Notes per color: an object jittering on a zone boundary keeps its note.
func TestNotesPerColorNoFlutterAtBoundary(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Play.Mode = settings.ModeHold
		s.Play.NoteMode = settings.NoteSingle
		s.Play.NotesPerColor = 4
	})
	r.run(seconds(2), func(i int) []scene.Blob {
		x := 0.5 + 0.01*float64(i%2*2-1) // ±1% around the edge between notes 2 and 3
		return []scene.Blob{blob("Red", x, 0.5, 150)}
	})
	if n := len(r.out.noteOns()); n != 1 {
		t.Fatalf("%d note-ons from an object sitting on a boundary; want 1", n)
	}
}

// ---- Flicker: what a soft-lit still scene does to the detector ----

// A face (one big red blob) with skin patches inside it popping in and out
// of the mask every frame: still one object, one note.
func TestFragmentsInsideAnObjectAreNotNewObjects(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) { s.Detection.ResponseFrames, s.Detection.MaxArea = 1, 0.2 })
	r.run(seconds(2), func(i int) []scene.Blob {
		bs := []scene.Blob{blob("Red", 0.5, 0.5, 300)} // the face
		// Cheek, nose and lip fragments, each present on some frames only.
		for k, p := range [][2]float64{{0.45, 0.45}, {0.55, 0.5}, {0.5, 0.58}} {
			if (i+k)%3 != 0 {
				bs = append(bs, blob("Red", p[0], p[1], 40))
			}
		}
		return bs
	})
	if n := len(r.eng.Objects()); n != 1 {
		t.Fatalf("%d objects; fragments inside the face should belong to it", n)
	}
	if n := len(r.out.noteOns()); n != 1 {
		t.Fatalf("%d note-ons from a still face; want 1", n)
	}
}

// A still object whose box jitters in size and shape (soft edges) doesn't
// keep re-triggering in Pulse, by "movement" or by octave flips.
func TestBoxJitterDoesNotRetrigger(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) {
		s.Detection.ResponseFrames = 1
		s.Play.MoveThreshold = 0.02
	})
	r.run(seconds(3), func(i int) []scene.Blob {
		b := blob("Red", 0.5, 0.5, 150)
		// Edges wobble: the box grows on one side, then the other, enough to
		// shift its center past the movement threshold and its area across
		// an octave band if taken at face value.
		switch i % 4 {
		case 1:
			b.Rect.Max.X += 80
			b.Area *= 1.6
		case 3:
			b.Rect.Min.X -= 80
			b.Area *= 0.7
		}
		return []scene.Blob{b}
	})
	if n := len(r.out.noteOns()); n != 1 {
		t.Fatalf("%d note-ons from a still object with a jittery box; want 1", n)
	}
}

// A box that suddenly grows (its center jumps) keeps the same object.
func TestBoxGrowthKeepsIdentity(t *testing.T) {
	r := newRig(t, func(s *settings.Settings) { s.Detection.ResponseFrames = 1 })
	r.run(seconds(0.5), func(int) []scene.Blob { return []scene.Blob{blob("Red", 0.3, 0.5, 150)} })
	id := r.eng.Objects()[0].ID
	grown := blob("Red", 0.3, 0.5, 150)
	grown.Rect.Max.X += 400 // the box extends far to one side: its center jumps ~0.16 of the width
	grown.Area *= 3.7
	r.run(seconds(0.5), func(int) []scene.Blob { return []scene.Blob{grown} })
	objs := r.eng.Objects()
	if len(objs) != 1 || objs[0].ID != id {
		t.Fatalf("objects %v; want the same object (id %d) after its box grew", objs, id)
	}
}
