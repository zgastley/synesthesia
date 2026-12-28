// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package settings

import "strings"

// Arrangements: how colors relate to each other.
const (
	ArrangeClassic = "classic" // every color follows the shared Play settings
	ArrangeBand    = "band"    // each color has a role in a band, with that role's settings
)

// Band roles.
const (
	RoleOff   = "off"   // silent (background colors)
	RoleBass  = "bass"  // the chord root (position: root or fifth), low
	RolePad   = "pad"   // the whole chord, held and re-voiced
	RoleLead  = "lead"  // scale melody; position picks the note
	RoleArp   = "arp"   // steps through the chord's tones on the grid
	RoleDrum  = "drum"  // fixed drum notes; size picks kick/snare/hat
	RoleColor = "color" // tensions over the chord (9th, 11th, 13th), sparse
)

// Roles lists every role in UI order.
var Roles = []string{RoleBass, RolePad, RoleLead, RoleArp, RoleDrum, RoleColor, RoleOff}

// Part is one role's settings. Each role uses the fields that apply to it.
type Part struct {
	Octave       int     `json:"octave"`         // register, octaves from the key root
	Timing       string  `json:"timing"`         // free | grid
	GridDiv      int     `json:"grid_div"`       // steps per beat (arp: its rate)
	RepeatBeats  float64 `json:"repeat_beats"`   // re-play still objects every N beats (0 = off)
	NoteLengthMs int     `json:"note_length_ms"` // 0 = held while in view
	Notes        int     `json:"notes"`          // how many choices position picks between
	Level        float64 `json:"level"`          // loudness multiplier
	Pattern      string  `json:"pattern"`        // arp: up | down | updown; drum: groove = a whole beat (else one drum per object)
	Swing        float64 `json:"swing"`          // arp, groove: how late off-steps play, 0-0.5 of a step
	Smooth       bool    `json:"smooth"`         // pad, in Compose: voice chords close together so they flow into each other
	Sevenths     bool    `json:"sevenths"`       // pad/arp outside Compose: four-note chords
	DrumNotes    [3]int  `json:"drum_notes"`     // drum: large, medium, small objects
}

// Band assigns roles to colors and holds each role's settings.
type Band struct {
	Roles map[string]string `json:"roles"` // color name → role
	Parts map[string]Part   `json:"parts"` // role → settings
}

// DefaultParts are each role's starting settings.
func DefaultParts() map[string]Part {
	return map[string]Part{
		RoleBass:  {Octave: -2, Timing: TimingGrid, GridDiv: 1, Notes: 2, Level: 1},
		RolePad:   {Octave: 0, Timing: TimingGrid, GridDiv: 1, Notes: 7, Level: 0.8},
		RoleLead:  {Octave: 1, Timing: TimingFree, GridDiv: 4, NoteLengthMs: 300, Notes: 7, Level: 1},
		RoleArp:   {Octave: 1, Timing: TimingGrid, GridDiv: 4, NoteLengthMs: 120, Notes: 7, Level: 0.85, Pattern: "up"},
		RoleDrum:  {Timing: TimingGrid, GridDiv: 4, NoteLengthMs: 100, Level: 1, DrumNotes: [3]int{36, 38, 42}},
		RoleColor: {Octave: 1, Timing: TimingFree, GridDiv: 4, NoteLengthMs: 600, Notes: 3, Level: 0.7},
		RoleOff:   {},
	}
}

// SuggestedRole is a starting role for a color by name: a small band out
// of the usual colors, with neutrals (often background) silent.
func SuggestedRole(color string) string {
	switch strings.ToLower(color) {
	case "blue":
		return RoleBass
	case "green", "violet":
		return RolePad
	case "red":
		return RoleLead
	case "yellow", "orange":
		return RoleArp
	case "indigo":
		return RoleDrum
	case "cyan":
		return RoleColor
	default:
		return RoleOff
	}
}

// RoleOf returns a color's role in the band.
func (s *Settings) RoleOf(color string) string {
	if r, ok := s.Band.Roles[color]; ok {
		return r
	}
	return SuggestedRole(color)
}

// PartFor returns a role's settings.
func (s *Settings) PartFor(role string) Part {
	if p, ok := s.Band.Parts[role]; ok {
		return p
	}
	return DefaultParts()[role]
}

// normalizeBand fills in roles for every color and settings for every role,
// and clamps values.
func (s *Settings) normalizeBand() {
	if s.Arrangement != ArrangeBand {
		s.Arrangement = ArrangeClassic
	}
	roles := make(map[string]string, len(s.Colors))
	for _, c := range s.Colors {
		r := s.RoleOf(c.Name)
		if _, ok := s.Band.Roles[c.Name]; !ok && c.Taught {
			r = RoleLead // it's what they want to play with
		}
		if !isRole(r) {
			r = RoleOff
		}
		roles[c.Name] = r
	}
	s.Band.Roles = roles

	defaults := DefaultParts()
	parts := make(map[string]Part, len(Roles))
	for _, role := range Roles {
		p, ok := s.Band.Parts[role]
		if !ok {
			p = defaults[role]
		}
		p.Octave = max(-3, min(3, p.Octave))
		if p.Timing != TimingGrid {
			p.Timing = TimingFree
		}
		if role == RoleArp {
			p.Timing = TimingGrid // an arpeggio is steps on the grid
		}
		switch p.GridDiv {
		case 1, 2, 4, 8:
		default:
			p.GridDiv = max(1, defaults[role].GridDiv)
		}
		p.RepeatBeats = max(0, min(16, p.RepeatBeats))
		p.NoteLengthMs = max(0, min(5000, p.NoteLengthMs))
		p.Notes = max(1, min(14, p.Notes))
		p.Level = max(0, min(1.5, p.Level))
		switch p.Pattern {
		case "up", "down", "updown":
		case "groove":
			if role != RoleDrum {
				p.Pattern = "up"
			}
		default:
			p.Pattern = "up"
		}
		p.Swing = max(0, min(0.5, p.Swing))
		for i := range p.DrumNotes {
			p.DrumNotes[i] = max(0, min(127, p.DrumNotes[i]))
		}
		parts[role] = p
	}
	s.Band.Parts = parts
}

func isRole(r string) bool {
	for _, x := range Roles {
		if x == r {
			return true
		}
	}
	return false
}

func (b Band) clone() Band {
	out := Band{Roles: make(map[string]string, len(b.Roles)), Parts: make(map[string]Part, len(b.Parts))}
	for k, v := range b.Roles {
		out.Roles[k] = v
	}
	for k, v := range b.Parts {
		out.Parts[k] = v
	}
	return out
}
