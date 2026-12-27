// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package perform decides what music the tracked objects make. It is the only
// place with musical rules; it never touches MIDI bytes (that's voice) or
// pixels (that's vision/track). Everything it needs arrives as arguments, so
// it can be tested with synthetic object streams.
//
// Every mode works per object, with each object's own timing:
//
//   - Pulse: a note when an object appears, and again when it moves noticeably
//     or its note changes, never faster than the Gap. Optional Repeat re-plays
//     still objects on their own offset clocks.
//   - Hold: one sustained note per object that glides to a new pitch when the
//     object's note changes, and stops when it leaves.
//   - Track: Hold plus expression: horizontal drift bends pitch, speed drives
//     slide/mod, and MPE gives each object its own channel.
//
// Timing is Free (notes start the moment they're triggered) or Grid (they
// start on the next step of the tempo clock, at most one per object per step,
// and repeats land on each object's own step offset).
package perform

import (
	"math"
	"slices"
	"sort"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/voice"
	"github.com/zgastley/synesthesia/instrument/wires"
)

const (
	minVelocity = 40 // smallest object still plays audibly
	// fullSpeed is the object speed (frame-widths/sec) for maximum velocity
	// boost and full slide.
	fullSpeed  = 1.5
	speedBoost = 40 // max velocity added by speed at note-on
	// fullBendDrift is the horizontal drift (fraction of frame width) that
	// reaches the full bend range.
	fullBendDrift = 0.25
	// gridLookahead is how far ahead grid repeats are scheduled. It must
	// exceed the frame interval (66ms at 15fps) so a step is never missed
	// between frames; the voice manager starts them exactly on time.
	gridLookahead = 120 * time.Millisecond
)

type objState struct {
	note     uint8
	lastPlay time.Time // start of the last note (in Grid, possibly a scheduled future step)
	playX    float64   // position at last trigger (Pulse) or note-on (Track bend origin)
	playY    float64
	zone     int // which of the color's NotesPerColor notes (by position), with hysteresis
}

// Performer turns objects into voices. Not safe for concurrent use; the
// engine owns it.
type Performer struct {
	Wires wires.Controls // what the wires ask for this frame; set before Step
	Still bool           // the picture is a photo or drawing; set before Step
	// Resting says nothing in the picture will come, go or move by itself (a
	// photo with no line crossing it), so short notes have to repeat to be
	// heard more than once. Set before Step.
	Resting bool

	voices   *voice.Manager
	state    map[uint64]*objState // Classic arrangement, per object
	band     map[uint64]*bandObj  // Band arrangement, per object
	mode     string               // arrangement (+ Classic play mode) last frame
	prevStep time.Time            // previous frame's time, for Repeat boundary crossings

	// Parsed compose progression, cached by its inputs (see progression).
	progKey progKey
	prog    theory.Progression
	progErr error
}

// New returns a performer that plays through voices.
func New(voices *voice.Manager) *Performer {
	return &Performer{voices: voices, state: make(map[uint64]*objState), band: make(map[uint64]*bandObj)}
}

// Step handles one frame: departures first, then every live object. clk is
// the tempo clock used by Grid timing.
func (p *Performer) Step(now time.Time, s *settings.Settings, clk *clock.Clock, objects []track.Object, events []track.Event) {
	objects = p.wirePitch(s, objects)
	mode := s.Arrangement
	if mode == settings.ArrangeClassic {
		mode += "/" + s.Play.Mode
	}
	if mode != p.mode {
		// Arrangement or mode switch: release everything the old one was
		// holding.
		p.Reset()
		p.mode = mode
	}
	if s.Arrangement == settings.ArrangeBand {
		p.stepBand(now, s, clk, objects, events)
		p.prevStep = now
		return
	}
	colors := colorIndex(s)
	for _, ev := range events {
		if ev.Kind == track.Gone {
			p.stop(s, ev.Object.ID)
		}
	}
	active := p.activeSet(s, objects)
	hNow := p.harmonyAt(s, clk, now)
	change, changeSoon := p.nextChordChange(s, clk, now)
	changeSoon = changeSoon && change.Sub(now) <= gridLookahead
	for _, o := range objects {
		st := p.state[o.ID]
		if !active[o.ID] {
			if st != nil {
				p.stop(s, o.ID) // outranked by bigger objects of its color
			}
			continue
		}
		if st == nil {
			// Newly appeared, newly in the top N of its color, or unknown
			// to this mode (mode switch, Reset, color just enabled).
			p.appear(now, s, clk, colors, o)
			continue
		}
		st.zone = pitchZone(s, o.X, st.zone)
		note, ok := p.chooseNote(s, colors, o, hNow, st.zone)
		if !ok {
			continue
		}
		switch s.Play.Mode {
		case settings.ModePulse:
			p.pulse(now, s, clk, colors, o, st, note)
		case settings.ModeHold, settings.ModeTrack:
			if note != st.note { // moved/resized into a new pitch, or the key/chord changed
				p.voices.Retune(now, voice.ObjectKey(o.ID, 0), note)
				st.note, st.playX = note, o.X // it bends from here now
			}
			// A chord change is coming up before the next frame: move the
			// held note exactly on the bar line rather than a frame late.
			if changeSoon {
				if next, ok := p.chooseNote(s, colors, o, p.harmonyAt(s, clk, change), st.zone); ok && next != st.note {
					p.voices.ScheduleRetune(change, voice.ObjectKey(o.ID, 0), next)
				}
			}
			if s.Play.Mode == settings.ModeTrack {
				p.express(now, s, o, st)
			}
		}
	}
	p.prevStep = now
}

// wirePitch puts objects of colors with a wired pitch where the wire says:
// everywhere else, position across the frame is what picks an object's notes.
// By height is the same with every color wired to its own.
func (p *Performer) wirePitch(s *settings.Settings, objects []track.Object) []track.Object {
	out := objects
	for i, o := range objects {
		v := p.Wires.Colors[o.Color].Pitch
		if v == nil && p.byHeight(s) {
			up := 1 - o.Y
			v = &up
		}
		if v != nil {
			if &out[0] == &objects[0] {
				out = slices.Clone(objects)
			}
			out[i].X = *v
		}
	}
	return out
}

// byHeight reports whether height sets the notes. Then an object's X, after
// wirePitch, is how high its note is, 0..1.
func (p *Performer) byHeight(s *settings.Settings) bool { return p.Still && s.Play.HeightPitch }

// rise is how many steps that is from the middle, over two octaves of n steps.
func rise(x float64, n int) int { return int(max(0, min(0.999, x))*float64(2*n)) - n }

// noteMode is how a color's notes are chosen; a wired pitch is a position.
func (p *Performer) noteMode(s *settings.Settings, color string) string {
	if p.Wires.Colors[color].Pitch != nil {
		return settings.NoteSpatial
	}
	return s.Play.NoteMode
}

// Reset forgets all object state and silences everything.
func (p *Performer) Reset() {
	p.voices.AllOff()
	p.state = make(map[uint64]*objState)
	p.band = make(map[uint64]*bandObj)
}

func (p *Performer) appear(now time.Time, s *settings.Settings, clk *clock.Clock, colors map[string]int, o track.Object) {
	at := now
	if onGrid(s, clk) {
		_, at = clk.NextBoundary(now, gridStep(s))
	}
	zone := pitchZone(s, o.X, -1)
	note, ok := p.chooseNote(s, colors, o, p.harmonyAt(s, clk, at), zone)
	if !ok {
		return
	}
	st := &objState{zone: zone}
	p.state[o.ID] = st
	p.play(now, at, s, o, st, note)
}

// onGrid reports whether notes should wait for grid steps. With the clock
// stopped (following a stopped DAW) notes play freely rather than not at all.
func onGrid(s *settings.Settings, clk *clock.Clock) bool {
	return s.Play.Timing == settings.TimingGrid && clk != nil && clk.Running()
}

func gridStep(s *settings.Settings) float64 { return 1 / float64(s.Play.GridDiv) }

// stop ends an object's part: it left, or was outranked.
func (p *Performer) stop(s *settings.Settings, id uint64) {
	delete(p.state, id)
	if s.Play.Mode != settings.ModePulse {
		p.voices.Release(voice.ObjectKey(id, 0))
	}
	// Pulse notes ring out their own length.
}

// incumbentBonus is how much bigger a newcomer must be to take a playing
// object's place in the voice limit, so similar-sized objects don't flap.
const incumbentBonus = 1.25

// activeSet picks which objects may play: per color, the MaxVoicesPerColor
// largest (0 = all). Real props are usually the biggest blobs of their color;
// background specks fall below the cut.
func (p *Performer) activeSet(s *settings.Settings, objects []track.Object) map[uint64]bool {
	active := make(map[uint64]bool, len(objects))
	limit := s.Play.MaxVoicesPerColor
	if limit <= 0 {
		for _, o := range objects {
			active[o.ID] = true
		}
		return active
	}
	byColor := map[string][]track.Object{}
	for _, o := range objects {
		byColor[o.Color] = append(byColor[o.Color], o)
	}
	for _, objs := range byColor {
		score := func(o track.Object) float64 {
			if p.state[o.ID] != nil || p.band[o.ID] != nil {
				return o.Area * incumbentBonus
			}
			return o.Area
		}
		sort.Slice(objs, func(i, j int) bool {
			if a, b := score(objs[i]), score(objs[j]); a != b {
				return a > b
			}
			return objs[i].ID < objs[j].ID
		})
		for i := range min(limit, len(objs)) {
			active[objs[i].ID] = true
		}
	}
	return active
}

func (p *Performer) pulse(now time.Time, s *settings.Settings, clk *clock.Clock, colors map[string]int, o track.Object, st *objState, note uint8) {
	if onGrid(s, clk) {
		p.pulseGrid(now, s, clk, colors, o, st)
		return
	}
	since := now.Sub(st.lastPlay)
	gap := time.Duration(s.Play.GapMs) * time.Millisecond
	// Repeat fires on the frame where the object's own clock crosses a
	// boundary (since its last note and since the previous frame), so
	// objects that are all overdue, e.g. when Repeat is switched on over a
	// static image, still fire on their own offsets instead of together.
	ref := st.lastPlay
	if p.prevStep.After(ref) {
		ref = p.prevStep
	}
	var repeat bool
	every := time.Duration(s.Play.RepeatMs) * time.Millisecond
	if s.Play.RepeatSync {
		if period := s.Play.RepeatBeats; period > 0 && clk != nil && clk.Running() {
			slot := func(t time.Time) float64 { return math.Floor(clk.Beat(t)/period - phase(o.ID)) }
			repeat = slot(now) > slot(ref)
			every = time.Duration(period * 60 / clk.BPM() * float64(time.Second))
		}
	} else {
		repeat = s.Play.RepeatMs > 0 &&
			repeatSlot(o.ID, s.Play.RepeatMs, now) > repeatSlot(o.ID, s.Play.RepeatMs, ref)
	}
	// The gap is for movement. Repeats come as often as they were asked to,
	// just not on the heels of a note that movement played.
	moved := movedSince(s, o, st.playX, st.playY) || note != st.note
	if repeat && since >= min(gap, every/2) || moved && since >= gap {
		p.play(now, now, s, o, st, note)
	}
}

// pulseGrid is Pulse on the grid: movement or a pitch change schedules a note
// for the next step, and Repeat schedules notes on the object's own step
// offset within each repeat period. At most one note per object per step.
func (p *Performer) pulseGrid(now time.Time, s *settings.Settings, clk *clock.Clock, colors map[string]int, o track.Object, st *objState) {
	if p.voices.Scheduled(voice.ObjectKey(o.ID, 0)) {
		return // a note is already waiting for its step
	}
	// Notes are chosen for the step they'll sound on, so a note landing on a
	// bar line uses that bar's chord.
	noteAt := func(at time.Time) (uint8, bool) { return p.chooseNote(s, colors, o, p.harmonyAt(s, clk, at), st.zone) }
	moved := movedSince(s, o, st.playX, st.playY)
	if _, at := clk.NextBoundary(now, gridStep(s)); at.After(st.lastPlay) {
		if note, ok := noteAt(at); ok && (moved || note != st.note) {
			p.play(now, at, s, o, st, note)
			return
		}
	}
	if s.Play.RepeatBeats > 0 {
		if at, ok := nextRepeat(now, s, clk, o.ID, st.lastPlay); ok {
			if note, ok := noteAt(at); ok {
				p.play(now, at, s, o, st, note)
			}
		}
	}
}

// nextRepeat finds the object's next repeat after its last note: repeats fall
// every RepeatBeats, offset by a whole number of grid steps that depends on
// the object's ID, so objects interlock on the grid instead of hitting
// together. ok is false until that step is within the lookahead.
func nextRepeat(now time.Time, s *settings.Settings, clk *clock.Clock, id uint64, last time.Time) (time.Time, bool) {
	return nextRepeatEvery(now, clk, id, last, s.Play.RepeatBeats, gridStep(s))
}

// nextRepeatEvery is nextRepeat for any period and grid step (in beats).
func nextRepeatEvery(now time.Time, clk *clock.Clock, id uint64, last time.Time, period, step float64) (time.Time, bool) {
	offset := 0.0
	if steps := int(math.Round(period / step)); steps > 1 {
		offset = math.Floor(phase(id)*float64(steps)) * step
	}
	ref := max(clk.Beat(last), clk.Beat(now)-1e-9) // never schedule in the past
	k := math.Floor((ref-offset)/period+1e-9) + 1
	at := clk.TimeOfBeat(k*period + offset)
	return at, at.Sub(now) <= gridLookahead
}

// minMoveSpeed is how fast (frame-widths per second, smoothed) an object
// must be moving for a position change to count as movement. A fragment
// whose box changes shape jumps its center back and forth, but its smoothed
// speed stays near zero; real movement has a direction.
var minMoveSpeed = 0.08

// movedSince reports whether the object has moved MoveThreshold since its
// last trigger, and is actually moving.
func movedSince(s *settings.Settings, o track.Object, x, y float64) bool {
	return s.Play.MoveThreshold > 0 && o.Speed >= minMoveSpeed &&
		math.Hypot(o.X-x, o.Y-y) >= s.Play.MoveThreshold
}

// play starts a note for the object at at: now plays immediately, a later
// time schedules it (Grid timing).
func (p *Performer) play(now, at time.Time, s *settings.Settings, o track.Object, st *objState, note uint8) {
	port := portFor(s, o.Color)
	vel := p.velocity(s, o)
	var dur time.Duration
	mpe := false
	switch s.Play.Mode {
	case settings.ModePulse:
		dur = time.Duration(s.Play.NoteLengthMs) * time.Millisecond
	case settings.ModeTrack:
		mpe = s.Play.MPE
	}
	if at.After(now) {
		p.voices.Schedule(at, voice.ObjectKey(o.ID, 0), port, note, vel, dur, mpe)
	} else {
		p.voices.Play(now, voice.ObjectKey(o.ID, 0), port, note, vel, dur, mpe)
	}
	st.note, st.lastPlay, st.playX, st.playY = note, at, o.X, o.Y
}

// settleTime is how quickly (seconds) the bend goes once an object stops.
const settleTime = 0.35

// express maps drift since the note began to pitch bend and speed to slide.
func (p *Performer) express(now time.Time, s *settings.Settings, o track.Object, st *objState) {
	if dt := now.Sub(p.prevStep).Seconds(); o.Speed < minMoveSpeed && dt > 0 && dt < 1 {
		st.playX += (o.X - st.playX) * (1 - math.Exp(-dt/settleTime)) // at rest it comes back in tune
	}
	synthRange := 2.0 // typical non-MPE bend range
	if s.Play.MPE {
		synthRange = 48 // MPE member-channel convention
	}
	semis := 0.0
	if s.Play.BendSemis > 0 {
		defl := max(-1, min(1, (o.X-st.playX)/fullBendDrift))
		semis = defl * min(s.Play.BendSemis, synthRange)
	}
	press := min(1, o.Speed/fullSpeed)
	wired := p.Wires.Colors[o.Color]
	if wired.Bend != nil {
		semis = 0 // the whole port is bent instead (engine.sendWires)
	}
	if wired.Brightness != nil {
		press = *wired.Brightness
	}
	slide := uint8(press * 127)
	p.voices.Express(voice.ObjectKey(o.ID, 0), semis, synthRange, slide)
}

// colorIndex gives each enabled color its scale degree, in settings order.
func colorIndex(s *settings.Settings) map[string]int {
	idx := make(map[string]int, len(s.Colors))
	n := 0
	for _, c := range s.Colors {
		if c.Enabled {
			idx[c.Name] = n
			n++
		}
	}
	return idx
}

func portFor(s *settings.Settings, color string) string {
	for _, c := range s.Colors {
		if c.Name == color {
			return c.Port
		}
	}
	return color
}

// pitchZone picks which of a color's NotesPerColor notes an object plays,
// by horizontal position (left = lowest). prev is the object's current zone
// (-1 if none): it's kept until the object moves clearly past the zone edge,
// so an object sitting on a boundary doesn't flutter between two notes.
func pitchZone(s *settings.Settings, x float64, prev int) int {
	return zoneOf(s.Play.NotesPerColor, x, prev)
}

// zoneOf splits the frame's width into n zones and returns the one x is in,
// keeping prev until x is clearly past its edge (see pitchZone).
func zoneOf(n int, x float64, prev int) int {
	if n <= 1 {
		return 0
	}
	x = max(0, min(0.999, x))
	w := 1 / float64(n)
	if prev >= 0 && prev < n {
		margin := 0.15 * w
		if x >= float64(prev)*w-margin && x < float64(prev+1)*w+margin {
			return prev
		}
	}
	return int(x * float64(n))
}

// chooseNote picks an object's note in harmony h. Each color has an index
// (its order among enabled colors): a scale degree, or in compose mode a
// chord tone (root, 3rd, 5th, 7th, then the next octave). zone (from
// pitchZone) moves up that many steps from the color's note, so a color can
// play NotesPerColor different notes. ok is false for colors that aren't
// enabled (e.g. disabled while the object was in view).
func (p *Performer) chooseNote(s *settings.Settings, colors map[string]int, o track.Object, h harmony, zone int) (note uint8, ok bool) {
	degree, ok := colors[o.Color]
	if !ok {
		return 0, false
	}
	degree += zone
	if p.byHeight(s) {
		if c := h.chord; c != nil {
			return c.Tone(h.root, rise(o.X, len(c.Intervals))), true
		}
		return h.scale.Note(h.root, rise(o.X, len(h.scale.Intervals))), true
	}
	if c := h.chord; c != nil {
		n := len(c.Intervals)
		switch p.noteMode(s, o.Color) {
		case settings.NoteSpatial:
			// Left → right spans four octaves of chord tones, from an octave
			// below the chord root.
			i := int(max(0, min(0.999, o.X)) * float64(4*n))
			return c.Tone(h.root, i-n), true
		case settings.NoteArea:
			return theory.Clamp(int(c.Tone(h.root, degree)) + 12*areaOctave(s, o)), true
		default:
			return c.Tone(h.root, degree), true
		}
	}
	scale, root := h.scale, h.root
	switch p.noteMode(s, o.Color) {
	case settings.NoteSpatial:
		// Left → right spans four octaves of the scale starting an octave
		// below the root.
		steps := 4 * len(scale.Intervals)
		i := int(max(0, min(0.999, o.X)) * float64(steps))
		return scale.Note(root-12, i), true
	case settings.NoteArea:
		// Small objects an octave up, large an octave down.
		return theory.Clamp(int(scale.Note(root, degree)) + 12*areaOctave(s, o)), true
	default:
		return scale.Note(root, degree), true
	}
}

// areaOctave returns +1, 0 or -1 for the lower, middle and upper thirds of
// the detectable size range.
func areaOctave(s *settings.Settings, o track.Object) int {
	t := sizeFraction(s, o)
	switch {
	case t < 1.0/3:
		return 1
	case t < 2.0/3:
		return 0
	default:
		return -1
	}
}

// sizeFraction maps area into 0..1 across the detectable range.
//
// The scale is logarithmic: each doubling of area moves the same distance.
// The detectable range can span 1000× (a fingertip to most of the frame); on
// a linear scale nearly everything would sit at the bottom.
func sizeFraction(s *settings.Settings, o track.Object) float64 {
	lo, hi := s.Detection.MinArea, s.Detection.Most()
	if hi <= lo || lo <= 0 || o.Area <= 0 {
		return 1
	}
	return max(0, min(1, math.Log(o.Area/lo)/math.Log(hi/lo)))
}

// velocity: bigger is louder across the detectable size range (log scale),
// with a floor so small objects stay audible, plus a boost for fast-moving
// objects. When place picks the notes, height is loudness instead of size.
func (p *Performer) velocity(s *settings.Settings, o track.Object) uint8 {
	var v float64
	if s.Play.NoteMode == settings.NoteSpatial || p.byHeight(s) {
		v = 10 + (1-max(0, min(1, o.Y)))*117 // top of frame = loud
	} else {
		v = minVelocity + sizeFraction(s, o)*(127-minVelocity)
	}
	v += min(1, o.Speed/fullSpeed) * speedBoost
	return uint8(max(1, min(127, v)))
}

// repeatSlot numbers the Repeat periods on an object's own clock: a fixed
// timeline of period repeatMs, offset per object by ID so objects don't pulse
// together. An object repeats when the slot advances past its last note's.
// Being stateless, it works however long the object has been in view and
// whenever Repeat is turned on or changed.
func repeatSlot(id uint64, repeatMs int, t time.Time) int64 {
	period := float64(repeatMs) * float64(time.Millisecond)
	return int64(math.Floor(float64(t.UnixNano())/period - phase(id)))
}

// phase gives each object a well-spread offset in [0, 1) by ID
// (golden-ratio hashing), so objects' repeats interleave.
func phase(id uint64) float64 { return math.Mod(float64(id)*0.6180339887, 1) }
