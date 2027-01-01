// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package scene

import (
	"image"
	"sort"
)

const (
	crowded    = 40    // blobs in one picture before it needs thinning out
	packed     = 80    // and before it's thinned out as far as it goes
	perColor   = 4     // how many of each color stay then
	speck      = 0.001 // and the share of the frame too small to stay
	keepFactor = 2.5   // how much bigger a blob seems if it stayed last time
)

// Declutter thins out a crowded picture. A real room seen by a camera has
// hundreds of specks of every color, flickering in and out, and each would
// start and stop notes. It keeps the biggest few of each color, favoring those
// that were kept last time (their boxes), so what plays doesn't keep changing.
// The fuller the picture the fewer stay, so one thing more never silences many.
func Declutter(f Frame, last []Blob) Frame {
	if len(f.Blobs) <= crowded {
		return f
	}
	area := float64(max(f.Width*f.Height, 1))
	full := min(1, float64(len(f.Blobs)-crowded)/(packed-crowded))
	most := crowded - int(full*(crowded-perColor))
	type ranked struct {
		Blob
		size float64
	}
	byColor := map[string][]ranked{}
	for _, b := range f.Blobs {
		size := b.Area / area
		x, y := b.Center()
		at := image.Pt(int(x), int(y))
		for _, o := range last {
			if o.Color == b.Color && at.In(o.Rect) {
				size *= keepFactor
				break
			}
		}
		if size >= speck*full {
			byColor[b.Color] = append(byColor[b.Color], ranked{b, size})
		}
	}
	type thing struct { // the same one can be two colors
		rect  image.Rectangle
		color string
	}
	kept := map[thing]bool{}
	for color, list := range byColor {
		sort.SliceStable(list, func(i, j int) bool { return list[i].size > list[j].size })
		for _, r := range list[:min(most, len(list))] {
			kept[thing{r.Rect, color}] = true
		}
	}
	out := f
	out.Blobs = nil
	for _, b := range f.Blobs { // in their own order
		if kept[thing{b.Rect, b.Color}] {
			out.Blobs = append(out.Blobs, b)
		}
	}
	return out
}
