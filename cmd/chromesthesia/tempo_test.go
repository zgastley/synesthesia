// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/settings"
)

func TestFollowerWaitsForItsPort(t *testing.T) {
	there, tries, open, note := false, 0, 0, "?"
	f := follower{note: func(s string) { note = s }, in: clockIn{
		there: func(string) bool { return there },
		listen: func(string, func([]byte)) (func(), error) {
			tries++
			if !there {
				return nil, errors.New("no such port")
			}
			open++
			return func() { open-- }, nil
		},
	}}
	now := time.Now()
	run := func(d time.Duration, tempo settings.Tempo) {
		for end := now.Add(d); now.Before(end); now = now.Add(200 * time.Millisecond) {
			f.step(now, tempo)
		}
	}
	follow := settings.Tempo{Mode: settings.TempoFollow, SyncPort: "IAC"}
	run(10*time.Second, follow)
	if tries < 4 || tries > 6 || !strings.Contains(note, "no such port") {
		t.Errorf("%d tries in ten seconds, saying %q", tries, note)
	}
	there = true
	run(3*time.Second, follow)
	if open != 1 || !strings.HasPrefix(note, "Following") {
		t.Errorf("the port is there now: %d open, saying %q", open, note)
	}
	tries = 0
	run(10*time.Second, follow)
	if tries != 0 {
		t.Errorf("tried %d more times while listening", tries)
	}
	there = false
	run(5*time.Second, follow)
	if open != 0 || !strings.Contains(note, "no such port") {
		t.Errorf("the port went away: %d open, saying %q", open, note)
	}
	there = true
	run(5*time.Second, follow)
	if open != 1 || !strings.HasPrefix(note, "Following") {
		t.Errorf("and came back: %d open, saying %q", open, note)
	}
	run(time.Second, settings.Tempo{Mode: settings.TempoFollow})
	if open != 0 || !strings.Contains(note, "choose") {
		t.Errorf("no port chosen: %d open, saying %q", open, note)
	}
	run(time.Second, settings.Tempo{Mode: settings.TempoLead})
	if note != "" {
		t.Errorf("leading, it still says %q", note)
	}
}
