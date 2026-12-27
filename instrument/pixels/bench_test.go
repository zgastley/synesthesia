// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package pixels

import (
	"fmt"
	"math/rand"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/settings"
)

// noisyFrame is an RGBA picture of colored tiles with sensor-like noise.
func noisyFrame(w, h int) []uint8 {
	rnd := rand.New(rand.NewSource(1))
	px := make([]uint8, 4*w*h)
	for y := range h {
		for x := range w {
			tile := (x/40 + y/40*7) % 23
			for c := range 3 {
				px[4*(y*w+x)+c] = uint8(tile*(37+c*51)%236 + rnd.Intn(20))
			}
		}
	}
	return px
}

// Run in WebAssembly too:
//
//	GOOS=js GOARCH=wasm go test ./instrument/pixels -bench . -exec "$(go env GOROOT)/lib/wasm/go_js_wasm_exec"
func BenchmarkDetect(b *testing.B) {
	colors, err := settings.ImportV1Colors("../../color-config.json")
	if err != nil {
		b.Fatal(err)
	}
	s := settings.Defaults()
	s.Colors = colors
	s.Detection.ProcessWidth = 0
	for _, w := range []int{640, 960} {
		h := w * 9 / 16
		px := noisyFrame(w, h)
		b.Run(fmt.Sprint(w), func(b *testing.B) {
			var d Detector
			for range b.N {
				d.Detect(px, w, h, time.Time{}, &s)
			}
		})
	}
}
