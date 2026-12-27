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
// normal when its last wire is removed.
func (e *Engine) sendWires(s *settings.Settings, w wires.Controls) {
	level := func(v *float64, normal int) int {
		if v == nil {
			return normal
		}
		return int(*v*127 + 0.5)
	}
	for _, c := range s.Colors {
		if !c.Enabled {
			continue
		}
		l := w.Colors[c.Name]
		e.sendWire(c.Port, ccLoudness, level(l.Loudness, 127), 127)
		e.sendWire(c.Port, ccBrightness, level(l.Brightness, 64), 64)
		e.sendWire(c.Port, ccEcho, level(w.Echo, 0), 0)
		bend := bendCenter
		if l.Bend != nil {
			bend += int(*l.Bend*511) * 16 // coarse steps: fewer messages, still finer than anyone hears
		}
		e.sendWire(c.Port, bendMessage, bend, bendCenter)
	}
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
