// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package midiio

import (
	"fmt"

	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers/rtmididrv/imported/rtmidi"
)

// InPorts lists the system's MIDI input port names.
func InPorts() []string { return names(midi.GetInPorts()) }

// InPortChecker returns a function that says whether there's an input port by
// this name, as Listen would find it. Call it from the main goroutine.
func InPortChecker() func(name string) bool {
	list := lister(rtmidi.NewMIDIInDefault)
	return func(name string) bool { return match(list(), name) >= 0 }
}

// Listen calls fn with every message arriving on the named input port
// (exact name, then case-insensitive substring), including MIDI clock and
// transport messages. Call the returned stop to close it.
func Listen(name string, fn func(msg []byte)) (stop func(), err error) {
	ports := midi.GetInPorts()
	i := match(names(ports), name)
	if i < 0 {
		return nil, fmt.Errorf("no MIDI input port matching %q", name)
	}
	// UseTimeCode is required: without it the driver filters out clock
	// pulses (0xF8) and follow mode would never hear the tempo.
	return midi.ListenTo(ports[i], func(msg midi.Message, _ int32) { fn(msg) }, midi.UseTimeCode())
}
