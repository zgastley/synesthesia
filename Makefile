# Homebrew's opencv is version 5, which gocv doesn't support yet; opencv@4
# isn't linked by default, so tell the build where it is.
ifneq ($(wildcard /opt/homebrew/opt/opencv@4),)
export PKG_CONFIG_PATH := /opt/homebrew/opt/opencv@4/lib/pkgconfig:$(PKG_CONFIG_PATH)
endif

.PHONY: run build test test-site

run:
	go run ./cmd/chromesthesia $(ARGS)

build:
	go build -o chromesthesia ./cmd/chromesthesia

test:
	go test ./...

# The parts the website uses, which build without OpenCV or MIDI.
test-site:
	CGO_ENABLED=0 go test $(addprefix ./instrument/,clock engine perform pixels replay scene settings theory track voice wires)

# The browser version: a static page in dist/browser that needs no OpenCV.
# It is the desktop control panel plus a camera view and built-in sounds.
.PHONY: browser browser-serve
SOURCE := https://github.com/zgastley/synesthesia
browser:
	mkdir -p dist/browser
	cp browser/look/* dist/browser/
	cp instrument/web/static/index.html instrument/web/static/app.js instrument/web/static/wires.js instrument/web/static/patch.js browser/worker.js browser/scratch.js browser/glitch.js browser/desk.js browser/scenes.js browser/sheet.js browser/suggest.js browser/layers.js browser/record.js color-config.json "$$(go env GOROOT)/lib/wasm/wasm_exec.js" dist/browser/
	cat browser/synth.js browser/board.js browser/platform.js > dist/browser/platform.js
	cat instrument/web/static/style.css browser/style.css > dist/browser/style.css
	sed -e '/<meta charset="utf-8">/r browser/head.html' -e '/<\/header>/r browser/about.html' -e 's#<title>Synesthesia</title>#<title>Synesthesia: turn color into music in your browser</title>#' -e '/<link rel="icon" href="data:,">/d' -e 's#</body>#<script src="desk.js"></script><script src="scenes.js"></script><script src="sheet.js"></script><script src="suggest.js"></script><script src="layers.js"></script><script src="record.js"></script></body>#' instrument/web/static/index.html > dist/browser/index.html
	(printf 'Synesthesia\nCopyright (C) 2024-2026 Zach Gastley\nSource: %s\n\n' $(SOURCE); cat LICENSE; \
	  for f in go fraunces sora; do printf '\n\n---- %s ----\n\n' $$f; cat licenses/$$f.txt; done) > dist/browser/licenses.txt
	GOOS=js GOARCH=wasm go build -trimpath -ldflags='-s -w' -o dist/browser/chromesthesia.wasm ./cmd/browser

browser-serve: browser
	@echo "Open http://localhost:8091"
	python3 -m http.server 8091 --bind 127.0.0.1 --directory dist/browser

# The version to put online: the same page in one small script, with the names and
# comments taken out of the scripts and the Go program, and no debug hook. It's
# smaller and harder to read, but not secret: a browser can always see what it runs.
# make site-test is the same with the hook kept, for reports/qa/page-tests.
.PHONY: site site-test site-serve
ESBUILD := go run github.com/evanw/esbuild/cmd/esbuild@v0.25.0 --log-level=warning --minify --legal-comments=none
GARBLE := $(CURDIR)/dist/tools/garble
SCRIPTS := platform app patch wires desk scenes sheet suggest layers record
SITE = dist/site
HOOK = --drop-labels=DEV
site-test:
	$(MAKE) site SITE=dist/site-test HOOK=

site: browser
	rm -rf $(SITE)
	mkdir -p $(SITE)
	(echo '/*! Synesthesia. Copyright (C) 2024-2026 Zach Gastley. AGPL-3.0-only, $(SOURCE) */'; for f in $(SCRIPTS); do cat dist/browser/$$f.js; echo; done | $(ESBUILD) --format=iife $(HOOK)) > $(SITE)/app.js
	(echo '/*! Includes wasm_exec.js, Copyright 2018 The Go Authors. See licenses.txt */'; sed '/^importScripts/d' browser/worker.js | cat dist/browser/wasm_exec.js - | $(ESBUILD) --format=iife) > $(SITE)/worker.js
	for f in scratch glitch; do $(ESBUILD) --format=iife < browser/$$f.js > $(SITE)/$$f.js || exit 1; done
	$(ESBUILD) --loader=css < dist/browser/style.css > $(SITE)/style.css
	perl -0pe 's/<!--.*?-->\s*//gs; s#<script src="(?!platform)[^"]*"></script>\s*##g; s#platform\.js#app.js#' dist/browser/index.html > $(SITE)/index.html
	cp browser/look/* color-config.json browser/_headers dist/browser/licenses.txt $(SITE)/
	test -x $(GARBLE) || GOBIN=$(dir $(GARBLE)) go install mvdan.cc/garble@v0.18.0
	GOOS=js GOARCH=wasm $(GARBLE) build -trimpath -ldflags='-s -w' -o $(CURDIR)/$(SITE)/chromesthesia.wasm ./cmd/browser
	@if grep -rlE '/Users/|/home/|zgastley/synesthesia/' $(SITE); then echo "^ these still name this computer or the source"; exit 1; fi

site-serve: site
	@echo "Open http://localhost:8092"
	python3 browser/serve.py $(SITE) 8092
