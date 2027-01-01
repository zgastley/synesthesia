// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package midiio

import (
	"encoding/json"
	"testing"

	"gitlab.com/gomidi/midi/v2/drivers"
)

// The control page goes through the ports, so none has to be an empty list. As
// null it stopped the page before it had drawn anything.
func TestNoPortsIsAnEmptyList(t *testing.T) {
	for what, got := range map[string][]string{"out": names([]drivers.Out(nil)), "in": names([]drivers.In(nil))} {
		if b, _ := json.Marshal(got); string(b) != "[]" {
			t.Errorf("%s: %s, want []", what, b)
		}
	}
}
