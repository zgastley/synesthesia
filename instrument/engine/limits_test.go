// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"image"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// Moving a size limit past something that's playing stops it, and moving it
// back lets it play again.
func TestSizeLimitsReachWhatIsPlaying(t *testing.T) {
	for _, c := range []struct {
		name   string
		change func(*settings.Detection)
	}{
		{"largest", func(d *settings.Detection) { d.MaxArea = 0.01 }},
		{"smallest", func(d *settings.Detection) { d.MinArea = 0.03 }}, // the object is over half of this
	} {
		for _, steady := range []bool{false, true} {
			if steady && c.name == "largest" {
				continue // nothing in a still picture is too large
			}
			s := settings.Defaults()
			s.Colors = []settings.Color{{Name: "Red", Enabled: true, Port: "red"}}
			store := settings.NewStore(s, "")
			e := New(store, &noteCounter{n: map[uint8]int{}})
			e.Steady = steady
			now := time.Now()
			look := func(frames int) int {
				for range frames {
					now = now.Add(33 * time.Millisecond)
					e.Process(scene.Frame{Time: now, Width: 1000, Height: 1000, Blobs: []scene.Blob{
						{Color: "Red", Rect: image.Rect(400, 400, 541, 541), Area: 20000}, // 2%
					}}, now)
				}
				return len(e.Objects())
			}
			if look(10) != 1 {
				t.Fatalf("%s: nothing to start with", c.name)
			}
			was := store.Get().Detection
			store.Update(func(s *settings.Settings) { c.change(&s.Detection) })
			if n := look(1); n != 0 {
				t.Errorf("%s (steady %v): still playing after the limit moved", c.name, steady)
			}
			if n := look(30); n != 0 {
				t.Errorf("%s (steady %v): came back over the limit", c.name, steady)
			}
			store.Update(func(s *settings.Settings) { s.Detection = was })
			if look(10) != 1 {
				t.Errorf("%s (steady %v): didn't come back", c.name, steady)
			}
		}
	}
}
