// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package clock is the musical timeline: where we are in beats at any moment.
// Everything rhythmic (grid notes, repeats, MIDI clock out, later chords and
// compose mode) reads this one clock, so nothing can drift apart.
//
// The clock either leads (it runs from a BPM, and MIDI clock is sent from it)
// or follows (it locks to incoming MIDI clock, e.g. from Ableton). In follow
// mode it extrapolates between the 24-per-beat pulses so beat positions are
// smooth, and freezes if pulses stop arriving.
package clock

import (
	"math"
	"sync"
	"time"
)

// PPQ is MIDI clock's pulses per quarter note (beat).
const PPQ = 24

// Clock is safe for concurrent use.
type Clock struct {
	mu        sync.Mutex
	bpm       float64
	running   bool
	following bool
	// The timeline is a line through (anchorT, anchorBeat) with slope bpm.
	anchorT    time.Time
	anchorBeat float64

	// Follow state.
	ticks    int64     // pulses since Start or song position
	lastTick time.Time // arrival time of the last pulse
	tickSec  float64   // smoothed seconds per pulse
	held     bool      // stopped by an explicit Stop; pulses only update tempo

	// While the music rests, the beat it goes on from. The timeline keeps
	// running under it, for what's played by hand meanwhile.
	resting bool
	rest    float64
}

// New returns a running leader clock at beat 0 at now.
func New(bpm float64, now time.Time) *Clock {
	return &Clock{bpm: bpm, running: true, anchorT: now}
}

// Beat returns the beat position at t. While stopped it holds still.
func (c *Clock) Beat(t time.Time) float64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.beatLocked(t)
}

func (c *Clock) beatLocked(t time.Time) float64 {
	if !c.running {
		return c.anchorBeat
	}
	b := c.anchorBeat + t.Sub(c.anchorT).Seconds()*c.bpm/60
	if c.following {
		// Never run more than one pulse ahead of the last pulse received,
		// so a stalled source freezes the clock instead of running away.
		b = min(b, c.anchorBeat+1.0/PPQ)
	}
	return b
}

// BPM returns the current tempo.
func (c *Clock) BPM() float64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.bpm
}

// Running reports whether the timeline is moving.
func (c *Clock) Running() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.running
}

// stallAfter is how long a followed clock can go without a pulse before it
// counts as gone. Even at 20 BPM they come every 125 ms.
const stallAfter = 250 * time.Millisecond

// Stalled reports whether the clock is following a source that has gone quiet
// without saying Stop, as when a DAW crashes. Beat holds still then, but
// TimeOfBeat doesn't know.
func (c *Clock) Stalled(t time.Time) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.following && c.running && t.Sub(c.anchorT) > stallAfter
}

// Following reports whether the clock is locked to an external source.
func (c *Clock) Following() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.following
}

// TimeOfBeat returns when beat b happens (or happened) at the current tempo.
// Only meaningful while running.
func (c *Clock) TimeOfBeat(b float64) time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.bpm <= 0 {
		return c.anchorT
	}
	return c.anchorT.Add(time.Duration((b - c.anchorBeat) * 60 / c.bpm * float64(time.Second)))
}

// NextBoundary returns the first beat that is a multiple of step at or after
// t's beat (a tiny tolerance treats "just past" as "on"), and when it happens.
func (c *Clock) NextBoundary(t time.Time, step float64) (beat float64, at time.Time) {
	b := c.Beat(t)
	beat = math.Ceil(b/step-1e-6) * step
	return beat, c.TimeOfBeat(beat)
}

// SetBPM changes a leading clock's tempo at t without jumping the beat.
func (c *Clock) SetBPM(t time.Time, bpm float64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.following || bpm <= 0 || bpm == c.bpm {
		return
	}
	c.anchorBeat = c.beatLocked(t)
	c.anchorT = t
	c.bpm = bpm
}

// Align shifts a leading clock at t so it's beat beats into a bar of the given
// length, by no more than half a bar either way.
func (c *Clock) Align(t time.Time, beat, bar float64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.following || !c.running || bar <= 0 {
		return
	}
	now := c.beatLocked(t)
	off := beat - now
	off -= math.Round(off/bar) * bar
	if math.Abs(off) < 0.02 {
		return // nobody hears that, and a jump might be
	}
	c.anchorBeat, c.anchorT = now+off, t
}

// Rest says the music has stopped at t. It goes on from there with Wake, or
// from beat if that isn't below 0.
func (c *Clock) Rest(t time.Time, beat float64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if beat >= 0 {
		c.rest = beat
	} else if !c.resting {
		c.rest = c.beatLocked(t)
	}
	c.resting = true
}

// Wake puts a leading clock back at the beat it rested at.
func (c *Clock) Wake(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.resting && !c.following {
		c.anchorBeat, c.anchorT = c.rest, t
	}
	c.resting = false
}

// Shown is the time to show the music's place for: now, or when it rested.
func (c *Clock) Shown(now time.Time) time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.resting || c.following || c.bpm <= 0 {
		return now
	}
	// A hair later, so rounding never shows the bar before.
	return c.anchorT.Add(time.Duration((c.rest-c.anchorBeat)*60/c.bpm*float64(time.Second)) + 100)
}

// Lead switches to leading at t, continuing from the current beat and
// running.
func (c *Clock) Lead(t time.Time, bpm float64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.following && c.running {
		return
	}
	c.anchorBeat = c.beatLocked(t)
	c.anchorT = t
	c.following = false
	c.running = true
	if bpm > 0 {
		c.bpm = bpm
	}
}

// Follow switches to following an external clock. The timeline stops until
// a Start, Continue or pulse arrives.
func (c *Clock) Follow(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.following {
		return
	}
	c.anchorBeat = c.beatLocked(t)
	c.anchorT = t
	c.ticks = int64(math.Round(c.anchorBeat * PPQ)) // pulses without a Start go on from here
	c.following = true
	c.running = false
	c.held = false
	c.tickSec = 0
	c.lastTick = time.Time{}
}

// ExtStart handles MIDI Start: the song begins at beat 0.
func (c *Clock) ExtStart(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.ticks = 0
	c.anchorBeat, c.anchorT = 0, t
	c.lastTick = time.Time{}
	c.running = true
	c.held = false
}

// ExtContinue handles MIDI Continue: resume from the current position.
func (c *Clock) ExtContinue(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.anchorT = t
	c.lastTick = time.Time{}
	c.running = true
	c.held = false
}

// ExtStop handles MIDI Stop: the timeline holds.
func (c *Clock) ExtStop(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.anchorBeat = c.beatLocked(t)
	c.running = false
	c.held = true
}

// ExtSongPosition handles MIDI Song Position Pointer (in sixteenth notes).
func (c *Clock) ExtSongPosition(sixteenths int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.ticks = int64(sixteenths) * PPQ / 4
	c.anchorBeat = float64(c.ticks) / PPQ
}

// ExtTick handles one MIDI clock pulse arriving at t. The tempo is estimated
// from smoothed pulse spacing. Pulses arriving without a Start (joining a
// source that's already playing) start the timeline where it is; pulses after
// an explicit Stop (some DAWs keep sending them) only update the tempo.
func (c *Clock) ExtTick(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.following {
		return
	}
	if !c.lastTick.IsZero() {
		dt := t.Sub(c.lastTick).Seconds()
		// Ignore gaps (stalls, reconnects) when estimating tempo.
		if dt > 0 && dt < 0.25 {
			if c.tickSec == 0 {
				c.tickSec = dt
			} else {
				c.tickSec = 0.9*c.tickSec + 0.1*dt
			}
			c.bpm = 60 / (c.tickSec * PPQ)
		}
		if !c.held {
			c.ticks++
		}
	}
	c.lastTick = t
	if c.held {
		return
	}
	c.anchorBeat = float64(c.ticks) / PPQ
	c.anchorT = t
	c.running = true
}

// Restart puts a leading clock back at beat 0 at t (e.g. when sending MIDI
// Start, so the DAW's bar 1 and our beat 0 coincide).
func (c *Clock) Restart(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.following {
		return
	}
	c.anchorBeat, c.anchorT = 0, t
	c.running = true
}

// Dynamic turns an activity level (how much is moving) into a tempo that
// drifts between a min and max BPM. Activity is smoothed over about a second
// and the tempo glides, crossing the whole min-max range in about
// rampSeconds (at least minRamp BPM per second), so it breathes with the
// scene instead of jumping. Not safe for concurrent use.
type Dynamic struct {
	activity float64
	bpm      float64
	last     time.Time
}

const (
	rampSeconds = 4 // to glide across the full min-max range
	minRamp     = 8 // BPM per second, for narrow ranges
	// noiseFloor is the activity a still scene still shows (camera noise,
	// tracking jitter); below it counts as no motion.
	noiseFloor = 0.02
)

// Update advances to now with the current activity (how fast the scene is
// moving: see engine's motion measure, in frame-widths per second) and
// returns the tempo. start is the tempo it begins from. sensitivity 0..1:
// higher reaches maxBPM with less motion.
func (d *Dynamic) Update(now time.Time, activity, start, minBPM, maxBPM, sensitivity float64) float64 {
	if d.last.IsZero() {
		d.last, d.bpm = now, start
		return d.bpm
	}
	dt := max(0, now.Sub(d.last).Seconds())
	d.last = now
	d.activity += (1 - math.Exp(-dt)) * (activity - d.activity)
	full := 0.05 + 0.75*(1-sensitivity) // motion that reaches maxBPM
	target := minBPM + (maxBPM-minBPM)*min(1, max(0, d.activity-noiseFloor)/full)
	step := max(minRamp, (maxBPM-minBPM)/rampSeconds) * dt
	d.bpm += max(-step, min(step, target-d.bpm))
	return d.bpm
}

// Reset makes the next Update start fresh.
func (d *Dynamic) Reset() { *d = Dynamic{} }

// MIDI realtime and transport status bytes.
const (
	msgClock    = 0xF8
	msgStart    = 0xFA
	msgContinue = 0xFB
	msgStop     = 0xFC
	msgSongPos  = 0xF2
)

// HandleMIDI feeds one incoming MIDI message, received at t, to a following
// clock. Non-clock messages are ignored.
func (c *Clock) HandleMIDI(t time.Time, msg []byte) {
	if len(msg) == 0 {
		return
	}
	switch msg[0] {
	case msgClock:
		c.ExtTick(t)
	case msgStart:
		c.ExtStart(t)
	case msgContinue:
		c.ExtContinue(t)
	case msgStop:
		c.ExtStop(t)
	case msgSongPos:
		if len(msg) >= 3 {
			c.ExtSongPosition(int(msg[1]) | int(msg[2])<<7)
		}
	}
}

// Transport sends MIDI clock from a leading clock: Start when enabled (and
// the clock restarts at beat 0, so the DAW's bar 1 lines up with ours),
// then 24 pulses per beat, and Stop when disabled. Not safe for concurrent
// use; one goroutine calls Step in a loop.
type Transport struct {
	Clock    *Clock
	Send     func(msg []byte)
	started  bool
	lastTick int64
}

// Step sends whatever pulses are due at now and returns how long to wait
// before calling again.
func (tr *Transport) Step(now time.Time, enabled bool) time.Duration {
	if !enabled {
		if tr.started {
			tr.Send([]byte{msgStop})
			tr.started = false
		}
		return 50 * time.Millisecond
	}
	if !tr.started {
		tr.Clock.Restart(now)
		tr.Send([]byte{msgStart})
		tr.started, tr.lastTick = true, -1
	}
	tick := int64(math.Floor(tr.Clock.Beat(now)*PPQ + 1e-9))
	if tick-tr.lastTick > 4 {
		tr.lastTick = tick - 1 // fell behind (sleep hiccup): don't burst
	}
	for ; tr.lastTick < tick; tr.lastTick++ {
		tr.Send([]byte{msgClock})
	}
	next := tr.Clock.TimeOfBeat(float64(tick+1) / PPQ)
	return min(max(next.Sub(now), 0), 2*time.Millisecond)
}
