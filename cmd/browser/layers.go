// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

//go:build js && wasm

package main

import (
	"encoding/json"
	"fmt"
	"image"
	"math"
	"slices"
	"strings"
	"syscall/js"
	"time"

	"github.com/zgastley/synesthesia/instrument/engine"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/wires"
)

// layers is everything playing at once, on one clock. With more than one, song
// leads them: it sets the tempo, plays the beat, and has wires of its own.
type layers struct {
	list    []*app
	song    *app // nil with one layer
	playing bool
	held    float64 // the beat they were stopped at; below 0 if they haven't been
}

func (ls *layers) get(id int) *app {
	if id == 0 {
		return ls.song
	}
	if i := slices.IndexFunc(ls.list, func(a *app) bool { return a.id == id }); i >= 0 {
		return ls.list[i]
	}
	return nil
}

// add makes a layer that starts as a copy of from, picture and all.
func (ls *layers) add(id int, from *app) {
	a := &app{id: id, fresh: from.fresh, store: settings.NewStore(from.store.Get().Clone(), "")}
	if !from.camera {
		a.buf, a.photoW, a.photoH = slices.Clone(from.buf), from.photoW, from.photoH
	}
	a.eng = engine.New(a.store, midiOut{id})
	a.eng.Clock, a.eng.Follows, a.eng.Drawing = from.eng.Clock, true, from.eng.Drawing
	a.tick()
	ls.list = append(ls.list, a)
	if ls.song != nil {
		return
	}
	s := from.store.Get().Clone()
	s.Wires = ""
	ls.song = &app{store: settings.NewStore(s, ""), fresh: from.fresh}
	ls.song.eng = engine.New(ls.song.store, midiOut{0})
	ls.song.eng.Clock = from.eng.Clock
	ls.song.tick()
	from.eng.Follows = true
	from.eng.Reset() // its beat stops
}

// rebuild puts these layers in place of all there are, and says what their
// settings came out as. Pictures come after, one by one: see loadPhoto. was is
// the layer in front until now.
func (ls *layers) rebuild(was *app, body string) (*app, reply) {
	var want struct {
		Front  int `json:"front"`
		Layers []struct {
			ID       int             `json:"id"`
			Beats    float64         `json:"beats"`
			Settings json.RawMessage `json:"settings"`
		} `json:"layers"`
	}
	if err := json.Unmarshal([]byte(body), &want); err != nil {
		return was, reply{Error: "bad layers: " + err.Error()}
	}
	list, front := []*app{}, (*app)(nil)
	came := map[int]*settings.Settings{}
	for _, l := range want.Layers {
		s := was.fresh.Clone()
		if err := json.Unmarshal(l.Settings, &s); err != nil {
			return was, reply{Error: "bad settings: " + err.Error()}
		}
		if l.ID <= 0 || came[l.ID] != nil {
			return was, reply{Error: "layers need numbers of their own"}
		}
		a := &app{id: l.ID, beats: l.Beats, fresh: was.fresh, store: settings.NewStore(was.fresh.Clone(), "")}
		a.store.Update(func(to *settings.Settings) { *to = forBrowser(s) })
		came[a.id] = a.store.Get()
		list = append(list, a)
		if a.id == want.Front {
			front = a
		}
	}
	if front == nil {
		return was, reply{Error: "none of the layers is in front"}
	}
	for _, a := range ls.everyone() {
		a.eng.Reset()
		close(a.done)
	}
	clock := was.eng.Clock
	ls.list, ls.song, ls.playing, ls.held = list, nil, false, -1
	for _, a := range list {
		a.eng = engine.New(a.store, midiOut{a.id})
		a.eng.Clock, a.eng.Follows = clock, len(list) > 1
		a.tick()
	}
	if len(list) > 1 {
		s := front.store.Get().Clone()
		s.Wires = ""
		ls.song = &app{store: settings.NewStore(s, ""), fresh: was.fresh}
		ls.song.eng = engine.New(ls.song.store, midiOut{0})
		ls.song.eng.Clock = clock
		ls.song.tick()
		ls.share(front)
	}
	return front, reply{Body: came}
}

func (ls *layers) drop(a *app) {
	a.eng.Reset()
	close(a.done)
	ls.list = slices.DeleteFunc(ls.list, func(x *app) bool { return x == a })
	if len(ls.list) > 1 {
		return
	}
	ls.song.eng.Reset()
	close(ls.song.done)
	ls.song, ls.playing, ls.held = nil, false, -1
	ls.list[0].eng.Follows, ls.list[0].eng.Song = false, wires.Controls{}
}

func (ls *layers) everyone() []*app {
	if ls.song == nil {
		return ls.list
	}
	return append([]*app{ls.song}, ls.list...)
}

// share gives every layer what the whole song has in common, from the one it
// was changed on.
func (ls *layers) share(from *app) {
	s := from.store.Get()
	for _, a := range ls.everyone() {
		if a != from {
			a.store.Update(func(to *settings.Settings) {
				c := s.Clone()
				to.Tempo, to.Harmony, to.Compose, to.Beat = c.Tempo, c.Harmony, c.Compose, c.Beat
			})
		}
	}
}

// play starts or stops the layers behind the front one, whose line is at beat
// of the beats it takes. They go on from where they stopped, or from the start
// if they were stopped with beat below 0.
func (ls *layers) play(front *app, on bool, beat, beats float64) {
	now := time.Now()
	clock := front.eng.Clock
	if !on {
		if ls.playing {
			ls.held = clock.Beat(now)
		}
		if beat < 0 {
			ls.held = 0
		}
		ls.playing = false
		for _, a := range ls.everyone() {
			if a != front {
				a.eng.Reset()
			}
		}
		return
	}
	at := clock.Beat(now)
	if !ls.playing && ls.held >= 0 {
		at = ls.held
	}
	if beats > 0 {
		at = math.Max(0, math.Round((at-beat)/beats)) * beats
		at += beat
	}
	clock.Align(now, at, 1e9)
	ls.playing = true
	for _, a := range ls.list {
		a.head = ls.at(a, now)
	}
}

// at is where a layer's line is, 0..1 across.
func (ls *layers) at(a *app, now time.Time) float64 {
	if a.beats <= 0 {
		return 0
	}
	x := math.Mod(a.eng.Clock.Beat(now), a.beats) / a.beats
	return x - math.Floor(x)
}

// step plays what a layer's line has crossed since the last step.
func (ls *layers) step(a *app) string {
	now := time.Now()
	a.eng.Paused = false
	if a.camera && now.Sub(a.framed) < time.Second {
		return "" // it plays as its pictures come: see frame
	}
	if a.camera || a.photoW == 0 { // no picture
		a.eng.Steady, a.eng.Live, a.eng.Playhead = true, false, nil
		a.eng.Process(scene.Frame{Width: 16, Height: 9, Time: now}, now)
		return ""
	}
	return a.scan(ls.crossed(a, now))
}

// crossed is what a layer's line has passed since the last time, and how fast
// it goes; from is below 0 without a line.
func (ls *layers) crossed(a *app, now time.Time) (from, to, speed float64) {
	if a.beats <= 0 {
		return -1, -1, 0
	}
	from, to = a.head, ls.at(a, now)
	a.head = to
	if math.Abs(to-from) > 0.5 { // round the edge: only the side it landed on
		from = to
	}
	return from, to, a.eng.Clock.BPM() / 60 / a.beats
}

// frame plays a camera picture for a layer that isn't in front.
func (ls *layers) frame(a *app, px js.Value, w, h int) string {
	now := time.Now()
	a.framed, a.eng.Paused = now, false
	from, to, speed := ls.crossed(a, now)
	return a.frame(px, w, h, from, to, speed)
}

// conduct runs the song: its wires see every layer's objects. Its colors are
// the layers' own, each with a port that says whose: "2/Red", or "2/" for all
// of layer 2.
func (ls *layers) conduct(front *app) string {
	now := time.Now()
	names, whole := map[string]string{}, []string{}
	for _, c := range ls.song.store.Get().Colors {
		names[c.Port] = c.Name
		if strings.HasSuffix(c.Port, "/") {
			whole = append(whole, c.Name)
		}
	}
	var objects []track.Object
	for _, l := range ls.list {
		var biggest *track.Object
		w := float64(l.photoW)
		if l.camera {
			w = float64(l.cameraW)
		}
		for _, o := range l.eng.Objects() {
			o.ID += uint64(l.id) << 32
			o.Rect = scaled(o.Rect, 1000/max(w, 1))
			if biggest == nil || o.Area > biggest.Area {
				biggest = &o
			}
			if name, ok := names[fmt.Sprintf("%d/%s", l.id, o.Color)]; ok {
				o.Color = name
				objects = append(objects, o)
			}
		}
		if name, ok := names[fmt.Sprintf("%d/", l.id)]; ok && biggest != nil {
			o := *biggest
			o.ID, o.Color = o.ID+1<<60, name
			objects = append(objects, o)
		}
	}
	e := ls.song.eng
	e.Paused, e.Playhead = false, front.eng.Playhead
	for _, l := range ls.list { // all their lines keep to the clock, so any will do
		if e.Playhead == nil {
			e.Playhead = l.eng.Playhead
		}
	}
	wired := e.Conduct(now, objects, whole)
	for _, l := range ls.list {
		to := wires.Controls{Echo: wired.Echo, Chords: wired.Chords, ChordStep: wired.ChordStep, Colors: map[string]wires.Levels{}}
		whole := wired.Colors[names[fmt.Sprintf("%d/", l.id)]]
		for _, c := range l.store.Get().Colors {
			own, ok := wired.Colors[names[fmt.Sprintf("%d/%s", l.id, c.Name)]]
			if !ok { // it isn't in Master's list, but it's still one of all
				own.Loudness = wired.Loudness
			}
			if v := whole.Under(own); v != (wires.Levels{}) {
				to.Colors[c.Name] = v
			}
		}
		l.eng.Song = to
	}
	return toJSON(map[string]any{"objects": []object{}, "bpm": e.Clock.BPM(), "beat": e.Clock.Beat(now), "wires": e.WireReadings(), "live": e.Moving()})
}

func scaled(r image.Rectangle, by float64) image.Rectangle {
	n := func(v int) int { return int(float64(v) * by) }
	return image.Rect(n(r.Min.X), n(r.Min.Y), n(r.Max.X), n(r.Max.Y))
}

// withoutSong turns a layer's wires that would change the whole song into
// mistakes, which say where they go.
func withoutSong(c wires.Check) wires.Check {
	own := []wires.Wire{}
	for _, w := range c.Wires {
		if wires.OfSong(w.Out) {
			c.Errors = append(c.Errors, wires.Error{Line: w.Line, Text: w.Out + " belongs to the whole song, so this wire goes in Master"})
		} else {
			own = append(own, w)
		}
	}
	c.Wires = own
	slices.SortFunc(c.Errors, func(a, b wires.Error) int { return a.Line - b.Line })
	return c
}
