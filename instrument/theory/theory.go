// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package theory is the music math: scales, note names, and mapping scale
// degrees to MIDI notes.
package theory

import "fmt"

// Scale is a named set of semitone offsets from the root within one octave.
type Scale struct {
	Name      string
	Intervals []int
}

// Scales lists every supported scale; the first is the default.
var Scales = []Scale{
	{"Major", []int{0, 2, 4, 5, 7, 9, 11}},
	{"Minor", []int{0, 2, 3, 5, 7, 8, 10}},
	{"Melodic Minor", []int{0, 2, 3, 5, 7, 9, 11}},
	{"Harmonic Minor", []int{0, 2, 3, 5, 7, 8, 11}},
	{"Pentatonic Major", []int{0, 2, 4, 7, 9}},
	{"Pentatonic Minor", []int{0, 3, 5, 7, 10}},
	{"Blues", []int{0, 3, 5, 6, 7, 10}},
	{"Phrygian Dominant", []int{0, 1, 4, 5, 7, 8, 10}},
	{"Lydian", []int{0, 2, 4, 6, 7, 9, 11}},
	{"Mixolydian", []int{0, 2, 4, 5, 7, 9, 10}},
	{"Locrian", []int{0, 1, 3, 5, 6, 8, 10}},
}

// ScaleByName returns the named scale, or the default if unknown.
func ScaleByName(name string) Scale {
	for _, s := range Scales {
		if s.Name == name {
			return s
		}
	}
	return Scales[0]
}

// Note returns the MIDI note for a scale degree above root. Degrees past the
// scale length continue into higher octaves; negative degrees go below root.
// The result is clamped to 0-127.
func (s Scale) Note(root, degree int) uint8 {
	n := len(s.Intervals)
	octave := degree / n
	idx := degree % n
	if idx < 0 {
		idx += n
		octave--
	}
	return Clamp(root + octave*12 + s.Intervals[idx])
}

// Clamp limits a note number to the valid MIDI range.
func Clamp(note int) uint8 {
	if note < 0 {
		return 0
	}
	if note > 127 {
		return 127
	}
	return uint8(note)
}

var noteNames = [12]string{"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"}

// NoteName formats a MIDI note as name+octave with middle C (60) = C4.
func NoteName(note int) string {
	return fmt.Sprintf("%s%d", noteNames[((note%12)+12)%12], note/12-1)
}
