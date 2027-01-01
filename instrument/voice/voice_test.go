// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package voice

import (
	"slices"
	"testing"
	"time"
)

type sent struct {
	port string
	msg  []byte
}

type fakeOut struct{ log []sent }

func (f *fakeOut) Send(port string, msg []byte) error {
	f.log = append(f.log, sent{port, append([]byte(nil), msg...)})
	return nil
}

// count returns how many messages had the given status (0x90 note-on, ...).
func (f *fakeOut) count(status byte) int {
	n := 0
	for _, s := range f.log {
		if s.msg[0]&0xF0 == status {
			n++
		}
	}
	return n
}

var t0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func TestPlayTimedNoteEndsOnTick(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 100, 200*time.Millisecond, false)
	m.Tick(t0.Add(100 * time.Millisecond))
	if out.count(0x80) != 0 {
		t.Fatal("note ended early")
	}
	m.Tick(t0.Add(200 * time.Millisecond))
	if out.count(0x80) != 1 || m.Has(1) {
		t.Fatalf("note should end at its duration; log=%v", out.log)
	}
}

func TestReplayingKeyCutsPreviousNote(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 100, 0, false)
	m.Play(t0, 1, "red", 64, 100, 0, false)
	if out.count(0x90) != 2 || out.count(0x80) != 1 {
		t.Fatalf("want on, off, on; log=%v", out.log)
	}
	if v := m.Sounding(); len(v) != 1 || v[0].Note != 64 {
		t.Fatalf("sounding = %+v", v)
	}
}

// Two objects on the same port playing the same pitch: the older one leaving
// must not silence the newer one.
func TestSamePitchOwnership(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 100, 0, false)
	m.Play(t0, 2, "red", 60, 100, 0, false) // retriggers under key 2
	offsBefore := out.count(0x80)
	m.Release(1)
	if out.count(0x80) != offsBefore {
		t.Fatal("releasing key 1 sent note-off for a pitch key 2 owns")
	}
	m.Release(2)
	if out.count(0x80) != offsBefore+1 {
		t.Fatal("releasing the owner should send note-off")
	}
}

// And the newer one leaving must not silence the older one, still held.
func TestSamePitchHandsBack(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 100, 0, false)
	m.Play(t0, 2, "red", 60, 100, 0, false)
	offs := out.count(0x80)
	m.Release(2)
	if out.count(0x80) != offs {
		t.Fatal("key 1 still holds this pitch; it should keep sounding")
	}
	m.Release(1)
	if out.count(0x80) != offs+1 {
		t.Fatal("the last one out should end it")
	}
}

func TestMPEChannelsAndCleanup(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 100, 0, true)
	m.Play(t0, 2, "red", 62, 100, 0, true)
	v := map[Key]uint8{}
	for _, s := range m.Sounding() {
		v[s.Key] = s.Channel
	}
	if v[1] == 0 || v[2] == 0 || v[1] == v[2] {
		t.Fatalf("each MPE voice needs its own member channel: %v", v)
	}
	// Bend centered before the first note-on on a member channel.
	if out.log[0].msg[0] != 0xE0|v[1] || out.log[1].msg[0] != 0x90|v[1] {
		t.Fatalf("want bend-center then note-on; log=%v", out.log)
	}
	m.Express(1, 2, 48, 100)
	m.Release(1)
	if out.count(0xE0) < 3 { // center before note-on, the bend, re-center on release
		t.Fatalf("bend should be re-centered on release; log=%v", out.log)
	}
	// Channel is free again.
	m.Play(t0, 3, "red", 64, 100, 0, true)
	for _, s := range m.Sounding() {
		if s.Key == 3 && s.Channel != v[1] {
			t.Fatalf("freed channel %d not reused (got %d)", v[1], s.Channel)
		}
	}
}

func TestRetuneKeepsVoice(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 90, 0, false)
	m.Retune(t0, 1, 67)
	m.Retune(t0, 1, 67) // unchanged: no MIDI
	if out.count(0x90) != 2 || out.count(0x80) != 1 {
		t.Fatalf("retune should be off+on once; log=%v", out.log)
	}
	if s := m.Sounding(); s[0].Note != 67 || s[0].Vel != 90 {
		t.Fatalf("voice = %+v", s[0])
	}
}

func TestAllOff(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 100, 0, false)
	m.Play(t0, 2, "blue", 62, 100, time.Second, true)
	m.AllOff()
	if len(m.Sounding()) != 0 || out.count(0x80) != 2 {
		t.Fatalf("all voices should end; log=%v", out.log)
	}
}

func TestScheduledNoteStartsOnTime(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	at := t0.Add(125 * time.Millisecond)
	m.Schedule(at, 1, "red", 60, 100, 100*time.Millisecond, false)
	m.Tick(t0.Add(124 * time.Millisecond))
	if out.count(0x90) != 0 || !m.Scheduled(1) {
		t.Fatal("started early")
	}
	m.Retune(t0, 1, 62) // pitch can change while waiting
	m.Tick(t0.Add(126 * time.Millisecond))
	v := m.Sounding()
	if len(v) != 1 || v[0].Note != 62 || !v[0].Started.Equal(at) {
		t.Fatalf("want note 62 started at its scheduled time; got %+v", v)
	}
	// Its length counts from the scheduled start, not from the late Tick.
	m.Tick(at.Add(100 * time.Millisecond))
	if m.Has(1) {
		t.Fatal("timed note should end 100ms after its scheduled start")
	}
}

func TestReleaseCancelsScheduled(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	m.Schedule(t0.Add(time.Second), 1, "red", 60, 100, 0, false)
	m.Release(1)
	m.Tick(t0.Add(2 * time.Second))
	if out.count(0x90) != 0 {
		t.Fatal("released before it started; should never sound")
	}
}

// With more voices than member channels, sharing a channel must not mark it
// free when only one of its voices ends.
func TestMPEChannelSharingPast15Voices(t *testing.T) {
	out := &fakeOut{}
	m := NewManager(out)
	for k := Key(1); k <= 16; k++ {
		m.Play(t0, k, "red", uint8(40+k), 100, 0, true)
	}
	channels := func() map[uint8]int {
		n := map[uint8]int{}
		for _, v := range m.Sounding() {
			n[v.Channel]++
		}
		return n
	}
	// Key 16 shares channel 1 with key 1. Ending it leaves key 1's bend alone.
	m.Express(1, 2, 48, 0)
	bends := out.count(0xE0)
	m.Release(16)
	if out.count(0xE0) != bends {
		t.Fatal("ending a voice re-centered the bend of another voice on its channel")
	}
	m.Release(2) // now channel 2 is the only free one
	m.Play(t0, 17, "red", 80, 100, 0, true)
	for ch, n := range channels() {
		if n != 1 {
			t.Fatalf("15 voices should each have their own channel; channel %d has %d", ch, n)
		}
	}
}

// Without MPE a port's bend and mod wheel are shared, so what one note leaves
// there is put back before the next, and when everything is silenced. A note
// that's fading out isn't touched.
func TestSharedBendDoesNotCarryOver(t *testing.T) {
	center, down := []byte{0xE0, 0, 64}, []byte{0xB0, 1, 0}
	sentAfter := func(out *fakeOut, n int, want []byte) int {
		for i, s := range out.log[n:] {
			if slices.Equal(s.msg, want) {
				return i
			}
		}
		return -1
	}
	out := &fakeOut{}
	m := NewManager(out)
	m.Play(t0, 1, "red", 60, 100, 0, false)
	m.Express(1, 1, 2, 90)
	n := len(out.log)
	m.Release(1)
	if sentAfter(out, n, center) >= 0 {
		t.Error("the bend jumped while the note was fading out")
	}
	m.Play(t0, 2, "red", 64, 100, 0, false)
	on := sentAfter(out, n, []byte{0x90, 64, 100})
	if b, w := sentAfter(out, n, center), sentAfter(out, n, down); b < 0 || b > on || w < 0 || w > on {
		t.Errorf("the next note starts bent: %v", out.log[n:])
	}
	// Another note doesn't straighten one that's playing.
	m.Express(2, 1, 2, 90)
	n = len(out.log)
	m.Play(t0, 3, "red", 67, 100, 0, false)
	if sentAfter(out, n, center) >= 0 {
		t.Error("a second note straightened the first")
	}
	n = len(out.log)
	m.AllOff()
	if sentAfter(out, n, center) < 0 || sentAfter(out, n, down) < 0 {
		t.Errorf("silenced, but left bent: %v", out.log[n:])
	}
	// A bend that's a wire's by now is left to it.
	m.Play(t0, 4, "red", 60, 100, 0, false)
	m.Express(4, 1, 2, 0)
	m.Release(4)
	m.BendTaken("red")
	n = len(out.log)
	m.Play(t0, 5, "red", 60, 100, 0, false)
	if sentAfter(out, n, center) >= 0 {
		t.Error("a note undid a wire's bend")
	}
}
