// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package scene

// WithoutBackground is the frame less its background: blobs of the colors plain
// names (paper, walls, shadows) that reach at least three edges of the picture
// and fill a good part of it. Other blobs that big were put there to be seen.
func (f Frame) WithoutBackground(plain func(color string) bool) Frame {
	var kept []Blob
	for _, b := range f.Blobs {
		if !plain(b.Color) || !f.behind(b) {
			kept = append(kept, b)
		}
	}
	f.Blobs = kept
	return f
}

func (f Frame) behind(b Blob) bool {
	dx, dy := f.Width/50, f.Height/50 // outlines stop a little short of the edge
	edges := 0
	for _, at := range []bool{b.Rect.Min.X <= dx, b.Rect.Min.Y <= dy, b.Rect.Max.X >= f.Width-dx, b.Rect.Max.Y >= f.Height-dy} {
		if at {
			edges++
		}
	}
	return edges >= 3 && b.Area > 0.1*float64(f.Width*f.Height)
}
