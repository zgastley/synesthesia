// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package scene

import (
	"image"
	"math"
	"testing"
)

// trace walks a shape given as its reach in each direction.
func trace(w, h float64, reach func(a float64) float64) ([]image.Point, image.Rectangle) {
	var pts []image.Point
	box := image.Rectangle{Min: image.Pt(1e6, 1e6)}
	for i := range 720 {
		a := float64(i) * math.Pi / 360
		r := reach(a)
		p := image.Pt(int(500+w*r*math.Cos(a)), int(500+h*r*math.Sin(a)))
		pts = append(pts, p)
		box.Min = image.Pt(min(box.Min.X, p.X), min(box.Min.Y, p.Y))
		box.Max = image.Pt(max(box.Max.X, p.X+1), max(box.Max.Y, p.Y+1))
	}
	return pts, box
}

// polygon is the reach of a regular one with n sides.
func polygon(n float64) func(float64) float64 {
	return func(a float64) float64 {
		part := 2 * math.Pi / n
		return math.Cos(part/2) / math.Cos(math.Mod(a+2*math.Pi, part)-part/2)
	}
}

func TestMeasure(t *testing.T) {
	star := func(a float64) float64 { // five points
		x := math.Abs(math.Mod(a*5/(2*math.Pi), 1)-0.5) * 2
		return 0.45 + 0.55*x*x
	}
	circle := func(float64) float64 { return 1 }
	last := 2.0
	for _, c := range []struct {
		name  string
		reach func(float64) float64
		most  int // the ripple that stands out
	}{{"circle", circle, 0}, {"square", polygon(4), 4}, {"triangle", polygon(3), 3}, {"star", star, 5}} {
		for _, stretch := range []float64{1, 2.5} {
			s := Measure(trace(100*stretch, 100, c.reach))
			if s == nil {
				t.Fatalf("%s: nothing", c.name)
			}
			best := 0
			for i, r := range s.Ripple {
				if r > 0.06 && (best == 0 || r > s.Ripple[best-1]) {
					best = i + 1
				}
			}
			if best != c.most {
				t.Errorf("%s ×%v: ripple %d stands out, want %d (%.2f)", c.name, stretch, best, c.most, s.Ripple)
			}
			if stretch == 1 {
				if s.Round >= last {
					t.Errorf("%s: roundness %.2f, want less than the one before (%.2f)", c.name, s.Round, last)
				}
				last = s.Round
			}
			t.Logf("%s ×%v: round %.2f, %d corners, ripples %.2f", c.name, stretch, s.Round, len(s.Outline), s.Ripple)
		}
	}
	s := Measure(trace(100, 100, circle))
	if s.At(0.5) < 0.98 || s.At(0.05) > 0.6 || s.At(-0.1) != 0 || s.At(1.1) != 0 {
		t.Errorf("a circle is tallest in the middle: %.2f %.2f", s.At(0.05), s.At(0.5))
	}
	if Measure([]image.Point{{X: 1, Y: 1}, {X: 2, Y: 1}}, image.Rect(1, 1, 3, 2)) != nil {
		t.Error("two pixels have no shape")
	}
}

// A rough edge, as photos have, doesn't make a round thing spiky.
func TestMeasureRough(t *testing.T) {
	rough := func(a float64) float64 { return 1 + 0.04*math.Sin(a*61) }
	if s := Measure(trace(100, 100, rough)); s.Round < 0.8 {
		t.Errorf("a rough circle is %.2f round, want over 0.8", s.Round)
	}
}
