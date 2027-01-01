// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package perform

import (
	"math"
	"slices"
	"strings"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/voice"
	"github.com/zgastley/synesthesia/instrument/wires"
)

// The backing beat's drums, as General MIDI notes.
var beatNotes = [...]uint8{36, 38, 37, 42, 46, 70}

const (
	bKick = iota
	bSnare
	bRim
	bHat
	bOpen
	bShaker
)

// beatLine is one drum over four beats, a letter per sixteenth (settings.Beat
// says what they mean), and how busy the beat has to be for it to play.
type beatLine struct {
	drum  int
	from  float64
	steps string
}

type beatStyle struct {
	lines []beatLine
	unit  int  // sixteenths that swing in pairs of this many
	plain bool // no fills of its own accord
}

// Bars of other lengths play these over and over and stop short, so a bar
// always starts on the first beat: seven beats are four and then three.
var beatStyles = map[string]beatStyle{
	"boombap": {unit: 1, lines: []beatLine{
		{bKick, 0, "x.........x....."},
		{bHat, 0.15, "x.o.x.o.x.o.x.o."},
		{bSnare, 0.3, "....x.......x..."},
		{bKick, 0.5, ".......o........"},
		{bSnare, 0.75, ".......g.g.....g"},
		{bHat, 0.75, "...g.......g.g.."},
	}},
	"house": {unit: 1, lines: []beatLine{
		{bKick, 0, "x...x...x...x..."},
		{bOpen, 0.2, "..o...o...o...o."},
		{bSnare, 0.4, "....x.......x..."},
		{bHat, 0.6, "og.gog.gog.gog.g"},
		{bSnare, 0.8, ".......g..g....."},
	}},
	"halftime": {unit: 1, lines: []beatLine{
		{bKick, 0, "x..............."},
		{bHat, 0.15, "x.o.x.o.x.o.x.o."},
		{bSnare, 0.3, "........x......."},
		{bKick, 0.5, "......o...o....."},
		{bHat, 0.75, ".g...g...g...g.."},
		{bOpen, 0.75, "..............g."},
	}},
	"trap": {unit: 1, lines: []beatLine{
		{bKick, 0, "x..............."},
		{bSnare, 0.2, "........x......."},
		{bHat, 0.35, "x.o.x.o.x.o.x.o."},
		{bKick, 0.55, "...o..o....x...."},
		{bHat, 0.75, "...g...r.g...r.r"},
	}},
	"bossa": {unit: 1, lines: []beatLine{
		{bKick, 0, "x...o...x...o..."},
		{bHat, 0.15, "ogogogogogogogog"},
		{bRim, 0.3, "x..x..x...x..x.."},
		{bKick, 0.6, "...g...g...g...g"},
	}},
	"brushes": {unit: 2, lines: []beatLine{
		{bHat, 0, "x...x.o.x...x.o."},
		{bSnare, 0.3, "....o.......o..."},
		{bKick, 0.45, "o.......o......."},
		{bSnare, 0.75, "..g.......g...g."},
	}},
	"shaker": {unit: 1, plain: true, lines: []beatLine{
		{bShaker, 0, "o...x...o...x..."},
		{bShaker, 0.3, "..o...o...o...o."},
		{bShaker, 0.6, ".g.g.g.g.g.g.g.g"},
	}},
}

const (
	stepsPerBeat = 4
	// beatAhead is how far ahead hits are lined up, so slow pictures don't
	// leave holes in the beat.
	beatAhead = 200 * time.Millisecond
	// fillFrom is how busy a beat has to be to add its own fills.
	fillFrom = 0.8
	// beatObject starts the ids the beat's notes go by, clear of any object's.
	beatObject = 1 << 40
)

// Beat plays the backing beat. Not safe for concurrent use.
type Beat struct {
	on      bool
	next    int       // the first sixteenth not lined up yet, from the clock's beat 0
	last    time.Time // the latest hit lined up
	fills   int       // fills asked for by wires, as last seen
	fillEnd int       // the step a fill leads up to

	glitch    float64   // how much, as last seen
	glitchEnd int       // the step the latest glitch is over by
	fading    bool      // glitch is dying away after a jump, which broke the beat once
	fell      time.Time // when it last got lower, while fading
}

// Again lines hits up afresh, after everything scheduled was dropped.
func (b *Beat) Again() { b.last = time.Time{}; b.next = math.MinInt32 }

// Step lines up the hits that are due soon. stopped says the music is.
func (b *Beat) Step(now time.Time, s *settings.Settings, clk *clock.Clock, w wires.Controls, voices *voice.Manager, stopped bool) {
	asked := w.Fills != b.fills && w.Fills > 0
	b.fills = w.Fills
	if s.Beat.Style == settings.BeatOff || stopped || !clk.Running() || clk.Stalled(now) || clk.BPM() <= 0 {
		b.on, b.fillEnd = false, math.MinInt32
		return
	}
	pos := clk.Beat(now) * stepsPerBeat
	ahead := beatAhead.Seconds() * clk.BPM() / 60 * stepsPerBeat
	started := !b.on
	if started {
		b.on, b.last, b.fillEnd, b.glitchEnd = true, time.Time{}, math.MinInt32, math.MinInt32
		b.next = int(math.Ceil(pos - 0.35)) // the first picture comes just after the start
	} else if d := float64(b.next) - pos; d < -2 || d > ahead+3 { // the clock jumped
		b.next = int(math.Ceil(pos - 1e-6))
		b.glitchEnd = math.MinInt32
	}
	bar := s.Compose.BeatsPerBar * stepsPerBeat
	if asked {
		start := int(math.Ceil(pos))
		b.fillEnd = (floorDiv(start, bar) + 1) * bar
		if b.fillEnd-start < stepsPerBeat {
			b.fillEnd += min(bar, 4*stepsPerBeat) // too late to say anything: take the next one
		}
		for b.fillEnd-start > 5*stepsPerBeat {
			b.fillEnd -= stepsPerBeat
		}
	}

	busy, swing, level := s.Beat.Busy, s.Beat.Swing, min(1, s.Beat.Level)
	if w.Beat.Busy != nil {
		busy = *w.Beat.Busy
	}
	if w.Beat.Swing != nil {
		swing = *w.Beat.Swing
	}
	if w.Beat.Loudness != nil {
		level *= *w.Beat.Loudness
	}
	glitch, was := s.Beat.Glitch, b.glitch
	if w.Beat.Glitch != nil && *w.Beat.Glitch < was {
		b.fell = now
	}
	// Two pictures in a row can read the same, so holding still takes a moment.
	b.fading = b.fading && w.Beat.Glitch != nil && *w.Beat.Glitch <= was && now.Sub(b.fell) < 150*time.Millisecond
	if w.Beat.Glitch != nil {
		glitch = max(0, min(1, *w.Beat.Glitch))
		if started {
			was, b.fading, b.fell = glitch, true, now // what's left of an earlier hit isn't a new one
		}
		if glitch >= 0.5 && (was < 0.25 || glitch-was > 0.25) { // a wire's jump is heard at once
			n := int(math.Ceil(pos))
			b.breakUp(n, 1, clk.TimeOfBeat(float64(n)/stepsPerBeat), s, voices)
			b.fading, b.fell = true, now
		}
	}
	b.glitch = glitch
	style := beatStyles[s.Beat.Style]
	for ; ; b.next++ {
		n := b.next
		at := clk.TimeOfBeat(swungStep(n, max(style.unit, 1), swing) / stepsPerBeat)
		if at.Sub(now) > beatAhead {
			return
		}
		if !b.last.IsZero() && at.Sub(b.last) < 30*time.Millisecond || now.Sub(at) > 80*time.Millisecond {
			continue // it's been played, or it's too late
		}
		b.last = at
		hits := map[int]byte{}
		inBar := n - floorDiv(n, bar)*bar
		fourth := !style.plain && s.Beat.Style != settings.BeatOwn && busy >= fillFrom && bar >= 2*stepsPerBeat && floorDiv(n, bar)%4 == 3 && bar-inBar <= stepsPerBeat
		switch {
		case n < b.fillEnd:
			b.fill(hits, b.fillEnd-n)
		case fourth:
			b.fill(hits, bar-inBar)
		case s.Beat.Style == settings.BeatOwn:
			for drum, line := range map[int]string{bKick: s.Beat.Kick, bSnare: s.Beat.Snare, bHat: s.Beat.Hat} {
				if line = strings.NewReplacer(" ", "", "|", "").Replace(line); line != "" {
					louder(hits, drum, line[inBar%len(line)])
				}
			}
		default:
			for _, l := range style.lines {
				if l.from <= busy {
					louder(hits, l.drum, l.steps[inBar%len(l.steps)])
				}
			}
		}
		if n == b.fillEnd {
			louder(hits, bKick, 'x')
			louder(hits, bOpen, 'x')
		}
		// Eighths can break, where there's something to hear, and more often
		// toward the end of a bar.
		if !b.fading && n >= b.glitchEnd && n%2 == 0 && len(hits) > 0 {
			often := 0.15*glitch + 0.7*glitch*glitch
			if bar-inBar <= stepsPerBeat {
				often *= 1.4
			}
			if chance(n, 1) < often {
				b.breakUp(n, glitch, at, s, voices)
			}
		}
		for drum, hit := range hits {
			vel := level * hitLevel[hit] * 127
			if vel < 1 {
				continue
			}
			play := func(half int, at time.Time) {
				key := voice.ObjectKey(beatObject+uint64((n%16+16)%16*2+half), drum)
				voices.Schedule(at, key, s.Beat.Port, beatNotes[drum], uint8(vel), 60*time.Millisecond, false)
			}
			play(0, at)
			if hit == 'r' {
				play(1, at.Add(time.Duration(30/clk.BPM()/stepsPerBeat*float64(time.Second))))
			}
		}
	}
}

// ccGlitch tells the browser's synth to break the beat: 16 times the kind's
// place in settings.Glitches, plus how many sixteenths it lasts.
const ccGlitch = 20

// breakUp starts a glitch on step n.
func (b *Beat) breakUp(n int, amount float64, at time.Time, s *settings.Settings, voices *voice.Manager) {
	kind := slices.Index(settings.Glitches, s.Beat.GlitchKind)
	if kind < 0 {
		kind = int(chance(n, 2) * float64(len(settings.Glitches)))
	}
	steps := 2
	if chance(n, 3) < 0.25+0.35*amount {
		steps = 4
	}
	b.glitchEnd = n + steps
	voices.ScheduleSend(at, s.Beat.Port, []byte{0xB0, ccGlitch, byte(kind*16 + steps)})
}

// chance is a number from 0 to 1 for a step, the same each time it's asked.
func chance(n, about int) float64 {
	x := uint64(n)*0x9E3779B97F4A7C15 + uint64(about)*0xD1B54A32D192ED03
	x = (x ^ x>>30) * 0xBF58476D1CE4E5B9
	x = (x ^ x>>27) * 0x94D049BB133111EB
	return float64((x^x>>31)>>11) / (1 << 53)
}

var hitLevel = map[byte]float64{'x': 1, 'o': 0.65, 'r': 0.5, 'g': 0.3}

// louder adds a letter's hit, unless that drum already has a louder one.
func louder(hits map[int]byte, drum int, hit byte) {
	if hitLevel[hit] > hitLevel[hits[drum]] {
		hits[drum] = hit
	}
}

// fill is a snare roll that thickens as it nears the bar line, left steps away.
func (b *Beat) fill(hits map[int]byte, left int) {
	switch {
	case left <= 2:
		hits[bSnare] = 'x'
	case left <= stepsPerBeat || left%2 == 0:
		hits[bSnare] = 'o'
	default:
		hits[bSnare] = 'g'
	}
	if left%stepsPerBeat == 0 {
		hits[bKick] = 'o'
	}
}

// swungStep is where a sixteenth falls once steps swing in pairs of unit:
// fully swung, the second starts two thirds of the way through the pair.
func swungStep(n, unit int, swing float64) float64 {
	pair := 2 * unit
	start := floorDiv(n, pair) * pair
	t := float64(n - start)
	mid := 0.5 + swing/6
	if u := float64(unit); t >= u {
		return float64(start) + float64(pair)*mid + (t-u)*2*(1-mid)
	}
	return float64(start) + t*2*mid
}

func floorDiv(a, b int) int { return int(math.Floor(float64(a) / float64(b))) }
