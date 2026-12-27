// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package pixels

import (
	"errors"
	"math"
	"slices"
	"time"

	"github.com/zgastley/synesthesia/instrument/settings"
)

// Reasons a color can't be taught. The text is shown to the player.
var (
	ErrTooGray    = errors.New("That's too gray to follow. Try something with a stronger color.")
	ErrTooDark    = errors.New("That's too dark to follow. Try more light, or something brighter.")
	ErrEverywhere = errors.New("Too much of the picture is that color. Try something that stands out from the background.")
)

const (
	minLearnSat = 70   // below this a color is too close to gray to tell apart
	minLearnVal = 45   // below this it's too close to black
	maxCover    = 0.35 // a taught color matching more of the picture than this is background
	sameHue     = 5    // hues this close (of 180) are the same color
)

// Learn makes a color from what's at (x, y) in an RGBA picture, so a player
// can teach the instrument an object by tapping it. The color matches the
// object's hue closely but allows for a lot of light and shade. Name, port
// and role are left for the caller.
func Learn(rgba []uint8, w, h, x, y int) (settings.Color, error) {
	if w <= 0 || h <= 0 || len(rgba) < 4*w*h {
		return settings.Color{}, ErrTooDark
	}
	// A patch around the point, about 2% of the picture's width.
	r := max(2, w/80)
	var hues, sats, vals []int
	var red, green, blue []int
	for py := max(0, y-r); py <= min(h-1, y+r); py++ {
		for px := max(0, x-r); px <= min(w-1, x+r); px++ {
			p := rgba[4*(py*w+px):]
			ph, ps, pv := toHSV(p[0], p[1], p[2])
			hues, sats, vals = append(hues, int(ph)), append(sats, int(ps)), append(vals, int(pv))
			red, green, blue = append(red, int(p[0])), append(green, int(p[1])), append(blue, int(p[2]))
		}
	}
	if len(hues) == 0 {
		return settings.Color{}, ErrTooDark
	}
	sat, val := median(sats), median(vals)
	if val < minLearnVal {
		return settings.Color{}, ErrTooDark
	}
	if sat < minLearnSat {
		return settings.Color{}, ErrTooGray
	}
	hue, spread := hueCenter(hues)
	width := max(7, min(13, spread+5))
	c := settings.Color{
		Enabled: true, Method: "hsv",
		RGB:      [3]int{median(red), median(green), median(blue)},
		HSVLower: [3]int{wrapHue(hue - width), max(50, sat*45/100), max(35, val*35/100)},
		HSVUpper: [3]int{wrapHue(hue + width), 255, 255},
	}
	if coverage(rgba, w, h, c) > maxCover {
		return settings.Color{}, ErrEverywhere
	}
	return c, nil
}

// Match returns the index of the color that c is a re-teaching of, or -1.
func Match(colors []settings.Color, c settings.Color) int {
	for i, o := range colors {
		if d := hueDiff(rangeCenter(o), rangeCenter(c)); d >= -sameHue && d <= sameHue {
			return i
		}
	}
	return -1
}

// Separate narrows c and its neighbors in place where their hues overlap, so
// no pixel counts as two colors. Each keeps the hues nearer to it.
func Separate(colors []settings.Color, c *settings.Color) {
	for i := range colors {
		o := &colors[i]
		d := hueDiff(rangeCenter(*c), rangeCenter(*o)) // o is d further round than c
		below, above := c, o
		if d < 0 {
			below, above = o, c
		}
		gap := hueDiff(below.HSVUpper[0], above.HSVLower[0])
		if gap > 0 {
			continue
		}
		mid := wrapHue(rangeCenter(*below) + hueDiff(rangeCenter(*below), rangeCenter(*above))/2)
		below.HSVUpper[0], above.HSVLower[0] = mid, wrapHue(mid+1)
	}
}

// HueName is a plain name for a color's hue.
func HueName(c settings.Color) string {
	h := rangeCenter(c)
	for _, n := range []struct {
		upTo int
		name string
	}{{7, "Red"}, {21, "Orange"}, {34, "Yellow"}, {80, "Green"}, {98, "Teal"}, {128, "Blue"}, {149, "Purple"}, {169, "Pink"}} {
		if h <= n.upTo {
			return n.name
		}
	}
	return "Red"
}

func coverage(rgba []uint8, w, h int, c settings.Color) float64 {
	s := settings.Defaults()
	s.Colors = []settings.Color{c}
	s.Detection.ProcessWidth = 0
	s.Detection.MinArea, s.Detection.MaxArea = 0, 1
	var d Detector
	d.Detect(rgba, w, h, time.Time{}, &s)
	n := 0
	for _, m := range d.mask {
		n += int(m & 1)
	}
	return float64(n) / float64(w*h)
}

// hueCenter is the hues' average direction round the circle, and how far
// from it 80% of them stay.
func hueCenter(hues []int) (center, spread int) {
	var x, y float64
	for _, h := range hues {
		a := float64(h) * math.Pi / 90
		x, y = x+math.Cos(a), y+math.Sin(a)
	}
	center = wrapHue(int(math.Round(math.Atan2(y, x) * 90 / math.Pi)))
	off := make([]int, len(hues))
	for i, h := range hues {
		off[i] = max(hueDiff(center, h), -hueDiff(center, h))
	}
	slices.Sort(off)
	return center, off[len(off)*8/10]
}

// rangeCenter is the middle of a color's hue range.
func rangeCenter(c settings.Color) int {
	return wrapHue(c.HSVLower[0] + wrapHue(c.HSVUpper[0]-c.HSVLower[0])/2)
}

func wrapHue(h int) int { return ((h % 180) + 180) % 180 }

// hueDiff is how far b is round the circle from a, -90 to 89.
func hueDiff(a, b int) int { return wrapHue(b-a+90) - 90 }

func median(v []int) int {
	v = slices.Clone(v)
	slices.Sort(v)
	return v[len(v)/2]
}
