// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package vision

import (
	"image"
	"image/color"
	"testing"
	"time"

	"gocv.io/x/gocv"

	"github.com/zgastley/synesthesia/instrument/settings"
)

// testFrame is a noisy 1920×1080 BGR frame with a few solid color patches.
func testFrame(testing.TB) gocv.Mat {
	img := gocv.NewMatWithSize(1080, 1920, gocv.MatTypeCV8UC3)
	gocv.RandN(&img, gocv.NewScalar(110, 110, 110, 0), gocv.NewScalar(40, 40, 40, 0))
	// gocv drawing takes RGB colors (it converts to BGR itself).
	gocv.Rectangle(&img, image.Rect(200, 200, 500, 500), color.RGBA{230, 0, 0, 255}, -1)
	gocv.Rectangle(&img, image.Rect(900, 300, 1200, 600), color.RGBA{0, 60, 230, 255}, -1)
	gocv.Rectangle(&img, image.Rect(1400, 600, 1600, 800), color.RGBA{0, 200, 0, 255}, -1)
	return img
}

func realSettings(t testing.TB) *settings.Settings {
	colors, err := settings.ImportV1Colors("../../color-config.json")
	if err != nil {
		t.Fatal(err)
	}
	s := settings.Defaults()
	s.Colors = colors
	for i := range s.Colors {
		s.Colors[i].Enabled = true
	}
	s.Normalize()
	return &s
}

func TestDetectFindsPatchesInFullFrameCoordinates(t *testing.T) {
	img := testFrame(t)
	defer img.Close()
	d := NewDetector()
	defer d.Close()
	s := realSettings(t)

	f := d.Detect(img, time.Now(), s)
	if f.Width != 1920 || f.Height != 1080 {
		t.Fatalf("frame size %dx%d; want the camera's 1920x1080", f.Width, f.Height)
	}
	found := map[string]image.Rectangle{}
	for _, b := range f.Blobs {
		if b.Area > 30000 {
			found[b.Color] = b.Rect
		}
	}
	want := map[string]image.Rectangle{
		"Red":   image.Rect(200, 200, 500, 500),
		"Blue":  image.Rect(900, 300, 1200, 600),
		"Green": image.Rect(1400, 600, 1600, 800),
	}
	for name, r := range want {
		got, ok := found[name]
		if !ok {
			t.Errorf("%s patch not found; blobs=%v", name, f.Blobs)
			continue
		}
		// Within a few px of the true patch, in full-resolution coordinates.
		if abs(got.Min.X-r.Min.X) > 8 || abs(got.Max.Y-r.Max.Y) > 8 {
			t.Errorf("%s at %v; want ~%v", name, got, r)
		}
	}
}

func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func BenchmarkDetect(b *testing.B) {
	img := testFrame(b)
	defer img.Close()
	d := NewDetector()
	defer d.Close()
	s := realSettings(b)
	b.ResetTimer()
	for range b.N {
		d.Detect(img, time.Now(), s)
	}
}

// BenchmarkDetectFullRes skips downscaling, for comparison with BenchmarkDetect.
func BenchmarkDetectFullRes(b *testing.B) {
	img := testFrame(b)
	defer img.Close()
	d := NewDetector()
	defer d.Close()
	s := realSettings(b)
	s.Detection.ProcessWidth = 0
	b.ResetTimer()
	for range b.N {
		d.Detect(img, time.Now(), s)
	}
}

// The detector passes blobs down to half of MinArea, so the tracker can keep
// existing objects that dip under it (new ones still need the full size).
func TestDetectPassesHalfMinArea(t *testing.T) {
	img := testFrame(t) // red patch is 300x300 = 90000px of a 1920x1080 frame
	defer img.Close()
	d := NewDetector()
	defer d.Close()
	s := realSettings(t)
	s.Detection.MinArea = 90000.0 / (1920 * 1080) * 1.6 // patch is ~0.6 of MinArea
	found := false
	for _, b := range d.Detect(img, time.Now(), s).Blobs {
		if b.Color == "Red" && b.Area > 60000 {
			found = true
		}
	}
	if !found {
		t.Fatal("a blob at ~60% of MinArea should still be passed to the tracker")
	}
}

// Red sits at both ends of the hue circle: warm reds near 0, crimson near 180.
func TestRedMatchesBothEndsOfHue(t *testing.T) {
	s := realSettings(t)
	for i := range s.Colors {
		if s.Colors[i].Name == "Red" {
			s.Colors[i].HSVLower[0] = 170 // as Load upgrades the stock red
		}
	}
	d := NewDetector()
	defer d.Close()
	for name, rgb := range map[string]color.RGBA{
		"warm red": {230, 30, 10, 255},
		"crimson":  {220, 20, 60, 255},
	} {
		img := gocv.NewMatWithSize(1080, 1920, gocv.MatTypeCV8UC3)
		gocv.Rectangle(&img, image.Rect(200, 200, 500, 500), rgb, -1)
		found := false
		for _, b := range d.Detect(img, time.Now(), s).Blobs {
			found = found || (b.Color == "Red" && b.Area > 80000)
		}
		img.Close()
		if !found {
			t.Errorf("%s not detected as Red", name)
		}
	}
}
