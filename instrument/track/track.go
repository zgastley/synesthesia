// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package track turns per-frame blobs into objects with stable identities and
// motion. An object must be seen for ConfirmFrames frames in a row before it
// exists, and missing for LostFrames before it's gone, so a blob wobbling at
// the detection threshold produces one object, not a flicker.
//
// Positions, areas and speeds are normalized to the frame (0..1, fractions of
// frame area, frame-widths per second) so nothing downstream depends on camera
// resolution.
package track

import (
	"image"
	"math"
	"sort"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
)

// Object is one physical object being followed. Values are snapshots; the
// tracker never hands out pointers to its internal state.
type Object struct {
	ID    uint64
	Color string
	Rect  image.Rectangle // pixels, for drawing
	X, Y  float64         // centroid, 0..1 of frame width/height (smoothed: box edges jitter)
	Area  float64         // fraction of frame area
	VX    float64         // velocity, frame-widths/sec (EMA-smoothed)
	VY    float64         // frame-heights/sec
	Speed float64         // |(VX, VY)|
	Born  time.Time       // when it was confirmed
	Shape *scene.Shape    // its outline, if that could be seen
}

// EventKind is a lifecycle transition.
type EventKind int

const (
	Appeared EventKind = iota // confirmed this frame
	Gone                      // missing for LostFrames; Object is its last state
)

// Event reports an object appearing or leaving.
type Event struct {
	Kind   EventKind
	Object Object
}

// Config tunes the tracker. Zero values fall back to defaults.
type Config struct {
	ConfirmFrames int     // frames seen before Appeared (default 3)
	LostFrames    int     // frames missing before Gone (default 5)
	MaxMatchDist  float64 // max centroid jump per frame, fraction of frame width (default 0.12)
	Smoothing     float64 // velocity EMA alpha 0..1, higher = snappier (default 0.4)
	PosSmoothing  float64 // position EMA alpha 0..1 (default 0.5); 1 = raw box centers
	// MinArea (fraction of the frame) is the size a blob needs to become a
	// new object. Existing objects keep matching smaller blobs (the detector
	// passes down to half of it), so an object hovering at the threshold
	// doesn't blink in and out as a stream of new objects.
	MinArea float64
	// Apart says every blob is a thing of its own, as shapes in a drawing are.
	Apart bool
}

func (c Config) withDefaults() Config {
	if c.ConfirmFrames <= 0 {
		c.ConfirmFrames = 3
	}
	if c.LostFrames <= 0 {
		c.LostFrames = 5
	}
	if c.MaxMatchDist <= 0 {
		c.MaxMatchDist = 0.12
	}
	if c.Smoothing <= 0 || c.Smoothing > 1 {
		c.Smoothing = 0.4
	}
	if c.PosSmoothing <= 0 || c.PosSmoothing > 1 {
		c.PosSmoothing = 0.5
	}
	return c
}

type track struct {
	obj       Object
	rawX      float64 // last unsmoothed center, for velocity
	rawY      float64
	hits      int // frames matched while tentative (single dropouts don't reset it)
	misses    int // consecutive frames missed
	confirmed bool
	lastSeen  time.Time
}

// Tracker follows objects across frames. Not safe for concurrent use; the
// engine owns it.
type Tracker struct {
	nextID uint64
	tracks []*track
}

// New returns an empty tracker.
func New() *Tracker { return &Tracker{} }

// Update matches a frame's blobs to existing objects (same color, nearest
// first) and returns Appeared/Gone events. Call it for every frame, including
// frames with no blobs, so misses accumulate.
func (t *Tracker) Update(f scene.Frame, cfg Config) []Event {
	cfg = cfg.withDefaults()
	w, h := float64(max(f.Width, 1)), float64(max(f.Height, 1))
	frameArea := w * h
	// Pieces of one surface (soft-lit skin breaking up inside a face) aren't
	// separate objects.
	if !cfg.Apart {
		f.Blobs = AbsorbFragments(f.Blobs)
	}

	// Candidate matches: same color, and either near (allowing bigger
	// objects to move or resize more) or overlapping the object's box, since
	// a box that changes size moves its center without the object moving.
	type cand struct {
		ti, bi int
		cost   float64
	}
	var cands []cand
	for ti, tr := range t.tracks {
		reach := max(cfg.MaxMatchDist, 0.5*math.Hypot(float64(tr.obj.Rect.Dx())/w, float64(tr.obj.Rect.Dy())/w))
		for bi, b := range f.Blobs {
			if b.Color != tr.obj.Color {
				continue
			}
			bx, by := b.Center()
			d := math.Hypot(bx/w-tr.obj.X, (by/h-tr.obj.Y)*h/w)
			iou := IoU(tr.obj.Rect, b.Rect)
			if d <= reach || iou >= 0.2 {
				cands = append(cands, cand{ti, bi, d - 0.5*iou})
			}
		}
	}
	sort.Slice(cands, func(i, j int) bool { return cands[i].cost < cands[j].cost })

	var events []Event
	matchedT := make([]bool, len(t.tracks))
	matchedB := make([]bool, len(f.Blobs))
	for _, c := range cands {
		if matchedT[c.ti] || matchedB[c.bi] {
			continue
		}
		matchedT[c.ti], matchedB[c.bi] = true, true
		tr, b := t.tracks[c.ti], f.Blobs[c.bi]
		bx, by := b.Center()
		x, y := bx/w, by/h
		if dt := f.Time.Sub(tr.lastSeen).Seconds(); dt > 1e-4 {
			a := cfg.Smoothing
			tr.obj.VX = a*(x-tr.rawX)/dt + (1-a)*tr.obj.VX
			tr.obj.VY = a*(y-tr.rawY)/dt + (1-a)*tr.obj.VY
			tr.obj.Speed = math.Hypot(tr.obj.VX, tr.obj.VY)
		}
		tr.rawX, tr.rawY = x, y
		p := cfg.PosSmoothing
		tr.obj.X, tr.obj.Y = p*x+(1-p)*tr.obj.X, p*y+(1-p)*tr.obj.Y
		// Size is smoothed: box edges jitter frame to frame, and size sets
		// loudness and octave.
		tr.obj.Rect = b.Rect
		if b.Shape != nil {
			tr.obj.Shape = b.Shape
		}
		tr.obj.Area = areaSmoothing*(b.Area/frameArea) + (1-areaSmoothing)*tr.obj.Area
		tr.lastSeen = f.Time
		tr.misses = 0
		tr.hits++
		if !tr.confirmed && tr.hits >= cfg.ConfirmFrames {
			events = append(events, t.confirm(tr, f.Time))
		}
	}

	// Unmatched tracks miss; unmatched blobs start new tentative tracks.
	kept := t.tracks[:0]
	for ti, tr := range t.tracks {
		if !matchedT[ti] {
			// A single dropped frame pauses a tentative object's count rather
			// than resetting it, so a blob flickering at the threshold still
			// confirms; two in a row and it was never real.
			tr.misses++
			if tr.confirmed && tr.misses >= cfg.LostFrames {
				events = append(events, Event{Kind: Gone, Object: tr.obj})
				continue
			}
			// A tentative track that loses its blob dies quietly.
			if !tr.confirmed && tr.misses >= 2 {
				continue
			}
		}
		kept = append(kept, tr)
	}
	t.tracks = kept

	for bi, b := range f.Blobs {
		if matchedB[bi] || !cfg.Apart && t.insideExisting(b) || b.Area/frameArea < cfg.MinArea {
			continue
		}
		bx, by := b.Center()
		t.nextID++
		tr := &track{
			rawX: bx / w, rawY: by / h,
			obj:      Object{ID: t.nextID, Color: b.Color, Rect: b.Rect, X: bx / w, Y: by / h, Area: b.Area / frameArea, Shape: b.Shape},
			hits:     1,
			lastSeen: f.Time,
		}
		t.tracks = append(t.tracks, tr)
		if cfg.ConfirmFrames <= 1 {
			events = append(events, t.confirm(tr, f.Time))
		}
	}
	return events
}

// Dismiss ends the objects that no longer qualify, at once, and returns their
// Gone events. Update alone keeps an object it already has through changes that
// a new one wouldn't pass, which is right until the player moves the limit.
func (t *Tracker) Dismiss(unfit func(Object) bool) []Event {
	var events []Event
	kept := t.tracks[:0]
	for _, tr := range t.tracks {
		if !unfit(tr.obj) {
			kept = append(kept, tr)
		} else if tr.confirmed {
			events = append(events, Event{Kind: Gone, Object: tr.obj})
		}
	}
	t.tracks = kept
	return events
}

// areaSmoothing is the EMA weight of a new size measurement.
const areaSmoothing = 0.3

// insideExisting reports whether an unmatched blob's center is inside a
// confirmed object of the same color: a fragment of it, not a new object.
func (t *Tracker) insideExisting(b scene.Blob) bool {
	cx, cy := b.Center()
	p := image.Pt(int(cx), int(cy))
	for _, tr := range t.tracks {
		if tr.confirmed && tr.obj.Color == b.Color && p.In(tr.obj.Rect) && tr.obj.Rect.Dx()*tr.obj.Rect.Dy() > b.Rect.Dx()*b.Rect.Dy() {
			return true
		}
	}
	return false
}

// AbsorbFragments drops blobs that lie mostly (70%+ of their box) inside the
// box of a bigger blob of the same color: pieces of one surface, not
// separate objects.
func AbsorbFragments(blobs []scene.Blob) []scene.Blob {
	order := make([]int, len(blobs))
	for i := range order {
		order[i] = i
	}
	sort.SliceStable(order, func(i, j int) bool { return blobs[order[i]].Area > blobs[order[j]].Area })
	var kept []scene.Blob
	for _, i := range order {
		b := blobs[i]
		inside := false
		for _, k := range kept {
			if k.Color != b.Color || k.Area < 1.5*b.Area {
				continue
			}
			in := k.Rect.Intersect(b.Rect)
			if float64(area(in)) >= 0.7*float64(area(b.Rect)) {
				inside = true
				break
			}
		}
		if !inside {
			kept = append(kept, b)
		}
	}
	return kept
}

// IoU is the overlap of two boxes: intersection over union, 0..1.
func IoU(a, b image.Rectangle) float64 {
	in := area(a.Intersect(b))
	if in == 0 {
		return 0
	}
	return float64(in) / float64(area(a)+area(b)-in)
}

func area(r image.Rectangle) int { return r.Dx() * r.Dy() }

func (t *Tracker) confirm(tr *track, now time.Time) Event {
	tr.confirmed = true
	tr.obj.Born = now
	return Event{Kind: Appeared, Object: tr.obj}
}

// Objects returns snapshots of all confirmed objects, oldest first.
func (t *Tracker) Objects() []Object {
	out := make([]Object, 0, len(t.tracks))
	for _, tr := range t.tracks {
		if tr.confirmed {
			out = append(out, tr.obj)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// Reset forgets every object without emitting events.
func (t *Tracker) Reset() { t.tracks = nil }
