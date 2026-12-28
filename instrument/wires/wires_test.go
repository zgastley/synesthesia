// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package wires

import (
	"image"
	"math"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/track"
)

var colors = []string{"Red", "Blue", "Light_Gray"}

func TestParse(t *testing.T) {
	list, errs := Parse(`# a rig
red.height -> blue.brightness   # note
RED.Speed->all.loudness .3..1

distance( red , light_gray ) -> echo 1..0
any.across -> red.bend -1..0.5
touch(red, blue) -> chord.next`, colors)
	if len(errs) > 0 {
		t.Fatal(errs)
	}
	want := []Wire{
		{2, Height, "Red", "", Brightness, "Blue", 0, 1, 0, nil},
		{3, Speed, "Red", "", Loudness, All, 0.3, 1, 0, nil},
		{5, Distance, "Red", "Light_Gray", Echo, "", 1, 0, 0, nil},
		{6, Across, Any, "", Bend, "Red", -1, 0.5, 0, nil},
		{7, Touch, "Red", "Blue", NextChord, "", 0, 1, 0, nil},
	}
	if len(list) != len(want) {
		t.Fatalf("got %+v", list)
	}
	for i := range want {
		if !reflect.DeepEqual(list[i], want[i]) {
			t.Errorf("wire %d: got %+v, want %+v", i, list[i], want[i])
		}
	}
}

func TestParseMistakes(t *testing.T) {
	for code, want := range map[string]string{
		"red.height":                                              "arrow",
		"pink.height -> echo":                                     "no color called",
		"red.wiggle -> echo":                                      "isn't an input",
		"red.height -> volume":                                    "isn't an output",
		"red.height -> blue.volume":                               "isn't an output",
		"distance(red, red) -> echo":                              "two different",
		"red.distance -> echo":                                    "two colors",
		"distance(any, red) -> echo":                              "name two colors",
		"all.height -> echo":                                      `use "any"`,
		"red.height -> any.pitch":                                 `use "all"`,
		"red.height -> echo 0..2":                                 "between 0 and 1",
		"red.height -> blue.bend -2..0":                           "between -1 and 1",
		"red.height -> echo ->":                                   "can't read",
		"<script>.height -> echo":                                 "can't read",
		"red.height + -> echo":                                    "can't read",
		"wave(3) * 2 -> echo":                                     "only + works",
		"red.height - blue.height -> echo":                        "only + works",
		"wave(1) + wave(2) + wave(3) + wave(4) + wave(5) -> echo": "only 4 inputs",
		strings.Repeat("x", MaxCode+1):                            "too long",
	} {
		list, errs := Parse(code, colors)
		if len(list) != 0 || len(errs) != 1 || !strings.Contains(errs[0].Text, want) {
			t.Errorf("%.40q: got %v %v, want an error with %q", code, list, errs, want)
		}
	}
	list, errs := Parse("nope\nred.height -> echo", colors)
	if len(list) != 1 || len(errs) != 1 || errs[0].Line != 1 {
		t.Errorf("a mistake should only cost its own line: %v %v", list, errs)
	}
}

func obj(id uint64, color string, x, y float64) track.Object {
	px, py := int(x*1000), int(y*1000)
	return track.Object{ID: id, Color: color, X: x, Y: y, Area: 0.01, Rect: image.Rect(px-50, py-50, px+50, py+50)}
}

func TestRigLevels(t *testing.T) {
	r := NewRig()
	now := time.Unix(0, 0)
	step := func(code string, objs ...track.Object) Controls {
		var c Controls
		for range 60 { // two seconds, long enough to settle
			now = now.Add(33 * time.Millisecond)
			c = r.Step(now, code, colors, objs, 1, 1000)
		}
		return c
	}
	near := func(name string, got *float64, want float64) {
		t.Helper()
		if got == nil || math.Abs(*got-want) > 0.01 {
			t.Errorf("%s: got %v, want %v", name, got, want)
		}
	}
	code := "red.height -> blue.brightness\nred.across -> echo 1..0\nblue.height -> all.loudness"
	c := step(code)
	if c.Echo != nil || c.Colors["Blue"].Brightness != nil {
		t.Error("wires from colors never seen should leave outputs alone")
	}
	c = step(code, obj(1, "Red", 0.2, 0.25))
	near("brightness", c.Colors["Blue"].Brightness, 0.75)
	near("backwards echo", c.Echo, 0.8)
	if c.Colors["Red"].Brightness != nil || c.Tempo != nil {
		t.Error("changed something no wire points at")
	}
	now = now.Add(33 * time.Millisecond)
	near("held for a moment", r.Step(now, code, colors, nil, 1, 1000).Colors["Blue"].Brightness, 0.75)
	if step(code).Colors["Blue"].Brightness != nil {
		t.Error("a wire should let go when its object has left")
	}
	near("two wires average", step("red.across -> tempo\nblue.across -> tempo", obj(1, "Red", 0, 0.5), obj(2, "Blue", 1, 0.5)).Tempo, 0.5)
	near("distance", step("distance(red, blue) -> echo", obj(1, "Red", 0.1, 0.5), obj(2, "Blue", 0.5, 0.5)).Echo, 0.5)
	if step("").Echo != nil {
		t.Error("removing a wire should let go of its output")
	}
}

func TestRigMoments(t *testing.T) {
	r := NewRig()
	now := time.Unix(0, 0)
	run := func(code string, frames int, objs ...track.Object) int {
		var c Controls
		for range frames {
			now = now.Add(33 * time.Millisecond)
			c = r.Step(now, code, colors, objs, 1, 1000)
		}
		return c.ChordStep
	}
	code := "red.appears -> chord.next"
	red := obj(1, "Red", 0.2, 0.5)
	for _, s := range []struct {
		name   string
		frames int
		objs   []track.Object
		want   int
	}{
		{"nothing", 5, nil, 0},
		{"appears", 30, []track.Object{red}, 1},
		{"flickers out", 5, nil, 1},
		{"and back", 5, []track.Object{obj(2, "Red", 0.2, 0.5)}, 1},
		{"gone", 20, nil, 1},
		{"again", 5, []track.Object{red}, 2},
	} {
		if got := run(code, s.frames, s.objs...); got != s.want {
			t.Errorf("%s: %d chord changes, want %d", s.name, got, s.want)
		}
	}
	// An added wire doesn't fire for what's already there.
	if got := run(code+"\nred.leaves -> chord.next", 5, red); got != 2 {
		t.Errorf("editing fired a wire: %d", got)
	}
	r = NewRig()
	code = "touch(red, blue) -> chord.next"
	blueAt := func(x float64) track.Object { return obj(3, "Blue", x, 0.5) }
	for i, s := range []struct {
		x    float64
		want int
	}{{0.6, 0}, {0.3, 1}, {0.33, 1}, {0.3, 1}, {0.6, 1}, {0.25, 2}} {
		if got := run(code, 3, red, blueAt(s.x)); got != s.want {
			t.Errorf("touch step %d: %d, want %d", i, got, s.want)
		}
	}
}

func TestPlayheadWaveAndBPM(t *testing.T) {
	r, now := NewRig(), time.Now()
	step := func(code string) Controls {
		if _, errs := Parse(code, colors); len(errs) > 0 {
			t.Fatalf("%s: %v", code, errs)
		}
		now = now.Add(time.Second)
		return r.Step(now, code, colors, nil, 1, 1000)
	}
	at := func(name string, got *float64, want float64) {
		t.Helper()
		if got == nil || math.Abs(*got-want) > 0.01 {
			t.Errorf("%s: got %v, want %v", name, got, want)
		}
	}
	if step("playhead.across -> echo").Echo != nil {
		t.Error("no playhead, no effect")
	}
	r.Playhead = &Playhead{X: 0.25, Speed: -3}
	at("across", step("playhead.across -> echo").Echo, 0.25)
	at("scratching backwards", step("playhead.speed -> all.brightness 0.5..1").Colors["Red"].Brightness, 1)
	at("wave starts low", step("wave(8) -> echo").Echo, 0)
	r.Beat = 4
	at("and peaks halfway", step("wave(8) -> echo").Echo, 1)
	at("BPM", step("wave(8) -> tempo 80..120").Tempo, 120)
	at("BPM wins over shares", step("wave(8) -> tempo 80..120\nwave(8) -> tempo").Tempo, 120)
	for _, bad := range []string{"playhead.height -> echo", "wave(0) -> echo", "wave -> echo", "red.wave -> echo", "wave(4) -> tempo 5..500", "wave(4) -> echo 0..5"} {
		if _, errs := Parse(bad, colors); len(errs) != 1 {
			t.Errorf("%q should be a mistake", bad)
		}
	}
}

func TestMix(t *testing.T) {
	r, now := NewRig(), time.Now()
	r.Beat = 4 // the wave's peak
	step := func(code string, objs ...track.Object) *float64 {
		if _, errs := Parse(code, colors); len(errs) > 0 {
			t.Fatal(errs)
		}
		now = now.Add(2 * time.Second)
		return r.Step(now, code, colors, objs, 1, 1000).Colors["Red"].Pitch
	}
	code := "wave(8) + red.height -> red.pitch"
	if step(code) != nil {
		t.Error("a mix waits until all its inputs are there")
	}
	if got := step(code, obj(1, "Red", 0.5, 0.5)); got == nil || math.Abs(*got-0.75) > 0.01 {
		t.Errorf("got %v, want the average, 0.75", got)
	}
	if got := step(code, obj(1, "Red", 0.5, 1)); got == nil || math.Abs(*got-0.5) > 0.01 {
		t.Errorf("got %v, want 0.5 with red at the bottom", got)
	}
	if got := step("wave(8) + playhead.across -> red.pitch"); got == nil || math.Abs(*got-1) > 0.01 {
		t.Errorf("got %v, want the wave to go on alone without a photo", got)
	}
}

// Every input goes with every output: a moment is a hit that fades, and a
// level changes the chord when it passes halfway.
func TestHitsAndLevelChords(t *testing.T) {
	colors := []string{"Red", "Blue"}
	r, now := NewRig(), time.Now()
	red := func(y float64) []track.Object {
		return []track.Object{{ID: 1, Color: "Red", X: 0.5, Y: y, Area: 0.05, Rect: image.Rect(400, 400, 500, 500)}}
	}
	code := "red.appears -> blue.brightness\nred.height -> chord.next"
	step := func(objects []track.Object) Controls {
		now = now.Add(20 * time.Millisecond)
		return r.Step(now, code, colors, objects, 1, 1000)
	}
	if b := step(nil).Colors["Blue"].Brightness; b == nil || *b != 0.5 {
		t.Fatalf("at rest: %v, want 0.5 (normal)", b)
	}
	if b := *step(red(0.9)).Colors["Blue"].Brightness; b < 0.95 {
		t.Errorf("as it appears: %.2f, want 1", b)
	}
	var c Controls
	for range 100 {
		c = step(red(0.9))
	}
	if b := *c.Colors["Blue"].Brightness; b > 0.51 {
		t.Errorf("two seconds on: %.2f, want it back at 0.5", b)
	}
	if !c.Chords || c.ChordStep != 0 {
		t.Errorf("low down: chords %v, step %d", c.Chords, c.ChordStep)
	}
	for range 2 {
		for range 50 {
			step(red(0.1))
		}
		for range 50 {
			c = step(red(0.9))
		}
	}
	if c.ChordStep != 2 {
		t.Errorf("raised twice: %d chords, want 2", c.ChordStep)
	}
}

// thickness follows an outline as the line crosses it.
func TestThickness(t *testing.T) {
	var pts []image.Point // a triangle, point up
	for x := range 100 {
		pts = append(pts, image.Pt(x, 99))
	}
	for i := range 100 {
		pts = append(pts, image.Pt(99-i/2, 99-i))
	}
	for i := range 100 {
		pts = append(pts, image.Pt(49-i/2, i))
	}
	box := image.Rect(0, 0, 100, 100)
	o := track.Object{ID: 1, Color: "Red", Area: 0.05, Rect: box.Add(image.Pt(400, 400)), Shape: scene.Measure(pts, box)}
	at := func(x float64) *float64 {
		r := NewRig()
		r.Playhead = &Playhead{X: x}
		return r.Step(time.Now(), "red.thickness -> red.loudness", []string{"Red"}, []track.Object{o}, 1, 1000).Colors["Red"].Loudness
	}
	if edge, middle := *at(0.41), *at(0.45); edge > 0.3 || middle < 0.9 {
		t.Errorf("at the edge %.2f, in the middle %.2f", edge, middle)
	}
	if v := NewRig().Step(time.Now(), "red.thickness -> red.loudness", []string{"Red"}, []track.Object{o}, 1, 1000).Colors["Red"].Loudness; v != nil {
		t.Error("without a line there's nothing to follow")
	}
}

// A wire reads what's there now: once its object goes the reading runs down to
// nothing, though the sound keeps its level a moment, and the next object
// counts afresh.
func TestReadingGoesWithItsObject(t *testing.T) {
	now := time.Unix(0, 0)
	r := NewRig()
	step := func(frames int, objects ...track.Object) (c Controls) {
		for range frames {
			now = now.Add(33 * time.Millisecond)
			c = r.Step(now, "red.height -> all.loudness\nred.height -> chord.next", []string{"Red"}, objects, 1, 640)
		}
		return c
	}
	red := track.Object{ID: 1, Color: "Red", X: 0.5, Y: 0.1, Area: 0.02}
	c := step(20, red)
	if len(c.Readings) != 2 || c.ChordStep != 1 {
		t.Fatalf("in view: %+v, %d chord changes", c.Readings, c.ChordStep)
	}
	if c = step(3); len(c.Readings) != 1 || c.Readings[0].At > 0.4 {
		t.Errorf("a tenth of a second after: %+v, want it on its way down", c.Readings)
	}
	if c = step(13); len(c.Readings) != 0 {
		t.Errorf("gone for half a second, but it reads %+v", c.Readings)
	}
	if l := c.Colors["Red"].Loudness; l == nil || *l > 0.92 {
		t.Error("the sound let go at once")
	}
	red.ID = 2
	if c = step(20, red); c.ChordStep != 2 {
		t.Errorf("%d chord changes after a second red, want 2", c.ChordStep)
	}
}

// Outputs move from one level to the next instead of jumping.
func TestOutputsGlide(t *testing.T) {
	now := time.Unix(0, 0)
	r := NewRig()
	at := func(id uint64, color string, y float64) track.Object {
		return track.Object{ID: id, Color: color, X: 0.5, Y: y, Area: 0.02}
	}
	blue := at(9, "Blue", 0.5)
	code := "red.height -> blue.brightness\nred.height -> red.loudness\nred.height -> echo\nred.height -> red.pitch"
	run := func(frames int, objects ...track.Object) (seen []Controls) {
		for range frames {
			now = now.Add(33 * time.Millisecond)
			seen = append(seen, r.Step(now, code, []string{"Red", "Blue"}, objects, 1, 640))
		}
		return seen
	}
	smooth := func(name string, from, to, end float64, get func(Controls) *float64, seen []Controls) {
		t.Helper()
		was := from
		for i, c := range seen {
			v := end
			if p := get(c); p != nil {
				v = *p
			}
			if math.Abs(v-was) > 0.2 {
				t.Errorf("%s: jumped from %.2f to %.2f in picture %d", name, was, v, i)
			}
			was = v
		}
		if math.Abs(was-to) > 0.03 {
			t.Errorf("%s: ended at %.2f, want %.2f", name, was, to)
		}
	}
	bright := func(c Controls) *float64 { return c.Colors["Blue"].Brightness }
	loud := func(c Controls) *float64 { return c.Colors["Red"].Loudness }
	echo := func(c Controls) *float64 { return c.Echo }
	reads := func(c Controls) *float64 {
		if len(c.Readings) == 0 {
			return nil
		}
		return &c.Readings[0].At
	}
	run(5, blue)
	red := run(30, blue, at(1, "Red", 0.1))
	smooth("a sound that's playing", 0.5, 0.9, 0.5, bright, red)
	smooth("a new sound", 0, 0.9, 1, loud, red)
	smooth("the echo", 0, 0.9, 0, echo, red)
	smooth("the reading", 0, 0.9, 0, reads, red)
	if p := red[0].Colors["Red"].Pitch; p == nil || math.Abs(*p-0.9) > 0.01 {
		t.Error("the pitch should be right from the first note")
	}
	low := run(30, blue, at(2, "Red", 0.8))
	smooth("another object", 0.9, 0.2, 0.5, bright, low)
	smooth("its reading", 0.9, 0.2, 0, reads, low)
	gone := run(70, blue)
	smooth("back to normal", 0.2, 0.5, 0.5, bright, gone)
	smooth("the echo stops", 0.2, 0, 0, echo, gone)
	if gone[69].Echo != nil || bright(gone[69]) != nil {
		t.Error("it should have let go by now")
	}
	red = run(30, blue, at(3, "Red", 0.1))
	code = ""
	smooth("a wire taken out", 0.9, 0.5, 0.5, bright, run(40, blue, at(3, "Red", 0.1)))
}

// What isn't an amount snaps: a drum pattern halfway to another is neither.
func TestChoicesSnap(t *testing.T) {
	now := time.Unix(0, 0)
	r := NewRig()
	step := func(frames int, objects ...track.Object) (c Controls) {
		for range frames {
			now = now.Add(33 * time.Millisecond)
			c = r.Step(now, "red.height -> beat.busy\nred.height -> beat.swing\nred.height -> beat.loudness", []string{"Red"}, objects, 1, 640)
		}
		return c
	}
	check := func(name string, c Controls, want float64) {
		t.Helper()
		if c.Beat.Busy == nil || math.Abs(*c.Beat.Busy-want) > 0.01 || math.Abs(*c.Beat.Swing-want) > 0.01 || math.Abs(c.Readings[0].At-want) > 0.01 {
			t.Errorf("%s: %+v %+v, want %.1f at once", name, c.Beat, c.Readings, want)
		}
		if l := *c.Beat.Loudness; math.Abs(l-want) < 0.05 {
			t.Errorf("%s: the loudness jumped to %.2f", name, l)
		}
	}
	step(2)
	check("appears", step(1, track.Object{ID: 1, Color: "Red", Y: 0.1, Area: 0.02}), 0.9)
	step(30, track.Object{ID: 1, Color: "Red", Y: 0.1, Area: 0.02})
	check("another", step(1, track.Object{ID: 2, Color: "Red", Y: 0.8, Area: 0.02}), 0.2)
	step(30, track.Object{ID: 2, Color: "Red", Y: 0.8, Area: 0.02})
	c := step(1)
	if len(c.Readings) != 1 || c.Beat.Busy == nil {
		t.Errorf("just gone: %+v, want only the loudness still reading, and no gap for a flicker", c)
	}
	if c = step(14); c.Beat.Busy != nil {
		t.Error("half a second later the beat should be back to its own setting")
	}
}

// every(4) is a hit each time 4 beats have gone by, a little early so that what
// it sets off lands on the beat, and never because the clock jumped.
func TestEvery(t *testing.T) {
	r, now := NewRig(), time.Unix(0, 0)
	r.Ahead = 0.1
	code := "every(4) -> chord.next\nevery(4) -> beat.glitch"
	step := func(beat float64) Controls {
		now = now.Add(33 * time.Millisecond)
		r.Beat = beat
		return r.Step(now, code, colors, nil, 1, 1000)
	}
	var at []float64
	last := 0
	for i := range 260 { // 13 beats
		beat := float64(i) * 0.05
		if c := step(beat); c.ChordStep != last {
			last = c.ChordStep
			at = append(at, beat)
			if c.Beat.Glitch == nil || *c.Beat.Glitch < 0.99 {
				t.Errorf("no jump at %v", beat)
			}
		}
	}
	if len(at) != 3 {
		t.Fatalf("went off at %v, want 3 times", at)
	}
	for i, beat := range at {
		if early := float64(4*(i+1)) - beat; early < 0 || early > 0.11 {
			t.Errorf("went off at %v, want just before %d", beat, 4*(i+1))
		}
	}
	for _, beat := range []float64{0, 0, 40.5, 40.5, 2} { // start over, stand still, skip
		if step(beat).ChordStep != last {
			t.Errorf("jumping to %v set it off", beat)
		}
	}
	for _, bad := range []string{"every(0) -> echo", "every -> echo", "red.every -> echo", "every(4) -> chord.next 0..1", "every(999) -> echo"} {
		if _, errs := Parse(bad, colors); len(errs) != 1 {
			t.Errorf("%q should be a mistake", bad)
		}
	}
	if w, errs := Parse("Every( 3 ) + red.height -> beat.glitch 0..0.6 # Glitch", colors); len(errs) > 0 || w[0].In != Every || w[0].Beats != 3 {
		t.Errorf("got %v %v", w, errs)
	}
}
