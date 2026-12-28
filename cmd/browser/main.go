// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

//go:build js && wasm

// Command browser is the instrument for a web page: the desktop app's
// tracking, music, timing and control panel, with camera pictures coming from
// JavaScript and notes going to it. It runs in a Web Worker
// (browser/worker.js), which sees one global object, chroma:
//
//	chroma.start(settings, v1Colors)  begin; settings is a saved settings file or ""
//	chroma.frame(rgba, w, h, from, to, speed, paused)  play a camera picture, or what a line crossed; returns what's in view
//	chroma.behind(id, rgba, w, h)     play a camera picture for a layer that isn't in front
//	chroma.again()                    every layer lets go of its notes and plays what it has afresh
//	chroma.photo(rgba, w, h, drawing) look at a photo or drawing, to play with scan
//	chroma.scan(from, to, speed, paused)  play the part of the photo a playhead just crossed
//	                                  (0..1 across it, at speed photos per second;
//	                                  from < 0 = all of it)
//	chroma.peek(at)                   what's under the playhead, without playing it
//	chroma.api(method, path, body)    the control panel's API (see instrument/web)
//	chroma.cameraNote(text)           why there's no picture ("" = there is one)
//
// The picture being played may be one of several layers. The others play too,
// each its own drawing or photo, all on one clock:
//
//	chroma.add(id)                    a new layer: a copy of the one in front
//	chroma.front(id, beats)           bring a layer to the front, for everything above;
//	                                  the one there goes on by itself, its line crossing in beats (0 = no line)
//	chroma.rest(on, beat)             the music stops, to go on from beat (below 0 = here), or goes on
//	chroma.play(on, beat, beats)      start or stop the layers behind, from beat of a line that takes beats
//	chroma.step(id)                   play what a layer behind has just crossed
//	chroma.drop(id)                   remove a layer
//	chroma.rebuild(json)              put other layers in place of all there are
//	chroma.picture(id, rgba, w, h, drawing)  chroma.photo for a layer behind
//	chroma.song(method, path, body)   chroma.api for the whole song: its wires read and change any layer
//
// MIDI arrives at the global function onMidi(port, status, data1, data2, object, layer).
package main

import (
	"encoding/json"
	"image"
	"math"
	"slices"
	"strings"
	"syscall/js"
	"time"

	"github.com/zgastley/synesthesia/instrument/engine"
	"github.com/zgastley/synesthesia/instrument/pixels"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/wires"
)

type app struct {
	id      int
	beats   float64       // how long its line takes, while it's behind
	head    float64       // where its line was
	camera  bool          // it plays the camera, not a photo
	cameraW int           // how wide the camera's pictures are
	framed  time.Time     // when it last had one while not in front
	done    chan struct{} // closed when it's removed

	shown map[uint64]*scene.Shape // outlines the page has, by object
	store *settings.Store
	eng   *engine.Engine
	det   pixels.Detector
	buf   []uint8           // the last picture
	fresh settings.Settings // what a first visit starts with

	kept []scene.Blob // from the last camera picture

	photo         scene.Frame // what was found in the photo
	photoW        int
	photoH        int
	photoSettings *settings.Settings // the settings it was found with
}

type midiOut struct{ layer int }

func (o midiOut) Send(port string, msg []byte) error { return o.SendFor(0, port, msg) }

// SendFor says whose note it is, so the page can give it that object's shape.
func (o midiOut) SendFor(object uint64, port string, msg []byte) error {
	args := []any{port, 0, 0, 0, int(object), o.layer}
	for i := range min(3, len(msg)) {
		args[i+1] = int(msg[i])
	}
	js.Global().Call("onMidi", args...)
	return nil
}

// initial is what the instrument starts with: the saved settings, or on a
// first visit the desktop app's defaults in its most hands-on mode, where
// every object in view sounds, position sets its pitch, and moving it bends
// the note and opens the sound up.
func initial(saved, v1Colors string) (settings.Settings, error) {
	if saved != "" {
		if s, err := settings.Parse([]byte(saved)); err == nil && len(s.Colors) > 0 {
			if !strings.Contains(saved, `"height_pitch"`) { // from before these were the starting settings
				s.Play.HeightPitch = true
			}
			goldIsYellow(s.Colors)
			return forBrowser(s), nil
		}
	}
	s, err := settings.FromV1Colors([]byte(v1Colors))
	if err != nil {
		return s, err
	}
	s.Play.Mode, s.Play.NoteMode, s.Play.MPE = settings.ModeTrack, settings.NoteSpatial, true
	s.Compose.Enabled, s.Compose.Progression, s.Compose.BarsPerChord = true, "Imaj7 IVmaj7", 2
	s.Tempo.BPM = 90
	s.Detection.ProcessWidth = 640
	s.Play.HeightPitch = true
	for i := range s.Colors {
		s.Colors[i].Enabled = true
	}
	s.Wires = `# What you do -> what it changes
# Drag the picture fast:
playhead.speed -> all.brightness 0.5..1
# Lift something red:
red.height -> blue.brightness`
	goldIsYellow(s.Colors)
	return forBrowser(s), nil
}

// goldIsYellow moves the desktop defaults' line between orange and yellow, which
// has golden yellows as orange. Ranges anyone has tuned are left alone.
func goldIsYellow(colors []settings.Color) {
	for i := range colors {
		switch c := &colors[i]; {
		case c.Name == "Orange" && c.HSVUpper[0] == 25:
			c.HSVUpper[0] = 21
		case c.Name == "Yellow" && c.HSVLower[0] == 26:
			c.HSVLower[0] = 22
		}
	}
}

// plain reports whether a color is black, white or a gray.
func plain(c settings.Color) bool {
	return !c.Taught && max(c.RGB[0], c.RGB[1], c.RGB[2])-min(c.RGB[0], c.RGB[1], c.RGB[2]) < 40
}

// forBrowser turns off what a page can't do: follow another program's clock.
func forBrowser(s settings.Settings) settings.Settings {
	s.Tempo.Mode = settings.TempoLead
	return s
}

func (a *app) start(saved, v1Colors string) error {
	s, err := initial(saved, v1Colors)
	if err != nil {
		return err
	}
	if a.fresh, err = initial("", v1Colors); err != nil {
		return err
	}
	a.fresh.Normalize()                // as the store would, so the two compare equal
	a.store = settings.NewStore(s, "") // the page keeps them between visits
	a.eng = engine.New(a.store, midiOut{a.id})
	a.tick()
	return nil
}

// tick plays notes that are due: those on the beat can't wait for the next picture.
func (a *app) tick() {
	a.done = make(chan struct{})
	go func() {
		for {
			select {
			case <-a.done:
				return
			case <-time.After(4 * time.Millisecond):
				a.eng.Voices.Tick(time.Now())
			}
		}
	}()
}

func (a *app) take(px js.Value, w, h int) {
	if n := 4 * w * h; len(a.buf) != n {
		a.buf = make([]uint8, n)
	}
	js.CopyBytesToGo(a.buf, px)
}

// loadPhoto keeps a photo for scan.
func (a *app) loadPhoto(px js.Value, w, h int, drawing bool) {
	a.camera = false
	a.eng.Drawing = drawing
	a.take(px, w, h)
	a.photoW, a.photoH, a.photoSettings = w, h, nil
}

// look finds the photo's colors, again if a setting changed.
func (a *app) look(now time.Time) {
	if s := a.store.Get(); s != a.photoSettings { // new photo, or a setting changed
		look := *s
		look.Detection.ProcessWidth = 0
		a.det.Still = true
		a.photo = a.det.Detect(a.buf, a.photoW, a.photoH, now, &look)
		if !a.eng.Drawing { // nothing is too big in a photo, but what's behind it all isn't an object
			a.photo = a.photo.WithoutBackground(func(name string) bool {
				return slices.ContainsFunc(s.Colors, func(c settings.Color) bool { return c.Name == name && plain(c) })
			})
		}
		a.photoSettings = s
		a.eng.RecordStage("detect", time.Since(now))
	}
}

// under is a picture with only what lies between two places across it (all
// of it if from is below 0).
func under(f scene.Frame, from, to float64) scene.Frame {
	if from < 0 {
		return f
	}
	w := float64(f.Width)
	lo, hi := min(from, to)*w, max(from, to)*w
	all := f.Blobs
	f.Blobs = nil
	for _, b := range all {
		if float64(b.Rect.Min.X) <= hi && lo < float64(b.Rect.Max.X) {
			f.Blobs = append(f.Blobs, b)
		}
	}
	return f
}

// learn makes a color of what's at (x, y) in a picture, for the page to add. Was
// is the taught color it's another look at, if any.
func (a *app) learn(px js.Value, w, h, x, y int) reply {
	rgba := make([]uint8, 4*w*h)
	js.CopyBytesToGo(rgba, px)
	c, err := pixels.Learn(rgba, w, h, x, y)
	if err != nil {
		return reply{Error: err.Error()}
	}
	was := ""
	colors := a.store.Get().Colors
	if i := pixels.Match(colors, c); i >= 0 {
		was = colors[i].Name
	}
	return reply{Body: map[string]any{"color": c, "was": was}}
}

// peek reports what's under a resting playhead (at < 0 = all of the photo).
func (a *app) peek(at float64) string {
	a.look(time.Now())
	objects := []object{}
	least := a.store.Get().Detection.MinArea * float64(a.photoW*a.photoH)
	for _, b := range under(a.photo, at, at).Blobs {
		if b.Area < least {
			continue // the detector reports a little smaller, for things already playing
		}
		objects = append(objects, object{Color: b.Color, Box: box(b.Rect, a.photoW, a.photoH), Tall: 1, Shape: newOutline(b.Shape)})
	}
	return toJSON(map[string]any{"objects": objects})
}

// scan plays what a playhead touched moving between two places in the photo.
func (a *app) scan(from, to, speed float64) string {
	now := time.Now()
	a.look(now)
	f := under(a.photo, from, to)
	f.Time = now
	a.eng.Playhead = nil
	if from >= 0 {
		a.eng.Playhead = &wires.Playhead{X: to, Speed: speed}
	}
	a.eng.Steady, a.eng.Live = true, false
	a.eng.Process(f, now)
	return toJSON(map[string]any{"objects": a.inView(a.photoW, a.photoH), "bpm": a.eng.Clock.BPM(), "beat": a.eng.Clock.Beat(now), "wires": a.eng.WireReadings(), "live": a.eng.Moving()})
}

// frame plays one camera picture, or the part of it a line crossing it has
// just passed (from < 0 = no line), and reports what's in view.
func (a *app) frame(px js.Value, w, h int, from, to, speed float64) string {
	a.camera, a.cameraW = true, w
	a.take(px, w, h)
	start := time.Now()
	a.det.Still = false
	f := scene.Declutter(a.det.Detect(a.buf, w, h, start, a.store.Get()), a.kept)
	a.kept = f.Blobs
	detected := time.Now()
	a.eng.RecordStage("detect", detected.Sub(start))
	a.eng.Steady, a.eng.Live, a.eng.Playhead = from >= 0, from >= 0, nil
	if from >= 0 {
		a.eng.Playhead = &wires.Playhead{X: to, Speed: speed}
	}
	a.eng.Process(under(f, from, to), detected)
	a.eng.RecordStage("engine", time.Since(detected))
	return toJSON(map[string]any{"objects": a.inView(w, h), "bpm": a.eng.Clock.BPM(), "beat": a.eng.Clock.Beat(time.Now()), "wires": a.eng.WireReadings(), "live": a.eng.Moving()})
}

type object struct {
	ID       uint64     `json:"id"`
	Color    string     `json:"color"`
	Sounding bool       `json:"sounding"`
	Speed    float64    `json:"speed"` // frame-widths a second
	Box      [4]float64 `json:"box"`   // x, y, width, height, 0..1 of the picture
	Tall     float64    `json:"tall"`  // under the line, against its tallest; 1 without a line
	Shape    *outline   `json:"shape,omitempty"`
}

// outline is a scene.Shape for the page, sent when it's new or has changed.
type outline struct {
	Line   []int     `json:"line"` // x, y, x, y..., in thousandths of the box
	Round  float64   `json:"round"`
	Ripple []float64 `json:"ripple"`
}

func newOutline(s *scene.Shape) *outline {
	if s == nil {
		return nil
	}
	o := &outline{Round: math.Round(s.Round*100) / 100}
	for _, p := range s.Outline {
		o.Line = append(o.Line, int(p[0]*1000), int(p[1]*1000))
	}
	for _, r := range s.Ripple {
		o.Ripple = append(o.Ripple, math.Round(r*1000)/1000)
	}
	return o
}

// inView lists the tracked objects in a picture of the given size.
func (a *app) inView(w, h int) []object {
	sounding := map[uint64]bool{}
	for _, v := range a.eng.Voices.Sounding() {
		sounding[v.Key.Object()] = true
	}
	objects, shown := []object{}, map[uint64]*scene.Shape{}
	for _, o := range a.eng.Objects() {
		it := object{ID: o.ID, Color: o.Color, Sounding: sounding[o.ID], Speed: o.Speed, Box: box(o.Rect, w, h), Tall: 1}
		if o.Shape != nil && a.eng.Playhead != nil {
			it.Tall = o.Shape.At((a.eng.Playhead.X*float64(w) - float64(o.Rect.Min.X)) / float64(max(o.Rect.Dx(), 1)))
		}
		if shown[o.ID] = o.Shape; a.shown[o.ID] != o.Shape {
			it.Shape = newOutline(o.Shape)
		}
		objects = append(objects, it)
	}
	a.shown = shown
	return objects
}

// box is a rectangle as shares of a picture's size.
func box(r image.Rectangle, w, h int) [4]float64 {
	fw, fh := float64(w), float64(h)
	return [4]float64{float64(r.Min.X) / fw, float64(r.Min.Y) / fh, float64(r.Dx()) / fw, float64(r.Dy()) / fh}
}

// reply is an API answer: a body, or an error.
type reply struct {
	Body  any    `json:"body"`
	Error string `json:"error,omitempty"`
}

// api answers the same requests as the desktop app's web server, as far as
// they make sense in a page.
func (a *app) api(method, path, body string) reply {
	switch method + " " + path {
	case "GET /api/settings":
		return reply{Body: a.store.Get()}
	case "GET /api/fresh": // the starting settings, which ready-made scenes build on
		return reply{Body: a.fresh}
	case "PATCH /api/settings":
		// Try it on a copy first, so a bad body changes nothing.
		scratch := a.store.Get().Clone()
		if err := json.Unmarshal([]byte(body), &scratch); err != nil {
			return reply{Error: "bad settings: " + err.Error()}
		}
		a.store.Update(func(s *settings.Settings) { *s = forBrowser(scratch) })
		return reply{Body: a.store.Get()}
	case "PUT /api/settings": // a whole settings file, e.g. from the desktop app
		s, err := settings.Parse([]byte(body))
		if err != nil || len(s.Colors) == 0 {
			return reply{Error: "That isn't a Synesthesia settings file."}
		}
		// Finding colors is slower here than with OpenCV. The desktop's
		// sharper settings would drop most pictures; the panel can still
		// raise it.
		s.Detection.ProcessWidth = 640
		a.eng.Reset()
		a.store.Update(func(cur *settings.Settings) { *cur = forBrowser(s) })
		return reply{Body: a.store.Get()}
	case "GET /api/meta":
		scales := make([]string, len(theory.Scales))
		for i, sc := range theory.Scales {
			scales[i] = sc.Name
		}
		return reply{Body: map[string]any{"scales": scales, "ports": []string{}, "inPorts": []string{}}}
	case "GET /api/status":
		return reply{Body: map[string]any{"engine": a.eng.Status(), "recording": ""}}
	case "POST /api/wires":
		var req struct {
			Code  string   `json:"code"`
			Names []string `json:"names"` // the colors there will be, if not this layer's
			Song  bool     `json:"song"`  // it's for Master
		}
		if err := json.Unmarshal([]byte(body), &req); err != nil {
			return reply{Error: err.Error()}
		}
		names := a.store.Get().ColorNames()
		if req.Names != nil {
			names = req.Names
		}
		c := wires.NewCheck(req.Code, names)
		if a.eng.Follows && !req.Song {
			c = withoutSong(c)
		}
		return reply{Body: c}
	case "POST /api/chords": // can these be read?
		var req struct {
			Progression string `json:"progression"`
		}
		if err := json.Unmarshal([]byte(body), &req); err != nil {
			return reply{Error: err.Error()}
		}
		s, problem := a.store.Get(), ""
		if _, err := theory.ParseProgression(req.Progression, s.Harmony.Root, theory.ScaleByName(s.Harmony.Scale), 1); err != nil {
			problem = err.Error()
		}
		return reply{Body: map[string]string{"error": problem}}
	case "POST /api/align": // where the page's line is, in beats since a bar line
		var req struct {
			Beat float64 `json:"beat"`
			At   float64 `json:"at"` // when, in ms since 1970: it may have waited for a picture
		}
		if err := json.Unmarshal([]byte(body), &req); err != nil {
			return reply{Error: err.Error()}
		}
		at, perf := time.Now(), js.Global().Get("performance")
		if req.At > 0 {
			waited := perf.Get("timeOrigin").Float() + perf.Call("now").Float() - req.At
			at = at.Add(-time.Duration(max(0, min(1000, waited)) * float64(time.Millisecond)))
		}
		a.eng.Clock.Align(at, req.Beat, float64(a.store.Get().Compose.BeatsPerBar))
		return reply{}
	case "POST /api/panic":
		a.eng.Reset()
		return reply{}
	}
	return reply{Error: method + " " + path + " isn't available in the browser"}
}

func toJSON(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return `{"error":"internal error"}`
	}
	return string(b)
}

func main() {
	a := &app{id: 1} // the layer in front
	all := &layers{list: []*app{a}, held: -1}
	js.Global().Set("chroma", js.ValueOf(map[string]any{
		"start": js.FuncOf(func(_ js.Value, v []js.Value) any {
			if err := a.start(v[0].String(), v[1].String()); err != nil {
				return err.Error()
			}
			return ""
		}),
		"frame": js.FuncOf(func(_ js.Value, v []js.Value) any {
			a.eng.Paused = v[6].Truthy()
			return a.frame(v[0], v[1].Int(), v[2].Int(), v[3].Float(), v[4].Float(), v[5].Float())
		}),
		"behind": js.FuncOf(func(_ js.Value, v []js.Value) any {
			if l := all.get(v[0].Int()); l != nil && l != a && l != all.song && all.playing {
				return all.frame(l, v[1], v[2].Int(), v[3].Int())
			}
			return ""
		}),
		"photo": js.FuncOf(func(_ js.Value, v []js.Value) any {
			a.loadPhoto(v[0], v[1].Int(), v[2].Int(), v[3].Truthy())
			return nil
		}),
		"scan": js.FuncOf(func(_ js.Value, v []js.Value) any {
			a.eng.Paused = v[3].Truthy()
			return a.scan(v[0].Float(), v[1].Float(), v[2].Float())
		}),
		"learn": js.FuncOf(func(_ js.Value, v []js.Value) any {
			return toJSON(a.learn(v[0], v[1].Int(), v[2].Int(), v[3].Int(), v[4].Int()))
		}),
		"peek": js.FuncOf(func(_ js.Value, v []js.Value) any { return a.peek(v[0].Float()) }),
		"api": js.FuncOf(func(_ js.Value, v []js.Value) any {
			r := a.api(v[0].String(), v[1].String(), v[2].String())
			if m := v[0].String(); m != "GET" && v[1].String() == "/api/settings" && r.Error == "" {
				all.share(a)
			}
			return toJSON(r)
		}),
		"song": js.FuncOf(func(_ js.Value, v []js.Value) any {
			if all.song == nil {
				return toJSON(reply{Error: "there's one layer"})
			}
			return toJSON(all.song.api(v[0].String(), v[1].String(), v[2].String()))
		}),
		"cameraNote": js.FuncOf(func(_ js.Value, v []js.Value) any { a.eng.SetCameraNote(v[0].String()); return nil }),
		"add":        js.FuncOf(func(_ js.Value, v []js.Value) any { all.add(v[0].Int(), a); return nil }),
		"front": js.FuncOf(func(_ js.Value, v []js.Value) any {
			if next := all.get(v[0].Int()); next != nil && next != all.song {
				a.beats = v[1].Float()
				a.head = all.at(a, time.Now())
				a.framed = time.Now() // its notes last until its next picture
				a = next
			}
			return nil
		}),
		"again": js.FuncOf(func(js.Value, []js.Value) any {
			for _, l := range all.everyone() {
				l.eng.Reset()
			}
			return nil
		}),
		"rest": js.FuncOf(func(_ js.Value, v []js.Value) any {
			if v[0].Truthy() {
				a.eng.Clock.Rest(time.Now(), v[1].Float())
			} else {
				a.eng.Clock.Wake(time.Now())
			}
			return nil
		}),
		"play": js.FuncOf(func(_ js.Value, v []js.Value) any {
			all.play(a, v[0].Truthy(), v[1].Float(), v[2].Float())
			return nil
		}),
		"step": js.FuncOf(func(_ js.Value, v []js.Value) any {
			if l := all.get(v[0].Int()); l != nil && l != a && all.playing {
				if l == all.song {
					return all.conduct(a)
				}
				return all.step(l)
			}
			return ""
		}),
		"rebuild": js.FuncOf(func(_ js.Value, v []js.Value) any {
			next, r := all.rebuild(a, v[0].String())
			a = next
			return toJSON(r)
		}),
		"picture": js.FuncOf(func(_ js.Value, v []js.Value) any { // chroma.photo for a layer behind
			if l := all.get(v[0].Int()); l != nil && l != all.song {
				l.loadPhoto(v[1], v[2].Int(), v[3].Int(), v[4].Truthy())
			}
			return nil
		}),
		"drop": js.FuncOf(func(_ js.Value, v []js.Value) any {
			if l := all.get(v[0].Int()); l != nil && l != a && l != all.song {
				all.drop(l)
			}
			return nil
		}),
	}))
	select {}
}
