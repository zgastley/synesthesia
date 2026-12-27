// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package camera finds the cameras OpenCV can open and takes small snapshots
// of them, so the UI can show which index is which. OpenCV numbers cameras
// in its own order, which doesn't reliably match the names macOS lists, so
// snapshots, not names, identify a camera.
package camera

import (
	"encoding/base64"
	"encoding/json"
	"image"
	"os/exec"
	"sync"
	"time"

	"gocv.io/x/gocv"
)

// Info describes one camera index.
type Info struct {
	Index  int    `json:"index"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Active bool   `json:"active"`          // the camera in use
	Thumb  string `json:"thumb,omitempty"` // JPEG data URL
}

const thumbWidth = 240

// Snapshot keeps a thumbnail of the live camera, so listing cameras never
// reopens the one in use. Safe for concurrent use.
type Snapshot struct {
	mu    sync.Mutex
	thumb string
	w, h  int
}

// Update stores a thumbnail of img (the live camera's frame).
func (s *Snapshot) Update(img gocv.Mat) {
	thumb := encodeThumb(img)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.thumb, s.w, s.h = thumb, img.Cols(), img.Rows()
}

// Clear forgets the thumbnail, e.g. when the camera stops working.
func (s *Snapshot) Clear() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.thumb, s.w, s.h = "", 0, 0
}

// Get returns the latest thumbnail and the camera's frame size.
func (s *Snapshot) Get() (thumb string, w, h int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.thumb, s.w, s.h
}

// Probe opens camera indices 0..count-1 (except skip, the one in use), and
// returns those that deliver a frame, each with a thumbnail. It takes a few
// seconds: each camera has to start up.
func Probe(count, skip int) []Info {
	var found []Info
	for i := range count {
		if i == skip {
			continue
		}
		if info, ok := probeOne(i); ok {
			found = append(found, info)
		}
	}
	return found
}

func probeOne(index int) (Info, bool) {
	cam, err := gocv.OpenVideoCapture(index)
	if err != nil {
		if cam != nil {
			cam.Close() // gocv returns an allocated capture even on failure
		}
		return Info{}, false
	}
	defer cam.Close()
	img := gocv.NewMat()
	defer img.Close()
	// Cameras often hand back a few dark frames while they start; keep the
	// last of several reads.
	ok := false
	deadline := time.Now().Add(2 * time.Second)
	for n := 0; n < 8 && time.Now().Before(deadline); n++ {
		if cam.Read(&img) && !img.Empty() {
			ok = true
		}
	}
	if !ok {
		return Info{}, false
	}
	return Info{Index: index, Width: img.Cols(), Height: img.Rows(), Thumb: encodeThumb(img)}, true
}

func encodeThumb(img gocv.Mat) string {
	if img.Empty() {
		return ""
	}
	small := gocv.NewMat()
	defer small.Close()
	h := img.Rows() * thumbWidth / max(img.Cols(), 1)
	gocv.Resize(img, &small, image.Pt(thumbWidth, max(h, 1)), 0, 0, gocv.InterpolationArea)
	buf, err := gocv.IMEncode(gocv.JPEGFileExt, small)
	if err != nil {
		return ""
	}
	defer buf.Close()
	return "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(buf.GetBytes())
}

// Names lists the cameras macOS knows about, for reference. Their order is
// not OpenCV's index order.
func Names() []string {
	out, err := exec.Command("system_profiler", "-json", "SPCameraDataType").Output()
	if err != nil {
		return nil
	}
	var data struct {
		Cameras []struct {
			Name string `json:"_name"`
		} `json:"SPCameraDataType"`
	}
	if json.Unmarshal(out, &data) != nil {
		return nil
	}
	var names []string
	for _, c := range data.Cameras {
		names = append(names, c.Name)
	}
	return names
}
