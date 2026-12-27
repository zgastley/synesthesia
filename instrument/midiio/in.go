// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package midiio

import (
	"fmt"
	"strings"

	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers"
)

// InPorts lists the system's MIDI input port names.
func InPorts() []string {
	var names []string
	for _, p := range midi.GetInPorts() {
		names = append(names, p.String())
	}
	return names
}

// Listen calls fn with every message arriving on the named input port
// (exact name, then case-insensitive substring), including MIDI clock and
// transport messages. Call the returned stop to close it.
func Listen(name string, fn func(msg []byte)) (stop func(), err error) {
	ports := midi.GetInPorts()
	var in drivers.In
	for _, p := range ports {
		if p.String() == name {
			in = p
			break
		}
	}
	if in == nil {
		for _, p := range ports {
			if strings.Contains(strings.ToLower(p.String()), strings.ToLower(name)) {
				in = p
				break
			}
		}
	}
	if in == nil {
		return nil, fmt.Errorf("no MIDI input port matching %q", name)
	}
	// UseTimeCode is required: without it the driver filters out clock
	// pulses (0xF8) and follow mode would never hear the tempo.
	return midi.ListenTo(in, func(msg midi.Message, _ int32) { fn(msg) }, midi.UseTimeCode())
}
