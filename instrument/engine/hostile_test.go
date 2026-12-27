// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"encoding/json"
	"fmt"
	"image"
	"strings"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/wires"
)

// Settings come from files and shared links, so from anyone. Whatever is in
// them, the instrument has to keep going and stay quick.
func FuzzSettings(f *testing.F) {
	for _, s := range []string{
		`{}`, `{"wires":"red.height -> blue.pitch\nwave(0.0001) -> tempo 20..300"}`,
		`{"colors":[{"name":"<img src=x onerror=alert(1)>","enabled":true,"rgb":[999,-1,3]}]}`,
		`{"colors":[]}`, `{"colors":null,"band":{"roles":null,"parts":null}}`,
		`{"tempo":{"bpm":1e308,"min_bpm":-5,"max_bpm":0}}`, `{"compose":{"enabled":true,"progression":"I V vi IV","bars_per_chord":-1}}`,
		`{"arrangement":"band","band":{"parts":{"arp":{"octave":999,"grid_div":-3,"notes":100000,"note_length_ms":-1}}}}`,
		`{"play":{"mode":"pulse","repeat_beats":0.0000001,"repeat_ms":1,"gap_ms":0,"note_length_ms":1}}`,
		`{"beat":{"style":"own","kick":"rrrr","busy":9,"glitch":9,"glitch_kind":"x","swing":-4}}`,
		`{"detection":{"min_area":0,"max_area":9,"process_width":999999999}}`,
	} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, patch string) {
		s := settings.Defaults()
		s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}, {Name: "Blue", Enabled: true, Port: "blue"}}
		if json.Unmarshal([]byte(patch), &s) != nil {
			return
		}
		store := settings.NewStore(s, "")
		e := New(store, &midiLog{})
		now := bandT0
		start := time.Now()
		for i := range 40 {
			now = now.Add(33 * time.Millisecond)
			x := i * 7
			fr := scene.Frame{Time: now, Width: 640, Height: 360}
			for _, c := range store.Get().Colors[:min(4, len(store.Get().Colors))] {
				fr.Blobs = append(fr.Blobs, scene.Blob{Color: c.Name, Rect: image.Rect(x, 50, x+90, 140), Area: 8100})
			}
			e.Steady = i > 20
			if e.Steady {
				e.Playhead = &wires.Playhead{X: float64(i) / 40, Speed: 0.2}
			}
			e.Process(fr, now)
			e.Status()
			e.Moving()
		}
		if took := time.Since(start); took > 2*time.Second {
			t.Fatalf("40 pictures took %v", took)
		}
	})
}

// A link or a file can be as big as its sender likes.
func TestHugeSettingsStayQuick(t *testing.T) {
	var many []settings.Color
	for i := range 5000 {
		many = append(many, settings.Color{Name: fmt.Sprint("Color", i, strings.Repeat("x", 10000)), Enabled: true})
	}
	for name, fill := range map[string]func(*settings.Settings){
		"wires":  func(s *settings.Settings) { s.Wires = strings.Repeat("red.height -> blue.pitch\n", 8000) },
		"mixes":  func(s *settings.Settings) { s.Wires = strings.Repeat("red.height*red.size -> all.pitch\n", 400) },
		"chords": func(s *settings.Settings) { s.Compose.Progression = strings.Repeat("I V ", 47000) },
		"most chords": func(s *settings.Settings) {
			s.Compose.Progression = strings.Repeat("Imaj7:64 ", theory.MaxChords)
		},
		"colors": func(s *settings.Settings) { s.Colors = many },
	} {
		s := settings.Defaults()
		s.Compose.Enabled = true
		s.Colors = []settings.Color{{Name: "Red", Enabled: true}, {Name: "Blue", Enabled: true}}
		fill(&s)
		e := New(settings.NewStore(s, ""), &midiLog{})
		now, start := bandT0, time.Now()
		const pictures = 20
		for i := range pictures {
			now = now.Add(33 * time.Millisecond)
			e.Process(scene.Frame{Time: now, Width: 640, Height: 360, Blobs: []scene.Blob{{Color: "Red", Rect: image.Rect(i*5, 50, i*5+90, 140), Area: 8100}}}, now)
			e.Status()
			e.Moving()
			e.WireReadings()
		}
		if each := time.Since(start) / pictures; each > 20*time.Millisecond {
			t.Errorf("%s: %v a picture", name, each)
		} else {
			t.Logf("%s: %v a picture", name, each)
		}
	}
}
