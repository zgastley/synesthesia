// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package theory

import (
	"slices"
	"testing"
)

func TestParseChordSymbols(t *testing.T) {
	major := ScaleByName("Major")
	cases := map[string]struct {
		root int
		iv   []int
	}{
		"C":      {0, []int{0, 4, 7}},
		"Am":     {9, []int{0, 3, 7}},
		"F#m7":   {6, []int{0, 3, 7, 10}},
		"Bb7":    {10, []int{0, 4, 7, 10}},
		"Ebmaj7": {3, []int{0, 4, 7, 11}},
		"Gsus4":  {7, []int{0, 5, 7}},
		"Bdim":   {11, []int{0, 3, 6}},
		"Bm7b5":  {11, []int{0, 3, 6, 10}},
	}
	for sym, want := range cases {
		c, err := ParseChord(sym, 60, major)
		if err != nil || c.Root != want.root || !slices.Equal(c.Intervals, want.iv) {
			t.Errorf("%s: got %+v %v; want root %d %v", sym, c, err, want.root, want.iv)
		}
	}
	for _, bad := range []string{"H", "Cxyz", ""} {
		if _, err := ParseChord(bad, 60, major); err == nil {
			t.Errorf("%q should not parse", bad)
		}
	}
}

func TestParseRomanNumerals(t *testing.T) {
	major := ScaleByName("Major")
	minor := ScaleByName("Minor")
	cases := []struct {
		tok   string
		key   int
		scale Scale
		root  int
		iv    []int
	}{
		{"I", 60, major, 0, []int{0, 4, 7}},
		{"vi", 60, major, 9, []int{0, 3, 7}},
		{"V7", 60, major, 7, []int{0, 4, 7, 10}},
		{"ii7", 62, major, 4, []int{0, 3, 7, 10}}, // in D: E minor 7
		{"viio", 60, major, 11, []int{0, 3, 6}},
		{"bVII", 60, major, 10, []int{0, 4, 7}},
		{"III", 60, minor, 3, []int{0, 4, 7}}, // Eb in C minor
		{"Imaj7", 60, major, 0, []int{0, 4, 7, 11}},
	}
	for _, c := range cases {
		got, err := ParseChord(c.tok, c.key, c.scale)
		if err != nil || got.Root != c.root || !slices.Equal(got.Intervals, c.iv) {
			t.Errorf("%s in key %d: got %+v %v; want root %d %v", c.tok, c.key, got, err, c.root, c.iv)
		}
	}
}

func TestChordTonesAroundCenter(t *testing.T) {
	major := ScaleByName("Major")
	c, _ := ParseChord("C", 60, major)
	am, _ := ParseChord("Am", 60, major)
	f, _ := ParseChord("F", 60, major)
	want := map[string][]int{
		"C":  {60, 64, 67, 72, 76, 79},
		"Am": {57, 60, 64, 69, 72, 76}, // A sits below middle C, the nearer octave
		"F":  {65, 69, 72, 77, 81, 84}, // F4 is nearer to C4 than F3
	}
	for name, ch := range map[string]Chord{"C": c, "Am": am, "F": f} {
		var got []int
		for i := range 6 {
			got = append(got, int(ch.Tone(60, i)))
		}
		if !slices.Equal(got, want[name]) {
			t.Errorf("%s tones = %v, want %v", name, got, want[name])
		}
	}
	if c.Tone(60, -1) != 55 {
		t.Errorf("tone -1 of C = %d, want G3 (55)", c.Tone(60, -1))
	}
}

func TestProgression(t *testing.T) {
	p, err := ParseProgression("C:2 Am, F | G", 60, ScaleByName("Major"), 1)
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, c := range p.Chords {
		names = append(names, c.Name)
	}
	if !slices.Equal(names, []string{"C", "Am", "F", "G"}) || !slices.Equal(p.Bars, []int{2, 1, 1, 1}) {
		t.Fatalf("parsed %v %v", names, p.Bars)
	}
	// 5 bars per loop: C C Am F G | C C ...
	for _, c := range []struct {
		bar  float64
		idx  int
		ends float64
	}{
		{0, 0, 2}, {1.99, 0, 2}, {2, 1, 3}, {4.5, 3, 5}, {5, 0, 7}, {11.2, 0, 12}, {12.5, 1, 13},
	} {
		if i, e := p.At(c.bar); i != c.idx || e != c.ends {
			t.Errorf("bar %v: chord %d ends %v; want %d ends %v", c.bar, i, e, c.idx, c.ends)
		}
	}
	if _, err := ParseProgression("C:0 G", 60, ScaleByName("Major"), 1); err == nil {
		t.Error("zero-bar chord should be rejected")
	}
}

// The UI's preset progressions (instrument/web/static/index.html) must parse
// in any key and scale.
func TestPresetProgressionsParse(t *testing.T) {
	presets := []string{
		"I V vi IV", "I vi IV V", "ii7 V7 Imaj7:2", "I7:4 IV7:2 I7:2 V7 IV7 I7 V7",
		"vi V IV III", "I V vi iii IV I IV V", "Imaj7 IVmaj7", "i bVI bVII i",
	}
	for _, sc := range Scales {
		for _, p := range presets {
			if _, err := ParseProgression(p, 62, sc, 1); err != nil {
				t.Errorf("%s in D %s: %v", p, sc.Name, err)
			}
		}
	}
	blues, _ := ParseProgression("I7:4 IV7:2 I7:2 V7 IV7 I7 V7", 60, Scales[0], 1)
	total := 0
	for _, b := range blues.Bars {
		total += b
	}
	if total != 12 {
		t.Errorf("12-bar blues is %d bars", total)
	}
}

func TestSymbol(t *testing.T) {
	cases := []struct {
		tok, key, want string
	}{
		{"I", "C", "C"}, {"V", "C", "G"}, {"vi", "C", "Am"}, {"IV", "C", "F"},
		{"V7", "C", "G7"}, {"ii7", "C", "Dm7"}, {"Imaj7", "C", "Cmaj7"},
		{"bVII", "C", "Bb"}, {"viio", "C", "Bdim"}, {"I", "D", "D"}, {"vi", "D", "Bm"},
		{"F#m7", "C", "F#m7"}, {"Bbmaj7", "C", "Bbmaj7"},
	}
	keys := map[string]int{"C": 60, "D": 62}
	for _, c := range cases {
		ch, err := ParseChord(c.tok, keys[c.key], ScaleByName("Major"))
		if err != nil || ch.Symbol() != c.want {
			t.Errorf("%s in %s = %q (%v); want %q", c.tok, c.key, ch.Symbol(), err, c.want)
		}
	}
}
