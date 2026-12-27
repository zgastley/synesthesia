// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"fmt"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/replay"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// flickerStats measures object churn on a real recording: how many objects
// are created, how many die young (fragments), and how many notes come from
// them. Run with -v to see the numbers.
type flickerStats struct {
	seconds        float64
	created        int
	shortLived     int // objects gone within release time + 0.3s of appearing
	notes          int
	notesFromShort int
}

func measureFlicker(t *testing.T, path string, edit func(*settings.Settings)) flickerStats {
	t.Helper()
	frames, err := replay.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	s := settings.Defaults()
	s.Colors = sessionColors(frames)
	// The live settings when the flicker was seen: instant response, tiny
	// objects allowed, Pulse.
	s.Detection.ResponseFrames, s.Detection.ReleaseFrames = 1, 5
	s.Detection.MinArea, s.Detection.MaxArea = 0.000132, 0.575
	s.Play.MaxVoicesPerColor = 16
	if edit != nil {
		edit(&s)
	}
	out := &clockOut{}
	eng := New(settings.NewStore(s, ""), out)

	fps := float64(len(frames)) / frames[len(frames)-1].Time.Sub(frames[0].Time).Seconds()
	shortLife := time.Duration((float64(s.Detection.ReleaseFrames)/fps + 0.3) * float64(time.Second))
	born := map[uint64]time.Time{}
	notesBy := map[uint64]int{}
	var st flickerStats
	process := func(f scene.Frame) {
		before := len(out.log)
		eng.Process(f, f.Time)
		live := map[uint64]bool{}
		for _, o := range eng.Objects() {
			live[o.ID] = true
			if _, ok := born[o.ID]; !ok {
				born[o.ID] = f.Time
				st.created++
			}
		}
		// Attribute this frame's note-ons to the objects sounding now.
		ons := 0
		for _, m := range out.log[before:] {
			if m.b[0]&0xF0 == 0x90 {
				ons++
			}
		}
		st.notes += ons
		if ons > 0 {
			for _, v := range eng.Voices.Sounding() {
				if v.Started.Equal(f.Time) {
					notesBy[v.Key.Object()]++
				}
			}
		}
		for id, b := range born {
			if !live[id] {
				if f.Time.Sub(b) < shortLife {
					st.shortLived++
					st.notesFromShort += notesBy[id]
				}
				delete(born, id)
			}
		}
	}
	for _, f := range frames {
		process(f)
	}
	st.seconds = frames[len(frames)-1].Time.Sub(frames[0].Time).Seconds()
	return st
}

func (s flickerStats) String() string {
	pct := func(a, b int) float64 {
		if b == 0 {
			return 0
		}
		return 100 * float64(a) / float64(b)
	}
	return fmt.Sprintf("%.0f objects/s created, %d of %d died young (%.0f%%), %.1f notes/s, %.0f%% of notes from short-lived objects",
		float64(s.created)/s.seconds, s.shortLived, s.created, pct(s.shortLived, s.created),
		float64(s.notes)/s.seconds, pct(s.notesFromShort, s.notes))
}

var flickerRecordings = []string{
	"testdata/dynamic-tempo-2026-10-17.jsonl.gz", // a room, 118 blobs/frame
	"testdata/session-2026-10-11.jsonl.gz",       // busy background, 15fps
}

func TestFlickerMetrics(t *testing.T) {
	for _, path := range flickerRecordings {
		t.Logf("%s: %s", path, measureFlicker(t, path, nil))
	}
}

// stillAsPlayed is how the 2026-10-18 still, soft-lit scene was recorded:
// Band, tiny Smallest object, background grays and black given roles.
func stillAsPlayed(s *settings.Settings) {
	s.Arrangement = settings.ArrangeBand
	s.Band.Roles = map[string]string{"Black": "drum", "Blue": "bass", "Cyan": "color", "Dark_Gray": "color",
		"Green": "pad", "Indigo": "drum", "Orange": "arp", "Red": "lead", "Violet": "pad", "White": "drum", "Yellow": "arp"}
	s.Play.MaxVoicesPerColor, s.Play.NotesPerColor = 4, 3
	s.Play.MoveThreshold, s.Play.GapMs = 0, 1940
	s.Detection.MinArea, s.Detection.MaxArea = 0.000389, 0.2
	s.Detection.ResponseFrames, s.Detection.ReleaseFrames = 4, 4
}

// The still scene is what the flicker fixes are for: before them it made 40
// new objects and 33.5 notes per second with nothing moving; after, 20 and
// 16.8. Fail if it drifts back toward the old numbers.
func TestStillSceneFlickerRegression(t *testing.T) {
	st := measureFlicker(t, "testdata/still-band-2026-10-18.jsonl.gz", stillAsPlayed)
	t.Logf("%s", st)
	if rate := float64(st.created) / st.seconds; rate > 26 {
		t.Errorf("%.0f objects/s created in a still scene; was 20 after the flicker fixes (40 before)", rate)
	}
	if rate := float64(st.notes) / st.seconds; rate > 22 {
		t.Errorf("%.1f notes/s in a still scene; was 16.8 after the flicker fixes (33.5 before)", rate)
	}
}
