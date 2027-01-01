// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Command chromesthesia is the v2 instrument: camera → vision → engine →
// MIDI, with a web UI for control.
//
//	go run ./cmd/chromesthesia                     # play live
//	go run ./cmd/chromesthesia -replay rec.jsonl   # play a recorded session (no camera)
package main

import (
	"errors"
	"flag"
	"fmt"
	"image"
	"image/color"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"sort"
	"sync"
	"syscall"
	"time"

	"gocv.io/x/gocv"

	"github.com/zgastley/synesthesia/instrument/camera"
	"github.com/zgastley/synesthesia/instrument/engine"
	"github.com/zgastley/synesthesia/instrument/live"
	"github.com/zgastley/synesthesia/instrument/midiio"
	"github.com/zgastley/synesthesia/instrument/replay"
	"github.com/zgastley/synesthesia/instrument/scene"
	"github.com/zgastley/synesthesia/instrument/settings"
	"github.com/zgastley/synesthesia/instrument/theory"
	"github.com/zgastley/synesthesia/instrument/track"
	"github.com/zgastley/synesthesia/instrument/vision"
	"github.com/zgastley/synesthesia/instrument/voice"
	"github.com/zgastley/synesthesia/instrument/web"
)

// macOS only allows UI windows on the process's main thread. Pinning here,
// before main runs, keeps the main goroutine (which owns the preview window)
// on that thread.
func init() { runtime.LockOSThread() }

func main() {
	settingsPath := flag.String("settings", "chromesthesia.json", "settings file (created on first change)")
	v1Colors := flag.String("colors", "color-config.json", "v1 color config to import colors from when there's no settings file")
	addr := flag.String("addr", "localhost:8090", "web UI address")
	replayPath := flag.String("replay", "", "play a recorded session instead of the camera")
	recDir := flag.String("recordings", "recordings", "directory for session recordings")
	noWindow := flag.Bool("no-window", false, "don't open the camera preview window")
	mute := flag.Bool("mute", false, "don't send MIDI (UI and tracking still run)")
	flag.Parse()

	initial, err := settings.Load(*settingsPath, *v1Colors)
	if err != nil {
		log.Fatal(err)
	}
	store := settings.NewStore(initial, *settingsPath)

	var out voice.Out = discard{}
	onMain := midiio.NewMainThread()
	log.Printf("MIDI output ports: %v", midiio.Ports()) // the first use of MIDI, which has to be here
	findPorts := onMain.Serve                           // picks up MIDI ports created while running; main goroutine only
	if !*mute {
		midiOut := midiio.New()
		out = midiOut
		findPorts = func() {
			onMain.Serve()
			midiOut.Refresh(time.Now())
		}
	}
	defer midiio.Close()

	eng := engine.New(store, out)
	defer eng.Voices.AllOff() // never leave notes hanging in the DAW
	hasPort := midiio.InPortChecker()
	tempo := startTempo(store, eng, out, clockIn{
		listen: func(port string, fn func([]byte)) (stop func(), err error) {
			if !onMain.Do(time.Second, func() { stop, err = midiio.Listen(port, fn) }) {
				err = fmt.Errorf("waiting to open %q", port)
			}
			return stop, err
		},
		there: func(port string) bool {
			there := true // no news if main is busy
			onMain.Do(time.Second, func() { there = hasPort(port) })
			return there
		},
	})
	defer tempo.stop()

	rec := &recorder{dir: *recDir}
	defer rec.Stop()

	cams := &cameraList{store: store}
	ableton := live.New("")
	stopLive := make(chan struct{})
	defer close(stopLive)
	go ableton.Run(2*time.Second, stopLive)
	srv := &web.Server{Store: store, Engine: eng, Rec: rec, Cameras: cams, Live: ableton, Ports: portLister(onMain)}
	go func() {
		log.Printf("Web UI: http://%s", *addr)
		server := &http.Server{Addr: *addr, Handler: srv.Handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second}
		if err := server.ListenAndServe(); err != nil {
			log.Fatalf("web UI: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)

	if *replayPath != "" {
		if err := runReplay(*replayPath, eng, findPorts, stop); err != nil {
			log.Print(err)
		}
		return
	}
	if err := runCamera(store, eng, rec, &cams.live, !*noWindow, findPorts, stop); err != nil {
		log.Print(err)
	}
}

// portLister lists the MIDI output and input ports for the web UI, or the last
// ones it saw if the main goroutine is busy.
func portLister(onMain *midiio.MainThread) func() (out, in []string) {
	type ports struct{ out, in []string }
	var mu sync.Mutex
	last := ports{midiio.Ports(), midiio.InPorts()}
	return func() (out, in []string) {
		mu.Lock()
		defer mu.Unlock()
		var now ports
		if onMain.Do(time.Second, func() { now = ports{midiio.Ports(), midiio.InPorts()} }) {
			last = now
		}
		return last.out, last.in
	}
}

// runCamera is the live loop. It runs on the main goroutine because macOS
// only allows UI windows there.
func runCamera(store *settings.Store, eng *engine.Engine, rec *recorder, live *camera.Snapshot, window bool, findPorts func(), stop <-chan os.Signal) error {
	det := vision.NewDetector()
	defer det.Close()
	img := gocv.NewMat()
	defer img.Close()

	var win *gocv.Window
	if window {
		win = gocv.NewWindow("Chromesthesia")
		defer win.Close()
	}

	feed := camera.Feed{
		Open: openCamera,
		// Silence whatever the old picture was holding, so a camera that's
		// unplugged or switched can't leave notes stuck.
		Interrupted: func() {
			eng.Reset()
			live.Clear()
		},
		Note: func(note string) {
			if note != "" {
				log.Printf("camera: %s", note)
			}
			eng.SetCameraNote(note)
		},
	}
	defer feed.Close()
	frameNo := 0

	for {
		select {
		case <-stop:
			return nil
		default:
		}
		findPorts()
		s := store.Get()

		t := time.Now()
		if !feed.Read(t, s.Camera, &img) {
			// No picture: stay up so the UI can pick another camera, and keep
			// the window responsive.
			if win != nil {
				if key := win.WaitKey(20); key == 'q' || key == 27 {
					return nil
				}
			} else {
				time.Sleep(20 * time.Millisecond)
			}
			continue
		}
		captured := time.Now()
		eng.RecordStage("camera", captured.Sub(t))
		if frameNo++; frameNo%15 == 1 { // a fresh snapshot for the camera picker twice a second
			live.Update(img)
		}

		frame := det.Detect(img, captured, s)
		t = time.Now()
		eng.RecordStage("detect", t.Sub(captured))
		rec.Write(frame)
		eng.Process(frame, t)
		eng.RecordStage("engine", time.Since(t))

		if win != nil {
			t = time.Now()
			drawPreview(&img, s, eng)
			win.IMShow(img)
			key := win.WaitKey(1)
			eng.RecordStage("preview", time.Since(t))
			if key == 'q' || key == 27 { // q or Esc quits
				return nil
			}
		}
	}
}

// openCamera opens a camera and requests its capture mode, logging what the
// camera actually delivers (many fall back to 15 fps at 1080p).
func openCamera(c settings.Camera) (camera.Source, error) {
	cam, err := gocv.OpenVideoCapture(c.Index)
	if err != nil {
		if cam != nil {
			cam.Close() // gocv returns an allocated capture even on failure
		}
		return nil, fmt.Errorf("can't open camera %d (on macOS, the app running this needs camera permission)", c.Index)
	}
	if c.Width > 0 && c.Height > 0 {
		cam.Set(gocv.VideoCaptureFrameWidth, float64(c.Width))
		cam.Set(gocv.VideoCaptureFrameHeight, float64(c.Height))
	}
	if c.FPS > 0 {
		cam.Set(gocv.VideoCaptureFPS, float64(c.FPS))
	}
	log.Printf("Camera %d open: asked for %dx%d@%d, got %.0fx%.0f@%.0f", c.Index, c.Width, c.Height, c.FPS,
		cam.Get(gocv.VideoCaptureFrameWidth), cam.Get(gocv.VideoCaptureFrameHeight), cam.Get(gocv.VideoCaptureFPS))
	return cam, nil
}

// cameraList implements web.Cameras: the live camera from its snapshot,
// the others by opening them briefly.
type cameraList struct {
	store *settings.Store
	live  camera.Snapshot
}

func (c *cameraList) List() []camera.Info {
	active := c.store.Get().Camera.Index
	list := camera.Probe(6, active)
	if thumb, w, h := c.live.Get(); thumb != "" {
		list = append(list, camera.Info{Index: active, Width: w, Height: h, Active: true, Thumb: thumb})
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Index < list[j].Index })
	return list
}

// runReplay feeds a recording through the engine in real time, shifting its
// timestamps to now, so it plays into the DAW like a live session.
func runReplay(path string, eng *engine.Engine, findPorts func(), stop <-chan os.Signal) error {
	frames, err := replay.Load(path)
	if err != nil {
		return err
	}
	if len(frames) == 0 {
		return errors.New("recording is empty")
	}
	log.Printf("Replaying %d frames from %s", len(frames), path)
	start, first := time.Now(), frames[0].Time
	for _, f := range frames {
		at := start.Add(f.Time.Sub(first))
		select {
		case <-stop:
			return nil
		case <-time.After(time.Until(at)):
		}
		findPorts()
		f.Time = at
		eng.Process(f, at)
	}
	time.Sleep(500 * time.Millisecond) // let the last notes ring
	return nil
}

// drawPreview outlines tracked objects; sounding ones are filled.
func drawPreview(img *gocv.Mat, s *settings.Settings, eng *engine.Engine) {
	rgb := map[string]color.RGBA{}
	for _, c := range s.Colors {
		rgb[c.Name] = color.RGBA{uint8(c.RGB[0]), uint8(c.RGB[1]), uint8(c.RGB[2]), 255}
	}
	sounding := map[uint64]bool{}
	for _, v := range eng.Voices.Sounding() {
		sounding[v.Key.Object()] = true
	}
	for _, o := range eng.Objects() {
		drawObject(img, o, rgb[o.Color], sounding[o.ID])
	}
	label := fmt.Sprintf("%s | %s %s", s.Play.Mode, theory.NoteName(s.Harmony.Root), s.Harmony.Scale)
	gocv.PutText(img, label, image.Pt(12, 28), gocv.FontHersheySimplex, 0.8, color.RGBA{255, 255, 255, 255}, 2)
}

func drawObject(img *gocv.Mat, o track.Object, c color.RGBA, sounding bool) {
	thickness := 2
	if sounding {
		thickness = 6
	}
	gocv.Rectangle(img, o.Rect, c, thickness)
	gocv.PutText(img, fmt.Sprintf("#%d", o.ID), image.Pt(o.Rect.Min.X, o.Rect.Min.Y-6),
		gocv.FontHersheySimplex, 0.6, c, 2)
}

// recorder implements web.Recording: the UI starts and stops it, the camera
// loop writes frames to it.
type recorder struct {
	dir  string
	mu   sync.Mutex
	rec  *replay.Recorder
	path string
}

func (r *recorder) Start() (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.rec != nil {
		return r.path, nil
	}
	if err := os.MkdirAll(r.dir, 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(r.dir, time.Now().Format("2006-01-02_15-04-05")+".jsonl")
	rec, err := replay.Create(path)
	if err != nil {
		return "", err
	}
	r.rec, r.path = rec, path
	log.Printf("Recording to %s", path)
	return path, nil
}

func (r *recorder) Stop() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.rec == nil {
		return nil
	}
	err := r.rec.Close()
	log.Printf("Saved recording %s", r.path)
	r.rec, r.path = nil, ""
	return err
}

func (r *recorder) Current() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.path
}

func (r *recorder) Write(f scene.Frame) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.rec != nil {
		if err := r.rec.Write(f); err != nil {
			log.Printf("recording: %v", err)
		}
	}
}

// discard is the -mute output.
type discard struct{}

func (discard) Send(string, []byte) error { return nil }
