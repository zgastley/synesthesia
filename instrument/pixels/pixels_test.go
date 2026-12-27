// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package pixels

import (
	"image"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// canvas is an RGBA test picture, gray to start with.
type canvas struct {
	px   []uint8
	w, h int
}

func newCanvas(w, h int) *canvas {
	c := &canvas{make([]uint8, 4*w*h), w, h}
	c.fill(image.Rect(0, 0, w, h), 128, 128, 128)
	return c
}

func (c *canvas) fill(r image.Rectangle, red, green, blue uint8) {
	for y := r.Min.Y; y < r.Max.Y; y++ {
		for x := r.Min.X; x < r.Max.X; x++ {
			copy(c.px[4*(y*c.w+x):], []uint8{red, green, blue, 255})
		}
	}
}

func redGreen() *settings.Settings {
	s := settings.Defaults()
	s.Detection.ProcessWidth = 0
	s.Detection.MinArea, s.Detection.MaxArea = 0.0001, 1
	s.Colors = []settings.Color{
		{Name: "Red", Enabled: true, Method: "hsv", HSVLower: [3]int{170, 120, 70}, HSVUpper: [3]int{10, 255, 255}},
		{Name: "Green", Enabled: true, Method: "hsv", HSVLower: [3]int{35, 120, 70}, HSVUpper: [3]int{85, 255, 255}},
		{Name: "Off", Method: "hsv", HSVUpper: [3]int{180, 255, 255}},
	}
	return &s
}

func detect(c *canvas, s *settings.Settings) []scene.Blob {
	var d Detector
	return d.Detect(c.px, c.w, c.h, time.Time{}, s).Blobs
}

// near allows for the blur softening edges by a pixel.
func near(a, b image.Rectangle) bool {
	return b.Inset(-2).Eq(b.Inset(-2).Union(a)) && a.Inset(-2).Eq(a.Inset(-2).Union(b))
}

func TestFindsColorsWhereTheyAre(t *testing.T) {
	c := newCanvas(640, 360)
	warm, crimson, green := image.Rect(20, 20, 100, 80), image.Rect(200, 200, 260, 300), image.Rect(600, 0, 640, 50)
	c.fill(warm, 230, 30, 10)
	c.fill(crimson, 220, 20, 60) // the other end of the hue circle
	c.fill(green, 0, 200, 0)     // in the corner
	got := detect(c, redGreen())
	if len(got) != 3 {
		t.Fatalf("want 3 blobs, got %v", got)
	}
	for i, want := range []struct {
		color string
		rect  image.Rectangle
	}{{"Red", crimson}, {"Red", warm}, {"Green", green}} {
		if got[i].Color != want.color || !near(got[i].Rect, want.rect) {
			t.Errorf("blob %d = %v, want %s at %v", i, got[i], want.color, want.rect)
		}
	}
}

func TestDownscaledDetectionReportsFullSizeCoordinates(t *testing.T) {
	c := newCanvas(1000, 700)
	r := image.Rect(300, 200, 500, 400)
	c.fill(r, 230, 0, 0)
	s := redGreen()
	s.Detection.ProcessWidth = 320
	got := detect(c, s)
	if len(got) != 1 || got[0].Rect.Intersect(r.Inset(8)) != r.Inset(8) || !got[0].Rect.In(r.Inset(-8)) {
		t.Fatalf("got %v, want one blob near %v", got, r)
	}
	if a := got[0].Area; a < 0.9*200*200 || a > 1.1*200*200 {
		t.Fatalf("area %.0f, want about 40000", a)
	}
}

// Holes count as part of a blob, and a blob inside another's hole isn't
// reported, unless it's a different color.
func TestRingWithIslands(t *testing.T) {
	c := newCanvas(300, 300)
	c.fill(image.Rect(50, 50, 250, 250), 230, 0, 0)
	c.fill(image.Rect(80, 80, 220, 220), 128, 128, 128)
	c.fill(image.Rect(100, 100, 130, 130), 230, 0, 0)
	c.fill(image.Rect(160, 160, 200, 200), 0, 200, 0)
	got := detect(c, redGreen())
	if len(got) != 2 || got[0].Color != "Red" || got[1].Color != "Green" {
		t.Fatalf("want the ring and the green island, got %v", got)
	}
	if got[0].Area < 38000 {
		t.Errorf("ring area %.0f should include its hole (about 39600)", got[0].Area)
	}
}

func TestSpecklesAreRemoved(t *testing.T) {
	c := newCanvas(300, 300)
	for i := 1; i < 20; i++ { // away from the edge, where OpenCV keeps them too
		c.fill(image.Rect(10*i, 10*i, 10*i+2, 10*i+2), 230, 0, 0)
	}
	s := redGreen()
	s.Detection.MinArea = 0
	if got := detect(c, s); len(got) != 0 {
		t.Fatalf("2px specks should vanish, got %v", got)
	}
}

// Odd sizes, a full-frame blob and bad input must not crash; sizes change
// between frames on one detector, as when switching cameras.
func TestAwkwardSizes(t *testing.T) {
	var d Detector
	s := redGreen()
	for _, size := range [][2]int{{640, 360}, {1, 1}, {2, 7}, {7, 1}, {1920, 3}, {33, 50}} {
		c := newCanvas(size[0], size[1])
		c.fill(image.Rect(0, 0, c.w, c.h), 230, 0, 0)
		for _, pw := range []int{0, 320} {
			s.Detection.ProcessWidth = pw
			d.Detect(c.px, c.w, c.h, time.Time{}, s)
		}
	}
	if f := d.Detect(make([]uint8, 10), 640, 360, time.Time{}, s); len(f.Blobs) != 0 {
		t.Fatal("a short buffer should give no blobs")
	}
}
