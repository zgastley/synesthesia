// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package replay

import (
	"image"
	"path/filepath"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
)

func TestRoundTrip(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s.jsonl")
	rec, err := Create(path)
	if err != nil {
		t.Fatal(err)
	}
	t0 := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	want := []scene.Frame{
		{Time: t0, Width: 640, Height: 480, Blobs: []scene.Blob{{Color: "Red", Rect: image.Rect(1, 2, 30, 40), Area: 900}}},
		{Time: t0.Add(16 * time.Millisecond), Width: 640, Height: 480},
	}
	for _, f := range want {
		if err := rec.Write(f); err != nil {
			t.Fatal(err)
		}
	}
	if err := rec.Close(); err != nil {
		t.Fatal(err)
	}
	got, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || !got[0].Time.Equal(t0) || got[0].Blobs[0] != want[0].Blobs[0] || len(got[1].Blobs) != 0 {
		t.Fatalf("round trip mismatch: %+v", got)
	}
}
