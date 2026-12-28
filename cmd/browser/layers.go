// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

//go:build js && wasm

package main

import (
	"math"
	"slices"
	"time"

	"github.com/zgastley/synesthesia/instrument/engine"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// layers is everything playing at once, on one clock. The first in the list
// leads: it sets the tempo and plays the beat.
type layers struct {
	list    []*app
	playing bool
	held    float64 // the beat they were stopped at; below 0 if they haven't been
}

func (ls *layers) get(id int) *app {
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
}

func (ls *layers) drop(a *app) {
	a.eng.Reset()
	close(a.done)
	ls.list = slices.DeleteFunc(ls.list, func(x *app) bool { return x == a })
	ls.list[0].eng.Follows = false
}

// share gives every layer what the whole song has in common, from the one it
// was changed on.
func (ls *layers) share(from *app) {
	s := from.store.Get()
	for _, a := range ls.list {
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
		for _, a := range ls.list {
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
	if a.camera || a.photoW == 0 { // no picture, but it may be the one that plays the beat
		a.eng.Steady, a.eng.Live, a.eng.Playhead = true, false, nil
		a.eng.Process(scene.Frame{Width: 16, Height: 9, Time: now}, now)
		return ""
	}
	if a.beats <= 0 {
		return a.scan(-1, -1, 0)
	}
	from, to := a.head, ls.at(a, now)
	a.head = to
	if math.Abs(to-from) > 0.5 { // round the edge: only the side it landed on
		from = to
	}
	return a.scan(from, to, a.eng.Clock.BPM()/60/a.beats)
}
