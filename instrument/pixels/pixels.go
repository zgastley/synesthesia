// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package pixels finds colored blobs like package vision does, but in plain Go
// with no OpenCV, so it also runs in a browser (WebAssembly). It follows the
// same steps with OpenCV's own rounding, so the same picture gives the same
// blobs (bar the odd pixel where the two round a tie differently); vision's
// parity test holds the two together.
//
// All colors are done together: every pixel gets one bitmask with a bit per
// color, and the cleanup and outline steps work on whole bitmasks.
package pixels

import (
	"image"
	"math"
	"math/bits"
	"slices"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// maxColors is how many colors fit in a pixel's bitmask. Enabled colors past
// it are ignored.
const maxColors = 32

// Detector reuses its buffers across frames. Not safe for concurrent use.
// The zero value is ready to use.
type Detector struct {
	// Still says the picture has no camera noise, so small things in a big
	// picture are real.
	Still bool

	rgb   []uint8 // working image, 3 bytes per pixel
	hsum  []uint16
	row   []uint32
	mask  []uint32 // per pixel, which colors it matches
	tmp   []uint32
	pos   []uint32 // outline marks, see outlines
	neg   []uint32
	path  []image.Point // the border last walked
	scale areaScaler
}

// Detect finds every enabled color's blobs in an RGBA image of w×h pixels (4
// bytes per pixel, as a browser canvas provides; alpha is ignored). Blobs are
// reported in the image's own coordinates. See vision.Detector.Detect, which
// this mirrors.
func (d *Detector) Detect(rgba []uint8, w, h int, captured time.Time, s *settings.Settings) scene.Frame {
	f := scene.Frame{Time: captured, Width: w, Height: h}
	if w <= 0 || h <= 0 || len(rgba) < 4*w*h {
		return f
	}
	sw, sh, scale := w, h, 1.0
	if pw := s.Detection.ProcessWidth; pw > 0 && pw < w {
		scale = float64(pw) / float64(w)
		sw, sh = pw, max(1, int(float64(h)*scale))
	}
	d.rgb = grow(d.rgb, 3*sw*sh)
	if sw != w {
		d.scale.run(rgba, w, h, d.rgb, sw, sh)
	} else {
		for i, o := 0, 0; o < len(d.rgb); i, o = i+4, o+3 {
			d.rgb[o], d.rgb[o+1], d.rgb[o+2] = rgba[i], rgba[i+1], rgba[i+2]
		}
	}
	d.blur(sw, sh, max(3, int(9*float64(sw)/1920)|1))

	var colors []settings.Color
	for _, c := range s.Colors {
		if c.Enabled && len(colors) < maxColors {
			colors = append(colors, c)
		}
	}
	d.classify(colors, sw*sh)
	radius := 1
	if sw > 1150 && !d.Still {
		radius = 2
	}
	d.open(sw, sh, radius)

	area := float64(sw * sh)
	found := d.outlines(sw, sh, len(colors), s.Detection.MinArea*area*0.5, area) // the engine drops what's too big
	up := 1 / scale
	for i, blobs := range found {
		for _, b := range blobs {
			b.Color = colors[i].Name
			if up != 1 {
				b.Rect = image.Rect(int(float64(b.Rect.Min.X)*up), int(float64(b.Rect.Min.Y)*up),
					int(math.Ceil(float64(b.Rect.Max.X)*up)), int(math.Ceil(float64(b.Rect.Max.Y)*up)))
				b.Area = b.Area * up * up
			}
			f.Blobs = append(f.Blobs, b)
		}
	}
	return f
}

// classify sets each pixel's mask: bit i is on if it matches colors[i]. A
// color is a box in HSV and/or LAB space, so "is this pixel in color i's box"
// for all colors at once is three table lookups ANDed together.
func (d *Detector) classify(colors []settings.Color, n int) {
	var hsv, lab boxes
	var taught uint32
	for i, c := range colors {
		bit := uint32(1) << i
		if c.Taught {
			taught |= bit
		}
		if c.Method != "lab" {
			hsv.add(0, bit, c.HSVLower[0], c.HSVUpper[0])
			if c.HSVLower[0] > c.HSVUpper[0] { // hue wraps around, e.g. red
				hsv.add(0, bit, c.HSVLower[0], 180)
				hsv.add(0, bit, 0, c.HSVUpper[0])
			}
			hsv.add(1, bit, c.HSVLower[1], c.HSVUpper[1])
			hsv.add(2, bit, c.HSVLower[2], c.HSVUpper[2])
		}
		if c.Method == "lab" || c.Method == "hybrid" {
			t := c.LAB.Target
			tol := c.LAB.DeltaE * 2
			for ch, r := range [3][2]float64{
				{t[0] * 255 / 100, tol * c.LAB.LightnessWeight}, {t[1] + 128, tol}, {t[2] + 128, tol},
			} {
				lo, hi := max(0, min(255, r[0]-r[1])), max(0, min(255, r[0]+r[1]))
				lab.add(ch, bit, int(math.RoundToEven(lo)), int(math.RoundToEven(hi)))
			}
		}
	}
	d.mask = grow(d.mask, n)
	for i := range d.mask {
		r, g, b := d.rgb[3*i], d.rgb[3*i+1], d.rgb[3*i+2]
		var m uint32
		if hsv.used {
			x, y, z := toHSV(r, g, b)
			m = hsv.t[0][x] & hsv.t[1][y] & hsv.t[2][z]
		}
		if lab.used {
			x, y, z := toLAB(r, g, b)
			m |= lab.t[0][x] & lab.t[1][y] & lab.t[2][z]
		}
		if t := m & taught; t != 0 { // what the player taught wins, the first of them
			m = t & -t
		}
		d.mask[i] = m
	}
}

// boxes answers, per channel value, which colors' ranges include it.
type boxes struct {
	t    [3][256]uint32
	used bool
}

func (b *boxes) add(ch int, bit uint32, lo, hi int) {
	b.used = true
	for v := max(lo, 0); v <= min(hi, 255); v++ {
		b.t[ch][v] |= bit
	}
}

// open removes speckles from every color's mask: shrink by radius pixels,
// then grow back. Pixels outside the image don't count either way.
func (d *Detector) open(w, h, radius int) {
	d.tmp = grow(d.tmp, w*h)
	for range radius {
		erode(d.mask, d.tmp, w, h)
	}
	for range radius {
		dilate(d.mask, d.tmp, w, h)
	}
}

// erode ANDs each pixel with its 8 neighbors, in place. (Twice is the same as
// once with a 5×5 square.)
func erode(m, tmp []uint32, w, h int) {
	for y := range h {
		in, out := m[y*w:(y+1)*w], tmp[y*w:(y+1)*w]
		for x := range in {
			v := in[x]
			if x > 0 {
				v &= in[x-1]
			}
			if x+1 < w {
				v &= in[x+1]
			}
			out[x] = v
		}
	}
	for y := range h {
		out, mid := m[y*w:(y+1)*w], tmp[y*w:(y+1)*w]
		up, down := mid, mid
		if y > 0 {
			up = tmp[(y-1)*w : y*w]
		}
		if y+1 < h {
			down = tmp[(y+1)*w : (y+2)*w]
		}
		for x := range out {
			out[x] = mid[x] & up[x] & down[x]
		}
	}
}

// dilate ORs each pixel with its 8 neighbors, in place.
func dilate(m, tmp []uint32, w, h int) {
	for y := range h {
		in, out := m[y*w:(y+1)*w], tmp[y*w:(y+1)*w]
		for x := range in {
			v := in[x]
			if x > 0 {
				v |= in[x-1]
			}
			if x+1 < w {
				v |= in[x+1]
			}
			out[x] = v
		}
	}
	for y := range h {
		out, mid := m[y*w:(y+1)*w], tmp[y*w:(y+1)*w]
		up, down := mid, mid
		if y > 0 {
			up = tmp[(y-1)*w : y*w]
		}
		if y+1 < h {
			down = tmp[(y+1)*w : (y+2)*w]
		}
		for x := range out {
			out[x] = mid[x] | up[x] | down[x]
		}
	}
}

// outlines finds each color's outermost blobs by walking their borders
// (Suzuki & Abe 1985, as OpenCV's findContours does), keeping those whose
// size is within range. A blob's area is that of the polygon through its
// border pixels' centers, so holes count as filled, and blobs inside another
// blob's hole are skipped.
func (d *Detector) outlines(w, h, colors int, minArea, maxArea float64) [][]scene.Blob {
	// A one-pixel empty frame around the image saves bounds checks.
	pw := w + 2
	d.tmp = grow(d.tmp, pw*(h+2))
	clear(d.tmp)
	for y := range h {
		copy(d.tmp[(y+1)*pw+1:], d.mask[y*w:(y+1)*w])
	}
	// Border pixels are marked in pos, or in neg when the pixel to their
	// right is outside the blob. Scanning a row, the last mark passed tells
	// whether we're inside a blob (pos) or have left it (neg).
	d.pos, d.neg = grow(d.pos, len(d.tmp)), grow(d.neg, len(d.tmp))
	clear(d.pos)
	clear(d.neg)
	found := make([][]scene.Blob, colors)
	for y := 1; y <= h; y++ {
		var left, inside uint32
		for x := 1; x <= w; x++ {
			i := y*pw + x
			m := d.tmp[i]
			for starts := m &^ left &^ inside &^ (d.pos[i] | d.neg[i]); starts != 0; starts &= starts - 1 {
				bit := starts & -starts
				rect, area := d.walk(i, pw, bit)
				if area >= minArea && area <= maxArea {
					c := bits.TrailingZeros32(bit)
					found[c] = append(found[c], scene.Blob{Rect: rect, Area: area, Shape: scene.Measure(d.path, rect)})
				}
			}
			inside = inside&^d.neg[i] | d.pos[i]
			left = m
		}
	}
	for _, blobs := range found {
		slices.Reverse(blobs) // OpenCV lists the last found first; the order decides object numbers
	}
	return found
}

// walk follows one blob's outer border from its first pixel (top-left in scan
// order), marking it, and returns its bounding box and area.
func (d *Detector) walk(start, pw int, bit uint32) (image.Rectangle, float64) {
	// The 8 directions, counterclockwise from east.
	step := [8]int{1, 1 - pw, -pw, -1 - pw, -1, pw - 1, pw, pw + 1}
	dx := [8]int{1, 1, 0, -1, -1, -1, 0, 1}
	dy := [8]int{0, -1, -1, -1, 0, 1, 1, 1}
	x, y := start%pw-1, start/pw-1
	r := image.Rect(x, y, x+1, y+1)
	d.path = append(d.path[:0], image.Pt(x, y))

	// Find the border's last pixel, looking clockwise from the west.
	s := 4
	for {
		s = (s + 7) & 7
		if s == 4 { // no neighbors: a single pixel
			d.neg[start] |= bit
			return r, 0
		}
		if d.tmp[start+step[s]]&bit != 0 {
			break
		}
	}
	last := start + step[s]
	cross := 0
	for at := start; ; {
		from := s
		var next int
		for { // next border pixel, counterclockwise from where we came
			s++
			if next = at + step[s&7]; d.tmp[next]&bit != 0 {
				break
			}
		}
		s &= 7
		if s != 0 && s <= from { // the search passed east: nothing to the right
			d.neg[at] |= bit
			d.pos[at] &^= bit
		} else if d.neg[at]&bit == 0 {
			d.pos[at] |= bit
		}
		nx, ny := x+dx[s], y+dy[s]
		cross += x*ny - nx*y
		if next == start && at == last {
			break
		}
		x, y, at = nx, ny, next
		d.path = append(d.path, image.Pt(x, y))
		r.Min.X, r.Min.Y = min(r.Min.X, x), min(r.Min.Y, y)
		r.Max.X, r.Max.Y = max(r.Max.X, x+1), max(r.Max.Y, y+1)
		s = (s + 4) & 7
	}
	return r, math.Abs(float64(cross)) / 2
}

func grow[T any](s []T, n int) []T {
	if cap(s) < n {
		return make([]T, n)
	}
	return s[:n]
}
