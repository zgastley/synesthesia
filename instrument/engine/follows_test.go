// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"testing"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// A layer that follows leaves the shared clock and the beat to the one that leads.
func TestFollowingEngineLeavesTempoAndBeat(t *testing.T) {
	play := func(follows bool) (float64, int) {
		r := bandRig(t, func(s *settings.Settings) { s.Beat.Style = "house" })
		r.eng.Clock.SetBPM(t0, 100)
		r.eng.Follows = follows
		r.run(seconds(2), func(int) []scene.Blob { return []scene.Blob{blob("Blue", 0.2, 0.5, 150)} })
		if len(notesOn(r, "Blue")) == 0 {
			t.Fatalf("follows=%v: the layer itself is silent", follows)
		}
		return r.eng.Clock.BPM(), len(notesOn(r, r.store.Get().Beat.Port))
	}
	if bpm, beats := play(false); bpm != 120 || beats == 0 {
		t.Fatalf("leading: %v BPM and %d beat notes; want its own 120 and some", bpm, beats)
	}
	if bpm, beats := play(true); bpm != 100 || beats != 0 {
		t.Fatalf("following: %v BPM and %d beat notes; want the clock's 100 and none", bpm, beats)
	}
}
