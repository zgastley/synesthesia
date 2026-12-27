// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package pixels

import "math"

// Image operations with OpenCV's 8-bit fixed-point arithmetic, so results
// match it to the last bit where that's practical.

// blurKernel returns k Gaussian weights that add up to 256.
func blurKernel(k int) []uint32 {
	switch k { // OpenCV's fixed small kernels
	case 3:
		return []uint32{64, 128, 64}
	case 5:
		return []uint32{16, 64, 96, 64, 16}
	case 7:
		return []uint32{8, 28, 56, 72, 56, 28, 8}
	case 9:
		return []uint32{4, 13, 30, 51, 60, 51, 30, 13, 4}
	}
	sigma := 0.3*(float64(k-1)*0.5-1) + 0.8
	w := make([]float64, k)
	sum := 0.0
	for i := range w {
		x := float64(i - k/2)
		w[i] = math.Exp(-x * x / (2 * sigma * sigma))
		sum += w[i]
	}
	out := make([]uint32, k)
	rest := uint32(256)
	for i := range out {
		out[i] = uint32(math.Round(w[i] / sum * 256))
		rest -= out[i]
	}
	out[k/2] += rest
	return out
}

// blur smooths the working image with a k×k Gaussian, mirroring at the edges.
func (d *Detector) blur(w, h, k int) {
	kern := blurKernel(k)
	r := k / 2
	stride := 3 * w
	d.hsum = grow(d.hsum, stride*h)
	d.row = grow(d.row, stride)
	for y := range h {
		in, out := d.rgb[y*stride:(y+1)*stride], d.hsum[y*stride:(y+1)*stride]
		row := d.row
		clear(row)
		for i, kw := range kern {
			off := i - r
			// Pixels whose neighbor at off is inside the row, then the rest.
			lo, hi := max(0, -off), min(w, w-off)
			if lo < hi {
				dst, src := row[3*lo:3*hi], in[3*(lo+off):3*(hi+off)]
				for x := range dst {
					dst[x] += kw * uint32(src[x])
				}
			}
			for x := 0; x < w; x++ {
				if x == lo && lo < hi {
					x = hi // done above
					if x == w {
						break
					}
				}
				m := mirror(x+off, w)
				for c := range 3 {
					row[3*x+c] += kw * uint32(in[3*m+c])
				}
			}
		}
		for x := range out {
			out[x] = uint16(row[x]) // at most 255*256
		}
	}
	for y := range h {
		row := d.row
		clear(row)
		for i, kw := range kern {
			m := mirror(y+i-r, h)
			src := d.hsum[m*stride : (m+1)*stride]
			for x := range row {
				row[x] += kw * uint32(src[x])
			}
		}
		out := d.rgb[y*stride : (y+1)*stride]
		for x := range out {
			out[x] = uint8((row[x] + 1<<15) >> 16)
		}
	}
}

// mirror reflects an index back into 0..n-1 without repeating the edge.
func mirror(i, n int) int {
	if n == 1 {
		return 0
	}
	for i < 0 || i >= n {
		if i < 0 {
			i = -i
		} else {
			i = 2*(n-1) - i
		}
	}
	return i
}

var satDiv, hueDiv = func() (s, h [256]int32) {
	for i := 1; i < 256; i++ {
		s[i] = int32(math.RoundToEven(float64(255<<12) / float64(i)))
		h[i] = int32(math.RoundToEven(float64(180<<12) / float64(6*i)))
	}
	return s, h
}()

// toHSV converts to 8-bit HSV: hue 0-179 (half degrees), sat and value 0-255.
func toHSV(r8, g8, b8 uint8) (h, s, v uint8) {
	r, g, b := int32(r8), int32(g8), int32(b8)
	hi := max(r, g, b)
	diff := hi - min(r, g, b)
	var hue int32
	switch hi {
	case r:
		hue = g - b
	case g:
		hue = b - r + 2*diff
	default:
		hue = r - g + 4*diff
	}
	hue = (hue*hueDiv[diff] + 1<<11) >> 12
	if hue < 0 {
		hue += 180
	}
	return uint8(hue), uint8((diff*satDiv[hi] + 1<<11) >> 12), uint8(hi)
}

// Tables for toLAB: sRGB gamma (output ×2040), and the L*a*b* curve (input
// ×2040, output ×32768).
var labGamma, labCurve = func() (g [256]int32, c [3072]int32) {
	for i := range g {
		x := float64(i) / 255
		if x <= 0.04045 {
			x /= 12.92
		} else {
			x = math.Pow((x+0.055)/1.055, 2.4)
		}
		g[i] = int32(math.RoundToEven(255 * 8 * x))
	}
	for i := range c {
		x := float64(i) / (255 * 8)
		if x < 0.008856 {
			x = x*7.787 + 16.0/116
		} else {
			x = math.Cbrt(x)
		}
		c[i] = int32(math.RoundToEven(32768 * x))
	}
	return g, c
}()

// labMatrix is linear RGB to XYZ (D65), each row divided by the white point,
// ×4096.
var labMatrix = func() (m [3][3]int32) {
	white := [3]float64{0.950456, 1, 1.088754}
	for i, row := range [3][3]float64{
		{0.412453, 0.357580, 0.180423}, {0.212671, 0.715160, 0.072169}, {0.019334, 0.119193, 0.950227},
	} {
		for j, v := range row {
			m[i][j] = int32(math.RoundToEven(4096 * v / white[i]))
		}
	}
	return m
}()

// toLAB converts to 8-bit L*a*b*: L scaled to 0-255, a and b offset by 128.
func toLAB(r8, g8, b8 uint8) (l, a, b uint8) {
	r, g, bl := labGamma[r8], labGamma[g8], labGamma[b8]
	var f [3]int32
	for i, m := range labMatrix {
		f[i] = labCurve[(r*m[0]+g*m[1]+bl*m[2]+1<<11)>>12]
	}
	const half = 1 << 14
	clamp := func(v int32) uint8 { return uint8(max(0, min(255, v))) }
	return clamp((296*f[1] - 1336934 + half) >> 15),
		clamp((500*(f[0]-f[1]) + 128<<15 + half) >> 15),
		clamp((200*(f[1]-f[2]) + 128<<15 + half) >> 15)
}

// areaScaler shrinks an image by averaging the source area under each
// destination pixel. It keeps its weights between frames of the same size.
type areaScaler struct {
	w, h, dw, dh int
	xs, ys       []span
	line, acc    []float32
}

// span is one source pixel's contribution to one destination pixel.
type span struct {
	src, dst int
	weight   float32
}

func spans(n, dn int) []span {
	scale := float64(n) / float64(dn)
	var out []span
	for d := range dn {
		from, to := float64(d)*scale, min(float64(d+1)*scale, float64(n))
		for s := int(from); s < n && float64(s) < to; s++ {
			if part := min(float64(s+1), to) - max(float64(s), from); part > 1e-3 {
				out = append(out, span{s, d, float32(part / (to - from))})
			}
		}
	}
	return out
}

func (a *areaScaler) run(rgba []uint8, w, h int, dst []uint8, dw, dh int) {
	if a.w != w || a.h != h || a.dw != dw || a.dh != dh {
		*a = areaScaler{w: w, h: h, dw: dw, dh: dh, xs: spans(w, dw), ys: spans(h, dh),
			line: make([]float32, 3*dw), acc: make([]float32, 3*dw)}
	}
	half := w == 2*dw && h == 2*dh // OpenCV has a separate path for this
	clear(a.acc)
	lastSrc := -1
	for i, sy := range a.ys {
		if sy.src != lastSrc { // consecutive rows can share a source row
			clear(a.line)
			row := rgba[4*w*sy.src : 4*w*(sy.src+1)]
			for _, sx := range a.xs {
				p, q := row[4*sx.src:4*sx.src+3], a.line[3*sx.dst:3*sx.dst+3]
				q[0] += sx.weight * float32(p[0])
				q[1] += sx.weight * float32(p[1])
				q[2] += sx.weight * float32(p[2])
			}
			lastSrc = sy.src
		}
		for x, v := range a.line {
			a.acc[x] += sy.weight * v
		}
		if i+1 == len(a.ys) || a.ys[i+1].dst != sy.dst {
			out := dst[3*dw*sy.dst : 3*dw*(sy.dst+1)]
			for x, v := range a.acc {
				if half { // halves round up
					out[x] = uint8(min(255, v+0.5))
				} else { // halves round to even; they're common at simple ratios like 4:3
					out[x] = uint8(min(255, math.RoundToEven(float64(v))))
				}
			}
			clear(a.acc)
		}
	}
}
