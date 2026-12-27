// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package theory

import "testing"

func TestScaleNote(t *testing.T) {
	major := ScaleByName("Major")
	cases := []struct{ degree, want int }{
		{0, 60}, {2, 64}, {6, 71}, {7, 72}, {9, 76}, {-1, 59}, {-7, 48},
	}
	for _, c := range cases {
		if got := major.Note(60, c.degree); int(got) != c.want {
			t.Errorf("degree %d: got %d want %d", c.degree, got, c.want)
		}
	}
	if major.Note(120, 20) != 127 || major.Note(0, -10) != 0 {
		t.Error("notes must clamp to 0-127")
	}
}

func TestNoteName(t *testing.T) {
	for n, want := range map[int]string{60: "C4", 61: "C#4", 48: "C3", 0: "C-1", 127: "G9"} {
		if got := NoteName(n); got != want {
			t.Errorf("NoteName(%d) = %s, want %s", n, got, want)
		}
	}
}
