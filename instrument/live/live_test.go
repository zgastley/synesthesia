// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package live

import (
	"encoding/json"
	"fmt"
	"net"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/zgastley/synesthesia/instrument/settings"
)

// fakeBrowser is a small Live browser: path joined by "/" → children.
var fakeBrowser = map[string][]Item{
	"sounds": {
		{Name: "Bass", Folder: true}, {Name: "Pad", Folder: true},
		{Name: "Ambient & Evolving", Folder: true}, {Name: "Piano & Keys", Folder: true},
	},
	"sounds/Bass":               {{Name: "Deep Sub.adg", Loadable: true}},
	"sounds/Pad":                {{Name: "Warm Pad.adg", Loadable: true}},
	"sounds/Ambient & Evolving": {{Name: "Drift.adg", Loadable: true}},
	"drums":                     {{Name: "606 Kit.adg", Loadable: true}, {Name: "Kits", Folder: true}},
	"packs":                     bigFolder(300),
}

func bigFolder(n int) []Item {
	items := make([]Item, n)
	for i := range items {
		items[i] = Item{Name: fmt.Sprintf("A Very Long Pack Preset Name Number %03d.adg", i), Loadable: true}
	}
	return items
}

// fakeLive answers like the Remote Script.
func fakeLive(t *testing.T, tracks []Track) string {
	pc, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pc.Close() })
	go func() {
		buf := make([]byte, 1<<16)
		for {
			n, addr, err := pc.ReadFrom(buf)
			if err != nil {
				return
			}
			var req struct {
				ID   int    `json:"id"`
				Cmd  string `json:"cmd"`
				Args struct {
					Path  []string `json:"path"`
					Track int      `json:"track"`
				} `json:"args"`
			}
			json.Unmarshal(buf[:n], &req)
			var result any
			switch req.Cmd {
			case "ping":
				result = map[string]any{"version": "11.3.43", "tempo": 120.0, "playing": true}
			case "tracks":
				result = tracks
			case "browse":
				result = fakeBrowser[strings.Join(req.Args.Path, "/")]
			case "load":
				result = map[string]any{"loaded": req.Args.Path[len(req.Args.Path)-1], "track": req.Args.Track}
			}
			b, _ := json.Marshal(map[string]any{"id": req.ID, "ok": true, "result": result})
			// Chunked like the Remote Script: header line, then up to 8000 bytes.
			var chunks [][]byte
			for i := 0; i < len(b); i += 8000 {
				chunks = append(chunks, b[i:min(i+8000, len(b))])
			}
			for i, c := range chunks {
				pc.WriteTo(append([]byte(fmt.Sprintf("%d %d %d\n", req.ID, i, len(chunks))), c...), addr)
			}
		}
	}()
	return pc.LocalAddr().String()
}

func TestPollConnected(t *testing.T) {
	addr := fakeLive(t, []Track{{Index: 0, Name: "Drums", MIDI: true, Input: "IAC Driver (green)",
		Devices: []Device{{Name: "Drum Rack", Class: "DrumGroupDevice"}}}})
	st := New(addr).Poll()
	if !st.Connected || st.Version != "11.3.43" || !st.Playing || len(st.Tracks) != 1 || st.Tracks[0].Devices[0].Name != "Drum Rack" {
		t.Fatalf("status %+v", st)
	}
}

func TestPollNotRunning(t *testing.T) {
	// A port nothing listens on.
	pc, _ := net.ListenPacket("udp", "127.0.0.1:0")
	addr := pc.LocalAddr().String()
	pc.Close()
	c := New(addr)
	c.timeout = 100 * time.Millisecond
	st := c.Poll()
	if st.Connected || st.Error == "" {
		t.Fatalf("want not connected with a reason; got %+v", st)
	}
}

func TestListensTo(t *testing.T) {
	cases := []struct {
		input, port string
		want        bool
	}{
		{"red", "red", true},
		{"IAC Driver (red)", "red", true},
		{"IAC Driver (light orange)", "orange", false},
		{"IAC Driver (orange)", "orange", true},
		{"All Ins", "red", false},
		{"", "red", false},
		{"Red", "red", true},
	}
	for _, c := range cases {
		if got := ListensTo(Track{Input: c.input}, c.port); got != c.want {
			t.Errorf("ListensTo(%q, %q) = %v", c.input, c.port, got)
		}
	}
	if !HearsEverything(Track{MIDI: true, Input: "All Ins"}) {
		t.Error("All Ins should hear every color")
	}
}

func TestSuggestByRole(t *testing.T) {
	c := New(fakeLive(t, nil))
	groups, err := c.Suggest(settings.RolePad, 10)
	if err != nil {
		t.Fatal(err)
	}
	var titles []string
	for _, g := range groups {
		titles = append(titles, g.Title)
	}
	if !slices.Equal(titles, []string{"Sounds · Pad", "Sounds · Ambient & Evolving"}) {
		t.Fatalf("pad suggestions %v", titles)
	}
	if p := groups[0].Items[0].Path; !slices.Equal(p, []string{"sounds", "Pad", "Warm Pad.adg"}) {
		t.Fatalf("item path %v; loading needs the full path", p)
	}
	drums, _ := c.Suggest(settings.RoleDrum, 10)
	if len(drums) == 0 || drums[0].Title != "Drum kits" || len(drums[0].Items) != 1 {
		t.Fatalf("drum suggestions %+v; want the kits (not the Kits folder)", drums)
	}
}

func TestLoad(t *testing.T) {
	c := New(fakeLive(t, nil))
	name, err := c.Load(12, []string{"sounds", "Pad", "Warm Pad.adg"})
	if err != nil || name != "Warm Pad.adg" {
		t.Fatalf("load: %q %v", name, err)
	}
}

// Replies bigger than macOS's 9216-byte datagram limit arrive in parts.
func TestBigReplyReassembled(t *testing.T) {
	c := New(fakeLive(t, nil))
	items, err := c.Browse([]string{"packs"})
	if err != nil || len(items) != 300 || items[299].Name != "A Very Long Pack Preset Name Number 299.adg" {
		t.Fatalf("got %d items, err %v", len(items), err)
	}
}
