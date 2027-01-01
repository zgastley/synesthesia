// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package scene

import (
	"image"
	"testing"
)

func TestDeclutter(t *testing.T) {
	at := func(color string, x, side int) Blob {
		return Blob{Color: color, Rect: image.Rect(x, 0, x+side, side), Area: float64(side * side)}
	}
	f := Frame{Width: 1000, Height: 1000, Blobs: []Blob{at("Red", 0, 100), at("Blue", 200, 5)}}
	if got := Declutter(f, nil); len(got.Blobs) != 2 {
		t.Fatal("a simple picture stays as it is, small things included")
	}
	for i := range 200 {
		f.Blobs = append(f.Blobs, at("Gray", 300+i*3, 3))
	}
	for i := range 6 {
		f.Blobs = append(f.Blobs, at("Green", 100*i, 50+i))
	}
	got := Declutter(f, nil)
	n := map[string]int{}
	for _, b := range got.Blobs {
		n[b.Color]++
	}
	if n["Red"] != 1 || n["Gray"] != 0 || n["Green"] != perColor {
		t.Fatalf("want the big red one, no specks and the biggest greens; got %v", n)
	}
	// The smallest green, once kept, isn't dropped for one hardly bigger.
	smallest := at("Green", 0, 50)
	stays := false
	for _, b := range Declutter(f, []Blob{smallest}).Blobs {
		stays = stays || b == smallest
	}
	if !stays {
		t.Error("what was kept should stay kept")
	}
}

// One thing can be two colors at once, with the same box for both.
func TestDeclutterKeepsBothColorsOfOneThing(t *testing.T) {
	box := image.Rect(0, 0, 100, 100)
	f := Frame{Width: 1000, Height: 1000, Blobs: []Blob{{Color: "Red", Rect: box, Area: 1e4}, {Color: "Orange", Rect: box, Area: 1e4}}}
	for i := range 200 {
		f.Blobs = append(f.Blobs, Blob{Color: "Gray", Rect: image.Rect(i, 300, i+3, 303), Area: 9})
	}
	if got := Declutter(f, nil).Blobs; len(got) != 2 {
		t.Errorf("kept %v, want it as red and as orange", got)
	}
}
