// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package perform

import (
	"math"
	"slices"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/voice"
)

// The Band arrangement: each color has a role, and each role decides two
// things for an object of that color:
//
//   - what it plays (pitches): bass the chord root or fifth, pad the whole
//     chord, lead a scale note, arp one chord tone per step, drum a drum
//     note by size, color a tension over the chord;
//   - how it articulates: held while in view (note length 0), pulsed (on
//     appearing, moving, a pitch change, and optional repeats), or, for arp,
//     one note per grid step.
//
// Roles share the harmony (key, Compose chord), the clock, the voice limit
// and the per-object position zones; their settings are settings.Part.

// maxSubs is how many simultaneous notes one object can have (voice keys
// carry 4 bits for it).
const maxSubs = 16

// bandObj is one object's state in the band.
type bandObj struct {
	role      string
	notes     []uint8   // pitches last started (held: currently sounding, one per sub-voice)
	lastPlay  time.Time // start of the last note (may be a scheduled future step)
	playX     float64   // position at the last trigger
	playY     float64
	zone      int  // position zone (hysteresis), see zoneOf
	arpStep   int  // next arpeggio step
	heldNotes bool // notes last while in view (vs. timed notes that ring out)
}

func (p *Performer) stepBand(now time.Time, s *settings.Settings, clk *clock.Clock, objects []track.Object, events []track.Event) {
	for _, ev := range events {
		if ev.Kind == track.Gone {
			p.bandStop(ev.Object.ID)
		}
	}
	enabled := colorIndex(s)
	active := p.activeSet(s, objects)
	change, changeSoon := p.nextChordChange(s, clk, now)
	changeSoon = changeSoon && change.Sub(now) <= gridLookahead
	hNow := p.harmonyAt(s, clk, now)
	grooving := map[string]bool{} // colors whose groove an object already plays

	for _, o := range objects {
		b := p.band[o.ID]
		role := s.RoleOf(o.Color)
		if _, on := enabled[o.Color]; !on || role == settings.RoleOff || !active[o.ID] {
			if b != nil {
				p.bandStop(o.ID)
			}
			continue
		}
		if b != nil && b.role != role { // the color's role was changed
			p.bandStop(o.ID)
			b = nil
		}
		part := s.PartFor(role)
		if isGroove(role, part) {
			// One beat per color: a second object would only double it.
			if !grooving[o.Color] {
				grooving[o.Color] = true
				if b == nil {
					b = &bandObj{role: role, zone: -1}
					p.band[o.ID] = b
				}
				p.bandGroove(now, s, clk, part, o, b)
			}
			continue
		}
		if b == nil {
			b = &bandObj{role: role, zone: zoneOf(part.Notes, o.X, -1)}
			p.band[o.ID] = b
			p.bandEnter(now, s, clk, part, o, b)
			continue
		}
		b.zone = zoneOf(part.Notes, o.X, b.zone)
		switch {
		case role == settings.RoleArp:
			p.bandArp(now, s, clk, part, o, b)
		case part.NoteLengthMs == 0:
			p.bandHold(now, s, clk, part, o, b, hNow, change, changeSoon)
		default:
			p.bandPulse(now, s, clk, part, o, b)
		}
	}
}

// justLate is how long after a step still counts as on it. It's too short to
// hear as late.
const justLate = 45 * time.Millisecond

// bandEnter starts a newly playing object: its first note(s) at the next
// step on the grid, or now.
func (p *Performer) bandEnter(now time.Time, s *settings.Settings, clk *clock.Clock, part settings.Part, o track.Object, b *bandObj) {
	if b.role == settings.RoleArp {
		// Start each object at its own place in the pattern so several arps
		// interlock rather than double each other.
		b.arpStep = int(phase(o.ID) * 8)
		p.bandArp(now, s, clk, part, o, b)
		return
	}
	at := partStart(now, clk, part)
	if onPartGrid(clk, part) {
		// Something met just after a step belongs to it: a shape drawn on the
		// beat is always seen a picture late.
		if _, step := clk.NextBoundary(now.Add(-justLate), 1/float64(part.GridDiv)); !step.After(now) {
			at = now
		}
	}
	p.bandPlay(now, at, s, part, o, b, p.pitches(s, part, b.role, p.harmonyAt(s, clk, at), o, b.zone))
}

// bandStop ends an object's part: held notes stop, short notes ring out, and
// anything scheduled is cancelled.
func (p *Performer) bandStop(id uint64) {
	b := p.band[id]
	delete(p.band, id)
	if b == nil {
		return
	}
	for sub := range maxSubs {
		k := voice.ObjectKey(id, sub)
		if b.heldNotes {
			p.voices.Release(k)
		} else {
			p.voices.Cancel(k)
		}
	}
}

// bandHold keeps a held part's notes in line with its pitches: re-pitching,
// adding or dropping notes as the object moves or the harmony changes, and
// moving exactly on a bar line when a chord change is due.
func (p *Performer) bandHold(now time.Time, s *settings.Settings, clk *clock.Clock, part settings.Part, o track.Object, b *bandObj, hNow harmony, change time.Time, changeSoon bool) {
	if !b.heldNotes { // its notes were short until now
		at := partStart(now, clk, part)
		p.bandPlay(now, at, s, part, o, b, p.pitches(s, part, b.role, p.harmonyAt(s, clk, at), o, b.zone))
		return
	}
	want := p.pitches(s, part, b.role, hNow, o, b.zone)
	if !slices.Equal(want, b.notes) && !p.anyScheduled(o.ID, len(b.notes)) {
		vel := bandVelocity(s, part, o)
		port := portFor(s, o.Color)
		for i := range max(len(want), len(b.notes)) {
			k := voice.ObjectKey(o.ID, i)
			switch {
			case i >= len(want):
				p.voices.Release(k)
			case i >= len(b.notes):
				p.voices.Play(now, k, port, want[i], vel, 0, false)
			case want[i] != b.notes[i]:
				p.voices.Retune(now, k, want[i])
			}
		}
		b.notes = want
	}
	if changeSoon {
		next := p.pitches(s, part, b.role, p.harmonyAt(s, clk, change), o, b.zone)
		for i := range min(len(next), len(b.notes)) {
			if next[i] != b.notes[i] {
				p.voices.ScheduleRetune(change, voice.ObjectKey(o.ID, i), next[i])
			}
		}
	}
}

// bandPulse plays a pulsed part's notes again when the object moves, its
// pitches change, or a repeat comes due; on the grid, at most once per step
// and exactly on the step.
func (p *Performer) bandPulse(now time.Time, s *settings.Settings, clk *clock.Clock, part settings.Part, o track.Object, b *bandObj) {
	if p.anyScheduled(o.ID, max(1, len(b.notes))) {
		return // the next note is already waiting for its step
	}
	moved := movedSince(s, o, b.playX, b.playY)
	grid := onPartGrid(clk, part)

	at := now
	if grid {
		_, at = clk.NextBoundary(now, 1/float64(part.GridDiv))
		if !at.After(b.lastPlay) {
			return
		}
	} else if now.Sub(b.lastPlay) < time.Duration(s.Play.GapMs)*time.Millisecond {
		return
	}
	pitches := p.pitches(s, part, b.role, p.harmonyAt(s, clk, at), o, b.zone)
	if moved || !slices.Equal(pitches, b.notes) {
		p.bandPlay(now, at, s, part, o, b, pitches)
		return
	}
	step := part.RepeatBeats // free timing: repeats still follow the beat, just not snapped to a grid
	if part.RepeatBeats <= 0 && p.Resting {
		// Once a bar, each object on its own eighth, so together they're a phrase.
		part.RepeatBeats, step = float64(s.Compose.BeatsPerBar), 0.5
	}
	if part.RepeatBeats <= 0 || clk == nil || !clk.Running() {
		return
	}
	if grid {
		step = 1 / float64(part.GridDiv)
	}
	rat, ok := time.Time{}, false
	if b.role == settings.RoleDrum && grid {
		rat, ok = p.nextDrum(now, clk, p.drumOf(s, o), b.lastPlay, part.RepeatBeats)
	} else {
		rat, ok = nextRepeatEvery(now, clk, o.ID, b.lastPlay, part.RepeatBeats, step)
	}
	if ok {
		p.bandPlay(now, rat, s, part, o, b, p.pitches(s, part, b.role, p.harmonyAt(s, clk, rat), o, b.zone))
	}
}

// bandArp schedules the next arpeggio note on the next grid step: one chord
// tone per step, cycling in the part's pattern. Without a running clock it
// plays only when the object appears.
func (p *Performer) bandArp(now time.Time, s *settings.Settings, clk *clock.Clock, part settings.Part, o track.Object, b *bandObj) {
	k := voice.ObjectKey(o.ID, 0)
	if p.voices.Scheduled(k) {
		return
	}
	if clk == nil || !clk.Running() {
		if b.lastPlay.IsZero() {
			p.bandArpNote(now, now, s, clk, part, o, b)
		}
		return
	}
	beat, at := clk.NextBoundary(now, 1/float64(part.GridDiv))
	at = swung(at, beat, clk, part)
	if !at.After(b.lastPlay) || at.Sub(now) > gridLookahead {
		return
	}
	p.bandArpNote(now, at, s, clk, part, o, b)
}

// swung delays every second step by the part's swing.
func swung(at time.Time, beat float64, clk *clock.Clock, part settings.Part) time.Time {
	step := int(math.Round(beat * float64(part.GridDiv)))
	if part.Swing <= 0 || step%2 == 0 || clk.BPM() <= 0 {
		return at
	}
	stepSec := 60 / clk.BPM() / float64(part.GridDiv)
	return at.Add(time.Duration(part.Swing * stepSec * float64(time.Second)))
}

// hit is one drum in a groove: which of kick, snare, hat, on which
// sixteenths of the bar, how hard, and from which intensity up.
type hit struct {
	drum  int // index into Part.DrumNotes
	steps []int
	level float64
	from  int
}

var groove = []hit{
	{0, []int{0, 8}, 1, 0},
	{2, []int{2, 6, 10, 14}, 0.7, 0},
	{1, []int{4, 12}, 0.9, 1},
	{2, []int{0, 4, 8, 12}, 0.45, 1},
	{0, []int{7, 10}, 0.7, 2},
	{2, []int{3, 7, 11, 15}, 0.3, 2},
	{1, []int{9, 15}, 0.25, 2}, // ghost notes
}

const grooveLevels = 3

func isGroove(role string, part settings.Part) bool {
	return role == settings.RoleDrum && part.Pattern == "groove"
}

// bandGroove plays a drum beat while the object is in view. Position sets how
// busy it is: left just kick and hat, the middle adds the snare, right the
// extra kicks and ghost notes.
func (p *Performer) bandGroove(now time.Time, s *settings.Settings, clk *clock.Clock, part settings.Part, o track.Object, b *bandObj) {
	if clk == nil || !clk.Running() {
		return
	}
	part.GridDiv = 4
	b.zone = zoneOf(grooveLevels, o.X, b.zone)
	beat, at := clk.NextBoundary(now, 0.25)
	if !at.After(b.lastPlay) || at.Sub(now) > gridLookahead {
		return
	}
	b.lastPlay = at
	step := ((int(math.Round(beat*4)) % 16) + 16) % 16
	level := map[int]float64{}
	for _, h := range groove {
		if h.from <= b.zone && slices.Contains(h.steps, step) {
			level[h.drum] = max(level[h.drum], h.level)
		}
	}
	vel := float64(bandVelocity(s, part, o))
	dur := time.Duration(max(part.NoteLengthMs, 20)) * time.Millisecond
	for drum, l := range level {
		p.voices.Schedule(swung(at, beat, clk, part), voice.ObjectKey(o.ID, drum), portFor(s, o.Color),
			theory.Clamp(part.DrumNotes[drum]), uint8(max(1, vel*l)), dur, false)
	}
}

// bandArpNote plays the arpeggio's next note at at, from the chord at that
// moment (so a step on a bar line uses the new chord).
func (p *Performer) bandArpNote(now, at time.Time, s *settings.Settings, clk *clock.Clock, part settings.Part, o track.Object, b *bandObj) {
	chord := chordNotes(p.harmonyAt(s, clk, at), s.Harmony.Root+12*part.Octave, b.zone, p.lift(s, o), part.Sevenths)
	note := arpNote(chord, part.Pattern, b.arpStep)
	b.arpStep++
	if part.NoteLengthMs == 0 && clk != nil && clk.BPM() > 0 {
		part.NoteLengthMs = int(60000 / clk.BPM() / float64(part.GridDiv)) // a full step
	}
	p.bandPlay(now, at, s, part, o, b, []uint8{note})
}

// bandPlay starts (or schedules, for a later at) the given pitches for the
// object, one sub-voice each.
func (p *Performer) bandPlay(now, at time.Time, s *settings.Settings, part settings.Part, o track.Object, b *bandObj, pitches []uint8) {
	port := portFor(s, o.Color)
	vel := bandVelocity(s, part, o)
	dur := time.Duration(part.NoteLengthMs) * time.Millisecond
	b.heldNotes = dur == 0
	for i, n := range pitches {
		k := voice.ObjectKey(o.ID, i)
		if at.After(now) {
			p.voices.Schedule(at, k, port, n, vel, dur, false)
		} else {
			p.voices.Play(now, k, port, n, vel, dur, false)
		}
	}
	for i := len(pitches); i < len(b.notes); i++ { // fewer notes than last time
		p.voices.Release(voice.ObjectKey(o.ID, i))
	}
	b.notes, b.lastPlay, b.playX, b.playY = pitches, at, o.X, o.Y
}

func (p *Performer) anyScheduled(id uint64, n int) bool {
	for i := range n {
		if p.voices.Scheduled(voice.ObjectKey(id, i)) {
			return true
		}
	}
	return false
}

// partStart is when a triggered note starts: the next grid step for a
// gridded part (while the clock runs), else now.
func partStart(now time.Time, clk *clock.Clock, part settings.Part) time.Time {
	if onPartGrid(clk, part) {
		_, at := clk.NextBoundary(now, 1/float64(part.GridDiv))
		return at
	}
	return now
}

func onPartGrid(clk *clock.Clock, part settings.Part) bool {
	return part.Timing == settings.TimingGrid && clk != nil && clk.Running()
}

// pitches is what a role plays for an object in harmony h. zone is the
// object's position zone among part.Notes.
func (p *Performer) pitches(s *settings.Settings, part settings.Part, role string, h harmony, o track.Object, zone int) []uint8 {
	center := s.Harmony.Root + 12*part.Octave
	if p.byHeight(s) { // each part climbs in its own steps
		switch role {
		case settings.RoleBass:
			return []uint8{theory.Clamp(int(chordRoot(h, center)) + []int{0, 7, 12, 19}[rise(o.X, 2)+2])}
		case settings.RoleLead:
			return []uint8{h.scale.Note(center, rise(o.X, len(h.scale.Intervals)))}
		case settings.RoleColor:
			i := rise(o.X, 3) + 3
			return []uint8{theory.Clamp(int(chordRoot(h, center)) + tensions(h, center)[i%3] + 12*(i/3))}
		}
	}
	switch role {
	case settings.RoleBass:
		root := int(chordRoot(h, center))
		if zone%2 == 1 {
			root += 7 // the fifth
		}
		return []uint8{theory.Clamp(root)}
	case settings.RolePad:
		if part.Smooth && h.chord != nil {
			return smoothChord(*h.chord, center)
		}
		return chordNotes(h, center, zone, p.lift(s, o), part.Sevenths)
	case settings.RoleLead:
		return []uint8{h.scale.Note(center, zone)}
	case settings.RoleDrum:
		return []uint8{theory.Clamp(part.DrumNotes[p.drumOf(s, o)])}
	case settings.RoleColor:
		return []uint8{theory.Clamp(int(chordRoot(h, center)) + tensions(h, center)[zone%3])}
	}
	return nil
}

// Drums, by size: large, medium and small.
const (
	kick = iota
	snare
	hat
)

// drumOf is which drum an object is. Things on a camera are measured against
// what it can detect; shapes in a picture, against the picture.
func (p *Performer) drumOf(s *settings.Settings, o track.Object) int {
	size, large, medium := sizeFraction(s, o), 2.0/3, 1.0/3
	if p.Still {
		size, large, medium = o.Area, 0.012, 0.008
	}
	switch {
	case size >= large:
		return kick
	case size >= medium:
		return snare
	}
	return hat
}

// nextDrum is a drum's next repeat. Each has its place in the period, so
// together they make a beat: the kick starts it, the snare halves it, and
// hats fill the quarters.
func (p *Performer) nextDrum(now time.Time, clk *clock.Clock, drum int, last time.Time, period float64) (time.Time, bool) {
	offset := 0.0
	switch drum {
	case snare:
		offset = period / 2
	case hat:
		period /= 4
	}
	ref := max(clk.Beat(last), clk.Beat(now)-1e-9)
	at := clk.TimeOfBeat((math.Floor((ref-offset)/period+1e-9)+1)*period + offset)
	return at, at.Sub(now) <= gridLookahead
}

// tensions are the 9th, 11th and 13th above a chord's root, each raised a
// semitone where that puts it back in the key.
func tensions(h harmony, center int) [3]int {
	out := [3]int{14, 17, 21}
	inKey := func(note int) bool {
		return slices.Contains(h.scale.Intervals, ((note-h.root)%12+12)%12)
	}
	for i, t := range out {
		if n := int(chordRoot(h, center)) + t; !inKey(n) && inKey(n+1) {
			out[i]++
		}
	}
	return out
}

// smoothChord puts every chord tone in the octave around center, so notes
// shared by two chords stay put and the rest move by a step or two. Chords of
// five or more notes leave the root to the bass, as a pianist would.
func smoothChord(c theory.Chord, center int) []uint8 {
	tones := c.Intervals
	if len(tones) >= 5 {
		tones = tones[1:]
	}
	notes := make([]uint8, len(tones))
	low := center - 5
	for i, t := range tones {
		notes[i] = theory.Clamp(low + ((c.Root+t-low)%12+12)%12)
	}
	slices.Sort(notes)
	return slices.Compact(notes)
}

// chordRoot is the current chord's root near center (Compose), or the key's.
func chordRoot(h harmony, center int) uint8 {
	if h.chord != nil {
		return h.chord.Tone(center, 0)
	}
	return h.scale.Note(center, 0)
}

// lift is how many chord notes up a pad or arp starts, by its object's height.
func (p *Performer) lift(s *settings.Settings, o track.Object) int {
	if !p.byHeight(s) {
		return 0
	}
	return rise(o.X, 3)
}

// chordNotes is the chord to voice, from its lift-th note up: in Compose, the current chord's tones;
// otherwise the scale's own triad (or seventh chord) on degree zone, so
// moving a pad or arp object sideways walks through the key's chords.
func chordNotes(h harmony, center, zone, lift int, sevenths bool) []uint8 {
	if h.chord != nil {
		notes := make([]uint8, len(h.chord.Intervals))
		for i := range notes {
			notes[i] = h.chord.Tone(center, i+lift)
		}
		return notes
	}
	if lift != 0 {
		zone = 2 * lift
	}
	degrees := []int{zone, zone + 2, zone + 4}
	if sevenths {
		degrees = append(degrees, zone+6)
	}
	notes := make([]uint8, len(degrees))
	for i, d := range degrees {
		notes[i] = h.scale.Note(center, d)
	}
	return notes
}

// arpNote is step i of an arpeggio over chord: up, down, or up-and-down,
// spanning the chord plus its root an octave up.
func arpNote(chord []uint8, pattern string, i int) uint8 {
	if len(chord) == 0 {
		return 60
	}
	seq := append(slices.Clone(chord), theory.Clamp(int(chord[0])+12))
	switch pattern {
	case "down":
		slices.Reverse(seq)
	case "updown":
		if len(seq) > 2 {
			down := slices.Clone(seq[1 : len(seq)-1])
			slices.Reverse(down)
			seq = append(seq, down...)
		}
	}
	return seq[((i%len(seq))+len(seq))%len(seq)]
}

// bandVelocity is size-based loudness (as in Classic) scaled by the part's
// level.
func bandVelocity(s *settings.Settings, part settings.Part, o track.Object) uint8 {
	v := minVelocity + sizeFraction(s, o)*(127-minVelocity)
	v += min(1, o.Speed/fullSpeed) * speedBoost
	return uint8(max(1, min(127, v*part.Level)))
}
