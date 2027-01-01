// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"slices"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/clock"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
)

// bandRig is a rig in the Band arrangement with the suggested roles:
// Blue bass, Green pad, Red lead, Yellow arp, Indigo drum, Cyan color,
// Black off. C major, 120 BPM (a 4/4 bar = 2s).
func bandRig(t *testing.T, edit func(*settings.Settings)) *rig {
	s := settings.Defaults()
	for _, name := range []string{"Red", "Yellow", "Green", "Cyan", "Blue", "Indigo", "Black"} {
		s.Colors = append(s.Colors, settings.Color{Name: name, Enabled: true, Port: name})
	}
	s.Arrangement = settings.ArrangeBand
	if edit != nil {
		edit(&s)
	}
	store := settings.NewStore(s, "")
	out := &clockOut{}
	eng := New(store, out)
	eng.Clock = clock.New(s.Tempo.BPM, t0)
	return &rig{t: t, store: store, eng: eng, out: out}
}

func notesOn(r *rig, port string) []byte {
	var n []byte
	for _, m := range r.out.noteOns() {
		if m.port == port {
			n = append(n, m.b[1])
		}
	}
	return n
}

func withCompose(prog string) func(*settings.Settings) {
	return func(s *settings.Settings) {
		s.Compose.Enabled, s.Compose.Progression = true, prog
	}
}

func TestBandBassHoldsTheRootAndFollowsChords(t *testing.T) {
	r := bandRig(t, withCompose("C F"))
	r.run(seconds(3), func(int) []scene.Blob { return []scene.Blob{blob("Blue", 0.2, 0.5, 150)} })
	// C2 held, then F2 exactly on the bar line at 2s (the nearer F to C2).
	if got := notesOn(r, "Blue"); !slices.Equal(got, []byte{36, 41}) {
		t.Fatalf("bass played %v; want C2 then F2", got)
	}
	for _, m := range r.out.noteOns() {
		if m.port == "Blue" && m.b[1] == 41 && !onStep(m.at, 2000) {
			t.Fatalf("bass changed at %v, not on the bar line", m.at.Sub(t0))
		}
	}
	// On the right half of the frame it plays the fifth.
	r2 := bandRig(t, nil)
	r2.run(seconds(1), func(int) []scene.Blob { return []scene.Blob{blob("Blue", 0.8, 0.5, 150)} })
	if got := notesOn(r2, "Blue"); !slices.Equal(got, []byte{43}) {
		t.Fatalf("bass on the right played %v; want the fifth, G2", got)
	}
}

func TestBandPadHoldsAndRevoicesTheChord(t *testing.T) {
	r := bandRig(t, withCompose("C Am"))
	r.run(seconds(3), func(int) []scene.Blob { return []scene.Blob{blob("Green", 0.5, 0.5, 150)} })
	got := notesOn(r, "Green")
	// C4 E4 G4, re-voiced to the nearest Am on the bar line: A3 C4 E4.
	if !slices.Equal(got[:3], []byte{60, 64, 67}) {
		t.Fatalf("pad's first chord %v; want C4 E4 G4", got[:3])
	}
	sounding := []byte{}
	for _, v := range r.eng.Voices.Sounding() {
		sounding = append(sounding, v.Note)
	}
	slices.Sort(sounding)
	if !slices.Equal(sounding, []byte{57, 60, 64}) {
		t.Fatalf("pad holding %v after the change; want Am: A3 C4 E4", sounding)
	}
}

func TestBandLeadPlaysScaleByPosition(t *testing.T) {
	r := bandRig(t, nil)
	n := seconds(2)
	r.run(n, func(i int) []scene.Blob {
		return []scene.Blob{blob("Red", 0.03+0.94*float64(i)/float64(n), 0.5, 150)}
	})
	got := notesOn(r, "Red")
	// C5 major scale left → right (lead is an octave up; 7 notes across).
	want := []byte{72, 74, 76, 77, 79, 81, 83}
	for _, n := range want {
		if !slices.Contains(got, n) {
			t.Fatalf("lead sweep played %v; want to pass through all of %v", got, want)
		}
	}
}

func TestBandArpStepsThroughChordOnTheGrid(t *testing.T) {
	r := bandRig(t, nil)
	r.run(seconds(1.2), func(int) []scene.Blob { return []scene.Blob{blob("Yellow", 0.1, 0.5, 150)} })
	var steps []msg
	for _, m := range r.out.noteOns() {
		if m.port == "Yellow" {
			steps = append(steps, m)
		}
	}
	if len(steps) < 8 {
		t.Fatalf("arp played %d notes in 1.2s of 1/16s", len(steps))
	}
	allowed := []byte{72, 76, 79, 84} // C major triad from C5, plus C6
	for i, m := range steps {
		if !onStep(m.at, 125) {
			t.Fatalf("arp note at %v off the 1/16 grid", m.at.Sub(t0))
		}
		if !slices.Contains(allowed, m.b[1]) {
			t.Fatalf("arp note %d not in the chord", m.b[1])
		}
		if i > 0 && m.b[1] == steps[i-1].b[1] {
			t.Fatalf("arp repeated %d; it should step through the chord", m.b[1])
		}
	}
}

func TestBandDrumSizePicksTheDrum(t *testing.T) {
	r := bandRig(t, nil)
	r.run(seconds(0.5), func(int) []scene.Blob { return []scene.Blob{blob("Indigo", 0.5, 0.5, 260)} })
	r.run(seconds(0.5), func(int) []scene.Blob { return nil })
	r.run(seconds(0.5), func(int) []scene.Blob { return []scene.Blob{blob("Indigo", 0.5, 0.5, 70)} })
	if got := notesOn(r, "Indigo"); !slices.Equal(got, []byte{36, 42}) {
		t.Fatalf("drums %v; want a kick (36) for the big object, a hat (42) for the small one", got)
	}
}

func TestBandColorAndOff(t *testing.T) {
	r := bandRig(t, nil)
	r.run(seconds(1), func(int) []scene.Blob {
		return []scene.Blob{blob("Cyan", 0.1, 0.5, 150), blob("Black", 0.7, 0.5, 150)}
	})
	if got := notesOn(r, "Cyan"); !slices.Equal(got, []byte{86}) {
		t.Fatalf("color played %v; want the 9th over C (D6)", got)
	}
	if got := notesOn(r, "Black"); len(got) != 0 {
		t.Fatalf("an Off color played %v", got)
	}
}

func TestBandRoleChangeAndArrangementSwitch(t *testing.T) {
	r := bandRig(t, nil)
	// Left of center: a bass there plays the root, not the fifth.
	still := func(int) []scene.Blob { return []scene.Blob{blob("Green", 0.3, 0.5, 150)} }
	r.run(seconds(0.5), still) // pad: three held notes
	if err := r.store.Update(func(s *settings.Settings) { s.Band.Roles["Green"] = settings.RoleBass }); err != nil {
		t.Fatal(err)
	}
	r.run(seconds(0.6), still)
	notes := map[byte]bool{}
	for _, v := range r.eng.Voices.Sounding() {
		notes[v.Note] = true
	}
	if len(notes) != 1 || !notes[36] {
		t.Fatalf("after switching Green to bass, sounding %v; want just C2", notes)
	}
	if err := r.store.Update(func(s *settings.Settings) { s.Arrangement = settings.ArrangeClassic }); err != nil {
		t.Fatal(err)
	}
	r.step(still(0)...)
	for _, v := range r.eng.Voices.Sounding() {
		if v.Note == 36 {
			t.Fatal("switching to Classic should release the band's notes")
		}
	}
}

func TestBandHitJustAfterAStepPlaysAtOnce(t *testing.T) {
	// Steps are 125 ms apart. A drum met just after one plays at once, and any
	// other waits for the next.
	atOnce, waited := 0, 0
	for start := 15; start < 30; start++ {
		r := bandRig(t, nil)
		r.run(seconds(2), func(i int) []scene.Blob {
			if i < start {
				return nil
			}
			return []scene.Blob{blob("Indigo", 0.5, 0.5, 260)}
		})
		on := r.out.noteOns()
		if len(on) == 0 {
			t.Fatalf("frame %d: no drum", start)
		}
		switch after := on[0].at.Sub(t0) % (125 * time.Millisecond); {
		case onStep(on[0].at, 125):
			waited++
		case after <= 46*time.Millisecond:
			atOnce++
		default:
			t.Errorf("frame %d: the drum came %v after a step", start, after)
		}
	}
	if atOnce == 0 || waited == 0 {
		t.Errorf("%d played at once and %d waited; want some of each", atOnce, waited)
	}
}

// Making a part's short notes long ones while it plays: they're held from then
// on, and every one ends with the object, also those a bigger chord added.
func TestBandShortNotesMadeLongEndWithTheObject(t *testing.T) {
	green := func(int) []scene.Blob { return []scene.Blob{blob("Green", 0.5, 0.5, 150)} }
	length := func(ms int) func(*settings.Settings) {
		return func(s *settings.Settings) {
			part := s.PartFor(settings.RolePad)
			part.NoteLengthMs = ms
			s.Band.Parts = map[string]settings.Part{settings.RolePad: part}
		}
	}
	r := bandRig(t, func(s *settings.Settings) {
		withCompose("C Cmaj7")(s)
		length(100)(s)
	})
	r.run(seconds(1), green)
	if err := r.store.Update(length(0)); err != nil {
		t.Fatal(err)
	}
	r.run(seconds(0.9), green)
	if n := len(r.eng.Voices.Sounding()); n != 3 {
		t.Errorf("%d notes held once they're long, want the chord's 3", n)
	}
	r.run(seconds(1), green) // the bigger chord
	if n := len(r.eng.Voices.Sounding()); n != 4 {
		t.Errorf("%d notes held, want the bigger chord's 4", n)
	}
	r.run(seconds(1), nothing)
	if left := r.eng.Voices.Sounding(); len(left) != 0 {
		t.Errorf("the object left, but these play on: %v", left)
	}
}
