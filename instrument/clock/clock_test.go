// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package clock

import (
	"math"
	"testing"
	"time"
)

var t0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func near(a, b float64) bool { return math.Abs(a-b) < 1e-6 }

func TestLeaderTimeline(t *testing.T) {
	c := New(120, t0)
	if b := c.Beat(t0.Add(time.Second)); !near(b, 2) {
		t.Fatalf("120 BPM: beat after 1s = %v, want 2", b)
	}
	if at := c.TimeOfBeat(3); !at.Equal(t0.Add(1500 * time.Millisecond)) {
		t.Fatalf("beat 3 at %v", at.Sub(t0))
	}
	// Tempo change keeps position continuous.
	c.SetBPM(t0.Add(time.Second), 60)
	if b := c.Beat(t0.Add(2 * time.Second)); !near(b, 3) {
		t.Fatalf("after slowing to 60 at beat 2, one second later = %v, want 3", b)
	}
}

func TestNextBoundary(t *testing.T) {
	c := New(120, t0) // a sixteenth (0.25 beat) = 125ms
	beat, at := c.NextBoundary(t0.Add(130*time.Millisecond), 0.25)
	if !near(beat, 0.5) || !at.Equal(t0.Add(250*time.Millisecond)) {
		t.Fatalf("next 1/16 after 130ms = beat %v at %v", beat, at.Sub(t0))
	}
	// Exactly on a boundary counts as that boundary.
	if beat, _ := c.NextBoundary(t0.Add(250*time.Millisecond), 0.25); !near(beat, 0.5) {
		t.Fatalf("on-boundary = %v", beat)
	}
}

func TestFollowLocksToPulses(t *testing.T) {
	c := New(120, t0)
	c.Follow(t0)
	if c.Running() {
		t.Fatal("following clock should wait for the source")
	}
	start := t0.Add(time.Second)
	c.ExtStart(start)
	pulse := time.Second / 2 / PPQ // a 120 BPM source
	at := start
	for range PPQ * 4 {
		c.ExtTick(at)
		at = at.Add(pulse)
	}
	if bpm := c.BPM(); math.Abs(bpm-120) > 0.5 {
		t.Fatalf("estimated %v BPM from 120 BPM pulses", bpm)
	}
	// Four beats of pulses = beat 4 (minus the first pulse, which is beat 0).
	last := at.Add(-pulse)
	if b := c.Beat(last); !near(b, float64(PPQ*4-1)/PPQ) {
		t.Fatalf("beat at last pulse = %v", b)
	}
	// Between pulses it extrapolates; with no more pulses it freezes.
	if b := c.Beat(last.Add(time.Minute)); b > float64(PPQ*4)/PPQ+1e-9 {
		t.Fatalf("stalled source: clock ran ahead to %v", b)
	}
	c.ExtStop(last.Add(time.Millisecond))
	if c.Running() {
		t.Fatal("Stop should stop the timeline")
	}
	// Pulses after Stop (DAWs often keep sending them) don't restart it.
	held := c.Beat(last)
	for i := 1; i <= PPQ; i++ {
		c.ExtTick(last.Add(time.Duration(i) * pulse))
	}
	if c.Running() || !near(c.Beat(last.Add(time.Second)), held) {
		t.Fatal("pulses after Stop moved the timeline")
	}
	c.ExtContinue(last.Add(time.Second))
	if !c.Running() {
		t.Fatal("Continue should resume")
	}
}

func TestFollowSongPosition(t *testing.T) {
	c := New(120, t0)
	c.Follow(t0)
	c.ExtSongPosition(16) // bar 2 in sixteenths
	c.ExtContinue(t0)
	c.ExtTick(t0)
	if b := c.Beat(t0); !near(b, 4) {
		t.Fatalf("SPP 16 = beat %v, want 4", b)
	}
}

func TestLeadAfterFollowContinues(t *testing.T) {
	c := New(120, t0)
	c.Follow(t0)
	c.ExtStart(t0)
	for i := 0; i < PPQ; i++ {
		c.ExtTick(t0.Add(time.Duration(i) * time.Second / 2 / PPQ))
	}
	now := t0.Add(time.Second / 2)
	b := c.Beat(now)
	c.Lead(now, 90)
	if !c.Running() || c.Following() || !near(c.Beat(now), b) || c.BPM() != 90 {
		t.Fatalf("lead should resume from beat %v at 90 BPM: beat %v bpm %v", b, c.Beat(now), c.BPM())
	}
}

func TestDynamicRampsSmoothly(t *testing.T) {
	var d Dynamic
	now := t0
	bpm := d.Update(now, 0, 100, 80, 160, 0.5)
	prev := bpm
	// Lots of motion: tempo rises toward max, gliding (80 BPM range over
	// ~4s = 20 BPM/s at most).
	for range 300 { // 10s at 30fps
		now = now.Add(time.Second / 30)
		bpm = d.Update(now, 1, 100, 80, 160, 0.5)
		if bpm-prev > 20/30.0+1e-9 {
			t.Fatalf("tempo jumped %v BPM in one frame", bpm-prev)
		}
		prev = bpm
	}
	if math.Abs(bpm-160) > 1 {
		t.Fatalf("busy scene should reach max BPM: %v", bpm)
	}
	// Stillness (just noise-level jitter): back to min within a few seconds.
	for range 180 { // 6s
		now = now.Add(time.Second / 30)
		bpm = d.Update(now, 0.015, 100, 80, 160, 0.5)
	}
	if math.Abs(bpm-80) > 1 {
		t.Fatalf("still scene should settle at min BPM within 6s: %v", bpm)
	}
}

func TestRestartRealignsLeader(t *testing.T) {
	c := New(120, t0)
	c.Restart(t0.Add(3700 * time.Millisecond))
	if b := c.Beat(t0.Add(4200 * time.Millisecond)); !near(b, 1) {
		t.Fatalf("beat 0.5s after restart = %v, want 1", b)
	}
}

func TestTransportSendsStartAndPulses(t *testing.T) {
	c := New(120, t0)
	var sent []byte
	tr := Transport{Clock: c, Send: func(m []byte) { sent = append(sent, m...) }}
	start := t0.Add(777 * time.Millisecond)
	for ms := 0; ms <= 1000; ms++ { // 1s polled every 1ms
		tr.Step(start.Add(time.Duration(ms)*time.Millisecond), true)
	}
	if sent[0] != msgStart {
		t.Fatalf("first message %#x; want Start", sent[0])
	}
	pulses := 0
	for _, b := range sent[1:] {
		if b == msgClock {
			pulses++
		}
	}
	// 120 BPM = 48 pulses per second, plus the pulse at beat 0.
	if pulses != 49 {
		t.Fatalf("%d pulses in 1s at 120 BPM; want 49", pulses)
	}
	tr.Step(start.Add(1001*time.Millisecond), false)
	if sent[len(sent)-1] != msgStop {
		t.Fatal("disabling should send Stop")
	}
}

func TestFollowFromMIDI(t *testing.T) {
	leader := New(100, t0)
	follower := New(120, t0)
	follower.Follow(t0)
	tr := Transport{Clock: leader, Send: func(m []byte) {}}
	at := t0
	tr.Send = func(m []byte) { follower.HandleMIDI(at, m) }
	for ms := 0; ms <= 2000; ms++ {
		at = t0.Add(time.Duration(ms) * time.Millisecond)
		tr.Step(at, true)
	}
	if bpm := follower.BPM(); math.Abs(bpm-100) > 1 {
		t.Fatalf("follower estimated %v BPM from a 100 BPM leader", bpm)
	}
	if lb, fb := leader.Beat(at), follower.Beat(at); math.Abs(lb-fb) > 0.05 {
		t.Fatalf("follower at beat %v, leader at %v", fb, lb)
	}
}

func TestRestHoldsItsPlace(t *testing.T) {
	c := New(120, t0)
	c.Rest(t0.Add(time.Second), -1) // at beat 2
	later := t0.Add(10 * time.Second)
	c.Rest(later, -1) // again changes nothing
	c.SetBPM(t0.Add(5*time.Second), 90)
	if b := c.Beat(c.Shown(later)); !near(b, 2) {
		t.Fatalf("resting at beat %v, want 2", b)
	}
	c.Wake(later)
	if b := c.Beat(c.Shown(later.Add(2 * time.Second))); !near(b, 5) {
		t.Fatalf("two seconds on at 90 BPM = %v, want 5", b)
	}
	c.Rest(later, 0)
	c.Wake(later)
	if b := c.Beat(later); !near(b, 0) {
		t.Fatalf("from the start = %v", b)
	}
}

// Following a DAW that's already playing goes on from where the music is, the
// first time and every time after.
func TestFollowJoinsWhereItIs(t *testing.T) {
	c := New(120, t0)
	now := t0
	for range 2 {
		now = now.Add(5 * time.Second) // ten beats
		was := c.Beat(now)
		c.Follow(now)
		for range PPQ {
			c.ExtTick(now)
			now = now.Add(time.Second / 2 / PPQ)
		}
		if b := c.Beat(now); math.Abs(b-was-1) > 0.1 {
			t.Errorf("a beat after joining at %.2f it's at %.2f", was, b)
		}
		c.Lead(now, 120)
	}
}
