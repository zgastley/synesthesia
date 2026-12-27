// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/replay"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// Real camera sessions recorded with the UI's Record button, replayed through
// the engine. They check invariants that must hold for any input (nothing left
// sounding, every note-on matched, valid MIDI) and log stats that are useful
// when tuning (go test -run Session -v).
var sessions = []struct {
	path     string
	asPlayed func(*settings.Settings) // settings it was recorded with
}{
	{"testdata/session-2026-10-11.jsonl.gz", func(s *settings.Settings) { // 39s, 15fps, busy background
		s.Play.Mode = settings.ModeTrack
		s.Play.BendSemis = 7
		s.Harmony.Scale = "Melodic Minor"
		s.Detection.MinArea = 0.001
		s.Detection.ResponseFrames = 2
		s.Detection.ReleaseFrames = 20
	}},
	{"testdata/static-image-2026-10-11.jsonl.gz", func(s *settings.Settings) { // 7s, 29fps, a still image
		s.Play.RepeatMs = 250
		s.Detection.MinArea = 0.003
		s.Detection.ResponseFrames = 2
		s.Detection.ReleaseFrames = 20
	}},
	{"testdata/still-band-2026-10-18.jsonl.gz", stillAsPlayed}, // 29s, 30fps, a still soft-lit scene
	{"testdata/static-spatial-2026-10-11.jsonl.gz", func(s *settings.Settings) { // 8s, 30fps, 65 blobs/frame
		s.Play.NoteMode = settings.NoteSpatial
		s.Play.MaxVoicesPerColor = 8
		s.Play.GapMs, s.Play.RepeatMs, s.Play.NoteLengthMs = 1110, 800, 1010
		s.Tempo.BPM, s.Tempo.Dynamic = 110, true
		s.Tempo.MinBPM, s.Tempo.MaxBPM, s.Tempo.Sensitivity = 40, 240, 1
		s.Detection.MinArea, s.Detection.MaxArea = 0.001, 0.39
		s.Detection.ResponseFrames, s.Detection.ReleaseFrames = 1, 17
	}},
}

func sessionColors(frames []scene.Frame) []settings.Color {
	seen := map[string]bool{}
	for _, f := range frames {
		for _, b := range f.Blobs {
			seen[b.Color] = true
		}
	}
	var names []string
	for n := range seen {
		names = append(names, n)
	}
	sort.Strings(names)
	colors := make([]settings.Color, len(names))
	for i, n := range names {
		colors[i] = settings.Color{Name: n, Enabled: true, Port: strings.ToLower(n)}
	}
	return colors
}

func TestSessions(t *testing.T) {
	for _, sess := range sessions {
		frames, err := replay.Load(sess.path)
		if err != nil {
			t.Fatal(err)
		}
		for _, mode := range []string{settings.ModePulse, settings.ModeHold, settings.ModeTrack, "band"} {
			t.Run(sess.path+"/"+mode, func(t *testing.T) {
				s := settings.Defaults()
				sess.asPlayed(&s)
				if mode == "band" {
					s.Arrangement = settings.ArrangeBand // suggested roles per color
				} else {
					s.Play.Mode = mode
				}
				s.Colors = sessionColors(frames)
				replaySession(t, frames, s)
			})
		}
	}
}

func replaySession(t *testing.T, frames []scene.Frame, s settings.Settings) {
	store := settings.NewStore(s, "")
	out := &clockOut{}
	eng := New(store, out)

	born := map[uint64]time.Time{}
	var lifetimes []time.Duration
	maxVoices := 0
	var last time.Time
	process := func(f scene.Frame) {
		out.now = f.Time
		eng.Process(f, f.Time)
		live := map[uint64]bool{}
		for _, o := range eng.Objects() {
			live[o.ID] = true
			if _, ok := born[o.ID]; !ok {
				born[o.ID] = f.Time
			}
		}
		for id, b := range born {
			if !live[id] {
				lifetimes = append(lifetimes, f.Time.Sub(b))
				delete(born, id)
			}
		}
		maxVoices = max(maxVoices, len(eng.Voices.Sounding()))
		last = f.Time
	}
	for _, f := range frames {
		process(f)
	}
	// Empty frames until everything has left and rung out.
	w, h := frames[0].Width, frames[0].Height
	for i := 1; i <= 120; i++ {
		process(scene.Frame{Time: last.Add(time.Second / 15), Width: w, Height: h})
	}

	// Invariants.
	if n := len(eng.Voices.Sounding()); n != 0 {
		t.Errorf("%d notes still sounding after everything left", n)
	}
	type nid struct {
		port  string
		ch, n byte
	}
	open := map[nid]int{}
	for _, m := range out.log {
		for _, b := range m.b[1:] {
			if b > 127 {
				t.Fatalf("invalid MIDI data byte in %v", m.b)
			}
		}
		id := nid{m.port, m.b[0] & 0x0F, m.b[1]}
		switch m.b[0] & 0xF0 {
		case 0x90:
			open[id]++
		case 0x80:
			open[id]--
		}
	}
	for id, n := range open {
		if n != 0 {
			t.Errorf("unbalanced note %+v: %+d", id, n)
		}
	}

	// Stats for tuning.
	sort.Slice(lifetimes, func(i, j int) bool { return lifetimes[i] < lifetimes[j] })
	short := 0
	for _, l := range lifetimes {
		if l < 500*time.Millisecond {
			short++
		}
	}
	dur := frames[len(frames)-1].Time.Sub(frames[0].Time).Seconds()
	notes := len(out.noteOns())
	// With Repeat on in Pulse, a still scene keeps playing: at least one
	// note per voice-limited object per period, roughly.
	if s.Play.Mode == settings.ModePulse && s.Play.RepeatMs > 0 {
		periods := dur * 1000 / float64(s.Play.RepeatMs)
		if float64(notes) < periods*2 {
			t.Errorf("Repeat on but only %d notes in %.0f repeat periods", notes, periods)
		}
	}
	t.Logf("%.0fs: %d objects (%d lived <0.5s, median life %v), %d note-ons (%.1f/s), max %d sounding at once",
		dur, len(lifetimes), short, median(lifetimes), notes, float64(notes)/dur, maxVoices)
}

func median(d []time.Duration) time.Duration {
	if len(d) == 0 {
		return 0
	}
	return d[len(d)/2].Round(10 * time.Millisecond)
}

// Dynamic tempo on a real scene with 110-165 tracked objects (mostly
// specks): the tempo must follow the performer's motion, not the speck
// count. It rises during the motion, and with the scene then held still it
// settles back to the slowest tempo within a few seconds.
func TestDynamicTempoOnRealScene(t *testing.T) {
	frames, err := replay.Load("testdata/dynamic-tempo-2026-10-17.jsonl.gz")
	if err != nil {
		t.Fatal(err)
	}
	s := settings.Defaults()
	s.Colors = sessionColors(frames)
	s.Play.Mode = settings.ModeHold
	s.Play.MaxVoicesPerColor, s.Play.NotesPerColor = 16, 8
	s.Detection.MinArea, s.Detection.MaxArea = 0.000132, 0.575
	s.Detection.ResponseFrames = 1
	s.Tempo.BPM, s.Tempo.Dynamic = 69, true
	s.Tempo.MinBPM, s.Tempo.MaxBPM, s.Tempo.Sensitivity = 40, 149, 0.7
	eng := New(settings.NewStore(s, ""), &clockOut{})

	peak := 0.0
	for _, f := range frames {
		eng.Process(f, f.Time)
		peak = max(peak, eng.Clock.BPM())
	}
	last := frames[len(frames)-1]
	for i := 1; i <= 6*30; i++ { // hold the last frame still for 6s
		f := last
		f.Time = last.Time.Add(time.Duration(i) * time.Second / 30)
		eng.Process(f, f.Time)
	}
	if peak < 95 {
		t.Errorf("tempo peaked at %.0f during the motion; want it clearly above the 69 start", peak)
	}
	if bpm := eng.Clock.BPM(); bpm > 45 {
		t.Errorf("tempo %.0f after 6s still; want it back near the slowest (40)", bpm)
	}
}
