// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"image"
	"math"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

type sentLog struct{ msgs [][]byte }

func (l *sentLog) Send(_ string, m []byte) error {
	l.msgs = append(l.msgs, append([]byte(nil), m...))
	return nil
}

func reportedRig(change func(*settings.Settings)) (*Engine, *settings.Store, *sentLog, func(frames int, blobs ...scene.Blob)) {
	s := settings.Defaults()
	s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}}
	s.Compose.Enabled = false
	change(&s)
	store, out := settings.NewStore(s, ""), &sentLog{}
	e := New(store, out)
	now := time.Now()
	return e, store, out, func(frames int, blobs ...scene.Blob) {
		for range frames {
			now = now.Add(20 * time.Millisecond)
			e.Process(scene.Frame{Time: now, Width: 1000, Height: 1000, Blobs: blobs}, now)
		}
	}
}

func red(x, y, w, h int) scene.Blob {
	return scene.Blob{Color: "Red", Rect: image.Rect(x, y, x+w, y+h), Area: float64(w * h)}
}

// Whatever listens may have been replaced, so a reset says wired levels again.
func TestResetSendsWiredLevelsAgain(t *testing.T) {
	e, _, out, look := reportedRig(func(s *settings.Settings) { s.Wires = "red.height -> all.loudness 0.2..0.2" })
	loudness := func() (n int) {
		for _, m := range out.msgs {
			if m[0] == 0xB0 && m[1] == ccLoudness && m[2] == 25 {
				n++
			}
		}
		return n
	}
	look(10, red(400, 400, 100, 100))
	if loudness() != 1 {
		t.Fatalf("sent %d times at first, want once", loudness())
	}
	e.Reset()
	look(10, red(400, 400, 100, 100))
	if loudness() != 2 {
		t.Errorf("sent %d times after a reset, want twice", loudness())
	}
}

// By height, height is the loudness too, whatever picked the notes before.
func TestHeightIsAlwaysAsLoud(t *testing.T) {
	loud := func(mode string) uint8 {
		e, _, out, look := reportedRig(func(s *settings.Settings) {
			s.Play.Mode, s.Play.HeightPitch, s.Play.NoteMode = settings.ModeHold, true, mode
		})
		e.Steady = true
		look(5, red(400, 100, 100, 100))
		for _, m := range out.msgs {
			if m[0]&0xF0 == 0x90 {
				return m[2]
			}
		}
		return 0
	}
	if a, b := loud(settings.NoteSpatial), loud(settings.NoteSingle); a != b || a == 0 {
		t.Errorf("loudness %d after Left to right, %d after Color only", a, b)
	}
}

// A shape dragged somewhere else ends up on its note, not between two.
func TestBendSettles(t *testing.T) {
	e, _, out, look := reportedRig(func(s *settings.Settings) {
		s.Play.Mode, s.Play.HeightPitch, s.Play.MPE = settings.ModeTrack, true, false
		s.Play.BendSemis = 2
	})
	e.Steady = true
	look(5, red(400, 100, 100, 100))
	for y := 100; y <= 400; y += 20 {
		look(1, red(400, y, 100, 100))
	}
	bends, furthest := 0, 0.0
	bend := bendCenter
	for _, m := range out.msgs {
		if m[0]&0xF0 == 0xE0 {
			bend = int(m[1]) | int(m[2])<<7
			bends++
			furthest = max(furthest, math.Abs(float64(bend-bendCenter)))
		}
	}
	if bends == 0 || furthest < 200 {
		t.Fatalf("it should bend as it moves (%d bends, furthest %v)", bends, furthest)
	}
	look(150, red(400, 400, 100, 100))
	for _, m := range out.msgs {
		if m[0]&0xF0 == 0xE0 {
			bend = int(m[1]) | int(m[2])<<7
		}
	}
	if off := math.Abs(float64(bend-bendCenter)) / 8192 * 200; off > 5 {
		t.Errorf("still %.0f cents out of tune at rest", off)
	}
}

// Shapes in a drawing play even in the corner of a bigger one's box.
func TestDrawnShapesStayApart(t *testing.T) {
	for _, drawing := range []bool{false, true} {
		e, _, _, look := reportedRig(func(*settings.Settings) {})
		e.Steady, e.Drawing = true, drawing
		look(5, red(100, 100, 600, 300), red(110, 110, 90, 90))
		if got, want := len(e.Objects()), map[bool]int{false: 1, true: 2}[drawing]; got != want {
			t.Errorf("drawing %v: %d objects, want %d", drawing, got, want)
		}
	}
}

// Something that nearly fills the picture is too big, not missing; and
// changing one limit leaves alone what only the other would stop.
func TestLargest(t *testing.T) {
	e, store, _, look := reportedRig(func(s *settings.Settings) { s.Detection.MaxArea = 0.08 })
	look(10, red(0, 0, 950, 1000))
	if got := e.Status().TooBig; len(got) != 1 {
		t.Errorf("too big: %v, want Red", got)
	}
	look(20)
	look(10, red(400, 400, 260, 260)) // 6.8%
	for side := 260; side <= 350; side += 5 {
		look(3, red(400, 400, side, side))
	}
	if len(e.Objects()) != 1 {
		t.Fatal("it should keep playing as it comes closer")
	}
	store.Update(func(s *settings.Settings) { s.Detection.MinArea = 0.004 })
	look(5, red(400, 400, 350, 350))
	if len(e.Objects()) != 1 {
		t.Error("moving Smallest stopped something that had grown")
	}
	// Smallest above Largest moves neither for good.
	store.Update(func(s *settings.Settings) { s.Detection.MinArea = 0.2 })
	if d := store.Get().Detection; d.MaxArea != 0.08 || d.Most() <= d.MinArea {
		t.Errorf("largest became %v (in use %v)", d.MaxArea, d.Most())
	}
}

// Repeats come as often as asked, even closer than the shortest gap.
func TestFastRepeatsAreNotDropped(t *testing.T) {
	e, _, out, look := reportedRig(func(s *settings.Settings) {
		s.Play.Mode, s.Play.Timing = settings.ModePulse, settings.TimingFree
		s.Play.GapMs, s.Play.RepeatSync, s.Play.RepeatBeats, s.Tempo.BPM = 150, true, 0.25, 112
	})
	e.Steady = true
	look(500, red(400, 400, 100, 100)) // 10 s: a repeat every 134 ms
	n := 0
	for _, m := range out.msgs {
		if m[0]&0xF0 == 0x90 && m[2] > 0 {
			n++
		}
	}
	if n < 70 {
		t.Errorf("%d notes in 10 s, want about 75", n)
	}
}
