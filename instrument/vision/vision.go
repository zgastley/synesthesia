// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package vision finds colored blobs in camera frames. It's the only package
// that touches pixels (besides the preview window); everything downstream
// works on scene.Frame.
package vision

import (
	"image"
	"math"
	"time"

	"gocv.io/x/gocv"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// Detector reuses its OpenCV buffers across frames. Not safe for concurrent
// use. Call Close when done.
type Detector struct {
	kernel  gocv.Mat // noise filter, sized for kernelFor's working width
	kSize   int
	small   gocv.Mat // downscaled, blurred copy of the frame that detection runs on
	hsv     gocv.Mat
	lab     gocv.Mat
	mask    gocv.Mat
	labMask gocv.Mat
	wrap    gocv.Mat // second half of a hue range that wraps past 180
}

// NewDetector allocates the reusable buffers.
func NewDetector() *Detector {
	return &Detector{
		kernel:  gocv.NewMat(),
		small:   gocv.NewMat(),
		hsv:     gocv.NewMat(),
		lab:     gocv.NewMat(),
		mask:    gocv.NewMat(),
		labMask: gocv.NewMat(),
		wrap:    gocv.NewMat(),
	}
}

// Close frees the buffers.
func (d *Detector) Close() {
	for _, m := range []*gocv.Mat{&d.kernel, &d.small, &d.hsv, &d.lab, &d.mask, &d.labMask, &d.wrap} {
		m.Close()
	}
}

// Detect finds every enabled color's blobs in a BGR frame. It works on a
// copy downscaled to Detection.ProcessWidth (much faster, same result for
// hand-sized objects) and smoothed, then reports blobs in the original
// frame's pixel coordinates. Blobs outside the configured area range are
// dropped. img itself is not modified.
func (d *Detector) Detect(img gocv.Mat, captured time.Time, s *settings.Settings) scene.Frame {
	f := scene.Frame{Time: captured, Width: img.Cols(), Height: img.Rows()}
	if img.Empty() {
		return f
	}
	scale := 1.0
	if w := s.Detection.ProcessWidth; w > 0 && w < f.Width {
		scale = float64(w) / float64(f.Width)
		gocv.Resize(img, &d.small, image.Pt(w, int(float64(f.Height)*scale)), 0, 0, gocv.InterpolationArea)
	} else {
		img.CopyTo(&d.small)
	}
	// Smooth sensor noise. Kernel scales with the working size (9×9 at
	// 1080p, as v1 used) and must be odd.
	k := max(3, int(9*float64(d.small.Cols())/1920)|1)
	gocv.GaussianBlur(d.small, &d.small, image.Pt(k, k), 0, 0, gocv.BorderDefault)

	workArea := float64(d.small.Cols() * d.small.Rows())
	// Pass blobs down to half the smallest size: the tracker only starts
	// objects at full size but keeps existing ones matched below it.
	minArea := s.Detection.MinArea * workArea * 0.5
	maxArea := workArea // the engine knows which big ones to drop, and says so

	gocv.CvtColor(d.small, &d.hsv, gocv.ColorBGRToHSV)
	labDone := false
	for _, c := range s.Colors {
		if !c.Enabled {
			continue
		}
		if c.Method != "hsv" && !labDone {
			gocv.CvtColor(d.small, &d.lab, gocv.ColorBGRToLab)
			labDone = true
		}
		switch c.Method {
		case "lab":
			d.labRange(c, &d.mask)
		case "hybrid":
			d.hsvRange(c, &d.mask)
			d.labRange(c, &d.labMask)
			gocv.BitwiseOr(d.mask, d.labMask, &d.mask)
		default:
			d.hsvRange(c, &d.mask)
		}
		gocv.MorphologyEx(d.mask, &d.mask, gocv.MorphOpen, d.kernelFor(d.small.Cols()))
		f.Blobs = append(f.Blobs, blobs(d.mask, c.Name, minArea, maxArea, 1/scale)...)
	}
	return f
}

// kernelFor returns the speckle-removal kernel for a working image width:
// 5×5 at 1080p width, 3×3 at or below ~1150px. A fixed 5×5 at lower working
// sizes erased objects under ~10px across.
func (d *Detector) kernelFor(width int) gocv.Mat {
	k := 3
	if width > 1150 {
		k = 5
	}
	if k != d.kSize {
		d.kernel.Close()
		d.kernel = gocv.GetStructuringElement(gocv.MorphRect, image.Pt(k, k))
		d.kSize = k
	}
	return d.kernel
}

// hsvRange masks pixels inside the color's HSV box. Hue is a circle (0-180 in
// OpenCV), so a lower hue above the upper one means the range wraps: red is
// 170 → 10, matched as 170-180 plus 0-10.
func (d *Detector) hsvRange(c settings.Color, dst *gocv.Mat) {
	hueRange := func(loHue, hiHue int, dst *gocv.Mat) {
		lo := gocv.NewScalar(float64(loHue), float64(c.HSVLower[1]), float64(c.HSVLower[2]), 0)
		hi := gocv.NewScalar(float64(hiHue), float64(c.HSVUpper[1]), float64(c.HSVUpper[2]), 0)
		gocv.InRangeWithScalar(d.hsv, lo, hi, dst)
	}
	if c.HSVLower[0] <= c.HSVUpper[0] {
		hueRange(c.HSVLower[0], c.HSVUpper[0], dst)
		return
	}
	hueRange(c.HSVLower[0], 180, dst)
	hueRange(0, c.HSVUpper[0], &d.wrap)
	gocv.BitwiseOr(*dst, d.wrap, dst)
}

// labRange approximates a Delta-E match with a box in OpenCV's 8-bit LAB
// space (L scaled 0-255, a/b offset by 128), as v1 did. Lightness gets a
// narrower window so shading matters less than hue.
func (d *Detector) labRange(c settings.Color, dst *gocv.Mat) {
	t := c.LAB.Target
	tl, ta, tb := t[0]*255/100, t[1]+128, t[2]+128
	tol := c.LAB.DeltaE * 2
	tolL := tol * c.LAB.LightnessWeight
	clamp := func(v float64) float64 { return math.Max(0, math.Min(255, v)) }
	lo := gocv.NewScalar(clamp(tl-tolL), clamp(ta-tol), clamp(tb-tol), 0)
	hi := gocv.NewScalar(clamp(tl+tolL), clamp(ta+tol), clamp(tb+tol), 0)
	gocv.InRangeWithScalar(d.lab, lo, hi, dst)
}

// blobs extracts contours in the working image and scales them back up by
// up (1/downscale) into original-frame pixels.
func blobs(mask gocv.Mat, color string, minArea, maxArea, up float64) []scene.Blob {
	contours := gocv.FindContours(mask, gocv.RetrievalExternal, gocv.ChainApproxSimple)
	defer contours.Close()
	var out []scene.Blob
	for i := 0; i < contours.Size(); i++ {
		c := contours.At(i)
		area := gocv.ContourArea(c)
		if area < minArea || area > maxArea {
			continue
		}
		r := gocv.BoundingRect(c)
		shape := scene.Measure(c.ToPoints(), r)
		if up != 1 {
			r = image.Rect(int(float64(r.Min.X)*up), int(float64(r.Min.Y)*up),
				int(math.Ceil(float64(r.Max.X)*up)), int(math.Ceil(float64(r.Max.Y)*up)))
		}
		out = append(out, scene.Blob{Color: color, Rect: r, Area: area * up * up, Shape: shape})
	}
	return out
}
