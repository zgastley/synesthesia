// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package engine runs the camera-independent part of the pipeline: a detected
// frame goes through the tracker, the performer and the voice manager. Live
// camera frames and recorded sessions both enter through Process, so a replay
// exercises exactly the code a performance does.
package engine

import (
	"image"
	"math"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/perform"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/voice"
	"github.com/zgastley/synesthesia/instrument/wires"
)

// Status is a snapshot for the UI.
type Status struct {
	FPS        float64        `json:"fps"`
	LatencyMs  float64        `json:"latency_ms"` // capture → MIDI sent, last frame
	Objects    []ObjectStatus `json:"objects"`
	Voices     int            `json:"voices"`
	RecentNote []voice.Event  `json:"recent_notes"`
	// StagesMs is smoothed time per frame in each stage of the camera loop
	// (camera wait, detect, engine, preview), to find what limits fps.
	StagesMs map[string]float64 `json:"stages_ms"`

	// Wires is each wire's current level.
	Wires []wires.Reading `json:"wires,omitempty"`

	// CameraNote says why there's no picture ("" = the camera is fine).
	CameraNote string `json:"camera_note,omitempty"`

	TooBig  []string              `json:"too_big,omitempty"` // colors in view but too large to be objects
	Tempo   TempoStatus           `json:"tempo"`
	Compose perform.ComposeStatus `json:"compose"`
}

// TempoStatus is the clock as the UI shows it.
type TempoStatus struct {
	BPM       float64 `json:"bpm"`
	Beat      float64 `json:"beat"`
	Running   bool    `json:"running"`
	Following bool    `json:"following"`
	Note      string  `json:"note,omitempty"` // e.g. which port Follow listens on, or why it can't
}

// ObjectStatus is one tracked object as the UI shows it.
type ObjectStatus struct {
	ID       uint64  `json:"id"`
	Color    string  `json:"color"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Area     float64 `json:"area"`
	Speed    float64 `json:"speed"`
	Sounding bool    `json:"sounding"`
}

// Engine owns the tracker and performer; only the frame loop calls Process.
type Engine struct {
	store  *settings.Store
	Voices *voice.Manager
	// Clock is the tempo clock. The MIDI clock sender and follower read and
	// drive it from their own goroutines (it's concurrency-safe); tests may
	// replace it before the first Process to pin beat 0.
	Clock *clock.Clock
	// Steady says pictures don't flicker (a photo), so objects play and stop
	// at once instead of after ResponseFrames and ReleaseFrames. Set it from
	// the goroutine that calls Process.
	Steady bool
	// Drawing says the still picture is made of shapes, each its own thing even
	// where one sits in the corner of another's box.
	Drawing bool
	// Live says a line is crossing the camera's picture: notes start and stop
	// at once as in a still one, but backgrounds are still too big to play.
	Live bool
	// Playhead is the line playing a photo, for wires; nil without one. Set
	// it like Steady.
	Playhead *wires.Playhead
	// Paused says the music is stopped and only being scratched, so the beat
	// waits. Set it like Steady.
	Paused bool
	// Follows says another engine sharing this Clock sets its tempo and plays
	// the beat. Set it like Steady.
	Follows bool
	// Song is what wires for the whole song ask of this engine, on top of its
	// own. Set it like Steady.
	Song      wires.Controls
	beat      perform.Beat
	dynamic   clock.Dynamic
	tempoAt   time.Time // when a wire last moved the tempo; zero when none has it
	tracker   *track.Tracker
	performer *perform.Performer
	out       voice.Out
	rig       *wires.Rig
	limits    [2]float64     // the smallest and largest object, as of the last frame
	tooBig    []string       // colors in view but too large to be objects
	sent      map[string]int // wired MIDI values last sent, by port and message
	resetReq  atomic.Bool    // set by Reset from any goroutine; handled by Process

	mu        sync.Mutex // guards the fields below (read by the web UI)
	objects   []track.Object
	fps       float64
	lastFrame time.Time
	latency   time.Duration
	stages    map[string]float64 // ms, EMA
	tempoNote string
	camNote   string
	wired     wires.Controls
}

// New builds an engine that plays through out.
func New(store *settings.Store, out voice.Out) *Engine {
	voices := voice.NewManager(out)
	return &Engine{
		store:     store,
		Voices:    voices,
		Clock:     clock.New(store.Get().Tempo.BPM, time.Now()),
		tracker:   track.New(),
		performer: perform.New(voices),
		out:       out,
		rig:       wires.NewRig(),
		sent:      map[string]int{},
	}
}

// Live is where wires have put things, for sliders to follow. What no wire is
// moving is left out.
type Live struct {
	Tempo    *float64           `json:"tempo,omitempty"` // BPM
	Echo     *float64           `json:"echo,omitempty"`
	Busy     *float64           `json:"busy,omitempty"`
	Swing    *float64           `json:"swing,omitempty"`
	Glitch   *float64           `json:"glitch,omitempty"`
	Level    *float64           `json:"level,omitempty"`    // share of the beat's own
	Loudness map[string]float64 `json:"loudness,omitempty"` // color → share of its own
}

// Moving is where wires had put things at the last frame.
func (e *Engine) Moving() Live {
	e.mu.Lock()
	defer e.mu.Unlock()
	w := e.wired
	l := Live{Tempo: w.Tempo, Echo: w.Echo, Busy: w.Beat.Busy, Swing: w.Beat.Swing, Glitch: w.Beat.Glitch, Level: w.Beat.Loudness, Loudness: map[string]float64{}}
	if w.Tempo != nil { // it may be a share, and the clock glides
		bpm := e.Clock.BPM()
		l.Tempo = &bpm
	}
	for color, v := range w.Colors {
		if v.Loudness != nil {
			l.Loudness[color] = *v.Loudness
		}
	}
	return l
}

// WireReadings is where each wire was at the last frame.
func (e *Engine) WireReadings() []wires.Reading {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.wired.Readings
}

// Process runs one detected frame through tracking and performance. now is
// the musical "current time"; live play passes time.Now(), replays pass the
// recorded frame time.
func (e *Engine) Process(f scene.Frame, now time.Time) {
	if e.resetReq.Swap(false) {
		e.tracker.Reset()
		e.performer.Reset()
		e.beat.Again()
		for key := range e.sent { // whoever listens may be new, and know none of it
			e.sent[key] = -1
		}
	}
	s := e.store.Get()
	cfg := track.Config{
		ConfirmFrames: s.Detection.ResponseFrames,
		LostFrames:    s.Detection.ReleaseFrames,
		MinArea:       s.Detection.MinArea,
		Apart:         e.Steady && e.Drawing,
	}
	if e.Steady {
		cfg.ConfirmFrames, cfg.LostFrames = 1, 2
	}
	// A new size limit applies to what's playing too, not just to what comes next.
	var dismissed []track.Event
	if limits := [2]float64{s.Detection.MinArea, s.Detection.Most()}; limits != e.limits {
		if was := e.limits; was != [2]float64{} {
			dismissed = e.tracker.Dismiss(func(o track.Object) bool {
				return limits[0] > was[0] && o.Area < limits[0] || (!e.Steady || e.Live) && limits[1] < was[1] && o.Area > s.MostFor(o.Color)
			})
		}
		e.limits = limits
	}
	var tooBig []string
	if !e.Steady || e.Live {
		f.Blobs, tooBig = fitting(f, e.tracker.Objects(), s.MostFor)
	}
	events := append(dismissed, e.tracker.Update(f, cfg)...)
	objects := e.tracker.Objects()
	aspect := 16.0 / 9
	if f.Width > 0 && f.Height > 0 {
		aspect = float64(f.Width) / float64(f.Height)
	}
	e.rig.Playhead, e.rig.Beat = e.Playhead, e.Clock.Beat(now)
	// Longer than a picture, so it's never late, and under a sixteenth, so the
	// beat's next step is the one meant.
	e.rig.Ahead = min(0.2, 0.08*e.Clock.BPM()/60)
	wired := e.rig.Step(now, s.Wires, s.ColorNames(), objects, aspect, f.Width).Under(e.Song)
	s = withWires(s, wired)
	e.performer.Wires, e.performer.Still = wired, e.Steady
	e.performer.Resting = e.Steady && !e.Paused && (e.Playhead == nil || e.Playhead.Speed == 0)
	if !e.Follows {
		e.updateTempo(now, s, objects, wired.Tempo)
	}
	e.performer.Step(now, s, e.Clock, objects, events)
	if !e.Follows {
		e.beat.Step(now, s, e.Clock, wired, e.Voices, e.Paused)
	}
	e.sendWires(s, wired)
	e.Voices.Tick(now)

	e.mu.Lock()
	defer e.mu.Unlock()
	e.objects = objects
	e.wired = wired
	e.tooBig = tooBig
	if !e.lastFrame.IsZero() {
		if dt := f.Time.Sub(e.lastFrame).Seconds(); dt > 0 {
			e.fps = 0.9*e.fps + 0.1/dt
		}
	}
	e.lastFrame = f.Time
	e.latency = time.Since(f.Time)
}

// Conduct is Process for an engine that plays no picture of its own: it sets
// the tempo, plays the beat, and runs wires on objects seen by others, whose
// boxes are in a picture 1000 wide. whole are the colors that stand for a
// whole layer. It returns what the wires ask for.
func (e *Engine) Conduct(now time.Time, objects []track.Object, whole []string) wires.Controls {
	e.rig.Whole = whole
	if e.resetReq.Swap(false) {
		e.beat.Again()
	}
	s := e.store.Get()
	e.rig.Playhead, e.rig.Beat = e.Playhead, e.Clock.Beat(now)
	e.rig.Ahead = min(0.2, 0.08*e.Clock.BPM()/60) // as in Process
	wired := e.rig.Step(now, s.Wires, s.ColorNames(), objects, 16.0/9, 1000)
	s = withWires(s, wired)
	e.updateTempo(now, s, objects, wired.Tempo)
	e.beat.Step(now, s, e.Clock, wired, e.Voices, e.Paused)
	e.Voices.Tick(now)
	e.mu.Lock()
	defer e.mu.Unlock()
	e.objects, e.wired, e.lastFrame = objects, wired, now
	return wired
}

// fitting drops blobs bigger than most allows their color, unless they're a playing object that
// has come closer: one of the same color, there already, that was near the
// limit. It also reports which colors it dropped.
func fitting(f scene.Frame, playing []track.Object, mostFor func(color string) float64) (kept []scene.Blob, tooBig []string) {
	area := float64(max(f.Width*f.Height, 1))
	grew := func(b scene.Blob, most float64) bool {
		if b.Area > settings.MaxTracked*area {
			return false
		}
		for _, o := range playing {
			x, y := int(o.X*float64(f.Width)), int(o.Y*float64(f.Height))
			if o.Color == b.Color && o.Area > most/4 && b.Area/area < o.Area*4 && (image.Point{X: x, Y: y}).In(b.Rect) {
				return true
			}
		}
		return false
	}
	for _, b := range f.Blobs {
		if most := mostFor(b.Color); b.Area <= most*area || grew(b, most) {
			kept = append(kept, b)
		} else if !slices.Contains(tooBig, b.Color) {
			tooBig = append(tooBig, b.Color)
		}
	}
	return kept, tooBig
}

// updateTempo applies the tempo settings to the clock: follow external
// clock, or lead at the set BPM, or let motion drive it (Dynamic).
func (e *Engine) updateTempo(now time.Time, s *settings.Settings, objects []track.Object, wired *float64) {
	t := s.Tempo
	if t.Mode == settings.TempoFollow {
		e.Clock.Follow(now)
		e.dynamic.Reset()
		return
	}
	e.Clock.Lead(now, t.BPM)
	if wired != nil {
		e.dynamic.Reset()
		to := *wired
		if to <= 1 {
			to = t.MinBPM + (t.MaxBPM-t.MinBPM)*to
		}
		e.glideTempo(now, to)
		return
	}
	if !t.Dynamic {
		e.dynamic.Reset()
		if !e.tempoAt.IsZero() && math.Abs(e.Clock.BPM()-t.BPM) > 0.5 {
			e.glideTempo(now, t.BPM) // a wire has just let go
			return
		}
		e.tempoAt = time.Time{}
		e.Clock.SetBPM(now, t.BPM)
		return
	}
	e.Clock.SetBPM(now, e.dynamic.Update(now, motion(objects), e.Clock.BPM(), t.MinBPM, t.MaxBPM, t.Sensitivity))
}

// glideTempo moves the clock toward a wire's tempo, most of the way in a fifth
// of a second.
func (e *Engine) glideTempo(now time.Time, to float64) {
	since := now.Sub(e.tempoAt)
	if e.tempoAt.IsZero() {
		since = 33 * time.Millisecond
	}
	e.tempoAt = now
	bpm := e.Clock.BPM()
	e.Clock.SetBPM(now, to+(bpm-to)*math.Exp(-since.Seconds()/0.2))
}

// motion is how fast the scene is moving: objects' average speed weighted by
// their size (frame-widths per second). Big things moving count; specks
// barely do, so dozens of jittering background specks don't read as motion
// and the measure doesn't grow with how many objects are tracked.
func motion(objects []track.Object) float64 {
	var area, moving float64
	for _, o := range objects {
		area += o.Area
		moving += o.Area * o.Speed
	}
	if area == 0 {
		return 0
	}
	return moving / area
}

// Reset silences everything now and forgets all objects on the next frame
// (e.g. panic button, camera switch). Safe from any goroutine.
func (e *Engine) Reset() {
	e.resetReq.Store(true)
	e.Voices.AllOff()
}

// RecordStage reports how long one stage of the frame loop took, for Status.
func (e *Engine) RecordStage(name string, d time.Duration) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.stages == nil {
		e.stages = map[string]float64{}
	}
	ms := float64(d.Microseconds()) / 1000
	if old, ok := e.stages[name]; ok {
		ms = 0.9*old + 0.1*ms
	}
	e.stages[name] = ms
}

// SetTempoNote sets a short message about tempo sync for the UI.
func (e *Engine) SetTempoNote(note string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.tempoNote = note
}

// SetCameraNote sets the camera problem shown in the UI ("" = none).
func (e *Engine) SetCameraNote(note string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.camNote = note
}

// Objects returns the last frame's tracked objects.
func (e *Engine) Objects() []track.Object {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]track.Object(nil), e.objects...)
}

// Status returns a snapshot for the UI.
func (e *Engine) Status() Status {
	sounding := map[uint64]bool{} // object IDs with a note sounding
	voices := e.Voices.Sounding()
	for _, v := range voices {
		sounding[v.Key.Object()] = true
	}
	now := time.Now()
	e.mu.Lock()
	wired := e.wired
	e.mu.Unlock()
	now = e.Clock.Shown(now)
	compose := perform.Compose(withWires(e.store.Get(), wired), e.Clock, now, wired)
	e.mu.Lock()
	defer e.mu.Unlock()
	st := Status{
		Compose:    compose,
		CameraNote: e.camNote,
		TooBig:     e.tooBig,
		Wires:      wired.Readings,
		FPS:        e.fps,
		LatencyMs:  float64(e.latency.Microseconds()) / 1000,
		Voices:     len(voices),
		RecentNote: e.Voices.Recent(),
		StagesMs:   make(map[string]float64, len(e.stages)),
		Tempo: TempoStatus{
			BPM: e.Clock.BPM(), Beat: e.Clock.Beat(now),
			Running: e.Clock.Running(), Following: e.Clock.Following(),
			Note: e.tempoNote,
		},
	}
	for k, v := range e.stages {
		st.StagesMs[k] = v
	}
	for _, o := range e.objects {
		st.Objects = append(st.Objects, ObjectStatus{
			ID: o.ID, Color: o.Color, X: o.X, Y: o.Y, Area: o.Area, Speed: o.Speed,
			Sounding: sounding[o.ID],
		})
	}
	return st
}
