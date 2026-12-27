// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package track

import (
	"image"
	"math"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
)

var t0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func frame(i int, blobs ...scene.Blob) scene.Frame {
	return scene.Frame{Time: t0.Add(time.Duration(i) * 16 * time.Millisecond), Width: 1000, Height: 500, Blobs: blobs}
}

func box(color string, x, y int) scene.Blob {
	return scene.Blob{Color: color, Rect: image.Rect(x-50, y-50, x+50, y+50), Area: 10000}
}

func count(events []Event, k EventKind) int {
	n := 0
	for _, e := range events {
		if e.Kind == k {
			n++
		}
	}
	return n
}

func TestConfirmAndLoseWithHysteresis(t *testing.T) {
	tr := New()
	cfg := Config{ConfirmFrames: 3, LostFrames: 4}
	var ev []Event
	for i := range 2 {
		ev = append(ev, tr.Update(frame(i, box("red", 500, 250)), cfg)...)
	}
	if count(ev, Appeared) != 0 {
		t.Fatal("appeared before ConfirmFrames")
	}
	ev = tr.Update(frame(2, box("red", 500, 250)), cfg)
	if count(ev, Appeared) != 1 {
		t.Fatal("should appear on the third frame")
	}
	for i := 3; i < 6; i++ { // 3 misses < LostFrames
		if count(tr.Update(frame(i), cfg), Gone) != 0 {
			t.Fatal("gone too early")
		}
	}
	if count(tr.Update(frame(6), cfg), Gone) != 1 {
		t.Fatal("should be gone after LostFrames misses")
	}
}

func TestSameColorObjectsKeepIdentity(t *testing.T) {
	tr := New()
	cfg := Config{ConfirmFrames: 1}
	tr.Update(frame(0, box("red", 200, 250), box("red", 800, 250)), cfg)
	ids := map[uint64]float64{}
	for _, o := range tr.Objects() {
		ids[o.ID] = o.X
	}
	// Both move right a little, listed in the opposite order.
	tr.Update(frame(1, box("red", 820, 250), box("red", 220, 250)), cfg)
	for _, o := range tr.Objects() {
		if o.X < ids[o.ID] {
			t.Fatalf("object %d swapped identity (x %.2f → %.2f)", o.ID, ids[o.ID], o.X)
		}
	}
	if len(tr.Objects()) != 2 {
		t.Fatal("want two objects")
	}
}

func TestColorsDontMatchEachOther(t *testing.T) {
	tr := New()
	cfg := Config{ConfirmFrames: 1}
	tr.Update(frame(0, box("red", 500, 250)), cfg)
	ev := tr.Update(frame(1, box("blue", 505, 250)), cfg)
	if count(ev, Appeared) != 1 {
		t.Fatal("a blue blob where red was must be a new object")
	}
}

func TestNormalizedMotion(t *testing.T) {
	tr := New()
	cfg := Config{ConfirmFrames: 1, Smoothing: 1, PosSmoothing: 1}
	tr.Update(frame(0, box("red", 100, 250)), cfg)
	tr.Update(frame(1, box("red", 116, 250)), cfg) // 16px in 16ms = 1000 px/s = 1 frame-width/s
	o := tr.Objects()[0]
	if o.X != 0.116 || o.Speed < 0.99 || o.Speed > 1.01 {
		t.Fatalf("x=%v speed=%v; want 0.116 and ~1 frame-width/s", o.X, o.Speed)
	}
	if math.Abs(o.Area-10000.0/500000) > 1e-12 {
		t.Fatalf("area=%v; want fraction of frame", o.Area)
	}
}

// New objects need the full minimum size; existing ones keep matching
// smaller blobs, so an object hovering at the threshold isn't reborn.
func TestMinAreaHysteresis(t *testing.T) {
	tr := New()
	cfg := Config{ConfirmFrames: 1, LostFrames: 3, MinArea: 0.03}
	small := scene.Blob{Color: "red", Rect: image.Rect(450, 200, 550, 300), Area: 0.02 * 500000}
	big := small
	big.Area = 0.04 * 500000
	if ev := tr.Update(frame(0, small), cfg); len(ev) != 0 {
		t.Fatal("a blob under MinArea must not start an object")
	}
	if count(tr.Update(frame(1, big), cfg), Appeared) != 1 {
		t.Fatal("a blob at full size should start one")
	}
	for i := 2; i < 20; i++ { // shrinks below MinArea and stays there
		if ev := tr.Update(frame(i, small), cfg); len(ev) != 0 {
			t.Fatalf("frame %d: %v; the existing object should keep matching", i, ev)
		}
	}
}

// Pieces inside a bigger same-color blob are dropped; other colors and
// separate blobs are kept.
func TestAbsorbFragments(t *testing.T) {
	face := scene.Blob{Color: "red", Rect: image.Rect(100, 100, 400, 400), Area: 80000}
	cheek := scene.Blob{Color: "red", Rect: image.Rect(150, 200, 200, 240), Area: 1500}
	blueInside := scene.Blob{Color: "blue", Rect: image.Rect(150, 200, 200, 240), Area: 1500}
	apart := scene.Blob{Color: "red", Rect: image.Rect(600, 100, 650, 150), Area: 2000}
	got := AbsorbFragments([]scene.Blob{cheek, face, blueInside, apart})
	if len(got) != 3 || got[0] != face {
		t.Fatalf("kept %v; want face, the blue blob and the separate red one", got)
	}
	for _, b := range got {
		if b == cheek {
			t.Fatal("the cheek fragment inside the face should be absorbed")
		}
	}
}
