// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package perform

import (
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/voice"
)

// Free timing with RepeatSync repeats by the beat, so it follows the tempo.
func TestFreeRepeatFollowsTempo(t *testing.T) {
	for _, bpm := range []float64{60, 120, 180} {
		s := settings.Defaults()
		s.Play.Mode, s.Play.Timing = settings.ModePulse, settings.TimingFree
		s.Play.GapMs, s.Play.RepeatMs = 0, 5000
		s.Play.RepeatBeats, s.Play.RepeatSync = 1, true
		start := time.Unix(100, 0)
		clk := clock.New(bpm, start)
		p := New(voice.NewManager(nil))
		o := track.Object{ID: 1, Color: "Red", X: 0.5, Y: 0.5}
		st := &objState{note: 60, playX: o.X, playY: o.Y, lastPlay: start}
		plays := 0
		for at := start; at.Before(start.Add(10 * time.Second)); at = at.Add(20 * time.Millisecond) {
			last := st.lastPlay
			p.pulse(at, &s, clk, nil, o, st, 60)
			p.prevStep = at
			if st.lastPlay != last {
				plays++
			}
		}
		if want := int(bpm / 6); plays < want-1 || plays > want+1 {
			t.Errorf("at %g BPM: %d notes in 10 s, want about %d", bpm, plays, want)
		}
	}
}
