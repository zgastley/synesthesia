// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package scene holds the plain data that flows between pipeline stages: what
// the camera saw in one frame. It has no dependencies so every stage — and
// recorded sessions — can share it.
package scene

import (
	"image"
	"time"
)

// Blob is one connected region of a single color in a frame.
type Blob struct {
	Color string          `json:"color"`
	Rect  image.Rectangle `json:"rect"`
	Area  float64         `json:"area"` // contour area in px²
	Shape *Shape          `json:"-"`    // its outline; nil if too small to tell, or replayed
}

// Center returns the blob's bounding-box center in pixels.
func (b Blob) Center() (x, y float64) {
	return float64(b.Rect.Min.X) + float64(b.Rect.Dx())/2,
		float64(b.Rect.Min.Y) + float64(b.Rect.Dy())/2
}

// Frame is everything the detector found in one camera frame.
type Frame struct {
	Time   time.Time `json:"time"` // capture time
	Width  int       `json:"width"`
	Height int       `json:"height"`
	Blobs  []Blob    `json:"blobs"`
}
