// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package settings

import (
	"slices"
	"strings"
)

// Beat is a drum beat under everything. It keeps to the clock, whatever is in
// the picture.
type Beat struct {
	Style string  `json:"style"` // one of BeatStyles
	Busy  float64 `json:"busy"`  // 0 the bare pulse .. 1 every part, with fills
	Swing float64 `json:"swing"` // 0 straight .. 1 a full shuffle
	Level float64 `json:"level"`

	// Glitches play a moment of the beat wrong. Only the browser's own sound
	// has them; as MIDI they're controller 20 on the beat's port.
	Glitch     float64 `json:"glitch"`      // 0 never .. 1 nearly all the time
	GlitchKind string  `json:"glitch_kind"` // one of Glitches, or GlitchMix

	// The player's own pattern (BeatOwn), four steps to the beat: x a hit, o a
	// softer one, g a ghost, r two quick ones, . or - a rest. Spaces and | are
	// only for reading. Each starts again with every bar.
	Kick  string `json:"kick"`
	Snare string `json:"snare"`
	Hat   string `json:"hat"`

	Port string `json:"port"` // note output port
}

const (
	BeatOff = "off"
	BeatOwn = "own"

	GlitchMix = "mix"
)

// BeatStyles are the beats there are; package perform has their patterns.
var BeatStyles = []string{BeatOff, "boombap", "house", "halftime", "trap", "bossa", "brushes", "shaker", BeatOwn}

// Glitches are the ways a beat can break (browser/glitch.js).
var Glitches = []string{"stutter", "roll", "reverse", "stop", "crush", "chop"}

const longestPattern = 160

func defaultBeat() Beat {
	return Beat{Style: BeatOff, Busy: 0.6, Level: 0.7, GlitchKind: GlitchMix, Port: "Beat",
		Kick: "x... .... x... ....", Snare: ".... x... .... x...", Hat: "x.o. x.o. x.o. x.o."}
}

func (b *Beat) normalize() {
	if !slices.Contains(BeatStyles, b.Style) {
		b.Style = BeatOff
	}
	for _, v := range []*float64{&b.Busy, &b.Swing, &b.Glitch} {
		*v = max(0, min(1, *v))
	}
	b.Level = max(0, min(2, b.Level)) // a note is at most 1; the browser's own sound adds the rest
	if !slices.Contains(Glitches, b.GlitchKind) {
		b.GlitchKind = GlitchMix
	}
	for _, p := range []*string{&b.Kick, &b.Snare, &b.Hat} {
		*p = strings.Map(func(r rune) rune {
			if strings.ContainsRune("xogr.- |", r) {
				return r
			}
			return -1
		}, strings.ToLower(*p))
		*p = strings.TrimSpace((*p)[:min(len(*p), longestPattern)])
	}
	if b.Port == "" {
		b.Port = defaultBeat().Port
	}
}
