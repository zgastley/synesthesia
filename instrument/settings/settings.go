// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package settings is the single source of truth for how the instrument
// behaves. The engine reads one immutable snapshot per frame; writers (the web
// UI) replace the whole snapshot atomically, so nothing ever sees a half-made
// change and no other package keeps its own copy of a setting.
package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"strings"
	"sync"
	"sync/atomic"

	"github.com/zgastley/synesthesia/instrument/theory"
)

// Play modes: how notes behave while an object is in view.
const (
	ModePulse = "pulse" // a note when an object appears, again when it moves or changes pitch
	ModeHold  = "hold"  // one sustained note per object, gliding to new pitches as it changes
	ModeTrack = "track" // Hold plus per-object expression: drift bends pitch, speed adds slide
)

// Timing: when notes start.
const (
	TimingFree = "free" // the moment an object is seen
	TimingGrid = "grid" // on the next grid step of the tempo clock
)

// Tempo modes: who owns the tempo.
const (
	TempoLead   = "lead"   // the instrument sets the tempo and sends MIDI clock
	TempoFollow = "follow" // the instrument follows incoming MIDI clock (e.g. Ableton)
)

// Note selection: which note an object plays.
const (
	NoteArea    = "area"    // color picks the scale degree; size picks the octave (big = low)
	NoteSingle  = "single"  // color picks the scale degree; always the same octave
	NoteSpatial = "spatial" // horizontal position picks the note; vertical position the velocity
)

// Color is one detectable color and where its MIDI goes.
type Color struct {
	Name    string `json:"name"`
	Enabled bool   `json:"enabled"`
	RGB     [3]int `json:"rgb"` // preview/UI swatch

	Method string `json:"method"` // hsv | lab | hybrid
	// Hue is 0-180. A lower hue above the upper one wraps around (red: 170 → 10).
	HSVLower [3]int `json:"hsv_lower"`
	HSVUpper [3]int `json:"hsv_upper"`
	LAB      LAB    `json:"lab"`

	Port   string `json:"port"`              // note output port
	CCPort string `json:"cc_port,omitempty"` // effects port (milestone 3)
	CC     int    `json:"cc,omitempty"`      // CC number (0 = none)

	// Taught colors are ones the player showed the instrument. Where they
	// overlap the others, they win.
	Taught bool `json:"taught"`
	// Largest is this color's own size limit, in place of Detection.MaxArea
	// (0 = none of its own). A hand is far bigger than most things.
	Largest float64 `json:"largest"`
}

// LAB holds perceptual color-matching parameters.
type LAB struct {
	Target          [3]float64 `json:"target"` // L*, a*, b*
	DeltaE          float64    `json:"delta_e"`
	LightnessWeight float64    `json:"lightness_weight"`
}

// Detection controls what counts as an object.
type Detection struct {
	// Areas are fractions of the frame, so behavior doesn't change with
	// camera resolution. Blobs outside [MinArea, MaxArea] are ignored, and
	// velocity scales across this same range.
	MinArea float64 `json:"min_area"`
	MaxArea float64 `json:"max_area"`
	// ResponseFrames: frames an object must be seen before it plays.
	ResponseFrames int `json:"response_frames"`
	// ReleaseFrames: frames an object may be missing before it's gone.
	ReleaseFrames int `json:"release_frames"`
	// ProcessWidth: frames are downscaled to this width before detection
	// (0 = full resolution). Objects are measured as shares of the frame,
	// so this changes speed, not behavior.
	ProcessWidth int `json:"process_width"`
}

// MaxTracked is the largest share of the frame an object may grow to once
// it's playing. MaxArea keeps backgrounds from starting; without this, moving
// something closer to the camera would silence it.
const MaxTracked = 0.6

// Most is the size limit in use: MaxArea, or just above MinArea if that's been
// set higher. Both stay as the player set them, so moving one back is enough.
func (d Detection) Most() float64 { return max(d.MaxArea, d.MinArea*1.01) }

// MostFor is the size limit for one color.
func (s *Settings) MostFor(color string) float64 {
	most := s.Detection.Most()
	for i := range s.Colors {
		if c := &s.Colors[i]; c.Name == color && c.Largest > 0 {
			return max(c.Largest, most)
		}
	}
	return most
}

// Play controls note behavior.
type Play struct {
	Mode     string `json:"mode"`      // pulse | hold | track
	NoteMode string `json:"note_mode"` // area | single | spatial
	// MaxVoicesPerColor: only the largest N objects of each color play
	// (0 = no limit), so background specks can't swamp the synth.
	MaxVoicesPerColor int `json:"max_voices_per_color"`
	// NotesPerColor: how many notes each color can play (1 = one note).
	// Above 1, an object's horizontal position picks one of the color's N
	// consecutive scale steps (or chord tones), left = lowest. Not used in
	// spatial note mode, where position already sets the pitch.
	NotesPerColor int `json:"notes_per_color"`
	// HeightPitch: in a still picture, higher objects play higher notes.
	// Off, position across it sets them, as it does on camera.
	HeightPitch bool `json:"height_pitch"`

	// Pulse: retrigger when an object moves at least MoveThreshold (fraction
	// of frame width) or its note changes, but never more often than GapMs.
	GapMs         int     `json:"gap_ms"`
	MoveThreshold float64 `json:"move_threshold"`
	// RepeatMs re-triggers still objects on their own clock (0 = off). Each
	// object's clock is offset so colors that appear together don't pulse in
	// unison. In Grid timing, RepeatBeats is used instead.
	RepeatMs     int `json:"repeat_ms"`
	NoteLengthMs int `json:"note_length_ms"` // how long a Pulse note rings

	// Timing: free | grid. In Grid, note starts wait for the next step of
	// GridDiv steps per beat (4 = 1/16 notes), and Repeat is RepeatBeats
	// (0.5 = every 1/8 note; 0 = off) with each object's offset on a step.
	Timing      string  `json:"timing"`
	GridDiv     int     `json:"grid_div"`
	RepeatBeats float64 `json:"repeat_beats"`
	// RepeatSync makes Free timing repeat every RepeatBeats too, instead of
	// every RepeatMs, so repeats keep up when the tempo changes.
	RepeatSync bool `json:"repeat_sync"`

	// Track: per-object expression.
	MPE       bool    `json:"mpe"`
	BendSemis float64 `json:"bend_semis"` // max pitch bend from drift (0 = off)
}

// Harmony is the musical key.
type Harmony struct {
	Root  int    `json:"root"`  // MIDI note of the tonic; the base octave for notes
	Scale string `json:"scale"` // theory.Scales name
}

// Compose plays a chord progression in time with the tempo clock. While on,
// each color plays a tone of the current chord (root, 3rd, 5th, 7th, then
// up an octave) instead of a scale degree, and chords change on bar lines.
type Compose struct {
	Enabled bool `json:"enabled"`
	// Progression: chord symbols (C Am F G7) or numerals in the key
	// (I vi IV V), each with an optional ":bars" length.
	Progression  string `json:"progression"`
	BarsPerChord int    `json:"bars_per_chord"`
	BeatsPerBar  int    `json:"beats_per_bar"`
}

// Tempo is the musical clock.
type Tempo struct {
	Mode string  `json:"mode"` // lead | follow
	BPM  float64 `json:"bpm"`  // lead tempo (the base tempo when Dynamic is on)

	// Lead: send MIDI clock (and Start) so Ableton can sync to us.
	// ClockPort "" sends to every note and effects port, as v1 did, so
	// whichever port Ableton has Sync enabled on works.
	SendClock bool   `json:"send_clock"`
	ClockPort string `json:"clock_port"`

	// Follow: the MIDI input port Ableton sends clock to.
	SyncPort string `json:"sync_port"`

	// Dynamic (lead only): object motion pushes the tempo between MinBPM
	// and MaxBPM. Sensitivity 0..1: how little motion reaches MaxBPM.
	Dynamic     bool    `json:"dynamic"`
	MinBPM      float64 `json:"min_bpm"`
	MaxBPM      float64 `json:"max_bpm"`
	Sensitivity float64 `json:"sensitivity"`
}

// Camera picks the video source and asks it for a capture mode. Cameras
// may not honor the request; the actual mode is logged when it opens.
type Camera struct {
	Index  int `json:"index"`
	Width  int `json:"width"`
	Height int `json:"height"`
	FPS    int `json:"fps"`
}

// Settings is everything. Treat a snapshot from Store.Get as read-only.
type Settings struct {
	// Arrangement: classic (every color follows Play) or band (each color
	// has a role with its own settings; see Band).
	Arrangement string    `json:"arrangement"`
	Band        Band      `json:"band"`
	Colors      []Color   `json:"colors"`
	Detection   Detection `json:"detection"`
	Play        Play      `json:"play"`
	Harmony     Harmony   `json:"harmony"`
	Compose     Compose   `json:"compose"`
	Tempo       Tempo     `json:"tempo"`
	Camera      Camera    `json:"camera"`
	// Wires connects what objects do to what's heard, as text (see package
	// wires). "" = none.
	Wires string `json:"wires"`
	Beat  Beat   `json:"beat"`
}

// Defaults returns sensible starting settings with no colors.
func Defaults() Settings {
	return Settings{
		Detection: Detection{MinArea: 0.005, MaxArea: 0.08, ResponseFrames: 3, ReleaseFrames: 5, ProcessWidth: 960},
		Play: Play{
			Mode: ModePulse, NoteMode: NoteArea, MaxVoicesPerColor: 3, NotesPerColor: 1,
			GapMs: 150, MoveThreshold: 0.04, RepeatMs: 0, NoteLengthMs: 300,
			BendSemis: 2,
			Timing:    TimingFree, GridDiv: 4, RepeatBeats: 0,
		},
		Compose: Compose{Progression: "I V vi IV", BarsPerChord: 1, BeatsPerBar: 4},
		Beat:    defaultBeat(),
		Tempo: Tempo{
			Mode: TempoLead, BPM: 120, SendClock: true,
			MinBPM: 80, MaxBPM: 160, Sensitivity: 0.5,
		},
		Harmony: Harmony{Root: 60, Scale: theory.Scales[0].Name},
		Camera:  Camera{Width: 1280, Height: 720, FPS: 60},
	}
}

// ColorNames lists every color, in order.
func (s *Settings) ColorNames() []string {
	names := make([]string, len(s.Colors))
	for i, c := range s.Colors {
		names[i] = c.Name
	}
	return names
}

// Clone returns a deep copy.
func (s Settings) Clone() Settings {
	s.Colors = append([]Color(nil), s.Colors...)
	s.Band = s.Band.clone()
	return s
}

// MaxColors and maxName bound what a file from someone else can ask for.
const (
	MaxColors = 160 // Master lists eight layers' (browser/platform.js)
	maxName   = 80  // bytes
)

// short cuts a name that's far too long to be one, between letters.
func short(name string) string {
	if len(name) <= maxName {
		return name
	}
	return strings.ToValidUTF8(name[:maxName], "")
}

// Normalize clamps every value into its valid range and fills unknown
// enums with defaults, so a bad UI value or hand-edited file can't wedge the
// instrument.
func (s *Settings) Normalize() {
	d := Defaults()
	clampF := func(v *float64, lo, hi float64) { *v = max(lo, min(hi, *v)) }
	clampI := func(v *int, lo, hi int) { *v = max(lo, min(hi, *v)) }

	clampF(&s.Detection.MinArea, 0.00001, 0.5)
	clampF(&s.Detection.MaxArea, 0.00001, 1)
	clampI(&s.Detection.ResponseFrames, 1, 60)
	clampI(&s.Detection.ReleaseFrames, 1, 60)

	switch s.Play.Mode {
	case ModePulse, ModeHold, ModeTrack:
	default:
		s.Play.Mode = d.Play.Mode
	}
	switch s.Play.NoteMode {
	case NoteArea, NoteSingle, NoteSpatial:
	default:
		s.Play.NoteMode = d.Play.NoteMode
	}
	clampI(&s.Play.MaxVoicesPerColor, 0, 16)
	clampI(&s.Play.NotesPerColor, 1, 8)
	clampI(&s.Play.GapMs, 0, 5000)
	clampF(&s.Play.MoveThreshold, 0, 1)
	clampI(&s.Play.RepeatMs, 0, 10000)
	clampI(&s.Play.NoteLengthMs, 20, 5000)
	clampF(&s.Play.BendSemis, 0, 48)

	if s.Play.Timing != TimingGrid {
		s.Play.Timing = TimingFree
	}
	switch s.Play.GridDiv {
	case 1, 2, 4, 8:
	default:
		s.Play.GridDiv = d.Play.GridDiv
	}
	clampF(&s.Play.RepeatBeats, 0, 16)
	if s.Tempo.Mode != TempoFollow {
		s.Tempo.Mode = TempoLead
	}
	clampF(&s.Tempo.BPM, 20, 300)
	clampF(&s.Tempo.MinBPM, 20, 300)
	clampF(&s.Tempo.MaxBPM, s.Tempo.MinBPM, 300)
	clampF(&s.Tempo.Sensitivity, 0, 1)

	clampI(&s.Compose.BarsPerChord, 1, 16)
	clampI(&s.Compose.BeatsPerBar, 1, 32)

	clampI(&s.Harmony.Root, 0, 127)
	s.Harmony.Scale = theory.ScaleByName(s.Harmony.Scale).Name
	clampI(&s.Camera.Index, 0, 9)
	clampI(&s.Detection.ProcessWidth, 0, 3840)
	if s.Detection.ProcessWidth > 0 {
		s.Detection.ProcessWidth = max(320, s.Detection.ProcessWidth)
	}
	clampI(&s.Camera.Width, 0, 3840)
	clampI(&s.Camera.Height, 0, 2160)
	clampI(&s.Camera.FPS, 0, 240)

	s.Colors = s.Colors[:min(len(s.Colors), MaxColors)]
	for i := range s.Colors {
		c := &s.Colors[i]
		c.Name, c.Port = short(c.Name), short(c.Port)
		for j, most := range [3]int{180, 255, 255} { // hue, saturation, brightness
			clampI(&c.RGB[j], 0, 255)
			clampI(&c.HSVLower[j], 0, most)
			clampI(&c.HSVUpper[j], 0, most)
			clampF(&c.LAB.Target[j], -300, 300)
		}
		clampF(&c.Largest, 0, MaxTracked)
		clampF(&c.LAB.DeltaE, 0, 300)
		clampF(&c.LAB.LightnessWeight, 0, 300)
		switch c.Method {
		case "hsv", "lab", "hybrid":
		default:
			c.Method = "hsv"
		}
		if c.Port == "" {
			c.Port = c.Name
		}
	}
	s.normalizeBand()
	s.Beat.normalize()
}

// Store holds the current settings snapshot and persists changes.
type Store struct {
	cur  atomic.Pointer[Settings]
	mu   sync.Mutex // serializes writers
	path string     // "" = don't persist
}

// NewStore wraps initial settings. path is where Update saves ("" = memory only).
func NewStore(initial Settings, path string) *Store {
	initial.Normalize()
	st := &Store{path: path}
	st.cur.Store(&initial)
	return st
}

// Get returns the current snapshot. Do not modify it.
func (s *Store) Get() *Settings { return s.cur.Load() }

// Update applies fn to a copy of the current settings, normalizes, swaps it
// in, and saves.
func (s *Store) Update(fn func(*Settings)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.cur.Load().Clone()
	fn(&next)
	next.Normalize()
	s.cur.Store(&next)
	return s.save(&next)
}

func (s *Store) save(st *Settings) error {
	if s.path == "" {
		return nil
	}
	data, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// Load reads settings from path. If path doesn't exist it starts from
// Defaults with colors imported from the v1 color config at v1ColorsPath.
func Load(path, v1ColorsPath string) (Settings, error) {
	data, err := os.ReadFile(path)
	if err == nil {
		s, err := Parse(data)
		if err != nil {
			return Settings{}, fmt.Errorf("parse %s: %w", path, err)
		}
		return s, nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return Settings{}, err
	}
	data, err = os.ReadFile(v1ColorsPath)
	if err != nil {
		return Settings{}, fmt.Errorf("no %s and couldn't import colors: %w", path, err)
	}
	s, err := FromV1Colors(data)
	if err != nil {
		return Settings{}, fmt.Errorf("no %s and couldn't import colors: parse %s: %w", path, v1ColorsPath, err)
	}
	return s, nil
}

// Parse reads the contents of a settings file; anything it leaves out gets
// its default.
func Parse(data []byte) (Settings, error) {
	s := Defaults()
	if err := json.Unmarshal(data, &s); err != nil {
		return Settings{}, err
	}
	widenOldRed(s.Colors)
	return s, nil
}

// FromV1Colors is Defaults with the colors of a v1 color config.
func FromV1Colors(data []byte) (Settings, error) {
	s := Defaults()
	colors, err := parseV1Colors(data)
	if err != nil {
		return Settings{}, err
	}
	widenOldRed(colors)
	s.Colors = colors
	return s, nil
}

// widenOldRed upgrades v1's stock red, which stopped at hue 0 and so missed
// every red on the violet side (crimson, hue 170-180; stock violet ends at
// 169). Only the untouched stock range changes; tuned reds are left alone.
func widenOldRed(colors []Color) {
	for i := range colors {
		c := &colors[i]
		if c.Name == "Red" && c.HSVLower == [3]int{0, 120, 70} && c.HSVUpper == [3]int{10, 255, 255} {
			c.HSVLower[0] = 170
		}
	}
}

// v1Color mirrors an entry of v1's color-config.json.
type v1Color struct {
	Name            string `json:"name"`
	RGBA            []int  `json:"rgba"`
	Lower           []int  `json:"lower"`
	Upper           []int  `json:"upper"`
	MidiPort        string `json:"midi_port"`
	Enabled         bool   `json:"enabled"`
	DetectionMethod string `json:"detection_method"`
	CCNumber        int    `json:"cc_number"`
	CCPort          string `json:"cc_port"`
	LAB             *struct {
		Target          [3]float64 `json:"target"`
		DeltaE          float64    `json:"delta_e_threshold"`
		LightnessWeight float64    `json:"lightness_weight"`
	} `json:"lab_config"`
}

// ImportV1Colors converts v1's color-config.json colors.
func ImportV1Colors(path string) ([]Color, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	colors, err := parseV1Colors(data)
	if err != nil {
		return nil, fmt.Errorf("parse %s: %w", path, err)
	}
	return colors, nil
}

func parseV1Colors(data []byte) ([]Color, error) {
	var file struct {
		Colors []v1Color `json:"colors"`
	}
	if err := json.Unmarshal(data, &file); err != nil {
		return nil, err
	}
	three := func(v []int) (out [3]int) {
		copy(out[:], v)
		return out
	}
	colors := make([]Color, 0, len(file.Colors))
	for _, c := range file.Colors {
		nc := Color{
			Name: c.Name, Enabled: c.Enabled, RGB: three(c.RGBA),
			Method: c.DetectionMethod, HSVLower: three(c.Lower), HSVUpper: three(c.Upper),
			Port: c.MidiPort, CCPort: c.CCPort, CC: c.CCNumber,
			LAB: LAB{DeltaE: 15, LightnessWeight: 0.5},
		}
		if c.LAB != nil {
			nc.LAB = LAB{Target: c.LAB.Target, DeltaE: c.LAB.DeltaE, LightnessWeight: c.LAB.LightnessWeight}
		} else {
			nc.LAB.Target = RGBToLAB(nc.RGB)
		}
		colors = append(colors, nc)
	}
	return colors, nil
}

// RGBToLAB converts an sRGB color (0-255) to CIE L*a*b* (D65).
func RGBToLAB(rgb [3]int) [3]float64 {
	lin := func(c int) float64 {
		v := float64(c) / 255
		if v > 0.04045 {
			return math.Pow((v+0.055)/1.055, 2.4) * 100
		}
		return v / 12.92 * 100
	}
	r, g, b := lin(rgb[0]), lin(rgb[1]), lin(rgb[2])
	x := (r*0.4124564 + g*0.3575761 + b*0.1804375) / 95.047
	y := (r*0.2126729 + g*0.7151522 + b*0.0721750) / 100.0
	z := (r*0.0193339 + g*0.1191920 + b*0.9503041) / 108.883
	f := func(t float64) float64 {
		if t > 0.008856 {
			return math.Cbrt(t)
		}
		return 7.787*t + 16.0/116.0
	}
	fx, fy, fz := f(x), f(y), f(z)
	return [3]float64{116*fy - 16, 500 * (fx - fy), 200 * (fy - fz)}
}
