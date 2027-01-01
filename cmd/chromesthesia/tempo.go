// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"fmt"
	"log"
	"sync"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/engine"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/voice"
)

// tempoLoops runs the timing work that can't wait for camera frames: a 1ms
// voice ticker (grid notes start on time even at 15fps), the MIDI clock
// sender in Lead mode, and the clock listener in Follow mode.
type tempoLoops struct {
	done chan struct{}
	wg   sync.WaitGroup
}

func startTempo(store *settings.Store, eng *engine.Engine, out voice.Out, in clockIn) *tempoLoops {
	tl := &tempoLoops{done: make(chan struct{})}
	tl.run(func() { // voice ticker
		for tl.sleep(time.Millisecond) {
			eng.Voices.Tick(time.Now())
		}
	})
	tl.run(func() { // MIDI clock out (Lead)
		tr := clock.Transport{Clock: eng.Clock, Send: func(msg []byte) {
			for _, port := range clockPorts(store.Get()) {
				_ = out.Send(port, msg)
			}
		}}
		wait := time.Duration(0)
		for tl.sleep(wait) {
			t := store.Get().Tempo
			wait = tr.Step(time.Now(), t.Mode == settings.TempoLead && t.SendClock)
		}
		tr.Step(time.Now(), false) // send Stop on the way out
	})
	tl.run(func() { // MIDI clock in (Follow)
		f := follower{in: in, note: eng.SetTempoNote, heard: func(msg []byte) { eng.Clock.HandleMIDI(time.Now(), msg) }}
		for tl.sleep(200 * time.Millisecond) {
			f.step(time.Now(), store.Get().Tempo)
		}
		f.close()
	})
	return tl
}

// clockIn is midiio's input ports, wherever they have to be looked up.
type clockIn struct {
	listen func(port string, fn func(msg []byte)) (stop func(), err error)
	there  func(port string) bool
}

// relistenEvery is how often Follow looks at its port again: whether it's there
// by now, or still.
const relistenEvery = 2 * time.Second

// follower listens to the port Follow is set to, and keeps trying while it
// isn't there: the DAW may be started later, or again.
type follower struct {
	in    clockIn
	note  func(string) // tells the player how it's going
	heard func(msg []byte)

	port  string // what it's set to, "" for nothing
	said  string
	stop  func()    // nil when it isn't listening
	tried time.Time // when it last looked
}

func (f *follower) step(now time.Time, t settings.Tempo) {
	want := ""
	if t.Mode == settings.TempoFollow {
		want = t.SyncPort
	}
	if want != f.port {
		f.close()
		f.port, f.tried = want, time.Time{}
	}
	switch {
	case want == "" && t.Mode == settings.TempoFollow:
		f.say("Follow: choose the MIDI port Ableton sends clock to")
	case want == "":
		f.say("")
	case now.Sub(f.tried) >= relistenEvery:
		f.tried = now
		if f.stop != nil && f.in.there(want) {
			return
		}
		f.close()
		stop, err := f.in.listen(want, f.heard)
		if err != nil {
			f.say(fmt.Sprintf("Follow: %v", err))
			return
		}
		f.stop = stop
		f.say(fmt.Sprintf("Following clock on %q", want))
	}
}

// say shows a note, and logs it, when it's a new one.
func (f *follower) say(note string) {
	if note == f.said {
		return
	}
	f.said = note
	f.note(note)
	if note != "" {
		log.Printf("tempo: %s", note)
	}
}

func (f *follower) close() {
	if f.stop != nil {
		f.stop()
		f.stop = nil
	}
}

// run starts f in a goroutine tracked by stop.
func (tl *tempoLoops) run(f func()) {
	tl.wg.Add(1)
	go func() {
		defer tl.wg.Done()
		f()
	}()
}

// sleep waits d and reports whether to keep going.
func (tl *tempoLoops) sleep(d time.Duration) bool {
	select {
	case <-tl.done:
		return false
	case <-time.After(d):
		return true
	}
}

// stop ends the loops (sending MIDI Stop if the clock was running).
func (tl *tempoLoops) stop() {
	close(tl.done)
	tl.wg.Wait()
}

// clockPorts is where MIDI clock goes: the chosen port, or every note and
// effects port (v1's behavior) so whichever has Sync enabled in Ableton works.
func clockPorts(s *settings.Settings) []string {
	if s.Tempo.ClockPort != "" {
		return []string{s.Tempo.ClockPort}
	}
	seen := map[string]bool{}
	var ports []string
	for _, c := range s.Colors {
		for _, p := range []string{c.Port, c.CCPort} {
			if p != "" && !seen[p] {
				seen[p] = true
				ports = append(ports, p)
			}
		}
	}
	return ports
}
