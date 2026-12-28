// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package wires

import (
	"image"
	"maps"
	"math"
	"slices"
	"time"

	"github.com/zgastley/synesthesia/instrument/track"
)

const (
	fullSpeed = 1.5  // frame-widths per second that count as speed 1
	fullArea  = 0.25 // share of the frame that counts as size 1
	fullApart = 0.8  // frame-widths apart that count as distance 1

	smoothing = 80 * time.Millisecond // takes the camera's jitter out of levels
	// glide is how gradually outputs that glide move to a new level: most of
	// the way in this long, and all of it in about three times that.
	glide = 180 * time.Millisecond
	// settle is how long a color must be gone before it has left. Flicker is
	// shorter, and shouldn't count as leaving and appearing.
	settle = 400 * time.Millisecond

	// letGo is how long the sound keeps a wire's level after its object is gone,
	// so a quiet note's tail doesn't swell. The reading runs down right away.
	letGo = time.Second

	// fade is how quickly a moment's hit dies away.
	fade = 400 * time.Millisecond

	// Colors touch when their boxes are this close (share of the frame's
	// width), and stop once clearly apart.
	touchGap, apartGap = 0.015, 0.05
	// keepBiggest is how much bigger another object must be to take over as
	// the one a wire reads.
	keepBiggest = 1.25
)

// Levels are one color's wired outputs; nil means nothing drives it.
type Levels struct {
	Pitch, Loudness, Brightness, Bend *float64
}

// BeatLevels are the backing beat's wired outputs; nil means nothing drives it.
type BeatLevels struct {
	Loudness, Busy, Swing, Glitch *float64
}

// Reading is a wire's current output, for the UI.
type Reading struct {
	Line  int     `json:"line"`
	Level float64 `json:"level"` // moments: 1 just after they happen
	At    float64 `json:"at"`    // its input, 0..1
}

// Controls is what the wires ask for right now.
type Controls struct {
	Colors    map[string]Levels
	Loudness  *float64 // for all, where a Rig has Whole
	Echo      *float64
	Tempo     *float64 // above 1 it's BPM
	Chords    bool     // moments change the chords, not the clock
	ChordStep int      // how many times they have
	Beat      BeatLevels
	Fills     int // drum fills asked for so far
	Readings  []Reading
}

// Under is these controls with another set's, for the whole song, on top.
// Loudness multiplies, so both have a say; for the rest the song's wins.
func (c Controls) Under(song Controls) Controls {
	if song.Echo != nil {
		c.Echo = song.Echo
	}
	if song.Chords {
		c.Chords, c.ChordStep = true, song.ChordStep
	}
	if len(song.Colors) == 0 {
		return c
	}
	colors := maps.Clone(c.Colors)
	if colors == nil {
		colors = map[string]Levels{}
	}
	for name, l := range song.Colors {
		colors[name] = colors[name].Under(l)
	}
	c.Colors = colors
	return c
}

// Under is Controls.Under for one color.
func (l Levels) Under(song Levels) Levels {
	if song.Pitch != nil {
		l.Pitch = song.Pitch
	}
	if song.Brightness != nil {
		l.Brightness = song.Brightness
	}
	if song.Bend != nil {
		l.Bend = song.Bend
	}
	if song.Loudness != nil {
		v := *song.Loudness
		if l.Loudness != nil {
			v *= *l.Loudness
		}
		l.Loudness = &v
	}
	return l
}

// Rig runs a set of wires. Not safe for concurrent use.
type Rig struct {
	Playhead *Playhead // crossing a photo; nil without one
	Whole    []string  // names that stand for several of the others: loudness for all goes to each of those once, and not to these too
	Beat     float64   // the clock now, for Wave and Every
	Ahead    float64   // how many beats early Every goes off, so what it sets off lands on the beat

	code   string
	colors []string
	wires  []wireState
	last   time.Time
	step   int // chord changes so far
	fills  int

	seen     map[string]time.Time // color → last time in view, while it counts as present
	biggest  map[string]uint64    // color (or Any) → object it reads
	touching map[[2]string]bool
	hits     map[Input]time.Time // when each moment last happened
	outs     map[outKey]float64  // outputs on their way somewhere
	beat     float64             // where Every had got to
	now      time.Time
	width    float64 // of the picture
}

// Playhead is the line crossing a photo.
type Playhead struct {
	X     float64 // 0..1 across it
	Speed float64 // photos per second, either way
}

// scratching is the playhead speed that counts as 1.
const scratching = 1.5

// outKey is one output of one color, or of everything ("").
type outKey struct{ out, color string }

// normal is what an output is with no wires, where that's always the same.
var normal = map[string]float64{Loudness: 1, Brightness: 0.5, Bend: 0, Echo: 0, BeatLoudness: 1}

type wireState struct {
	Wire
	level float64
	from  uint64  // which objects level was read from
	shown float64 // level as it reads: from nothing when its object comes, and back
	has   bool    // level is current: its colors are in view, or were a moment ago
	seen  time.Time
	fired time.Time
	over  bool // its level is past halfway
}

// NewRig returns an empty rig.
func NewRig() *Rig {
	return &Rig{seen: map[string]time.Time{}, biggest: map[string]uint64{}, touching: map[[2]string]bool{}, hits: map[Input]time.Time{}, outs: map[outKey]float64{}}
}

// Step runs the wires in code for one picture. aspect is its width/height.
func (r *Rig) Step(now time.Time, code string, colors []string, objects []track.Object, aspect float64, width int) Controls {
	if code != r.code || !slices.Equal(colors, r.colors) {
		r.load(code, colors)
	}
	c := Controls{Colors: map[string]Levels{}}
	dt := now.Sub(r.last)
	r.last = now
	beat := r.beat
	r.beat = r.Beat + r.Ahead
	main := r.pick(objects)
	sounding := maps.Clone(r.seen)
	appeared, left := r.presence(now, objects)
	if len(r.wires) == 0 && len(r.outs) == 0 {
		return c
	}
	keep := math.Exp(-float64(max(dt, 0)) / float64(smoothing))
	ease := math.Exp(-float64(max(dt, 0)) / float64(glide))

	happened := r.moments(now, appeared, left, objects, width, beat)
	r.now, r.width = now, float64(width)
	for i := range r.wires {
		w := &r.wires[i]
		c.Chords = c.Chords || w.Out == NextChord
		if Steps(w.Out) && Moment(w.In) && len(w.Plus) == 0 {
			if happened[w.Inputs()[0]] {
				w.fired = now
				r.count(w.Out)
			}
			level := 0.0
			if !w.fired.IsZero() && now.Sub(w.fired) < 500*time.Millisecond {
				level = 1
			}
			c.Readings = append(c.Readings, Reading{w.Line, level, level})
			continue
		}
		v, ok := r.mix(w.Wire, main, objects, aspect)
		if ok {
			from := uint64(0)
			for _, in := range w.Inputs() {
				from = from*31 + main[in.A].ID*7 + main[in.B].ID
			}
			if !w.has || from != w.from && !Glides(w.Out) {
				w.level, w.has = v, true
			}
			w.from = from
			w.level = v + (w.level-v)*keep
			w.shown = v + (w.shown-v)*ease
			if w.steady() {
				w.level, w.shown = v, v // already smooth, and smoothing would smear the jump back
			}
			if !Glides(w.Out) {
				w.shown = w.level
			}
			w.seen = now
		} else if w.has && (Steps(w.Out) || now.Sub(w.seen) >= letGo || !Glides(w.Out) && now.Sub(w.seen) >= settle) {
			// Back to normal: a sound left turned down by an object that's
			// gone would just seem broken.
			w.has, w.over = false, false
		}
		if !ok {
			w.shown *= keep
			if !Glides(w.Out) {
				w.shown = 0
			}
		}
		if ok || w.shown > 0.005 {
			c.Readings = append(c.Readings, Reading{w.Line, w.From + (w.To-w.From)*w.shown, w.shown})
		} else {
			w.shown = 0
		}
		if !w.has {
			continue
		}
		if Steps(w.Out) { // a level does it each time it passes halfway, going up
			if !w.over && w.level > 0.55 {
				w.over = true
				r.count(w.Out)
			} else if w.level < 0.45 {
				w.over = false
			}
		}
	}
	c.ChordStep, c.Fills = r.step, r.fills

	// Several wires into one output average, so each still has a say.
	mean := func(out, color string) *float64 {
		sum, start, n, steady := 0.0, 0.0, 0, true
		bpm := out == Tempo && slices.ContainsFunc(r.wires, func(w wireState) bool { return w.has && w.inBPM() })
		for _, w := range r.wires {
			if bpm && !w.inBPM() {
				continue // shares and BPM don't average
			}
			if w.has && w.Out == out && (w.Target == color || w.Target == All && !(out == Loudness && slices.Contains(r.Whole, color))) {
				sum += w.From + (w.To-w.From)*w.level
				start += w.From
				steady = steady && w.steady()
				n++
			}
		}
		key := outKey{out, color}
		rest, glides := normal[out]
		at, moving := r.outs[key]
		target := rest
		switch {
		case n > 0:
			target = sum / float64(n)
			if steady || !glides {
				at = target
			} else if !moving {
				// A sound that's playing moves from how it is. A new one
				// starts from the wires' low end.
				at = rest
				if _, playing := sounding[color]; color != "" && !playing {
					at = start / float64(n)
				}
			}
		case !moving || !glides:
			delete(r.outs, key)
			return nil
		}
		at = target + (at-target)*ease
		if n == 0 && math.Abs(at-rest) < 0.004 {
			delete(r.outs, key)
			return nil
		}
		r.outs[key] = at
		return &at
	}
	c.Echo, c.Tempo = mean(Echo, ""), mean(Tempo, "")
	c.Beat = BeatLevels{mean(BeatLoudness, ""), mean(BeatBusy, ""), mean(BeatSwing, ""), mean(BeatGlitch, "")}
	for _, color := range colors {
		c.Colors[color] = Levels{mean(Pitch, color), mean(Loudness, color), mean(Brightness, color), mean(Bend, color)}
	}
	if r.Whole != nil {
		c.Loudness = mean(Loudness, "")
	}
	return c
}

// count notes that something that happens each time has.
func (r *Rig) count(out string) {
	if out == BeatFill {
		r.fills++
	} else {
		r.step++
	}
}

// inBPM reports whether a tempo wire's range is in BPM.
func (w Wire) inBPM() bool { return w.Out == Tempo && max(w.From, w.To) > 1 }

// load switches to new text, keeping the levels of wires that didn't change
// so editing one doesn't disturb the others.
func (r *Rig) load(code string, colors []string) {
	old := r.wires
	list, _ := Parse(code, colors)
	r.code, r.colors, r.wires = code, slices.Clone(colors), nil
	for _, w := range list {
		st := wireState{Wire: w}
		for _, o := range old {
			if slices.Equal(o.Inputs(), w.Inputs()) {
				st.level, st.shown, st.from, st.has, st.seen, st.over = o.level, o.shown, o.from, o.has, o.seen, o.over
			}
		}
		r.wires = append(r.wires, st)
	}
	if !slices.ContainsFunc(list, func(w Wire) bool { return w.Out == NextChord }) {
		r.step = 0
	}
}

// pick finds the object each color is read from: its biggest, and overall
// the biggest of all.
func (r *Rig) pick(objects []track.Object) map[string]track.Object {
	best := map[string]track.Object{}
	score := func(name string, o track.Object) float64 {
		if r.biggest[name] == o.ID {
			return o.Area * keepBiggest
		}
		return o.Area
	}
	for _, o := range objects {
		for _, name := range []string{o.Color, Any} {
			if b, ok := best[name]; !ok || score(name, o) > score(name, b) {
				best[name] = o
			}
		}
	}
	for name, o := range best {
		r.biggest[name] = o.ID
	}
	return best
}

// moments finds which of the wires' moments have just happened. beat is where
// the clock was last time.
func (r *Rig) moments(now time.Time, appeared, left []string, objects []track.Object, width int, beat float64) map[Input]bool {
	happened := map[Input]bool{}
	for _, w := range r.wires {
		for _, in := range w.Inputs() {
			if _, done := happened[in]; done || !Moment(in.In) {
				continue
			}
			switch in.In {
			case Appears:
				happened[in] = has(appeared, in.A)
			case Leaves:
				happened[in] = has(left, in.A)
			case Touch:
				happened[in] = r.touch([2]string{in.A, in.B}, objects, width)
			case Every: // a jump, as when the music starts over, isn't beats going by
				gone := r.beat - beat
				happened[in] = gone > 0 && gone < 2 && math.Floor(r.beat/in.Beats) > math.Floor(beat/in.Beats)
			}
			if happened[in] {
				r.hits[in] = now
			}
		}
	}
	return happened
}

// presence reports which colors have just come into view and which have left.
func (r *Rig) presence(now time.Time, objects []track.Object) (appeared, left []string) {
	for _, o := range objects {
		if _, ok := r.seen[o.Color]; !ok {
			appeared = append(appeared, o.Color)
		}
		r.seen[o.Color] = now
	}
	for color, at := range r.seen {
		if now.Sub(at) >= settle {
			left = append(left, color)
			delete(r.seen, color)
		}
	}
	return appeared, left
}

func has(colors []string, want string) bool {
	return len(colors) > 0 && (want == Any || slices.Contains(colors, want))
}

// touch reports the moment two colors meet.
func (r *Rig) touch(pair [2]string, objects []track.Object, width int) bool {
	gap := math.Inf(1)
	for _, a := range objects {
		for _, b := range objects {
			if a.Color == pair[0] && b.Color == pair[1] {
				gap = min(gap, apart(a.Rect, b.Rect)/float64(max(width, 1)))
			}
		}
	}
	was := r.touching[pair]
	is := gap <= touchGap || was && gap < apartGap
	r.touching[pair] = is
	return is && !was
}

// apart is the gap between two boxes in pixels, 0 if they overlap.
func apart(a, b image.Rectangle) float64 {
	dx := max(0, a.Min.X-b.Max.X, b.Min.X-a.Max.X)
	dy := max(0, a.Min.Y-b.Max.Y, b.Min.Y-a.Max.Y)
	return math.Hypot(float64(dx), float64(dy))
}

// steady reports whether an input has no camera jitter to smooth out.
func (in Input) steady() bool {
	return in.In == Wave || Moment(in.In) || in.A == PlayheadName && in.In == Across
}

// steady reports whether all of a wire's inputs are, so it needs no smoothing.
func (w Wire) steady() bool {
	return !slices.ContainsFunc(w.Inputs(), func(in Input) bool { return !in.steady() })
}

// mix is the average of a wire's inputs, so together they still span 0..1.
// ok is false unless all of them can be read, except the playhead: without a
// photo it never will be, so the others go on alone.
func (r *Rig) mix(w Wire, main map[string]track.Object, objects []track.Object, aspect float64) (float64, bool) {
	sum, n := 0.0, 0
	for _, in := range w.Inputs() {
		if in.A == PlayheadName && r.Playhead == nil {
			continue
		}
		v, ok := r.read(in, main, objects, aspect)
		if !ok {
			return 0, false
		}
		sum += v
		n++
	}
	return sum / float64(max(n, 1)), n > 0
}

// read is a level input's value; ok is false if its color isn't in view.
func (r *Rig) read(w Input, main map[string]track.Object, objects []track.Object, aspect float64) (v float64, ok bool) {
	if w.In == Wave {
		return (1 - math.Cos(2*math.Pi*r.Beat/w.Beats)) / 2, true
	}
	if Moment(w.In) {
		at, ok := r.hits[w]
		if !ok {
			return 0, true
		}
		return math.Exp(-float64(r.now.Sub(at)) / float64(fade)), true
	}
	if w.A == PlayheadName {
		if r.Playhead == nil {
			return 0, false
		}
		if w.In == Speed {
			return min(1, math.Abs(r.Playhead.Speed)/scratching), true
		}
		return max(0, min(1, r.Playhead.X)), true
	}
	o, ok := main[w.A]
	if !ok {
		return 0, false
	}
	switch w.In {
	case Across:
		v = o.X
	case Height:
		v = 1 - o.Y
	case Size:
		v = math.Sqrt(o.Area / fullArea)
	case Speed:
		v = o.Speed / fullSpeed
		if w.A == Any { // the whole scene's motion; specks hardly count
			var area, moving float64
			for _, o := range objects {
				area += o.Area
				moving += o.Area * o.Speed
			}
			if area > 0 {
				v = moving / area / fullSpeed
			}
		}
	case Round:
		if o.Shape == nil {
			return 0, false
		}
		v = o.Shape.Round
	case Thick:
		if o.Shape == nil || r.Playhead == nil {
			return 0, false
		}
		v = o.Shape.At((r.Playhead.X*r.width - float64(o.Rect.Min.X)) / float64(max(o.Rect.Dx(), 1)))
	case Distance:
		b, ok := main[w.B]
		if !ok {
			return 0, false
		}
		v = math.Hypot(o.X-b.X, (o.Y-b.Y)/max(aspect, 0.1)) / fullApart
	}
	return max(0, min(1, v)), true
}
