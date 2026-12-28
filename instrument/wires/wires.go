// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package wires lets players decide what their objects' movement does. A rig
// is text, one wire per line:
//
//	red.height -> blue.brightness        # an input drives an output
//	distance(red, blue) -> echo 1..0     # over a range, here backwards
//	green.appears -> chord.next          # a moment triggers something
//	green.appears -> red.brightness      # or hits it, and fades
//	any.thickness -> all.loudness        # an outline is played as it's crossed
//	playhead.speed -> all.brightness     # playing a photo: the line crossing it
//	wave(8) -> tempo 80..120             # rises and falls every 8 beats
//	wave(3) + red.height -> red.pitch    # inputs mix, each with an equal say
//
// The text is the one source of truth: the UI's builder edits it line by
// line, and it's what people share. Parse turns it into Wires; Rig runs them.
package wires

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Inputs that have a level (0..1) at every moment.
const (
	Across   = "across"    // left 0, right 1
	Height   = "height"    // bottom 0, top 1
	Size     = "size"      // bigger or closer is more
	Speed    = "speed"     // still 0
	Distance = "distance"  // between two colors
	Round    = "roundness" // a circle is all the way, a star hardly
	Thick    = "thickness" // how tall it is where the line crosses it
	Wave     = "wave"      // rises and falls by itself, in time
)

// Inputs that are moments. As a level they jump to 1 and fade.
const (
	Appears = "appears"
	Leaves  = "leaves"
	Touch   = "touch" // two colors meet
	Every   = "every" // so many beats have gone by
)

// Outputs.
const (
	Pitch      = "pitch"
	Loudness   = "loudness"
	Brightness = "brightness"
	Bend       = "bend"  // semitone pairs: 0 none, 1 up two semitones, -1 down two
	Echo       = "echo"  // everything
	Tempo      = "tempo" // slowest..fastest from the Tempo settings, or BPM: tempo 80..120
	NextChord  = "chord.next"

	// The backing beat.
	BeatLoudness = "beat.loudness"
	BeatBusy     = "beat.busy"
	BeatSwing    = "beat.swing"
	BeatGlitch   = "beat.glitch" // how often it breaks; a jump breaks it at once
	BeatFill     = "beat.fill"
)

// Steps reports whether an output happens each time, instead of having a level.
func Steps(out string) bool { return out == NextChord || out == BeatFill }

// OfSong reports whether an output changes the whole song rather than what one
// picture plays.
func OfSong(out string) bool {
	return out == Tempo || out == NextChord || slices.Contains(beatOuts, out)
}

// Glides reports whether an output moves gradually to a new level. That's for
// what you hear as an amount: loudness, brightness, bend, echo and tempo. The
// rest are choices, where what's in between is just wrong for a moment: which
// note to play, which drum pattern, how it swings. Those snap.
func Glides(out string) bool {
	switch out {
	case Loudness, Brightness, Bend, Echo, Tempo, BeatLoudness:
		return true
	}
	return false
}

// Any and All stand in for a color: the biggest object, and every color.
const (
	Any = "any"
	All = "all"

	// PlayheadName stands where a color would: the line crossing a photo.
	PlayheadName = "playhead"
)

// MaxWires and MaxCode bound a rig, since rigs come from other people.
const (
	MaxWires = 64
	MaxCode  = 16 << 10
	MaxMix   = 4 // inputs in one wire
)

// Wire is one connection.
type Wire struct {
	Line   int     `json:"line"`             // in the text, from 1
	In     string  `json:"in"`               // an input
	A      string  `json:"a"`                // the color it reads, or Any
	B      string  `json:"b,omitempty"`      // the second color, for Distance and Touch
	Out    string  `json:"out"`              // an output
	Target string  `json:"target,omitempty"` // the color it changes, or All; "" for Echo, Tempo, NextChord and the beat's
	From   float64 `json:"from"`             // output when the input is 0
	To     float64 `json:"to"`               // output when the input is 1
	Beats  float64 `json:"beats,omitempty"`  // how long one Wave takes, or between each Every
	Plus   []Input `json:"plus,omitempty"`   // more inputs, mixed in equally
}

// Input is something a wire reads; its fields are as in Wire.
type Input struct {
	In    string  `json:"in"`
	A     string  `json:"a,omitempty"`
	B     string  `json:"b,omitempty"`
	Beats float64 `json:"beats,omitempty"`
}

// Inputs are everything the wire reads, its first input included.
func (w Wire) Inputs() []Input {
	return append([]Input{{w.In, w.A, w.B, w.Beats}}, w.Plus...)
}

// Moment reports whether an input is a moment rather than a level.
func Moment(in string) bool { return in == Appears || in == Leaves || in == Touch || in == Every }

// Error is a line that isn't a wire, and why.
type Error struct {
	Line int    `json:"line"`
	Text string `json:"text"`
}

// Check is Parse's answer for the UI.
type Check struct {
	Wires  []Wire  `json:"wires"`
	Errors []Error `json:"errors"`
}

// NewCheck parses code for the UI (never with null lists).
func NewCheck(code string, colors []string) Check {
	c := Check{Wires: []Wire{}, Errors: []Error{}}
	list, errs := Parse(code, colors)
	c.Wires, c.Errors = append(c.Wires, list...), append(c.Errors, errs...)
	return c
}

const word = `[\p{L}\p{N}_]+`

var (
	leftOne  = regexp.MustCompile(`^(` + word + `)\s*\.\s*(` + word + `)$`)
	leftPair = regexp.MustCompile(`^(` + word + `)\s*\(\s*(` + word + `)\s*,\s*(` + word + `)\s*\)$`)
	leftWave = regexp.MustCompile(`^((?i:wave|every))\s*\(\s*(\d*\.?\d+)\s*\)$`)
	right    = regexp.MustCompile(`^(` + word + `)(?:\s*\.\s*(` + word + `))?(?:\s+(-?\d*\.?\d+)\s*\.\.\s*(-?\d*\.?\d+))?$`)
)

var (
	colorLevels  = []string{Across, Height, Size, Speed, Round, Thick}
	colorMoments = []string{Appears, Leaves}
	colorOuts    = []string{Pitch, Loudness, Brightness, Bend}
	beatOuts     = []string{BeatLoudness, BeatBusy, BeatSwing, BeatGlitch, BeatFill}
)

// atRest is where a moment's wire waits between hits, unless it says: at how
// things usually are, or for loudness low enough for a hit to stand out.
var atRest = map[string]float64{Pitch: 0.5, Brightness: 0.5, Loudness: 0.4, Tempo: 0.5, BeatLoudness: 0.4, BeatBusy: 0.5}

// Parse reads a rig for a player with the given colors. Lines with mistakes
// are reported and left out; the rest still work.
func Parse(code string, colors []string) (list []Wire, errs []Error) {
	if len(code) > MaxCode {
		return nil, []Error{{1, "this is too long"}}
	}
	for i, text := range strings.Split(code, "\n") {
		text, _, _ = strings.Cut(text, "#")
		if text = strings.TrimSpace(text); text == "" {
			continue
		}
		w, err := parseLine(text, colors)
		if err == nil && len(list) == MaxWires {
			err = fmt.Errorf("only %d wires fit", MaxWires)
		}
		if err != nil {
			errs = append(errs, Error{i + 1, err.Error()})
			continue
		}
		w.Line = i + 1
		list = append(list, w)
	}
	return list, errs
}

func parseLine(text string, colors []string) (Wire, error) {
	w := Wire{From: 0, To: 1}
	l, r, ok := strings.Cut(text, "->")
	if !ok {
		return w, fmt.Errorf("a wire needs an arrow, like: red.height -> blue.brightness")
	}
	r = strings.TrimSpace(r)
	parts := strings.Split(l, "+")
	if len(parts) > MaxMix {
		return w, fmt.Errorf("only %d inputs mix in one wire", MaxMix)
	}
	for i, part := range parts {
		in, err := parseInput(strings.TrimSpace(part), colors)
		if err != nil {
			return w, err
		}
		if i == 0 {
			w.In, w.A, w.B, w.Beats = in.In, in.A, in.B, in.Beats
		} else {
			w.Plus = append(w.Plus, in)
		}
	}
	return parseOutput(w, r, colors)
}

// parseInput reads one input from the left of the arrow.
func parseInput(l string, colors []string) (w Input, err error) {
	if m := leftWave.FindStringSubmatch(l); m != nil {
		w.In = strings.ToLower(m[1])
		if w.Beats, _ = strconv.ParseFloat(m[2], 64); w.Beats < 0.25 || w.Beats > 256 {
			return w, fmt.Errorf("%s takes between 0.25 and 256 beats, like %s(8)", w.In, w.In)
		}
	} else if m := leftPair.FindStringSubmatch(l); m != nil {
		w.In = strings.ToLower(m[1])
		if w.In != Distance && w.In != Touch {
			return w, fmt.Errorf("%q isn't something two colors do: use distance or touch", m[1])
		}
		if w.A, err = findColor(m[2], colors, ""); err != nil {
			return w, err
		}
		if w.B, err = findColor(m[3], colors, ""); err != nil {
			return w, err
		}
		if w.A == w.B {
			return w, fmt.Errorf("%s needs two different colors", w.In)
		}
	} else if m := leftOne.FindStringSubmatch(l); m != nil {
		w.In = strings.ToLower(m[2])
		if Token(m[1]) == Wave || w.In == Wave {
			return w, fmt.Errorf("write a wave with its length in beats, like wave(8)")
		}
		if Token(m[1]) == Every || w.In == Every {
			return w, fmt.Errorf("say how many beats, like every(4)")
		}
		if Token(m[1]) == PlayheadName {
			if w.In != Across && w.In != Speed {
				return w, fmt.Errorf("the playhead has across and speed, not %q", m[2])
			}
			w.A = PlayheadName
		} else if w.In == Distance || w.In == Touch {
			return w, fmt.Errorf("%s needs two colors, like: %s(red, blue)", w.In, w.In)
		}
		if w.A == "" && !slices.Contains(colorLevels, w.In) && !slices.Contains(colorMoments, w.In) {
			return w, fmt.Errorf("%q isn't an input: use %s", m[2], strings.Join(slices.Concat(colorLevels, colorMoments), ", "))
		}
		if w.A == "" {
			if w.A, err = findColor(m[1], colors, Any); err != nil {
				return w, err
			}
		}
	} else if strings.ContainsAny(l, "*/-") {
		return w, fmt.Errorf("only + works here, and it averages: wave(3) + red.height")
	} else {
		return w, fmt.Errorf("can't read %q: write a color and an input, like red.height, or wave(8)", l)
	}
	return w, nil
}

// parseOutput reads the right of the arrow into w.
func parseOutput(w Wire, r string, colors []string) (Wire, error) {
	var err error
	m := right.FindStringSubmatch(r)
	if m == nil {
		return w, fmt.Errorf("can't read %q: write an output, like blue.brightness or echo 0..0.5", r)
	}
	head, tail := strings.ToLower(m[1]), strings.ToLower(m[2])
	switch {
	case head == "chord" && tail == "next":
		w.Out = NextChord
	case head == "beat" && slices.Contains(beatOuts, "beat."+tail):
		w.Out = "beat." + tail
	case head == "beat":
		return w, fmt.Errorf("the beat has loudness, busy, swing and fill, like beat.busy")
	case tail == "" && (head == Echo || head == Tempo):
		w.Out = head
	case tail == "":
		return w, fmt.Errorf("%q isn't an output: use a color's %s, or echo, tempo, chord.next or beat.busy", m[1], strings.Join(colorOuts, ", "))
	default:
		if !slices.Contains(colorOuts, tail) {
			return w, fmt.Errorf("%q isn't an output: use %s", m[2], strings.Join(colorOuts, ", "))
		}
		w.Out = tail
		if w.Target, err = findColor(m[1], colors, All); err != nil {
			return w, err
		}
	}
	if Moment(w.In) && len(w.Plus) == 0 {
		if rest, ok := atRest[w.Out]; ok {
			w.From = rest
		}
	}
	if m[3] != "" {
		if Steps(w.Out) {
			return w, fmt.Errorf("%s doesn't take a range", w.Out)
		}
		w.From, _ = strconv.ParseFloat(m[3], 64)
		w.To, _ = strconv.ParseFloat(m[4], 64)
		if w.Out == Tempo && max(w.From, w.To) > 1 {
			if min(w.From, w.To) < 20 || max(w.From, w.To) > 300 {
				return w, fmt.Errorf("tempo goes from 20 to 300 BPM, like tempo 80..120")
			}
			return w, nil
		}
		lo := 0.0
		if w.Out == Bend {
			lo = -1
		}
		if min(w.From, w.To) < lo || max(w.From, w.To) > 1 {
			return w, fmt.Errorf("%s ranges stay between %g and 1", w.Out, lo)
		}
	}
	return w, nil
}

// Token is how a color is written in a wire.
func Token(color string) string {
	return strings.ToLower(strings.Map(func(r rune) rune {
		if r == ' ' || r == '-' {
			return '_'
		}
		return r
	}, color))
}

// findColor returns the color a wire names. every is Any or All where those
// are allowed.
func findColor(token string, colors []string, every string) (string, error) {
	t := Token(token)
	if every != "" && t == every {
		return every, nil
	}
	names := make([]string, len(colors))
	for i, c := range colors {
		if names[i] = Token(c); names[i] == t {
			return c, nil
		}
	}
	if t == Any || t == All {
		if every == "" {
			return "", fmt.Errorf("%q doesn't work here: name two colors", token)
		}
		return "", fmt.Errorf("use %q here, not %q", every, token)
	}
	return "", fmt.Errorf("no color called %q: there's %s", token, strings.Join(names, ", "))
}
