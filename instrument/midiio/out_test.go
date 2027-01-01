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
	o.names = func() []string { return names(ports) }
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
	o.Refresh(t0)
	if err := o.Send("red", note); err != nil || red.got != 1 {
		t.Fatalf("port created later should work: err=%v, got %d messages", err, red.got)
	}
	o.Refresh(t0.Add(time.Hour))
	if lists != 2 {
		t.Fatalf("listed ports %d times; with nothing missing it shouldn't look", lists)
	}
}

// An app that's restarted makes its port anew. Sending to the old one still
// reports no error, so the notes went nowhere until this was restarted too.
func TestPortThatComesBackWorksAgain(t *testing.T) {
	old, again := &fakePort{name: "Synth in"}, &fakePort{name: "Synth in"}
	ports := []drivers.Out{&fakePort{name: "Other"}, old}
	o := New()
	o.list = func() []drivers.Out { return ports }
	o.names = func() []string { return names(ports) }
	note := []byte{0x90, 60, 100}
	now := time.Now()
	send := func() error {
		now = now.Add(retryEvery)
		o.Refresh(now)
		return o.Send("synth", note)
	}
	if err := send(); err != nil || old.got != 1 {
		t.Fatalf("err=%v, got %d messages", err, old.got)
	}
	ports = ports[:1]
	if send() == nil {
		t.Error("sent to a port that's gone")
	}
	ports = append(ports, again)
	if err := send(); err != nil || again.got != 1 || old.got != 1 {
		t.Errorf("it's back: err=%v, the new one got %d messages and the old one %d", err, again.got, old.got)
	}
}

func TestMainThread(t *testing.T) {
	m := NewMainThread()
	if m.Do(time.Millisecond, func() { t.Error("nobody serves it, but it ran") }) {
		t.Error("it can't have been done")
	}
	stop, stopped := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(stopped)
		for {
			select {
			case <-stop:
				return
			case <-time.After(time.Millisecond):
				m.Serve()
			}
		}
	}()
	ran := false
	if !m.Do(5*time.Second, func() { ran = true }) || !ran {
		t.Error("it should have run")
	}
	close(stop)
	<-stopped
}
