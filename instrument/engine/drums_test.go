// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"math"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/perform"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/voice"
)

type drumHits struct {
	now  time.Time
	hits map[uint8][]float64 // note to the beats it lands on
}

func (d *drumHits) Send(_ string, msg []byte) error {
	if msg[0]&0xF0 == 0x90 && msg[2] > 0 {
		d.hits[msg[1]] = append(d.hits[msg[1]], d.now.Sub(bandT0).Seconds()*2)
	}
	return nil
}

// Repeating drums each keep their place in the bar: kick on 1 and 3, snare on
// 2 and 4, hats on every eighth.
func TestDrumsKeepTheirPlace(t *testing.T) {
	clk := clock.New(120, bandT0)
	s := settings.Defaults()
	s.Arrangement = settings.ArrangeBand
	s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}}
	s.Band.Roles = map[string]string{"Red": settings.RoleDrum}
	parts := settings.DefaultParts()
	d := parts[settings.RoleDrum]
	d.GridDiv, d.RepeatBeats = 2, 2
	parts[settings.RoleDrum] = d
	s.Band.Parts = parts
	s.Normalize()
	out := &drumHits{hits: map[uint8][]float64{}}
	voices := voice.NewManager(out)
	p := perform.New(voices)
	p.Still = true
	objs := []track.Object{
		{ID: 1, Color: "Red", X: 0.2, Y: 0.5, Area: 0.02},
		{ID: 2, Color: "Red", X: 0.5, Y: 0.5, Area: 0.01},
		{ID: 3, Color: "Red", X: 0.8, Y: 0.5, Area: 0.006},
	}
	for ms := 0; ms < 8000; ms += 5 { // four bars
		out.now = bandT0.Add(time.Duration(ms) * time.Millisecond)
		if ms%30 == 0 {
			p.Step(out.now, &s, clk, objs, nil)
		}
		voices.Tick(out.now)
	}
	for _, c := range []struct {
		name          string
		note          uint8
		period, start float64
		least         int
	}{{"kick", 36, 2, 0, 7}, {"snare", 38, 2, 1, 7}, {"hat", 42, 0.5, 0, 28}} {
		late := 0
		for _, b := range out.hits[c.note] {
			if b < 1.5 {
				continue // the first hit comes as soon as it's seen
			}
			if off := math.Mod(b-c.start+c.period/2, c.period) - c.period/2; math.Abs(off) > 0.03 {
				t.Errorf("%s at beat %.2f", c.name, b)
			}
			late++
		}
		if late < c.least-1 {
			t.Errorf("%s played %d times in four bars", c.name, late)
		}
	}
}
