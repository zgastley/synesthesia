// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package midiio

import "time"

// MainThread does other goroutines' port lookups on the main one. macOS only
// tells the thread that first used MIDI (main, which lists the ports at
// startup) about ports that come and go, so a lookup anywhere else would be
// out of date.
type MainThread struct{ asked chan func() }

// NewMainThread returns one with nothing to do yet.
func NewMainThread() *MainThread { return &MainThread{asked: make(chan func())} }

// Serve does what's been asked for. Call it regularly from the main goroutine.
func (m *MainThread) Serve() {
	for {
		select {
		case f := <-m.asked:
			f()
		default:
			return
		}
	}
}

// Do has the main goroutine run f and waits until it has. It reports false,
// without running f, if main is too busy for longer than wait, as it is while a
// camera opens.
func (m *MainThread) Do(wait time.Duration, f func()) bool {
	done := make(chan struct{})
	select {
	case m.asked <- func() { defer close(done); f() }:
		<-done
		return true
	case <-time.After(wait):
		return false
	}
}
