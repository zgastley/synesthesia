// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package replay records detected frames to a JSON-lines file and plays them
// back. A recording captures what the camera saw, not what it played, so the
// same session can be replayed against any settings or code change, in tests
// or live into Ableton.
package replay

import (
	"bufio"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/zgastley/synesthesia/instrument/scene"
)

// Recorder appends frames to a file.
type Recorder struct {
	f   *os.File
	w   *bufio.Writer
	enc *json.Encoder
}

// Create starts a new recording at path, replacing any existing file.
func Create(path string) (*Recorder, error) {
	f, err := os.Create(path)
	if err != nil {
		return nil, err
	}
	w := bufio.NewWriter(f)
	return &Recorder{f: f, w: w, enc: json.NewEncoder(w)}, nil
}

// Write records one frame.
func (r *Recorder) Write(fr scene.Frame) error { return r.enc.Encode(fr) }

// Close flushes and closes the file.
func (r *Recorder) Close() error {
	if err := r.w.Flush(); err != nil {
		r.f.Close()
		return err
	}
	return r.f.Close()
}

// Load reads every frame from a recording. Files ending in .gz are
// decompressed (test fixtures are stored that way).
func Load(path string) ([]scene.Frame, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var r io.Reader = f
	if strings.HasSuffix(path, ".gz") {
		gz, err := gzip.NewReader(f)
		if err != nil {
			return nil, err
		}
		defer gz.Close()
		r = gz
	}
	var frames []scene.Frame
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for line := 1; sc.Scan(); line++ {
		var fr scene.Frame
		if err := json.Unmarshal(sc.Bytes(), &fr); err != nil {
			return nil, fmt.Errorf("%s line %d: %w", path, line, err)
		}
		frames = append(frames, fr)
	}
	return frames, sc.Err()
}
