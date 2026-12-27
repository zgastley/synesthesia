// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package scene

import (
	"image"
	"math"
)

const (
	// Ripples is how many of an outline's ripples Shape keeps.
	Ripples = 8
	slices  = 24    // places across a shape where its height is measured
	angles  = 64    // directions from its middle its reach is measured in
	detail  = 256   // border pixels looked at, at most
	corner  = 0.006 // how far off a straight line a corner is, against the box
)

// Shape is what a blob's outline looks like, whatever its size and
// proportions: a wide ellipse is as round as a circle.
type Shape struct {
	// Outline is the corners of the outline, 0..1 across and down the box.
	Outline [][2]float64
	// Round is 1 for a circle, less with corners, near 0 for something spiky.
	Round float64
	// Ripple is how strongly the edge goes in and out 1, 2, 3... times on the
	// way round: a triangle 3, a square 4, a five-pointed star 5.
	Ripple [Ripples]float64
	// Tall is how much of it there is, top to bottom, from left to right,
	// against its tallest place.
	Tall [slices]float64
}

// Measure describes the outline that points, a closed walk along a blob's
// border, trace inside its box. It returns nil if there's too little to see.
func Measure(points []image.Point, box image.Rectangle) *Shape {
	w, h := float64(box.Dx()-1), float64(box.Dy()-1)
	if len(points) < 6 || w < 3 || h < 3 {
		return nil
	}
	step := max(1, (len(points)+detail-1)/detail)
	line := make([][2]float64, 0, len(points)/step+1)
	for i := 0; i < len(points); i += step {
		line = append(line, [2]float64{float64(points[i].X-box.Min.X) / w, float64(points[i].Y-box.Min.Y) / h})
	}
	s := &Shape{Outline: corners(line)}
	if len(s.Outline) < 3 {
		return nil
	}
	// Rough edges, as in photos, aren't what a shape is, so measure without them.
	even := corners(smooth(line))
	if len(even) < 3 {
		return nil
	}
	var area, around, cx, cy float64
	edges(even, func(a, b [2]float64) {
		cross := a[0]*b[1] - b[0]*a[1]
		area += cross / 2
		cx += (a[0] + b[0]) * cross / 6
		cy += (a[1] + b[1]) * cross / 6
		around += math.Hypot(b[0]-a[0], b[1]-a[1])
	})
	if math.Abs(area) < 0.02 {
		return nil
	}
	s.Round = max(0, min(1, (4*math.Pi*math.Abs(area)/(around*around)-0.3)/0.68))
	s.ripples(even, cx/area, cy/area)
	s.heights()
	return s
}

// At is how tall the shape is at a place across its box (0..1), against its
// tallest; 0 outside it.
func (s *Shape) At(x float64) float64 {
	if x < 0 || x > 1 {
		return 0
	}
	at := max(0, min(slices-1, x*slices-0.5))
	i := min(int(at), slices-2)
	f := at - float64(i)
	return s.Tall[i]*(1-f) + s.Tall[i+1]*f
}

// smooth averages each point of a closed line with its neighbors.
func smooth(line [][2]float64) [][2]float64 {
	n, reach := len(line), len(line)/40
	out := make([][2]float64, n)
	for i := range line {
		for k := -reach; k <= reach; k++ {
			p := line[(i+k+n)%n]
			out[i][0] += p[0] / float64(2*reach+1)
			out[i][1] += p[1] / float64(2*reach+1)
		}
	}
	return out
}

func edges(line [][2]float64, each func(a, b [2]float64)) {
	last := line[len(line)-1]
	for _, p := range line {
		each(last, p)
		last = p
	}
}

// ripples measures how far the edge is from the middle in every direction,
// and takes that apart into waves.
func (s *Shape) ripples(line [][2]float64, cx, cy float64) {
	var far [angles]float64
	mean := 0.0
	for i := range far {
		sin, cos := math.Sincos(2 * math.Pi * float64(i) / angles)
		edges(line, func(a, b [2]float64) {
			dx, dy := b[0]-a[0], b[1]-a[1]
			det := cos*dy - sin*dx
			if math.Abs(det) < 1e-12 {
				return
			}
			ax, ay := a[0]-cx, a[1]-cy
			if along, on := (ax*dy-ay*dx)/det, (ax*sin-ay*cos)/det; along > 0 && on >= 0 && on <= 1 {
				far[i] = max(far[i], along)
			}
		})
		mean += far[i] / angles
	}
	if mean == 0 {
		return
	}
	for n := range s.Ripple {
		var re, im float64
		for i, r := range far {
			sin, cos := math.Sincos(2 * math.Pi * float64(i*(n+1)) / angles)
			re += r * cos
			im += r * sin
		}
		s.Ripple[n] = 2 * math.Hypot(re, im) / angles / mean
	}
}

func (s *Shape) heights() {
	most := 0.0
	for i := range s.Tall {
		x := (float64(i) + 0.5) / slices
		// Going right adds what's above an edge, going left takes it off.
		sum := 0.0
		edges(s.Outline, func(a, b [2]float64) {
			if (a[0] <= x) == (b[0] <= x) {
				return
			}
			y := a[1] + (b[1]-a[1])*(x-a[0])/(b[0]-a[0])
			if a[0] < b[0] {
				sum += y
			} else {
				sum -= y
			}
		})
		s.Tall[i] = math.Abs(sum)
		most = max(most, s.Tall[i])
	}
	for i := range s.Tall {
		s.Tall[i] /= max(most, 1e-9)
	}
}

// corners keeps the points of a closed line that matter (Douglas-Peucker).
func corners(line [][2]float64) [][2]float64 {
	far, most := 0, 0.0
	for i, p := range line {
		if d := math.Hypot(p[0]-line[0][0], p[1]-line[0][1]); d > most {
			far, most = i, d
		}
	}
	if far == 0 {
		return nil
	}
	keep := make([]bool, len(line)+1)
	keep[0], keep[far] = true, true
	at := func(i int) [2]float64 { return line[i%len(line)] }
	var split func(from, to int)
	split = func(from, to int) {
		a, b := at(from), at(to)
		dx, dy := b[0]-a[0], b[1]-a[1]
		long := math.Hypot(dx, dy)
		worst, where := corner, -1
		for i := from + 1; i < to; i++ {
			p := at(i)
			d := math.Hypot(p[0]-a[0], p[1]-a[1])
			if long > 0 {
				d = math.Abs((p[0]-a[0])*dy-(p[1]-a[1])*dx) / long
			}
			if d > worst {
				worst, where = d, i
			}
		}
		if where >= 0 {
			keep[where] = true
			split(from, where)
			split(where, to)
		}
	}
	split(0, far)
	split(far, len(line))
	var out [][2]float64
	for i, p := range line {
		if keep[i] {
			out = append(out, p)
		}
	}
	return out
}
