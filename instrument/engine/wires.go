// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package engine

import (
	"fmt"

	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/wires"
)

// MIDI for wired outputs. They go to a color's port on channel 1, which MPE
// synths apply to every note on the port.
const (
	ccLoudness   = 11 // expression
	ccEcho       = 12 // effect control 1
	ccBrightness = 74
	bendMessage  = -1 // pitch bend, not a controller

	bendCenter = 8192
)

// withWires is s with Compose on if a wire changes the chords: there have to
// be chords to change.
func withWires(s *settings.Settings, w wires.Controls) *settings.Settings {
	if !w.Chords || s.Compose.Enabled {
		return s
	}
	c := *s
	c.Compose.Enabled = true
	return &c
}

// sendWires sends wired levels that changed, and puts an output back to
// normal when its last wire is removed. Colors on the same port can only have
// one level between them: the average of those that are wired.
func (e *Engine) sendWires(s *settings.Settings, w wires.Controls) {
	level := func(v *float64, normal int) int {
		if v == nil {
			return normal
		}
		return int(*v*127 + 0.5)
	}
	var ports []string
	wired := map[string][]wires.Levels{}
	for _, c := range s.Colors {
		if !c.Enabled {
			continue
		}
		if _, seen := wired[c.Port]; !seen {
			ports = append(ports, c.Port)
		}
		wired[c.Port] = append(wired[c.Port], w.Colors[c.Name])
	}
	for _, port := range ports {
		all := wired[port]
		e.sendWire(port, ccLoudness, level(average(all, func(l wires.Levels) *float64 { return l.Loudness }), 127), 127)
		e.sendWire(port, ccBrightness, level(average(all, func(l wires.Levels) *float64 { return l.Brightness }), 64), 64)
		e.sendWire(port, ccEcho, level(w.Echo, 0), 0)
		bend := bendCenter
		if by := average(all, func(l wires.Levels) *float64 { return l.Bend }); by != nil {
			bend += int(*by*511) * 16 // coarse steps: fewer messages, still finer than anyone hears
			e.Voices.BendTaken(port)
		}
		e.sendWire(port, bendMessage, bend, bendCenter)
	}
}

// average is the middle of one level over those that have it, or nil.
func average(all []wires.Levels, of func(wires.Levels) *float64) *float64 {
	sum, n := 0.0, 0
	for _, l := range all {
		if v := of(l); v != nil {
			sum += *v
			n++
		}
	}
	if n == 0 {
		return nil
	}
	sum /= float64(n)
	return &sum
}

// sendWire sends one value if it differs from the last one sent (normal, if
// none was), so ports without wires hear nothing.
func (e *Engine) sendWire(port string, message, v, normal int) {
	key := fmt.Sprint(port, "/", message)
	last, ok := e.sent[key]
	if !ok {
		last = normal
	}
	if v == last {
		return
	}
	e.sent[key] = v
	if e.out == nil {
		return
	}
	if message == bendMessage {
		_ = e.out.Send(port, []byte{0xE0, byte(v & 0x7F), byte(v >> 7)})
		return
	}
	_ = e.out.Send(port, []byte{0xB0, byte(message), byte(v)})
}
