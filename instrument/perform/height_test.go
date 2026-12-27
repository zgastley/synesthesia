// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package perform

import (
	"testing"

	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/voice"
)

// In a still picture, higher objects play higher notes, whatever the part.
func TestHeightSetsNotes(t *testing.T) {
	s := settings.Defaults()
	s.Play.HeightPitch = true
	const name = "Red"
	p := New(voice.NewManager(nil))
	p.Still = true
	chord := theory.Chord{Root: 0, Intervals: []int{0, 4, 7, 11}}
	for _, h := range []harmony{{scale: theory.Scale{Intervals: []int{0, 2, 4, 5, 7, 9, 11}}, root: 60}, {scale: theory.Scale{Intervals: []int{0, 2, 4, 5, 7, 9, 11}}, root: 60, chord: &chord}} {
		note := func(role string, y float64) uint8 {
			o := p.wirePitch(&s, []track.Object{{ID: 1, Color: name, X: 0.5, Y: y}})[0]
			if role == "" {
				n, _ := p.chooseNote(&s, map[string]int{name: 0}, o, h, 0)
				return n
			}
			return p.pitches(&s, settings.Part{Octave: 0, Notes: 4}, role, h, o, 0)[0]
		}
		for _, role := range []string{"", settings.RoleBass, settings.RoleLead, settings.RoleColor, settings.RolePad} {
			last := note(role, 1)
			for y := 0.95; y >= 0; y -= 0.05 {
				n := note(role, y)
				if n < last {
					t.Errorf("%q: note fell from %d to %d going up to %.2f", role, last, n, y)
				}
				last = n
			}
			if low := note(role, 1); last < low+12 {
				t.Errorf("%q: top %d is hardly above bottom %d", role, last, low)
			}
		}
	}
	p.Still = false
	o := []track.Object{{ID: 1, Color: name, X: 0.5, Y: 0}}
	if got := p.wirePitch(&s, o); got[0].X != 0.5 {
		t.Error("on camera, position across still sets the notes")
	}
}
