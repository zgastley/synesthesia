// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package pixels

import (
	"image"
	"testing"

	"github.com/zgastley/synesthesia/instrument/settings"
)

func TestLearnThenDetectInOtherLight(t *testing.T) {
	c := newCanvas(640, 360)
	r := image.Rect(100, 100, 180, 180)
	c.fill(r, 200, 30, 50) // crimson, across the hue wrap
	color, err := Learn(c.px, c.w, c.h, 140, 140)
	if err != nil {
		t.Fatal(err)
	}
	if n := HueName(color); n != "Red" {
		t.Errorf("crimson called %s", n)
	}
	s := redGreen()
	s.Colors = []settings.Color{color}
	for name, rgb := range map[string][3]uint8{"same light": {200, 30, 50}, "shade": {110, 18, 28}, "bright": {250, 60, 85}} {
		c.fill(r, rgb[0], rgb[1], rgb[2])
		if got := detect(c, s); len(got) != 1 || !near(got[0].Rect, r) {
			t.Errorf("%s: got %v", name, got)
		}
	}
	c.fill(r, 230, 140, 20)
	if got := detect(c, s); len(got) != 0 {
		t.Errorf("orange matched as crimson: %v", got)
	}
}

func TestLearnRefusesWhatItCantFollow(t *testing.T) {
	c := newCanvas(640, 360)
	c.fill(image.Rect(0, 0, 50, 50), 10, 5, 5)
	c.fill(image.Rect(300, 0, 640, 360), 40, 80, 220)
	for name, tc := range map[string]struct {
		x, y int
		want error
	}{"gray wall": {150, 200, ErrTooGray}, "dark": {20, 20, ErrTooDark}, "blue wall": {500, 200, ErrEverywhere}} {
		if _, err := Learn(c.px, c.w, c.h, tc.x, tc.y); err != tc.want {
			t.Errorf("%s: got %v, want %v", name, err, tc.want)
		}
	}
	for _, p := range [][2]int{{0, 0}, {639, 359}, {-50, 900}} { // edges and outside
		Learn(c.px, c.w, c.h, p[0], p[1])
	}
}

func TestSimilarColorsDontOverlap(t *testing.T) {
	hue := func(lo, hi int) settings.Color {
		return settings.Color{HSVLower: [3]int{lo, 100, 80}, HSVUpper: [3]int{hi, 255, 255}}
	}
	for name, tc := range map[string]struct{ a, b settings.Color }{
		"red then orange":      {hue(170, 10), hue(3, 23)},
		"orange then red":      {hue(3, 23), hue(170, 10)},
		"pink then red":        {hue(155, 175), hue(168, 8)},
		"far apart, untouched": {hue(35, 60), hue(100, 120)},
	} {
		colors := []settings.Color{tc.a}
		Separate(colors, &tc.b)
		for h := range 180 {
			if inHue(colors[0], h) && inHue(tc.b, h) {
				t.Errorf("%s: hue %d is in both %v-%v and %v-%v", name, h,
					colors[0].HSVLower[0], colors[0].HSVUpper[0], tc.b.HSVLower[0], tc.b.HSVUpper[0])
				break
			}
		}
		if !inHue(colors[0], rangeCenter(tc.a)) || !inHue(tc.b, rangeCenter(tc.b)) {
			t.Errorf("%s: a color lost its own hue", name)
		}
	}
	if Match([]settings.Color{hue(170, 10)}, hue(172, 12)) != 0 || Match([]settings.Color{hue(170, 10)}, hue(10, 30)) != -1 {
		t.Error("Match should find a re-taught color and only that")
	}
}

func inHue(c settings.Color, h int) bool {
	lo, hi := c.HSVLower[0], c.HSVUpper[0]
	if lo <= hi {
		return h >= lo && h <= hi
	}
	return h >= lo || h <= hi
}
