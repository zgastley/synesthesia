// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

// Media draws what the page tests look at: photo.png, cam.mjpeg, a camera's
// view of four squares with the red one swinging, and dk/cam.mjpeg, a camera in
// the dark.
//
//	go run ./reports/qa/media FOLDER
package main

import (
	"bufio"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"image/png"
	"io"
	"log"
	"math"
	"math/rand/v2"
	"os"
	"path/filepath"
)

const width, height = 1280, 720

var random = rand.New(rand.NewPCG(1, 2)) // the same pictures every time

// grain is a plain gray as a camera sees it.
func grain(gray, spread float64) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for i := 0; i < len(img.Pix); i += 4 {
		for c, warm := range []float64{4, 0, -8} {
			img.Pix[i+c] = uint8(max(0, min(255, gray+warm*gray/133+random.NormFloat64()*spread)))
		}
		img.Pix[i+3] = 255
	}
	return img
}

func scene(frame int) *image.RGBA {
	img := grain(133, 13)
	square := func(x, y, size int, c color.RGBA) {
		draw.Draw(img, image.Rect(x, y, x+size, y+size), image.NewUniform(c), image.Point{}, draw.Src)
	}
	square(560+int(380*math.Sin(2*math.Pi*float64(frame)/120)), 90, 130, color.RGBA{200, 32, 58, 255})
	square(200, 450, 170, color.RGBA{31, 80, 206, 255})
	square(520, 470, 150, color.RGBA{32, 160, 63, 255})
	square(900, 480, 90, color.RGBA{232, 192, 32, 255})
	return img
}

// save writes frames, one after another, to a file in the folder.
func save(name string, frames int, encode func(io.Writer, int) error) {
	path := filepath.Join(os.Args[1], name)
	check(os.MkdirAll(filepath.Dir(path), 0o755))
	file, err := os.Create(path)
	check(err)
	out := bufio.NewWriter(file)
	for i := range frames {
		check(encode(out, i))
	}
	check(out.Flush())
	check(file.Close())
}

func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}

func main() {
	log.SetFlags(0)
	if len(os.Args) != 2 {
		log.Fatal("usage: go run ./reports/qa/media FOLDER")
	}
	quality := &jpeg.Options{Quality: 90}
	save("photo.png", 1, func(w io.Writer, _ int) error { return png.Encode(w, scene(0)) })
	save("cam.mjpeg", 240, func(w io.Writer, i int) error { return jpeg.Encode(w, scene(i), quality) })
	save("dk/cam.mjpeg", 40, func(w io.Writer, _ int) error { return jpeg.Encode(w, grain(34, 10), quality) })
}
