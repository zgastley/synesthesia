// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Package web serves the control UI and a small JSON API:
//
//	GET   /api/settings  current settings
//	PATCH /api/settings  merge a partial settings object (only the fields sent change)
//	GET   /api/meta      choices for dropdowns (scales, MIDI ports, modes)
//	GET   /api/status    live engine status
//	POST  /api/wires     {"code": "..."} check wires without using them
//	POST  /api/panic     silence everything
//	POST  /api/record    {"on": true|false} start/stop recording a session
//	GET   /api/cameras   cameras that can be opened, with snapshots (takes a few seconds)
//	GET   /api/live      Ableton connection, tracks, and which track each color plays
//	GET   /api/live/suggest?color=Green   sounds from Live's browser suited to the color's role
//	GET   /api/live/browse?path=["sounds"]  what's at a path in Live's browser
//	POST  /api/live/load {"color": "Green", "path": [...]}  load it onto the color's track
package web

import (
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"

	"github.com/zgastley/synesthesia/instrument/camera"
	"github.com/zgastley/synesthesia/instrument/engine"
	"github.com/zgastley/synesthesia/instrument/live"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/wires"
)

//go:embed static
var static embed.FS

// Recording starts and stops session recordings. Implemented by the app.
type Recording interface {
	Start() (path string, err error)
	Stop() error
	Current() string // path being recorded, "" if not recording
}

// Cameras lists the cameras for the picker. Implemented by the app.
type Cameras interface {
	List() []camera.Info
}

// Server wires the API to the engine and settings.
type Server struct {
	Store   *settings.Store
	Engine  *engine.Engine
	Rec     Recording
	Cameras Cameras
	Live    *live.Client // nil = no Ableton bridge
	// Ports lists the MIDI output and input ports. Implemented by the app, since
	// only its main goroutine sees new ones.
	Ports func() (out, in []string)
}

// colorTracks is one color's place in the Live set.
type colorTracks struct {
	Color      string       `json:"color"`
	Port       string       `json:"port"`
	Role       string       `json:"role,omitempty"`
	Tracks     []live.Track `json:"tracks"`     // tracks whose MIDI input is this color's port
	Everything []live.Track `json:"everything"` // tracks listening to All Ins (they hear every color)
}

// Handler returns the HTTP handler for the UI and API.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	sub, _ := fs.Sub(static, "static")
	mux.Handle("/", http.FileServer(http.FS(sub)))

	mux.HandleFunc("GET /api/settings", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, s.Store.Get())
	})
	mux.HandleFunc("PATCH /api/settings", func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		// Validate against a scratch copy first so a bad body changes nothing.
		scratch := s.Store.Get().Clone()
		if err := json.Unmarshal(body, &scratch); err != nil {
			http.Error(w, "bad settings JSON: "+err.Error(), http.StatusBadRequest)
			return
		}
		// Unmarshalling onto the current settings changes only the fields
		// present in the body.
		if err := s.Store.Update(func(st *settings.Settings) { _ = json.Unmarshal(body, st) }); err != nil {
			log.Printf("web: saving settings: %v", err)
		}
		writeJSON(w, s.Store.Get())
	})
	mux.HandleFunc("GET /api/meta", func(w http.ResponseWriter, r *http.Request) {
		scales := make([]string, len(theory.Scales))
		for i, sc := range theory.Scales {
			scales[i] = sc.Name
		}
		out, in := s.Ports()
		writeJSON(w, map[string]any{
			"scales":    scales,
			"ports":     out,
			"inPorts":   in,
			"modes":     []string{settings.ModePulse, settings.ModeHold, settings.ModeTrack},
			"noteModes": []string{settings.NoteArea, settings.NoteSingle, settings.NoteSpatial},
		})
	})
	mux.HandleFunc("GET /api/status", func(w http.ResponseWriter, r *http.Request) {
		rec := ""
		if s.Rec != nil {
			rec = s.Rec.Current()
		}
		writeJSON(w, map[string]any{"engine": s.Engine.Status(), "recording": rec})
	})
	mux.HandleFunc("GET /api/cameras", func(w http.ResponseWriter, r *http.Request) {
		var list []camera.Info
		if s.Cameras != nil {
			list = s.Cameras.List()
		}
		writeJSON(w, map[string]any{"cameras": list, "names": camera.Names()})
	})
	mux.HandleFunc("GET /api/live", func(w http.ResponseWriter, r *http.Request) {
		if s.Live == nil {
			writeJSON(w, map[string]any{"status": live.Status{Error: "Ableton bridge is off"}})
			return
		}
		st := s.Live.Status()
		set := s.Store.Get()
		everything := []live.Track{} // not nil: the page counts them
		for _, t := range st.Tracks {
			if live.HearsEverything(t) {
				everything = append(everything, t)
			}
		}
		var colors []colorTracks
		for _, c := range set.Colors {
			if !c.Enabled {
				continue
			}
			ct := colorTracks{Color: c.Name, Port: c.Port, Tracks: []live.Track{}, Everything: everything}
			if set.Arrangement == settings.ArrangeBand {
				ct.Role = set.RoleOf(c.Name)
			}
			for _, t := range st.Tracks {
				if live.ListensTo(t, c.Port) {
					ct.Tracks = append(ct.Tracks, t)
				}
			}
			colors = append(colors, ct)
		}
		writeJSON(w, map[string]any{"status": st, "colors": colors})
	})
	mux.HandleFunc("GET /api/live/suggest", func(w http.ResponseWriter, r *http.Request) {
		if !s.liveReady(w) {
			return
		}
		set := s.Store.Get()
		color := r.URL.Query().Get("color")
		role := ""
		if set.Arrangement == settings.ArrangeBand {
			role = set.RoleOf(color)
		}
		var groups []live.Group
		var err error
		if role != "" && role != settings.RoleOff {
			groups, err = s.Live.Suggest(role, 40)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		writeJSON(w, map[string]any{"color": color, "role": role, "groups": groups})
	})
	mux.HandleFunc("GET /api/live/browse", func(w http.ResponseWriter, r *http.Request) {
		if !s.liveReady(w) {
			return
		}
		var path []string
		if p := r.URL.Query().Get("path"); p != "" {
			if err := json.Unmarshal([]byte(p), &path); err != nil {
				http.Error(w, "path must be a JSON array of names", http.StatusBadRequest)
				return
			}
		}
		items, err := s.Live.Browse(path)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		writeJSON(w, map[string]any{"path": path, "items": items})
	})
	mux.HandleFunc("POST /api/live/load", func(w http.ResponseWriter, r *http.Request) {
		if !s.liveReady(w) {
			return
		}
		var req struct {
			Color string   `json:"color"`
			Path  []string `json:"path"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Path) < 2 {
			http.Error(w, "want {\"color\": ..., \"path\": [category, ..., item]}", http.StatusBadRequest)
			return
		}
		track, ok := s.trackFor(req.Color)
		if !ok {
			http.Error(w, fmt.Sprintf("no Live track listens to %s's port", req.Color), http.StatusConflict)
			return
		}
		loaded, err := s.Live.Load(track.Index, req.Path)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		s.Live.Poll() // show the new device right away
		writeJSON(w, map[string]any{"loaded": loaded, "track": track.Name, "index": track.Index})
	})
	mux.HandleFunc("POST /api/wires", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Code string `json:"code"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, wires.NewCheck(req.Code, s.Store.Get().ColorNames()))
	})
	mux.HandleFunc("POST /api/panic", func(w http.ResponseWriter, r *http.Request) {
		s.Engine.Reset()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /api/record", func(w http.ResponseWriter, r *http.Request) {
		if s.Rec == nil {
			http.Error(w, "recording unavailable", http.StatusNotImplemented)
			return
		}
		var req struct {
			On bool `json:"on"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		var err error
		if req.On {
			_, err = s.Rec.Start()
		} else {
			err = s.Rec.Stop()
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]string{"recording": s.Rec.Current()})
	})
	return localOnly(mux)
}

// liveReady answers with an error unless Ableton is connected.
func (s *Server) liveReady(w http.ResponseWriter) bool {
	if s.Live == nil || !s.Live.Status().Connected {
		http.Error(w, "Ableton isn't connected", http.StatusServiceUnavailable)
		return false
	}
	return true
}

// trackFor finds the Live track a color plays: the first whose MIDI input
// is the color's port.
func (s *Server) trackFor(color string) (live.Track, bool) {
	port := ""
	for _, c := range s.Store.Get().Colors {
		if c.Name == color {
			port = c.Port
		}
	}
	for _, t := range s.Live.Status().Tracks {
		if live.ListensTo(t, port) {
			return t, true
		}
	}
	return live.Track{}, false
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("web: encode response: %v", err)
	}
}
