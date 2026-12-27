// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package live talks to Ableton Live through the Chromesthesia Remote Script
// (live-remote-script/Chromesthesia), which answers JSON requests on a
// local UDP port from inside Live.
package live

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"strings"
	"sync"
	"time"
)

// Addr is where the Remote Script listens.
const Addr = "127.0.0.1:9876"

// Device is one device on a track.
type Device struct {
	Name  string `json:"name"`
	Class string `json:"class"` // Live's class, e.g. DrumGroupDevice, PluginDevice
}

// Track is one track in the Live set.
type Track struct {
	Index        int      `json:"index"`
	Name         string   `json:"name"`
	Color        int      `json:"color"`
	MIDI         bool     `json:"midi"`
	Input        string   `json:"input"`         // MIDI input, as Live shows it
	InputChannel string   `json:"input_channel"` // e.g. "All Channels"
	Arm          *bool    `json:"arm"`           // nil if the track can't be armed
	Devices      []Device `json:"devices"`
}

// Status is the latest picture of Live.
type Status struct {
	Connected bool      `json:"connected"`
	Version   string    `json:"version,omitempty"`
	Tempo     float64   `json:"tempo,omitempty"`
	Playing   bool      `json:"playing"`
	Tracks    []Track   `json:"tracks,omitempty"`
	Error     string    `json:"error,omitempty"`
	Checked   time.Time `json:"checked"`
}

// Client polls Live. Safe for concurrent use.
type Client struct {
	addr    string
	timeout time.Duration
	mu      sync.Mutex
	nextID  int
	status  Status
}

// New returns a client for the Remote Script at addr ("" = Addr).
func New(addr string) *Client {
	if addr == "" {
		addr = Addr
	}
	return &Client{addr: addr, timeout: 500 * time.Millisecond}
}

// Status returns the latest poll's result.
func (c *Client) Status() Status {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.status
}

// Poll asks Live for its state now and updates Status.
func (c *Client) Poll() Status {
	st := Status{Checked: time.Now()}
	var ping struct {
		Version string  `json:"version"`
		Tempo   float64 `json:"tempo"`
		Playing bool    `json:"playing"`
	}
	if err := c.call("ping", nil, &ping); err != nil {
		st.Error = err.Error()
	} else if err := c.call("tracks", nil, &st.Tracks); err != nil {
		st.Error = err.Error()
	} else {
		st.Connected, st.Version, st.Tempo, st.Playing = true, ping.Version, ping.Tempo, ping.Playing
	}
	c.mu.Lock()
	c.status = st
	c.mu.Unlock()
	return st
}

// Run polls every interval until stop is closed.
func (c *Client) Run(interval time.Duration, stop <-chan struct{}) {
	for {
		c.Poll()
		select {
		case <-stop:
			return
		case <-time.After(interval):
		}
	}
}

// ErrNotRunning means nothing answered: Live is closed or the Remote Script
// isn't selected as a Control Surface.
var ErrNotRunning = errors.New("Ableton isn't answering: is Live open with the Chromesthesia control surface selected?")

// Item is an entry in Live's browser.
type Item struct {
	Name     string   `json:"name"`
	Folder   bool     `json:"folder"`
	Loadable bool     `json:"loadable"`
	Path     []string `json:"path,omitempty"`
}

// Browse lists what's at a browser path (a category such as "sounds", then
// names). An empty path lists the categories this Live has.
func (c *Client) Browse(path []string) ([]Item, error) {
	var items []Item
	err := c.callWithin("browse", map[string]any{"path": nonNil(path)}, &items, 3*time.Second)
	for i := range items {
		items[i].Path = append(append([]string(nil), path...), items[i].Name)
	}
	return items, err
}

// Search finds loadable items under path whose name contains text. Live
// bounds the search, so a huge library returns a partial list.
func (c *Client) Search(path []string, text string, limit int) ([]Item, error) {
	var r struct {
		Items []Item `json:"items"`
	}
	err := c.callWithin("search", map[string]any{"path": nonNil(path), "text": text, "limit": limit}, &r, 3*time.Second)
	for i := range r.Items {
		r.Items[i].Loadable = true
	}
	return r.Items, err
}

// Load loads the browser item at path onto the track (0-based), replacing
// its instrument when it's an instrument. Live's undo reverts it.
func (c *Client) Load(track int, path []string) (string, error) {
	var r struct {
		Loaded string `json:"loaded"`
	}
	err := c.callWithin("load", map[string]any{"track": track, "path": path}, &r, 5*time.Second)
	return r.Loaded, err
}

func nonNil(path []string) []string {
	if path == nil {
		return []string{}
	}
	return path
}

// call sends one request and decodes the reply's result into out.
func (c *Client) call(cmd string, args, out any) error {
	return c.callWithin(cmd, args, out, c.timeout)
}

func (c *Client) callWithin(cmd string, args, out any, timeout time.Duration) error {
	c.mu.Lock()
	c.nextID++
	id := c.nextID
	c.mu.Unlock()

	conn, err := net.Dial("udp", c.addr)
	if err != nil {
		return err
	}
	defer conn.Close()
	req, _ := json.Marshal(map[string]any{"id": id, "cmd": cmd, "args": args})
	if _, err := conn.Write(req); err != nil {
		return ErrNotRunning
	}
	deadline := time.Now().Add(timeout)
	data, err := readReply(conn, id, deadline)
	if err != nil {
		return err
	}
	var reply struct {
		OK     bool            `json:"ok"`
		Result json.RawMessage `json:"result"`
		Error  string          `json:"error"`
	}
	if err := json.Unmarshal(data, &reply); err != nil {
		return fmt.Errorf("Live: bad reply: %w", err)
	}
	if !reply.OK {
		return fmt.Errorf("Live: %s", reply.Error)
	}
	return json.Unmarshal(reply.Result, out)
}

// readReply collects the datagrams of request id's reply. Each starts with a
// header line "<id> <part> <parts>"; macOS caps a datagram at 9216 bytes, so
// big replies come in several parts. Datagrams for other ids (late replies
// to earlier requests) are skipped.
func readReply(conn net.Conn, id int, deadline time.Time) ([]byte, error) {
	buf := make([]byte, 1<<16)
	var parts [][]byte
	got := 0
	for {
		conn.SetReadDeadline(deadline)
		n, err := conn.Read(buf)
		if err != nil {
			if got > 0 {
				return nil, fmt.Errorf("Live: reply incomplete (%d of %d parts)", got, len(parts))
			}
			return nil, ErrNotRunning // timeout, or "connection refused" from an unbound port
		}
		header, body, ok := strings.Cut(string(buf[:n]), "\n")
		var rid, part, total int
		if !ok {
			continue
		}
		if _, err := fmt.Sscanf(header, "%d %d %d", &rid, &part, &total); err != nil || rid != id || total < 1 || part < 0 || part >= total {
			continue
		}
		if parts == nil {
			parts = make([][]byte, total)
		}
		if part < len(parts) && parts[part] == nil {
			parts[part] = []byte(body)
			got++
		}
		if got == len(parts) {
			return bytes.Join(parts, nil), nil
		}
	}
}

// ListensTo reports whether a track's MIDI input is the given port. Live
// shows IAC ports either by name ("red") or as "IAC Driver (red)"; the match
// is on the whole port name, so "orange" doesn't match "light orange".
func ListensTo(t Track, port string) bool {
	in := strings.TrimSpace(t.Input)
	if i := strings.LastIndexByte(in, '('); i >= 0 && strings.HasSuffix(in, ")") {
		in = in[i+1 : len(in)-1]
	}
	return port != "" && strings.EqualFold(strings.TrimSpace(in), strings.TrimSpace(port))
}

// HearsEverything reports whether a track listens to all MIDI inputs, so it
// plays every color's notes.
func HearsEverything(t Track) bool {
	return t.MIDI && strings.EqualFold(strings.TrimSpace(t.Input), "All Ins")
}
