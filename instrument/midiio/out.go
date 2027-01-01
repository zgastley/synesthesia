// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package midiio sends and receives MIDI on named system ports (IAC buses on macOS) via
// gomidi. Ports are matched by exact name first, then case-insensitive
// substring, like v1, so existing Ableton setups keep working.
package midiio

import (
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers"
	_ "gitlab.com/gomidi/midi/v2/drivers/rtmididrv" // registers the system driver
)

// retryEvery is how often a missing port is looked for again.
const retryEvery = 2 * time.Second

// Out implements voice.Out over system MIDI ports.
type Out struct {
	mu       sync.Mutex
	senders  map[string]func(midi.Message) error
	missing  map[string]bool // ports that weren't there last time we looked
	lastLook time.Time       // when missing ports were last looked for
	list     func() []drivers.Out
}

// New returns an output with no ports open; ports open on first use.
func New() *Out {
	return &Out{
		senders: map[string]func(midi.Message) error{},
		missing: map[string]bool{},
		list:    func() []drivers.Out { return midi.GetOutPorts() },
	}
}

// Ports lists the system's MIDI output port names.
func Ports() []string { return names(midi.GetOutPorts()) }

// names is what ports are called: an empty list, not nil, if there are none,
// since it's sent to the control page.
func names[P drivers.Port](ports []P) []string {
	names := make([]string, 0, len(ports))
	for _, p := range ports {
		names = append(names, p.String())
	}
	return names
}

// Send delivers msg to port, opening it on first use. Messages for a port
// that doesn't exist are dropped (logged once) until FindMissing finds it.
func (o *Out) Send(port string, msg []byte) error {
	o.mu.Lock()
	send, ok := o.senders[port]
	if !ok && !o.missing[port] {
		var err error
		send, err = open(o.list(), port)
		if err != nil {
			o.missing[port] = true
			log.Printf("midi: %v (notes for %q are dropped until it appears)", err, port)
		} else {
			o.senders[port] = send
		}
	}
	o.mu.Unlock()
	if send == nil {
		return fmt.Errorf("midi port %q unavailable", port)
	}
	return send(msg)
}

// FindMissing looks again, at most every few seconds, for ports that weren't
// there, so a port created while playing starts working by itself. Call it
// regularly from the main goroutine: macOS only tells the thread that first
// used MIDI (main, which lists the ports at startup) about new ports, so a
// lookup from any other goroutine would never see them.
func (o *Out) FindMissing(now time.Time) {
	o.mu.Lock()
	look := len(o.missing) > 0 && now.Sub(o.lastLook) >= retryEvery
	if look {
		o.lastLook = now
	}
	o.mu.Unlock()
	if !look {
		return
	}
	ports := o.list() // slow, so not while holding up Send
	o.mu.Lock()
	defer o.mu.Unlock()
	for name := range o.missing {
		if send, err := open(ports, name); err == nil {
			o.senders[name] = send
			delete(o.missing, name)
			log.Printf("midi: port %q is available now", name)
		}
	}
}

func open(ports []drivers.Out, name string) (func(midi.Message) error, error) {
	for _, p := range ports {
		if p.String() == name {
			return midi.SendTo(p)
		}
	}
	for _, p := range ports {
		if strings.Contains(strings.ToLower(p.String()), strings.ToLower(name)) {
			return midi.SendTo(p)
		}
	}
	return nil, fmt.Errorf("no MIDI output port matching %q", name)
}

// Close shuts down the MIDI driver.
func Close() { midi.CloseDriver() }
