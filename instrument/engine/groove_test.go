// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/perform"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/voice"
)

// A drum part set to "groove" plays a beat, not one repeated drum, busier
// toward the right, and only once however many objects have the color.
func TestBandGroove(t *testing.T) {
	play := func(x float64, objects int) map[uint8]int {
		clk := clock.New(120, bandT0) // 2 beats/s
		s := settings.Defaults()
		s.Arrangement = settings.ArrangeBand
		s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}}
		s.Band.Roles = map[string]string{"Red": settings.RoleDrum}
		parts := settings.DefaultParts()
		d := parts[settings.RoleDrum]
		d.Pattern = "groove"
		parts[settings.RoleDrum] = d
		s.Band.Parts = parts
		s.Normalize()
		out := &noteCounter{n: map[uint8]int{}}
		voices := voice.NewManager(out)
		p := perform.New(voices)
		var objs []track.Object
		for i := range objects {
			objs = append(objs, track.Object{ID: uint64(i + 1), Color: "Red", X: x, Y: 0.5, Area: 0.02})
		}
		for ms := 0; ms < 3990; ms += 10 { // two bars
			now := bandT0.Add(time.Duration(ms) * time.Millisecond)
			if ms%30 == 0 {
				p.Step(now, &s, clk, objs, nil)
			}
			voices.Tick(now)
		}
		return out.n
	}
	left, right := play(0.1, 1), play(0.9, 1)
	if left[36] != 4 || left[38] != 0 || left[42] != 8 {
		t.Errorf("left: want 4 kicks, no snare, 8 hats in two bars; got %v", left)
	}
	if right[38] < 4 || right[36] <= left[36] || right[42] <= left[42] {
		t.Errorf("right should be busier and have a snare; got %v", right)
	}
	if two := play(0.1, 2); two[36] != left[36] {
		t.Errorf("two objects doubled the beat: %v", two)
	}
}

// Smooth pads keep shared notes in place and move the others a little.
func TestBandSmoothPad(t *testing.T) {
	clk := clock.New(120, bandT0)
	s := settings.Defaults()
	s.Arrangement = settings.ArrangeBand
	s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}}
	s.Band.Roles = map[string]string{"Red": settings.RolePad}
	parts := settings.DefaultParts()
	pad := parts[settings.RolePad]
	pad.Smooth = true
	parts[settings.RolePad] = pad
	s.Band.Parts = parts
	s.Compose.Enabled, s.Compose.Progression = true, "Fmaj9 Em7 Dm9 Cmaj9"
	s.Normalize()
	voices := voice.NewManager(&noteCounter{n: map[uint8]int{}})
	p := perform.New(voices)
	obj := []track.Object{{ID: 1, Color: "Red", X: 0.5, Y: 0.5, Area: 0.02}}
	for ms := 0; ms < 8000; ms += 10 { // four bars, once round
		now := bandT0.Add(time.Duration(ms) * time.Millisecond)
		if ms%30 == 0 {
			p.Step(now, &s, clk, obj, nil)
		}
		voices.Tick(now)
		if ms%2000 == 1000 {
			v := voices.Sounding()
			if len(v) != 4 {
				t.Errorf("bar %d: want 4 notes, got %d", ms/2000+1, len(v))
			}
			for _, x := range v {
				if x.Note < 55 || x.Note > 66 {
					t.Errorf("bar %d: note %d is outside the octave around the center", ms/2000+1, x.Note)
				}
			}
		}
	}
}

var bandT0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

type noteCounter struct{ n map[uint8]int }

func (c *noteCounter) Send(_ string, msg []byte) error {
	if msg[0]&0xF0 == 0x90 {
		c.n[msg[1]]++
	}
	return nil
}
