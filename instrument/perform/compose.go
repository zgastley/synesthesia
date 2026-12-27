// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package perform

import (
	"fmt"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/wires"
)

// harmony is what notes are drawn from at one moment: the key's scale, or in
// compose mode the chord that's playing then.
type harmony struct {
	scale theory.Scale
	root  int           // key root; also the center chords are voiced around
	chord *theory.Chord // compose mode's chord at that moment, or nil
}

// progression parses the compose progression, caching by its inputs (the
// performer is single-goroutine). ok is false when compose is off or the
// progression doesn't parse (the UI shows the error via ComposeStatus).
func (p *Performer) progression(s *settings.Settings) (theory.Progression, bool) {
	c := s.Compose
	if !c.Enabled {
		return theory.Progression{}, false
	}
	key := progKey{c.Progression, s.Harmony.Root, s.Harmony.Scale, c.BarsPerChord}
	if key != p.progKey {
		p.progKey = key
		p.prog, p.progErr = theory.ParseProgression(c.Progression, s.Harmony.Root, theory.ScaleByName(s.Harmony.Scale), c.BarsPerChord)
	}
	return p.prog, p.progErr == nil
}

type progKey struct {
	text  string
	root  int
	scale string
	bars  int
}

// harmonyAt returns the harmony at time t.
func (p *Performer) harmonyAt(s *settings.Settings, clk *clock.Clock, t time.Time) harmony {
	h := harmony{scale: theory.ScaleByName(s.Harmony.Scale), root: s.Harmony.Root}
	if prog, ok := p.progression(s); ok && p.Wires.Chords {
		h.chord = &prog.Chords[p.Wires.ChordStep%len(prog.Chords)]
	} else if ok && clk != nil {
		i, _ := prog.At(clk.Beat(t) / float64(s.Compose.BeatsPerBar))
		h.chord = &prog.Chords[i]
	}
	return h
}

// nextChordChange returns when the current chord ends, if compose is on.
func (p *Performer) nextChordChange(s *settings.Settings, clk *clock.Clock, now time.Time) (time.Time, bool) {
	prog, ok := p.progression(s)
	if !ok || clk == nil || !clk.Running() || p.Wires.Chords {
		return time.Time{}, false
	}
	bpb := float64(s.Compose.BeatsPerBar)
	_, endBar := prog.At(clk.Beat(now) / bpb)
	return clk.TimeOfBeat(endBar * bpb), true
}

// ComposeStatus describes compose mode for the UI.
type ComposeStatus struct {
	Enabled bool     `json:"enabled"`
	Now     string   `json:"now,omitempty"`
	Next    string   `json:"next,omitempty"`
	Bar     int      `json:"bar,omitempty"`   // bar within the current chord, from 1
	Bars    int      `json:"bars,omitempty"`  // the current chord's length
	Error   string   `json:"error,omitempty"` // why the progression didn't parse
	Beats   float64  `json:"beats_to_next"`   // until the next chord
	Waiting bool     `json:"waiting"`         // a wire changes the chord, not the clock
	Tones   []string `json:"tones,omitempty"` // the current chord's notes, around the key root
	// NowChord and NextChord are plain chord names ("Am" for "vi"), and
	// Resolved is the whole progression that way, so numerals read as chords.
	NowChord  string   `json:"now_chord,omitempty"`
	NextChord string   `json:"next_chord,omitempty"`
	Resolved  []string `json:"resolved,omitempty"`
}

// Compose reports compose mode's state at now. Safe from any goroutine (it
// parses afresh rather than using the performer's cache).
func Compose(s *settings.Settings, clk *clock.Clock, now time.Time, w wires.Controls) ComposeStatus {
	c := s.Compose
	st := ComposeStatus{Enabled: c.Enabled}
	if !c.Enabled {
		return st
	}
	prog, err := theory.ParseProgression(c.Progression, s.Harmony.Root, theory.ScaleByName(s.Harmony.Scale), c.BarsPerChord)
	if err != nil {
		st.Error = err.Error()
		return st
	}
	bpb := float64(c.BeatsPerBar)
	beat := clk.Beat(now)
	i, endBar := prog.At(beat / bpb)
	if w.Chords {
		i, endBar = w.ChordStep%len(prog.Chords), beat/bpb
		st.Waiting = true
	}
	ch := prog.Chords[i]
	next := prog.Chords[(i+1)%len(prog.Chords)]
	st.Now, st.Next = ch.Name, next.Name
	st.NowChord, st.NextChord = ch.Symbol(), next.Symbol()
	for j, c := range prog.Chords {
		name := c.Symbol()
		if prog.Bars[j] > 1 {
			name += fmt.Sprintf(" ×%d", prog.Bars[j])
		}
		st.Resolved = append(st.Resolved, name)
	}
	st.Bars = prog.Bars[i]
	st.Bar = st.Bars - int(endBar-beat/bpb) // 1-based bar within the chord
	st.Beats = endBar*bpb - beat
	for j := range ch.Intervals {
		st.Tones = append(st.Tones, theory.NoteName(int(ch.Tone(s.Harmony.Root, j))))
	}
	return st
}
