// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package vision

import (
	"fmt"
	"image"
	"image/color"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"gocv.io/x/gocv"

	"github.com/zgastley/synesthesia/instrument/pixels"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// Package pixels must find the same blobs as this package does with OpenCV.
//
// PARITY_IMAGES=dir also compares every picture in a folder, e.g. photos of
// your own props:
//
//	PARITY_IMAGES=~/Pictures/props go test ./instrument/vision -run Parity -v
func TestPixelsParity(t *testing.T) {
	rnd := rand.New(rand.NewSource(1))
	photos := map[string]bool{}
	pictures := map[string]gocv.Mat{
		"patches 1920x1080": testFrame(t),
		"shapes 1280x720":   shapes(rnd, 1280, 720),
		"shapes 640x360":    shapes(rnd, 640, 360),
		"shapes 333x251":    shapes(rnd, 333, 251),
	}
	if dir := os.Getenv("PARITY_IMAGES"); dir != "" {
		files, _ := filepath.Glob(filepath.Join(dir, "*"))
		for _, f := range files {
			if img := gocv.IMRead(f, gocv.IMReadColor); !img.Empty() {
				pictures[filepath.Base(f)] = img
				photos[filepath.Base(f)] = true
			}
		}
	}
	for name, img := range pictures {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			defer img.Close()
			rgba := gocv.NewMat()
			defer rgba.Close()
			gocv.CvtColor(img, &rgba, gocv.ColorBGRToRGBA)
			data := rgba.ToBytes()
			cv := NewDetector()
			defer cv.Close()
			var px pixels.Detector
			for _, method := range []string{"hsv", "lab", "hybrid"} {
				for _, width := range []int{0, 960, 640} {
					s := paritySettings(t, method, width)
					now := time.Now()
					want := cv.Detect(img, now, s).Blobs
					got := px.Detect(data, img.Cols(), img.Rows(), now, s).Blobs
					same, near, different := compare(want, got)
					label := fmt.Sprintf("%s, width %d", method, width)
					t.Logf("%s: %d blobs: %d identical, %d nearly, %d different", label, len(want), same, near, different)
					limit := (len(want) + len(got)) / 50
					if photos[name] {
						limit += 5 // smooth gradients put whole areas right on a color's limit
					} else if near == 0 && different == 0 && !slices.Equal(want, got) {
						t.Errorf("%s: same blobs in a different order", label)
					}
					if different > limit {
						t.Errorf("%s: too many blobs differ", label)
					}
				}
			}
		})
	}
}

func paritySettings(t testing.TB, method string, width int) *settings.Settings {
	s := realSettings(t)
	s.Detection.ProcessWidth = width
	s.Detection.MinArea, s.Detection.MaxArea = 0.0002, 1
	for i := range s.Colors {
		c := &s.Colors[i]
		c.Method = method
		c.LAB = settings.LAB{Target: settings.RGBToLAB(c.RGB), DeltaE: 20, LightnessWeight: 1}
		if c.Name == "Red" {
			c.HSVLower[0] = 170
		}
	}
	return s
}

// compare counts blobs that are identical in both lists, those that are
// practically equal (an edge a pixel or two off: the two round ties
// differently), and those without a counterpart.
func compare(a, b []scene.Blob) (same, near, different int) {
	left := map[scene.Blob]int{}
	for _, x := range b {
		left[x]++
	}
	var rest []scene.Blob
	for _, x := range a {
		if left[x] > 0 {
			left[x]--
			same++
		} else {
			rest = append(rest, x)
		}
	}
	extra := len(b) - same
	for _, x := range rest {
		found := false
		for y, n := range left {
			if n > 0 && nearly(x, y) {
				left[y]--
				found = true
				break
			}
		}
		if found {
			near++
			extra--
		} else {
			different++
		}
	}
	return same, near, different + extra
}

func nearly(a, b scene.Blob) bool {
	const px = 4 // full-size pixels; up to 2 in the downscaled image
	return a.Color == b.Color && math.Abs(a.Area-b.Area) <= 0.05*max(a.Area, b.Area) &&
		abs(a.Rect.Min.X-b.Rect.Min.X) <= px && abs(a.Rect.Min.Y-b.Rect.Min.Y) <= px &&
		abs(a.Rect.Max.X-b.Rect.Max.X) <= px && abs(a.Rect.Max.Y-b.Rect.Max.Y) <= px
}

// shapes draws random overlapping, holed and nested shapes with noise.
func shapes(rnd *rand.Rand, w, h int) gocv.Mat {
	img := gocv.NewMatWithSize(h, w, gocv.MatTypeCV8UC3)
	gocv.RandN(&img, gocv.NewScalar(120, 120, 120, 0), gocv.NewScalar(25, 25, 25, 0))
	pick := func() color.RGBA {
		return color.RGBA{uint8(rnd.Intn(256)), uint8(rnd.Intn(256)), uint8(rnd.Intn(256)), 255}
	}
	for range 60 {
		c := image.Pt(rnd.Intn(w), rnd.Intn(h)) // some run off the edges
		r := 3 + rnd.Intn(h/6)
		gocv.Circle(&img, c, r, pick(), -1)
		if rnd.Intn(2) == 0 { // a ring: hole, sometimes with an island of the same color
			ring := pick()
			gocv.Circle(&img, c, r, ring, max(2, r/5))
			gocv.Circle(&img, c, r/3, ring, -1)
		}
		p := image.Pt(rnd.Intn(w), rnd.Intn(h))
		gocv.Line(&img, p, p.Add(image.Pt(rnd.Intn(80)-40, rnd.Intn(80)-40)), pick(), 1+rnd.Intn(6))
	}
	return img
}

func BenchmarkPixels(b *testing.B) {
	img := testFrame(b)
	defer img.Close()
	for _, w := range []int{1920, 960, 640} {
		small, rgba := gocv.NewMat(), gocv.NewMat()
		gocv.Resize(img, &small, image.Pt(w, w*9/16), 0, 0, gocv.InterpolationArea)
		gocv.CvtColor(small, &rgba, gocv.ColorBGRToRGBA)
		data := rgba.ToBytes()
		s := realSettings(b)
		s.Detection.ProcessWidth = 0
		cv := NewDetector()
		var px pixels.Detector
		b.Run(fmt.Sprintf("opencv/%d", w), func(b *testing.B) {
			for range b.N {
				cv.Detect(small, time.Now(), s)
			}
		})
		b.Run(fmt.Sprintf("pixels/%d", w), func(b *testing.B) {
			for range b.N {
				px.Detect(data, w, w*9/16, time.Now(), s)
			}
		})
		cv.Close()
		small.Close()
		rgba.Close()
	}
}
