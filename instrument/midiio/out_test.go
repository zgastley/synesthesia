// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package midiio

import (
	"testing"
	"time"

	"gitlab.com/gomidi/midi/v2/drivers"
)

type fakePort struct {
	name string
	got  int
}

func (p *fakePort) Open() error             { return nil }
func (p *fakePort) Close() error            { return nil }
func (p *fakePort) IsOpen() bool            { return true }
func (p *fakePort) Number() int             { return 0 }
func (p *fakePort) String() string          { return p.name }
func (p *fakePort) Underlying() interface{} { return nil }
func (p *fakePort) Send([]byte) error {
	p.got++
	return nil
}

func TestPortCreatedLaterStartsWorking(t *testing.T) {
	var ports []drivers.Out
	lists := 0
	o := New()
	o.list = func() []drivers.Out {
		lists++
		return ports
	}
	note := []byte{0x90, 60, 100}
	for range 100 {
		if o.Send("red", note) == nil {
			t.Fatal("sent to a port that doesn't exist")
		}
	}
	if lists != 1 {
		t.Fatalf("listed ports %d times; a missing port shouldn't be looked for on every note", lists)
	}

	red := &fakePort{name: "IAC Driver red"}
	ports = []drivers.Out{red}
	t0 := time.Now()
	o.FindMissing(t0)
	if err := o.Send("red", note); err != nil || red.got != 1 {
		t.Fatalf("port created later should work: err=%v, got %d messages", err, red.got)
	}
	o.FindMissing(t0.Add(time.Hour))
	if lists != 2 {
		t.Fatalf("listed ports %d times; with nothing missing it shouldn't look", lists)
	}
}
