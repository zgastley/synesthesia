// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package voice is the only code that sends notes. Performers ask for notes by
// key (usually an object ID); the manager owns their whole lifecycle: note-on,
// timed or explicit note-off, re-pitching, per-note expression, MPE channels,
// and making sure nothing is left hanging.
//
// It also resolves MIDI's one real ambiguity: two keys playing the same pitch
// on the same port and channel. MIDI can't tell those notes apart, so the
// newer key takes ownership and the older key's later release is silent
// instead of cutting the newer note off.
package voice

import (
	"slices"
	"sort"
	"sync"
	"time"

	"github.com/zgastley/synesthesia/instrument/theory"
)

// Out delivers raw MIDI bytes to a named port.
type Out interface {
	Send(port string, msg []byte) error
}

// ForOut is an Out that also wants to know which object each note is for.
type ForOut interface {
	SendFor(object uint64, port string, msg []byte) error
}

// Key identifies a voice: an object and one of its notes (an object can
// sound several at once, e.g. a Pad's chord). Build keys with ObjectKey.
type Key uint64

// ObjectKey is the key for an object's sub-th note (0-15).
func ObjectKey(id uint64, sub int) Key { return Key(id<<4 | uint64(sub&15)) }

// Object returns the object a key belongs to.
func (k Key) Object() uint64 { return uint64(k >> 4) }

const bendCenter = 8192

// Voice is one sounding note.
type Voice struct {
	Key     Key
	Port    string
	Channel uint8 // 0 = channel 1; 1-15 = MPE member channels
	Note    uint8
	Vel     uint8
	Until   time.Time // zero = held until Release
	Started time.Time
	bend    uint16
	slide   uint8
}

// Event is a played note, kept for the UI's activity feed.
type Event struct {
	Time time.Time `json:"time"`
	Port string    `json:"port"`
	Note string    `json:"note"`
	Vel  uint8     `json:"vel"`
}

type noteID struct {
	port    string
	channel uint8
	note    uint8
}

// pending is a note scheduled to start later (grid timing).
type pending struct {
	at        time.Time
	port      string
	note, vel uint8
	dur       time.Duration
	mpe       bool
}

// retune is a re-pitch scheduled for later (a chord change on a bar line).
type retune struct {
	at   time.Time
	note uint8
}

// Manager tracks every sounding voice. Safe for concurrent use.
type Manager struct {
	mu      sync.Mutex
	out     Out
	voices  map[Key]*Voice
	pending map[Key]pending          // at most one scheduled note per key
	retunes map[Key]retune           // at most one scheduled re-pitch per key
	owner   map[noteID]Key           // who may send note-off for a sounding pitch
	mpe     map[string]map[uint8]int // port → member channel → voices on it
	bent    map[string]bool          // ports whose shared channel 0 was left bent
	wheeled map[string]bool          // and those with its mod wheel up
	cues    []cue                    // messages to send later
	recent  []Event                  // newest last, capped
}

// NewManager sends through out.
func NewManager(out Out) *Manager {
	return &Manager{
		out:     out,
		voices:  make(map[Key]*Voice),
		pending: make(map[Key]pending),
		retunes: make(map[Key]retune),
		owner:   make(map[noteID]Key),
		mpe:     make(map[string]map[uint8]int),
		bent:    make(map[string]bool),
		wheeled: make(map[string]bool),
	}
}

// Play starts a note for key, first releasing any note key already has.
// dur > 0 ends the note after dur (on Tick); dur == 0 holds it until Release.
// With mpe, the voice gets its own member channel on the port so bend and
// slide apply to it alone.
func (m *Manager) Play(now time.Time, key Key, port string, note, vel uint8, dur time.Duration, mpe bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.pending, key)
	m.playLocked(now, key, port, note, vel, dur, mpe)
}

// Schedule is Play at a future time: the note starts on the first Tick at or
// after at. A key has at most one scheduled note; scheduling again replaces
// it. Release and AllOff cancel scheduled notes.
func (m *Manager) Schedule(at time.Time, key Key, port string, note, vel uint8, dur time.Duration, mpe bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.pending[key] = pending{at: at, port: port, note: note, vel: vel, dur: dur, mpe: mpe}
}

// cue is a message for later that isn't a note.
type cue struct {
	at   time.Time
	port string
	msg  []byte
}

// ScheduleSend sends a message at a time, just before any notes due then.
func (m *Manager) ScheduleSend(at time.Time, port string, msg []byte) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cues = append(m.cues, cue{at, port, msg})
}

// Scheduled reports whether key has a note waiting to start.
func (m *Manager) Scheduled(key Key) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.pending[key]
	return ok
}

func (m *Manager) playLocked(now time.Time, key Key, port string, note, vel uint8, dur time.Duration, mpe bool) {
	m.releaseLocked(key)

	v := &Voice{Key: key, Port: port, Note: note, Vel: max(vel, 1), Started: now, bend: bendCenter}
	if dur > 0 {
		v.Until = now.Add(dur)
	}
	if mpe {
		v.Channel = m.allocChannel(port)
		// Center the channel first in case a previous voice left it bent.
		m.send(port, []byte{0xE0 | v.Channel, bendCenter & 0x7F, bendCenter >> 7})
	} else if !m.sharedLocked(port) {
		// Now and not when the last note ended, which may still be fading out.
		m.straightenLocked(port)
	}
	m.noteOnLocked(v)
	m.voices[key] = v
	m.recent = append(m.recent, Event{Time: now, Port: port, Note: theory.NoteName(int(note)), Vel: v.Vel})
	if len(m.recent) > 50 {
		m.recent = m.recent[len(m.recent)-50:]
	}
}

// Retune moves a sounding voice to a new pitch (note-off old, note-on new on
// the same channel), keeping its velocity and expression. A scheduled note
// for key just changes pitch. No-op if the note is unchanged.
func (m *Manager) Retune(now time.Time, key Key, note uint8) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if p, ok := m.pending[key]; ok {
		p.note = note
		m.pending[key] = p
	}
	v, ok := m.voices[key]
	if !ok || v.Note == note {
		return
	}
	m.noteOffLocked(v)
	v.Note = note
	m.noteOnLocked(v)
	m.recent = append(m.recent, Event{Time: now, Port: v.Port, Note: theory.NoteName(int(note)), Vel: v.Vel})
}

// ScheduleRetune re-pitches key's note at at (on the first Tick at or after
// it), e.g. exactly on a bar line where the chord changes. Scheduling again
// replaces it; Release and AllOff cancel it.
func (m *Manager) ScheduleRetune(at time.Time, key Key, note uint8) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.retunes[key] = retune{at: at, note: note}
}

// Express sets per-voice pitch bend (in semitones) and slide (0-127).
// bendRange is the synth's bend range in semitones for this voice's channel.
// Only meaningful changes are sent.
func (m *Manager) Express(key Key, semis, bendRange float64, slide uint8) {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.voices[key]
	if !ok {
		return
	}
	if bendRange > 0 {
		b := int(bendCenter + semis/bendRange*8191)
		b = max(0, min(16383, b))
		if absDiff(b, int(v.bend)) >= 16 {
			v.bend = uint16(b)
			if v.Channel == 0 {
				m.bent[v.Port] = absDiff(b, bendCenter) > 0
			}
			m.send(v.Port, []byte{0xE0 | v.Channel, byte(b & 0x7F), byte(b >> 7)})
		}
	}
	if absDiff(int(slide), int(v.slide)) >= 2 {
		v.slide = slide
		if v.Channel != 0 {
			// MPE: Slide (CC74) and channel pressure are the per-note
			// dimensions Ableton maps; send both.
			m.send(v.Port, []byte{0xB0 | v.Channel, 74, slide})
			m.send(v.Port, []byte{0xD0 | v.Channel, slide})
		} else {
			m.send(v.Port, []byte{0xB0, 1, slide}) // mod wheel
			m.wheeled[v.Port] = slide != 0
		}
	}
}

// BendTaken says something else bends the whole port now, so it isn't put back.
func (m *Manager) BendTaken(port string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.bent, port)
}

// sharedLocked reports whether a note is playing on a port's shared channel 0.
func (m *Manager) sharedLocked(port string) bool {
	for _, v := range m.voices {
		if v.Port == port && v.Channel == 0 {
			return true
		}
	}
	return false
}

// straightenLocked puts back what notes did to a port's shared channel 0.
func (m *Manager) straightenLocked(port string) {
	if m.bent[port] {
		m.send(port, []byte{0xE0, bendCenter & 0x7F, bendCenter >> 7})
	}
	if m.wheeled[port] {
		m.send(port, []byte{0xB0, 1, 0})
	}
	delete(m.bent, port)
	delete(m.wheeled, port)
}

// Cancel drops key's scheduled note and re-pitch, if any, leaving a
// sounding note to ring out.
func (m *Manager) Cancel(key Key) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.pending, key)
	delete(m.retunes, key)
}

// Release ends key's note and cancels any scheduled one.
func (m *Manager) Release(key Key) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.pending, key)
	delete(m.retunes, key)
	m.releaseLocked(key)
}

// Tick starts scheduled notes that are due (each at its scheduled time, in
// order) and ends timed notes whose time is up. Call it often: every frame,
// and from a fast ticker when grid timing needs precise starts.
func (m *Manager) Tick(now time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cues = slices.DeleteFunc(m.cues, func(c cue) bool {
		if now.Before(c.at) {
			return false
		}
		m.send(c.port, c.msg)
		return true
	})
	var due []Key
	for k, p := range m.pending {
		if !now.Before(p.at) {
			due = append(due, k)
		}
	}
	sort.Slice(due, func(i, j int) bool {
		a, b := m.pending[due[i]], m.pending[due[j]]
		if !a.at.Equal(b.at) {
			return a.at.Before(b.at)
		}
		return due[i] < due[j]
	})
	for _, k := range due {
		p := m.pending[k]
		delete(m.pending, k)
		m.playLocked(p.at, k, p.port, p.note, p.vel, p.dur, p.mpe)
	}
	for k, r := range m.retunes {
		if now.Before(r.at) {
			continue
		}
		delete(m.retunes, k)
		if v, ok := m.voices[k]; ok && v.Note != r.note {
			m.noteOffLocked(v)
			v.Note = r.note
			m.noteOnLocked(v)
			m.recent = append(m.recent, Event{Time: r.at, Port: v.Port, Note: theory.NoteName(int(r.note)), Vel: v.Vel})
		}
	}
	for k, v := range m.voices {
		if !v.Until.IsZero() && !now.Before(v.Until) {
			m.releaseLocked(k)
		}
	}
}

// AllOff releases every voice and cancels scheduled notes.
func (m *Manager) AllOff() {
	m.mu.Lock()
	defer m.mu.Unlock()
	clear(m.pending)
	clear(m.retunes)
	m.cues = nil
	for k := range m.voices {
		m.releaseLocked(k)
	}
	for port := range m.bent {
		m.straightenLocked(port)
	}
	for port := range m.wheeled {
		m.straightenLocked(port)
	}
}

// Has reports whether key is sounding.
func (m *Manager) Has(key Key) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.voices[key]
	return ok
}

// Sounding returns copies of all sounding voices.
func (m *Manager) Sounding() []Voice {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]Voice, 0, len(m.voices))
	for _, v := range m.voices {
		out = append(out, *v)
	}
	return out
}

// Recent returns the last played notes, newest last.
func (m *Manager) Recent() []Event {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]Event(nil), m.recent...)
}

func (m *Manager) releaseLocked(key Key) {
	v, ok := m.voices[key]
	if !ok {
		return
	}
	delete(m.voices, key)
	m.noteOffLocked(v)
	if v.Channel != 0 {
		if m.mpe[v.Port][v.Channel]--; m.mpe[v.Port][v.Channel] > 0 {
			return // another voice shares the channel; leave its bend and slide alone
		}
		if v.bend != bendCenter {
			m.send(v.Port, []byte{0xE0 | v.Channel, bendCenter & 0x7F, bendCenter >> 7})
		}
		if v.slide != 0 {
			m.send(v.Port, []byte{0xB0 | v.Channel, 74, 0})
			m.send(v.Port, []byte{0xD0 | v.Channel, 0})
		}
	}
}

func (m *Manager) noteOnLocked(v *Voice) {
	id := noteID{v.Port, v.Channel, v.Note}
	if prev, taken := m.owner[id]; taken && prev != v.Key {
		// Same pitch already sounding from another key: retrigger it under
		// the new owner so the old key's release can't silence this note.
		m.send(v.Port, []byte{0x80 | v.Channel, v.Note, 0})
	}
	m.owner[id] = v.Key
	msg := []byte{0x90 | v.Channel, v.Note, v.Vel}
	if out, ok := m.out.(ForOut); ok {
		_ = out.SendFor(v.Key.Object(), v.Port, msg)
		return
	}
	m.send(v.Port, msg)
}

func (m *Manager) noteOffLocked(v *Voice) {
	id := noteID{v.Port, v.Channel, v.Note}
	if m.owner[id] != v.Key {
		return // another key took this pitch over; leave it sounding
	}
	delete(m.owner, id)
	for key, o := range m.voices {
		if key != v.Key && (noteID{o.Port, o.Channel, o.Note}) == id {
			m.owner[id] = key // it's still playing this pitch: leave it sounding
			return
		}
	}
	m.send(v.Port, []byte{0x80 | v.Channel, v.Note, 0})
}

// allocChannel returns the MPE member channel (1-15) on port with the fewest
// voices, lowest first: a free one while there is one, then shared evenly.
func (m *Manager) allocChannel(port string) uint8 {
	used := m.mpe[port]
	if used == nil {
		used = make(map[uint8]int)
		m.mpe[port] = used
	}
	best := uint8(1)
	for ch := uint8(2); ch <= 15; ch++ {
		if used[ch] < used[best] {
			best = ch
		}
	}
	used[best]++
	return best
}

func (m *Manager) send(port string, msg []byte) {
	if m.out != nil {
		_ = m.out.Send(port, msg) // missing ports are reported by the output, once
	}
}

func absDiff(a, b int) int {
	if a > b {
		return a - b
	}
	return b - a
}
