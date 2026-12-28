// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package scene

import (
	"image"
	"testing"
)

func TestWithoutBackground(t *testing.T) {
	plain := func(c string) bool { return c == "White" }
	for _, c := range []struct {
		name string
		blob Blob
		keep bool
	}{
		{"paper", Blob{Color: "White", Rect: image.Rect(1, 1, 999, 499), Area: 300000}, false},
		{"a wall above a table", Blob{Color: "White", Rect: image.Rect(0, 0, 1000, 300), Area: 200000}, false},
		{"a sheet lying in the picture", Blob{Color: "White", Rect: image.Rect(200, 50, 900, 450), Area: 250000}, true},
		{"something in the corner", Blob{Color: "White", Rect: image.Rect(0, 0, 400, 300), Area: 100000}, true},
		{"a thin frame", Blob{Color: "White", Rect: image.Rect(0, 0, 1000, 500), Area: 20000}, true},
		{"a red wall", Blob{Color: "Red", Rect: image.Rect(0, 0, 1000, 500), Area: 400000}, true},
	} {
		f := Frame{Width: 1000, Height: 500, Blobs: []Blob{c.blob}}
		if got := len(f.WithoutBackground(plain).Blobs) == 1; got != c.keep {
			t.Errorf("%s: kept %v, want %v", c.name, got, c.keep)
		}
		if len(f.Blobs) != 1 {
			t.Error("changed the frame it was given")
		}
	}
}
