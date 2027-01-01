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
	"github.com/zgastley/synesthesia/instrument/track"
)

type midiLog struct{ msgs [][]byte }

func (m *midiLog) Send(port string, msg []byte) error {
	m.msgs = append(m.msgs, append([]byte(port+":"), msg...))
	return nil
}

// last returns the last two data bytes sent to port with this start.
func (m *midiLog) last(port string, status ...byte) (a, b byte, ok bool) {
	want := append([]byte(port+":"), status...)
	for i := len(m.msgs) - 1; i >= 0; i-- {
		if g := m.msgs[i]; len(g) == len(port)+4 && string(g[:len(want)]) == string(want) {
			return g[len(g)-2], g[len(g)-1], true
		}
	}
	return 0, 0, false
}

func TestWires(t *testing.T) {
	s := settings.Defaults()
	s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}, {Name: "Blue", Enabled: true, Port: "blue"}}
	s.Play.Mode, s.Play.NoteMode = settings.ModeHold, settings.NoteSingle
	s.Compose.Progression = "C F G"
	store := settings.NewStore(s, "")
	out := &midiLog{}
	e := New(store, out)
	e.Clock = clock.New(120, bandT0)
	now := bandT0
	play := func(frames int, redX, redY float64) {
		for range frames {
			now = now.Add(33 * time.Millisecond)
			box := func(x, y float64) image.Rectangle {
				return image.Rect(int(x*1000)-60, int(y*1000)-60, int(x*1000)+60, int(y*1000)+60)
			}
			f := scene.Frame{Time: now, Width: 1000, Height: 1000, Blobs: []scene.Blob{
				{Color: "Red", Rect: box(redX, redY), Area: 14400}, {Color: "Blue", Rect: box(0.5, 0.2), Area: 14400},
			}}
			e.Process(f, now)
		}
	}
	wire := func(code string) { store.Update(func(s *settings.Settings) { s.Wires = code }) }

	play(20, 0.2, 0.9)
	if _, _, ok := out.last("blue", 0xB0); ok {
		t.Error("without wires, no controllers should be sent")
	}
	red0, _, _ := out.last("red", 0x90)

	wire("red.height -> blue.loudness\nred.height -> red.pitch\nred.height -> tempo\nred.height -> blue.bend -1..1")
	play(60, 0.2, 0.9)
	_, low, _ := out.last("blue", 0xB0, 11)
	play(60, 0.2, 0.1)
	_, high, _ := out.last("blue", 0xB0, 11)
	if low > 20 || high < 105 {
		t.Errorf("loudness: %d low down, %d high up", low, high)
	}
	if red1, _, _ := out.last("red", 0x90); red1 <= red0 {
		t.Errorf("raising red should raise its pitch: %d then %d", red0, red1)
	}
	if _, msb, ok := out.last("blue", 0xE0); !ok || msb < 100 {
		t.Errorf("bend up: %d", msb)
	}
	if bpm := e.Clock.BPM(); bpm < 145 {
		t.Errorf("tempo wire: %v BPM", bpm)
	}

	wire("")
	fast := e.Clock.BPM()
	play(1, 0.2, 0.1)
	if bpm := e.Clock.BPM(); bpm < fast-20 {
		t.Errorf("the tempo jumped from %.0f to %.0f", fast, bpm)
	}
	play(50, 0.2, 0.1)
	if bpm := e.Clock.BPM(); bpm != 120 {
		t.Errorf("removing a wire should restore the tempo, got %v", bpm)
	}
	if _, v, _ := out.last("blue", 0xB0, 11); v != 127 {
		t.Errorf("removing a wire should restore loudness, got %d", v)
	}
	if _, msb, _ := out.last("blue", 0xE0); msb != 64 {
		t.Errorf("and the bend, got %d", msb)
	}

	wire("touch(red, blue) -> chord.next")
	play(20, 0.2, 0.9)
	first := e.Status().Compose
	play(200, 0.2, 0.9) // more than a bar: only the wire may change it
	if st := e.Status().Compose; !st.Enabled || !st.Waiting || first.NowChord != "C" || st.NowChord != "C" {
		t.Errorf("the chord should wait for the wire: %+v", st)
	}
	play(20, 0.45, 0.2)
	if st := e.Status().Compose; st.NowChord != "F" {
		t.Errorf("touching should bring the next chord, got %q", st.NowChord)
	}
}

func TestComingCloserKeepsPlaying(t *testing.T) {
	upTo := func(most float64) func(string) float64 { return func(string) float64 { return most } }
	near := func(area float64) scene.Frame {
		side := int(1000 * math.Sqrt(area))
		return scene.Frame{Width: 1000, Height: 1000, Blobs: []scene.Blob{{Color: "Red", Area: area * 1e6,
			Rect: image.Rect(500-side/2, 500-side/2, 500+side/2, 500+side/2)}}}
	}
	playing := []track.Object{{Color: "Red", X: 0.5, Y: 0.5, Area: 0.07}}
	if kept, _ := fitting(near(0.12), playing, upTo(0.08)); len(kept) != 1 {
		t.Error("an object that comes closer should keep playing")
	}
	if kept, big := fitting(near(0.12), nil, upTo(0.08)); len(kept) != 0 || len(big) != 1 {
		t.Error("something that starts out that big is background")
	}
	playing[0].Area = 0.01
	if kept, _ := fitting(near(0.5), playing, upTo(0.08)); len(kept) != 0 {
		t.Error("a small object doesn't turn into the wall behind it")
	}
}

// Sliders follow what wires are doing, and only that.
func TestLive(t *testing.T) {
	store := settings.NewStore(settings.Defaults(), "")
	store.Update(func(s *settings.Settings) {
		s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}}
		s.Wires = "wave(8) -> beat.busy 0.2..0.2\nwave(8) -> tempo 90..90\nwave(8) -> all.loudness 0.5..0.5"
	})
	e := New(store, &midiLog{})
	now := bandT0
	for range 60 {
		now = now.Add(33 * time.Millisecond)
		e.Process(scene.Frame{Time: now, Width: 1000, Height: 1000}, now)
	}
	l := e.Moving()
	if l.Busy == nil || *l.Busy != 0.2 || l.Tempo == nil || *l.Tempo < 89 || *l.Tempo > 91 || l.Loudness["Red"] != 0.5 {
		t.Errorf("%+v", l)
	}
	if l.Echo != nil || l.Swing != nil || l.Level != nil {
		t.Errorf("no wire moves these: %+v", l)
	}
}

// Colors that share a port share its levels: one without a wire leaves them to
// the one with, and two with wires both have a say.
func TestWiresOnASharedPort(t *testing.T) {
	store := settings.NewStore(settings.Defaults(), "")
	wire := func(code string) {
		store.Update(func(s *settings.Settings) {
			s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "synth"}, {Name: "Blue", Enabled: true, Port: "synth"}}
			s.Wires = code
		})
	}
	wire("wave(8) -> red.loudness 0.3..0.3")
	out := &midiLog{}
	e := New(store, out)
	now := bandT0
	play := func() (sent int) {
		n := len(out.msgs)
		for range 30 {
			now = now.Add(33 * time.Millisecond)
			e.Process(scene.Frame{Time: now, Width: 1000, Height: 1000}, now)
		}
		return len(out.msgs) - n
	}
	n := play()
	if _, v, _ := out.last("synth", 0xB0, 11); v != 38 || n != 1 {
		t.Errorf("loudness %d after %d messages, want 38 after one", v, n)
	}
	wire("wave(8) -> red.loudness 0.3..0.3\nwave(8) -> blue.loudness 0.7..0.7")
	play()
	if _, v, _ := out.last("synth", 0xB0, 11); v != 64 {
		t.Errorf("loudness %d for 0.3 and 0.7, want 64", v)
	}
	wire("")
	play()
	if _, v, _ := out.last("synth", 0xB0, 11); v != 127 {
		t.Errorf("loudness %d without wires, want 127", v)
	}
}
