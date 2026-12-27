// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package theory

import (
	"fmt"
	"strconv"
	"strings"
)

// Chord is a root pitch class and the intervals of its tones above the root.
type Chord struct {
	Name      string // as written, e.g. "Am7" or "vi"
	Root      int    // pitch class 0-11 (C = 0)
	Intervals []int  // semitones above the root, ascending, starting with 0
}

// qualities maps chord-symbol suffixes to intervals. Longest suffixes are
// tried first, so "m7b5" isn't read as "m".
var qualities = map[string][]int{
	"":     {0, 4, 7},
	"M":    {0, 4, 7},
	"maj":  {0, 4, 7},
	"m":    {0, 3, 7},
	"min":  {0, 3, 7},
	"-":    {0, 3, 7},
	"7":    {0, 4, 7, 10},
	"maj7": {0, 4, 7, 11},
	"M7":   {0, 4, 7, 11},
	"m7":   {0, 3, 7, 10},
	"min7": {0, 3, 7, 10},
	"-7":   {0, 3, 7, 10},
	"mM7":  {0, 3, 7, 11},
	"6":    {0, 4, 7, 9},
	"m6":   {0, 3, 7, 9},
	"9":    {0, 4, 7, 10, 14},
	"maj9": {0, 4, 7, 11, 14},
	"m9":   {0, 3, 7, 10, 14},
	"add9": {0, 4, 7, 14},
	"dim":  {0, 3, 6},
	"o":    {0, 3, 6},
	"°":    {0, 3, 6},
	"dim7": {0, 3, 6, 9},
	"o7":   {0, 3, 6, 9},
	"°7":   {0, 3, 6, 9},
	"m7b5": {0, 3, 6, 10},
	"ø":    {0, 3, 6, 10},
	"ø7":   {0, 3, 6, 10},
	"aug":  {0, 4, 8},
	"+":    {0, 4, 8},
	"sus2": {0, 2, 7},
	"sus4": {0, 5, 7},
	"sus":  {0, 5, 7},
	"5":    {0, 7},
}

var letters = map[byte]int{'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}

// ParseChord reads a chord symbol ("C", "F#m7", "Bbmaj7", "Gsus4") or a
// Roman numeral relative to the key ("I", "vi", "V7", "ii7", "bVII", "viio").
// Numerals: uppercase is major, lowercase minor, "o"/"°" diminished, "ø"
// half-diminished, "+" augmented; a trailing 7 adds the seventh that fits
// (dominant on uppercase, minor on lowercase, "maj7" for a major seventh).
// Without an accidental, a numeral's root is that degree of the key's scale
// (so "III" in C minor is Eb); with b/# it's relative to the major scale.
func ParseChord(tok string, keyRoot int, scale Scale) (Chord, error) {
	if tok == "" {
		return Chord{}, fmt.Errorf("empty chord")
	}
	if c, ok := parseRoman(tok, keyRoot, scale); ok {
		return c, nil
	}
	root, ok := letters[tok[0]]
	if !ok {
		return Chord{}, fmt.Errorf("%q: chords start with a note letter (C, F#m, Bb7) or a numeral (I, vi, V7)", tok)
	}
	rest := tok[1:]
	for len(rest) > 0 && (rest[0] == '#' || rest[0] == 'b') {
		if rest[0] == '#' {
			root++
		} else {
			root--
		}
		rest = rest[1:]
	}
	iv, ok := qualities[rest]
	if !ok {
		return Chord{}, fmt.Errorf("%q: unknown chord type %q", tok, rest)
	}
	return Chord{Name: tok, Root: mod12(root), Intervals: iv}, nil
}

var numerals = []string{"VII", "III", "IV", "VI", "II", "V", "I"} // longest first

func parseRoman(tok string, keyRoot int, scale Scale) (Chord, bool) {
	s := tok
	acc := 0
	for len(s) > 0 && (s[0] == 'b' || s[0] == '#') {
		if s[0] == '#' {
			acc++
		} else {
			acc--
		}
		s = s[1:]
	}
	degree, n := -1, ""
	for i, num := range numerals {
		for _, cand := range []string{num, strings.ToLower(num)} {
			if strings.HasPrefix(s, cand) {
				degree, n = []int{6, 2, 3, 5, 1, 4, 0}[i], cand
				break
			}
		}
		if degree >= 0 {
			break
		}
	}
	if degree < 0 {
		return Chord{}, false
	}
	upper := n == strings.ToUpper(n)
	suffix := s[len(n):]

	var iv []int
	switch suffix {
	case "":
		iv = map[bool][]int{true: {0, 4, 7}, false: {0, 3, 7}}[upper]
	case "7":
		iv = map[bool][]int{true: {0, 4, 7, 10}, false: {0, 3, 7, 10}}[upper]
	case "maj7", "M7":
		iv = map[bool][]int{true: {0, 4, 7, 11}, false: {0, 3, 7, 11}}[upper]
	case "o", "°", "dim":
		iv = []int{0, 3, 6}
	case "o7", "°7", "dim7":
		iv = []int{0, 3, 6, 9}
	case "ø", "ø7", "m7b5":
		iv = []int{0, 3, 6, 10}
	case "+", "aug":
		iv = []int{0, 4, 8}
	case "sus2", "sus4", "sus", "6", "9", "add9":
		iv = qualities[suffix]
	default:
		return Chord{}, false
	}

	major := Scales[0].Intervals
	var root int
	if acc == 0 && len(scale.Intervals) == 7 {
		root = keyRoot + scale.Intervals[degree]
	} else {
		root = keyRoot + major[degree] + acc
	}
	return Chord{Name: tok, Root: mod12(root), Intervals: iv}, true
}

// Tone returns chord tone i placed around center: tone 0 is the chord root
// in the octave nearest center (from 6 semitones below to 5 above, so
// progressions move smoothly), and higher i continue up through the tones and
// octaves. Negative i go down. Clamped to 0-127.
func (c Chord) Tone(center, i int) uint8 {
	n := len(c.Intervals)
	base := center - mod12(center-c.Root)
	if center-base > 6 {
		base += 12
	}
	octave, idx := i/n, i%n
	if idx < 0 {
		idx += n
		octave--
	}
	return Clamp(base + 12*octave + c.Intervals[idx])
}

// Progression is a sequence of chords, each lasting some number of bars.
type Progression struct {
	Chords []Chord
	Bars   []int // bars per chord
}

// MaxChords bounds a progression, since they come from other people, in links
// and files, and are read again for every picture.
const MaxChords = 256

// ParseProgression reads whitespace- or comma-separated chords, each with an
// optional ":bars" length ("C:2 Am F G"); chords without one last
// defaultBars.
func ParseProgression(text string, keyRoot int, scale Scale, defaultBars int) (Progression, error) {
	var p Progression
	fields := strings.FieldsFunc(text, func(r rune) bool { return r == ' ' || r == ',' || r == '|' || r == '\t' || r == '\n' })
	if len(fields) > MaxChords {
		return Progression{}, fmt.Errorf("that's %d chords; %d is the most", len(fields), MaxChords)
	}
	for _, f := range fields {
		sym, bars := f, defaultBars
		if i := strings.LastIndexByte(f, ':'); i >= 0 {
			n, err := strconv.Atoi(f[i+1:])
			if err != nil || n < 1 || n > 64 {
				return Progression{}, fmt.Errorf("%q: length after ':' must be 1-64 bars", f)
			}
			sym, bars = f[:i], n
		}
		c, err := ParseChord(sym, keyRoot, scale)
		if err != nil {
			return Progression{}, err
		}
		p.Chords = append(p.Chords, c)
		p.Bars = append(p.Bars, max(1, bars))
	}
	if len(p.Chords) == 0 {
		return Progression{}, fmt.Errorf("progression is empty")
	}
	return p, nil
}

// At returns which chord is playing at bar position (bars since the start,
// may be fractional), looping, and the bar position where that chord ends.
func (p Progression) At(bar float64) (index int, endsAtBar float64) {
	total := 0
	for _, b := range p.Bars {
		total += b
	}
	loops := int(bar / float64(total))
	if bar < 0 {
		loops--
	}
	pos := bar - float64(loops*total)
	start := 0
	for i, b := range p.Bars {
		if pos < float64(start+b) {
			return i, float64(loops*total + start + b)
		}
		start += b
	}
	return len(p.Bars) - 1, float64((loops + 1) * total)
}

func mod12(n int) int { return ((n % 12) + 12) % 12 }

// rootNames spells pitch classes the way chord charts usually do.
var rootNames = [12]string{"C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"}

// symbolSuffix is the preferred chord-symbol suffix for each set of
// intervals (qualities has several spellings for some).
var symbolSuffix = map[string]string{
	"0 4 7": "", "0 3 7": "m", "0 4 7 10": "7", "0 4 7 11": "maj7", "0 3 7 10": "m7",
	"0 3 7 11": "mMaj7", "0 4 7 9": "6", "0 3 7 9": "m6", "0 4 7 10 14": "9",
	"0 4 7 11 14": "maj9", "0 3 7 10 14": "m9", "0 4 7 14": "add9", "0 3 6": "dim",
	"0 3 6 9": "dim7", "0 3 6 10": "m7b5", "0 4 8": "aug", "0 2 7": "sus2",
	"0 5 7": "sus4", "0 7": "5",
}

// Symbol names the chord as a plain chord symbol ("Am", "G7", "Bbmaj7"),
// whichever way it was written, so numerals can be shown as real chords.
func (c Chord) Symbol() string {
	key := strings.Trim(fmt.Sprint(c.Intervals), "[]")
	suffix, ok := symbolSuffix[key]
	if !ok {
		suffix = "(" + key + ")"
	}
	return rootNames[mod12(c.Root)] + suffix
}
