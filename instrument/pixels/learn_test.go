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
	s := redGreen()
	s.Colors = []settings.Color{color}
	for name, rgb := range map[string][3]uint8{"same light": {200, 30, 50}, "shade": {120, 20, 30}, "bright": {250, 60, 85}} {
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

func TestLearnAHand(t *testing.T) {
	c := newCanvas(640, 360)
	hand := image.Rect(200, 60, 440, 300) // a quarter of the picture
	c.fill(hand, 230, 178, 150)
	guitar := image.Rect(20, 20, 100, 100)
	c.fill(guitar, 190, 40, 45)
	color, err := Learn(c.px, c.w, c.h, 320, 180)
	if err != nil {
		t.Fatal(err)
	}
	color.Name = "Hand"
	s := redGreen()
	s.Colors = append(s.Colors, settings.Color{Name: "Orange", Enabled: true, Method: "hsv", HSVLower: [3]int{5, 60, 60}, HSVUpper: [3]int{21, 255, 255}}, color)
	got := map[string]int{}
	for _, b := range detect(c, s) {
		got[b.Color]++
		if b.Color == "Hand" && !near(b.Rect, hand) {
			t.Errorf("hand at %v", b.Rect)
		}
	}
	if got["Hand"] != 1 || got["Orange"] != 0 || got["Red"] != 1 {
		t.Errorf("want one hand, one red and no orange: %v", got)
	}
	if s.Normalize(); s.MostFor("Hand") < 0.4 || s.MostFor("Red") != s.Detection.Most() {
		t.Errorf("size limits: hand %v, red %v", s.MostFor("Hand"), s.MostFor("Red"))
	}
}

func TestMatch(t *testing.T) {
	hue := func(lo, hi int) settings.Color {
		return settings.Color{Taught: true, HSVLower: [3]int{lo, 100, 80}, HSVUpper: [3]int{hi, 255, 255}}
	}
	usual := hue(170, 10)
	usual.Taught = false
	skin := hue(170, 10)
	skin.HSVUpper[1] = 150
	for name, tc := range map[string]struct {
		have, c settings.Color
		want    int
	}{"again": {hue(170, 10), hue(172, 12), 0}, "another": {hue(170, 10), hue(10, 30), -1}, "not taught": {usual, hue(172, 12), -1}, "paler": {skin, hue(172, 12), -1}} {
		if got := Match([]settings.Color{tc.have}, tc.c); got != tc.want {
			t.Errorf("%s: got %d, want %d", name, got, tc.want)
		}
	}
}
