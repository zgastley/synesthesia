// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package camera

import (
	"errors"
	"testing"
	"time"

	"gocv.io/x/gocv"

	"github.com/zgastley/synesthesia/instrument/settings"
)

type fakeCam struct{ dead, closed bool }

func (c *fakeCam) Read(img *gocv.Mat) bool {
	if c.dead {
		return false
	}
	if img.Empty() {
		*img = gocv.NewMatWithSize(2, 2, gocv.MatTypeCV8UC3)
	}
	return true
}
func (c *fakeCam) Close() error { c.closed = true; return nil }

// rig is a feed over fake cameras; indices missing from cams fail to open.
type rig struct {
	Feed
	cams        map[int]*fakeCam
	opens       int
	interrupted int
	notes       []string
	img         gocv.Mat
}

func newRig(t *testing.T, cams map[int]*fakeCam) *rig {
	r := &rig{cams: cams, img: gocv.NewMat()}
	r.Open = func(c settings.Camera) (Source, error) {
		r.opens++
		if cam := r.cams[c.Index]; cam != nil {
			return cam, nil
		}
		return nil, errors.New("can't open")
	}
	r.Interrupted = func() { r.interrupted++ }
	r.Note = func(n string) { r.notes = append(r.notes, n) }
	t.Cleanup(func() { r.img.Close() })
	return r
}

var t0 = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func TestFeedSurvivesCameraThatWontOpen(t *testing.T) {
	r := newRig(t, map[int]*fakeCam{0: {}})
	bad, good := settings.Camera{Index: 3}, settings.Camera{Index: 0}
	for ms := 0; ms < 1900; ms += 20 {
		if r.Read(t0.Add(time.Duration(ms)*time.Millisecond), bad, &r.img) {
			t.Fatal("got a frame from a camera that doesn't exist")
		}
	}
	if r.opens != 1 || len(r.notes) != 1 {
		t.Fatalf("want one attempt and one note within the retry pause; opens=%d notes=%q", r.opens, r.notes)
	}
	// Choosing a working camera takes effect at once and clears the note.
	if !r.Read(t0.Add(1900*time.Millisecond), good, &r.img) {
		t.Fatal("switching to a working camera should give a frame right away")
	}
	if r.notes[len(r.notes)-1] != "" {
		t.Fatalf("note not cleared: %q", r.notes)
	}
}

func TestFeedSilencesAndRecoversWhenUnplugged(t *testing.T) {
	cam := &fakeCam{}
	r := newRig(t, map[int]*fakeCam{0: cam})
	cfg := settings.Camera{}
	r.Read(t0, cfg, &r.img)

	cam.dead = true
	r.Read(t0.Add(500*time.Millisecond), cfg, &r.img)
	if r.interrupted != 0 {
		t.Fatal("a brief dropout shouldn't silence the music")
	}
	r.Read(t0.Add(1100*time.Millisecond), cfg, &r.img)
	if r.interrupted != 1 || !cam.closed {
		t.Fatalf("a dead camera should be closed and notes silenced; interrupted=%d closed=%v", r.interrupted, cam.closed)
	}

	r.cams[0] = &fakeCam{} // plugged back in
	if !r.Read(t0.Add(3200*time.Millisecond), cfg, &r.img) {
		t.Fatal("should reopen by itself")
	}
	if r.notes[len(r.notes)-1] != "" {
		t.Fatalf("note not cleared: %q", r.notes)
	}
}

func TestFeedSwitchInterrupts(t *testing.T) {
	a, b := &fakeCam{}, &fakeCam{}
	r := newRig(t, map[int]*fakeCam{0: a, 1: b})
	r.Read(t0, settings.Camera{Index: 0}, &r.img)
	r.Read(t0, settings.Camera{Index: 1}, &r.img)
	if !a.closed || b.closed || r.interrupted != 1 {
		t.Fatalf("a.closed=%v b.closed=%v interrupted=%d", a.closed, b.closed, r.interrupted)
	}
}
