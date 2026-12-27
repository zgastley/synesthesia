// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package camera

import (
	"fmt"
	"time"

	"gocv.io/x/gocv"

	"github.com/zgastley/synesthesia/instrument/settings"
)

// Source is an open camera. *gocv.VideoCapture implements it.
type Source interface {
	Read(*gocv.Mat) bool
	Close() error
}

const (
	// deadAfter is how long a camera may deliver nothing before it counts as
	// gone; cameras drop the odd frame, and are slow to start.
	deadAfter  = 1 * time.Second
	startGrace = 5 * time.Second
	// reopenEvery is the pause between attempts to open a camera that failed.
	reopenEvery = 2 * time.Second
)

// Feed reads frames from whichever camera the settings ask for. A camera that
// can't be opened or stops delivering is a state it recovers from by
// retrying, never an error that ends the app. Not safe for concurrent use.
type Feed struct {
	Open        func(settings.Camera) (Source, error)
	Interrupted func()            // the picture stopped: camera switched or lost
	Note        func(note string) // a problem to show the player; "" = resolved

	src      Source
	cfg      settings.Camera // what src was opened with, or last tried
	tried    bool
	nextTry  time.Time
	deadline time.Time // no frame by then: the camera is gone
	note     string
}

// Read gets the next frame from the camera cfg describes, (re)opening it as
// needed. It returns false when there's no frame right now; call it again
// shortly.
func (f *Feed) Read(now time.Time, cfg settings.Camera, img *gocv.Mat) bool {
	if f.tried && cfg != f.cfg {
		if f.src != nil {
			f.drop()
		}
		f.nextTry = time.Time{} // a new choice is tried right away
	}
	if f.src == nil {
		if now.Before(f.nextTry) {
			return false
		}
		f.cfg, f.tried = cfg, true
		src, err := f.Open(cfg)
		if err != nil {
			f.nextTry = now.Add(reopenEvery)
			f.setNote(err.Error())
			return false
		}
		f.src = src
		f.deadline = now.Add(startGrace)
	}
	if f.src.Read(img) && !img.Empty() {
		f.deadline = now.Add(deadAfter)
		f.setNote("")
		return true
	}
	if !now.Before(f.deadline) {
		f.drop()
		f.nextTry = now.Add(reopenEvery)
		f.setNote(fmt.Sprintf("camera %d stopped sending pictures; is it unplugged?", cfg.Index))
	}
	return false
}

// Close releases the camera.
func (f *Feed) Close() {
	if f.src != nil {
		f.src.Close()
		f.src = nil
	}
}

func (f *Feed) drop() {
	f.Close()
	f.Interrupted()
}

// setNote reports a note only when it changes, so retries don't spam the log.
func (f *Feed) setNote(note string) {
	if note != f.note {
		f.note = note
		f.Note(note)
	}
}
