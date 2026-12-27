// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package settings

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestNormalizeClampsAndDefaults(t *testing.T) {
	s := Defaults()
	s.Play.Mode = "bogus"
	s.Play.GapMs = -5
	s.Detection.MaxArea = s.Detection.MinArea / 2
	s.Harmony.Scale = "Nope"
	s.Colors = []Color{{Name: "Red", Method: "weird"}}
	s.Normalize()

	if s.Play.Mode != ModePulse || s.Play.GapMs != 0 || s.Harmony.Scale != "Major" {
		t.Fatalf("bad values not fixed: %+v %+v", s.Play, s.Harmony)
	}
	if s.Detection.Most() <= s.Detection.MinArea {
		t.Fatal("max area must stay above min area")
	}
	if s.Colors[0].Method != "hsv" || s.Colors[0].Port != "Red" {
		t.Fatalf("color defaults not applied: %+v", s.Colors[0])
	}
}

func TestStoreUpdateIsCopyOnWrite(t *testing.T) {
	s := Defaults()
	s.Colors = []Color{{Name: "Red", Enabled: true}}
	st := NewStore(s, "")
	before := st.Get()
	if err := st.Update(func(s *Settings) { s.Colors[0].Enabled = false }); err != nil {
		t.Fatal(err)
	}
	if !before.Colors[0].Enabled {
		t.Fatal("an old snapshot changed; readers must never see a mutation")
	}
	if st.Get().Colors[0].Enabled {
		t.Fatal("update not applied")
	}
}

func TestLoadImportsV1ColorsAndPersists(t *testing.T) {
	dir := t.TempDir()
	v1 := filepath.Join(dir, "color-config.json")
	os.WriteFile(v1, []byte(`{"colors":[{"name":"Red","rgba":[255,0,0,255],"lower":[0,120,70],"upper":[10,255,255],
		"midi_port":"red","enabled":true,"detection_method":"hsv","cc_number":91,"cc_port":"effects"}]}`), 0o644)
	path := filepath.Join(dir, "chromesthesia.json")

	s, err := Load(path, v1)
	if err != nil {
		t.Fatal(err)
	}
	c := s.Colors[0]
	if c.Port != "red" || c.HSVUpper != [3]int{10, 255, 255} || c.CC != 91 || c.LAB.Target[0] < 50 {
		t.Fatalf("import wrong: %+v", c)
	}

	st := NewStore(s, path)
	if err := st.Update(func(s *Settings) { s.Play.GapMs = 333 }); err != nil {
		t.Fatal(err)
	}
	again, err := Load(path, "does-not-exist")
	if err != nil || again.Play.GapMs != 333 {
		t.Fatalf("saved settings not reloaded: %v %+v", err, again.Play)
	}
}

func TestBandDefaultsAndCopyOnWrite(t *testing.T) {
	s := Defaults()
	s.Colors = []Color{{Name: "Red"}, {Name: "Blue"}, {Name: "Black"}, {Name: "Plaid"}}
	st := NewStore(s, "")
	got := st.Get()
	if got.Arrangement != ArrangeClassic {
		t.Fatalf("arrangement %q; Classic should stay the default", got.Arrangement)
	}
	want := map[string]string{"Red": RoleLead, "Blue": RoleBass, "Black": RoleOff, "Plaid": RoleOff}
	for c, r := range want {
		if got.Band.Roles[c] != r {
			t.Errorf("%s suggested %q; want %q", c, got.Band.Roles[c], r)
		}
	}
	if got.PartFor(RoleBass).Octave != -2 || got.PartFor(RoleArp).Timing != TimingGrid {
		t.Fatalf("role defaults missing: %+v", got.Band.Parts)
	}
	// Changing a role must not touch the old snapshot (maps are copied).
	before := st.Get()
	if err := st.Update(func(s *Settings) { s.Band.Roles["Red"] = RoleDrum }); err != nil {
		t.Fatal(err)
	}
	if before.Band.Roles["Red"] != RoleLead || st.Get().Band.Roles["Red"] != RoleDrum {
		t.Fatal("role change leaked into an old snapshot or didn't apply")
	}
	// Arp is always on the grid; bad values are fixed.
	if err := st.Update(func(s *Settings) {
		p := s.Band.Parts[RoleArp]
		p.Timing, p.Pattern = TimingFree, "sideways"
		s.Band.Parts[RoleArp] = p
		s.Band.Roles["Blue"] = "kazoo"
	}); err != nil {
		t.Fatal(err)
	}
	if p := st.Get().PartFor(RoleArp); p.Timing != TimingGrid || p.Pattern != "up" {
		t.Fatalf("arp not normalized: %+v", p)
	}
	if st.Get().Band.Roles["Blue"] != RoleOff {
		t.Fatal("unknown role should become off")
	}
}

func TestLoadWidensOnlyStockRed(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s.json")
	for lower, want := range map[string]int{"[0,120,70]": 170, "[0,150,70]": 0} {
		os.WriteFile(path, []byte(`{"colors":[{"name":"Red","hsv_lower":`+lower+`,"hsv_upper":[10,255,255]}]}`), 0o644)
		s, err := Load(path, "")
		if err != nil {
			t.Fatal(err)
		}
		if got := s.Colors[0].HSVLower[0]; got != want {
			t.Errorf("red %s: lower hue %d, want %d", lower, got, want)
		}
	}
}

func TestNormalizeBoundsColors(t *testing.T) {
	s := Defaults()
	for range MaxColors + 10 {
		s.Colors = append(s.Colors, Color{
			Name: strings.Repeat("é", 100), RGB: [3]int{-1, 999, 3},
			HSVLower: [3]int{-9, 300, 5}, HSVUpper: [3]int{999, 999, 999}, LAB: LAB{DeltaE: -4},
		})
	}
	s.Normalize()
	c := s.Colors[0]
	if len(s.Colors) != MaxColors || len(c.Name) > maxName || !utf8.ValidString(c.Name) {
		t.Errorf("%d colors, name of %d bytes", len(s.Colors), len(c.Name))
	}
	if c.RGB != [3]int{0, 255, 3} || c.HSVLower != [3]int{0, 255, 5} || c.HSVUpper != [3]int{180, 255, 255} || c.LAB.DeltaE != 0 {
		t.Errorf("not clamped: %+v", c)
	}
}
