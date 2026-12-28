// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package wires

import (
	"testing"
	"time"
)

// The song's wires go on top of a layer's: loudness multiplies, the rest is
// the song's where it has any.
func TestUnder(t *testing.T) {
	at := func(v float64) *float64 { return &v }
	own := Controls{Colors: map[string]Levels{"Red": {Loudness: at(0.5), Bend: at(0.2)}}, Echo: at(0.1)}
	got := own.Under(Controls{Colors: map[string]Levels{"Red": {Loudness: at(0.5), Pitch: at(1)}, "Blue": {Brightness: at(0.3)}}, Chords: true, ChordStep: 2})
	red, blue := got.Colors["Red"], got.Colors["Blue"]
	if *red.Loudness != 0.25 || *red.Bend != 0.2 || *red.Pitch != 1 || *blue.Brightness != 0.3 {
		t.Fatalf("red %v %v %v, blue %v", *red.Loudness, *red.Bend, *red.Pitch, *blue.Brightness)
	}
	if *got.Echo != 0.1 || !got.Chords || got.ChordStep != 2 {
		t.Fatalf("echo %v, chords %v %d", *got.Echo, got.Chords, got.ChordStep)
	}
	if *own.Colors["Red"].Loudness != 0.5 || len(own.Colors) != 1 {
		t.Fatal("it changed the layer's own")
	}
}

// Loudness for all reaches a layer's colors once, not again through the layer.
func TestWhole(t *testing.T) {
	r := NewRig()
	r.Whole = []string{"Layer 1"}
	colors := []string{"Layer 1", "Layer 1 Red"}
	now := time.Now()
	var c Controls
	for range 200 {
		now = now.Add(30 * time.Millisecond)
		c = r.Step(now, "wave(4) -> all.loudness 0.5..0.5", colors, nil, 1, 1000)
	}
	if c.Colors["Layer 1"].Loudness != nil || c.Loudness == nil || *c.Loudness != 0.5 {
		t.Fatal("the layer got it too")
	}
	if got := c.Colors["Layer 1"].Under(c.Colors["Layer 1 Red"]); got.Loudness == nil || *got.Loudness != 0.5 {
		t.Fatalf("Red is at %v", got.Loudness)
	}
}
