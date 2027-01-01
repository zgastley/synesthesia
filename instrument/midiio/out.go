// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package midiio sends and receives MIDI on named system ports (IAC buses on macOS) via
// gomidi. Ports are matched by exact name first, then case-insensitive
// substring, like v1, so existing Ableton setups keep working.
package midiio

import (
	"fmt"
	"log"
	"slices"
	"strings"
	"sync"
	"time"

	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers"
	_ "gitlab.com/gomidi/midi/v2/drivers/rtmididrv" // registers the system driver
	"gitlab.com/gomidi/midi/v2/drivers/rtmididrv/imported/rtmidi"
)

// retryEvery is how often ports are looked at again: whether those in use are
// still there, and whether missing ones are now.
const retryEvery = 2 * time.Second

// Out implements voice.Out over system MIDI ports.
type Out struct {
	mu       sync.Mutex
	senders  map[string]func(midi.Message) error
	opened   map[string]string // the system's name for each open port
	missing  map[string]bool   // ports that weren't there last time we looked
	lastLook time.Time
	list     func() []drivers.Out
	names    func() []string // just what they're called
}

// New returns an output with no ports open; ports open on first use.
func New() *Out {
	return &Out{
		senders: map[string]func(midi.Message) error{},
		opened:  map[string]string{},
		missing: map[string]bool{},
		list:    func() []drivers.Out { return midi.GetOutPorts() },
		names:   lister(rtmidi.NewMIDIOutDefault),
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
// that doesn't exist are dropped (logged once) until Refresh finds it.
func (o *Out) Send(port string, msg []byte) error {
	o.mu.Lock()
	send, ok := o.senders[port]
	if !ok && !o.missing[port] {
		var err error
		var name string
		send, name, err = open(o.list(), port)
		if err != nil {
			o.missing[port] = true
			log.Printf("midi: %v (notes for %q are dropped until it appears)", err, port)
		} else {
			o.senders[port], o.opened[port] = send, name
		}
	}
	o.mu.Unlock()
	if send == nil {
		return fmt.Errorf("midi port %q unavailable", port)
	}
	return send(msg)
}

// Refresh looks at the ports again, at most every few seconds, so one that's
// created while playing starts working by itself, as does one that went away
// and came back, when the app it belongs to was restarted. Sending to a port
// that's gone reports no error, so looking is the only way to know. Call it
// regularly from the main goroutine: see MainThread.
func (o *Out) Refresh(now time.Time) {
	o.mu.Lock()
	look := len(o.senders)+len(o.missing) > 0 && now.Sub(o.lastLook) >= retryEvery
	if look {
		o.lastLook = now
	}
	o.mu.Unlock()
	if !look {
		return
	}
	names := o.names() // slow, so not while holding up Send
	o.mu.Lock()
	for port, name := range o.opened {
		if !slices.Contains(names, name) {
			delete(o.senders, port)
			delete(o.opened, port)
			o.missing[port] = true
			log.Printf("midi: port %q is gone (notes for %q are dropped until it's back)", name, port)
		}
	}
	back := false
	for port := range o.missing {
		back = back || match(names, port) >= 0
	}
	o.mu.Unlock()
	if !back {
		return
	}
	ports := o.list()
	o.mu.Lock()
	defer o.mu.Unlock()
	for port := range o.missing {
		if send, name, err := open(ports, port); err == nil {
			o.senders[port], o.opened[port] = send, name
			delete(o.missing, port)
			log.Printf("midi: port %q is available now", port)
		}
	}
}

// lister returns a function that lists ports' names. It uses one connection to
// the system for all of them: each midi.GetOutPorts leaves one behind, which
// adds up when it's every few seconds.
func lister[C interface {
	PortCount() (int, error)
	PortName(int) (string, error)
}](connect func() (C, error)) func() []string {
	var conn C
	connected := false
	return func() []string {
		if !connected {
			c, err := connect()
			if err != nil {
				return nil
			}
			conn, connected = c, true
		}
		n, _ := conn.PortCount()
		names := make([]string, 0, n)
		for i := range n {
			if name, err := conn.PortName(i); err == nil {
				names = append(names, name)
			}
		}
		return names
	}
}

// match finds the port meant by name: that exact one, or else the first that
// contains it in any case. It returns -1 if there's none.
func match(names []string, name string) int {
	if i := slices.Index(names, name); i >= 0 {
		return i
	}
	return slices.IndexFunc(names, func(n string) bool { return strings.Contains(strings.ToLower(n), strings.ToLower(name)) })
}

// open returns a way to send to the port meant by name, and what it's called.
func open(ports []drivers.Out, name string) (func(midi.Message) error, string, error) {
	i := match(names(ports), name)
	if i < 0 {
		return nil, "", fmt.Errorf("no MIDI output port matching %q", name)
	}
	send, err := midi.SendTo(ports[i])
	return send, ports[i].String(), err
}

// Close shuts down the MIDI driver.
func Close() { midi.CloseDriver() }
