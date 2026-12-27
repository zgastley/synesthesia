// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package web

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLocalOnly(t *testing.T) {
	h := localOnly(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	for _, c := range []struct {
		name, method, path, host string
		header                   map[string]string
		want                     int
	}{
		{"own page", "PATCH", "/api/settings", "localhost:8090", map[string]string{"Sec-Fetch-Site": "same-origin", "Origin": "http://localhost:8090"}, 200},
		{"own page, older browser", "POST", "/api/panic", "localhost:8090", map[string]string{"Origin": "http://localhost:8090"}, 200},
		{"curl", "POST", "/api/panic", "127.0.0.1:8090", nil, 200},
		{"LAN address", "GET", "/api/status", "192.168.1.20:8090", nil, 200},
		{"IPv6", "GET", "/api/status", "[::1]:8090", nil, 200},
		{"LAN name", "GET", "/", "studio.local:8090", nil, 200},
		{"link from another site", "GET", "/", "localhost:8090", map[string]string{"Sec-Fetch-Site": "cross-site"}, 200},
		{"other site posts", "POST", "/api/record", "localhost:8090", map[string]string{"Sec-Fetch-Site": "cross-site", "Origin": "https://evil.example"}, 403},
		{"other site posts, older browser", "POST", "/api/record", "localhost:8090", map[string]string{"Origin": "https://evil.example"}, 403},
		{"opaque origin", "POST", "/api/record", "localhost:8090", map[string]string{"Origin": "null"}, 403},
		{"other local port", "POST", "/api/panic", "localhost:8090", map[string]string{"Sec-Fetch-Site": "same-site", "Origin": "http://localhost:3000"}, 403},
		{"other site opens cameras", "GET", "/api/cameras", "localhost:8090", map[string]string{"Sec-Fetch-Site": "cross-site"}, 403},
		{"DNS rebinding", "GET", "/api/cameras", "evil.example:8090", map[string]string{"Sec-Fetch-Site": "same-origin"}, 403},
	} {
		r := httptest.NewRequest(c.method, c.path, nil)
		r.Host = c.host
		for k, v := range c.header {
			r.Header.Set(k, v)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.want {
			t.Errorf("%s: got %d, want %d", c.name, w.Code, c.want)
		}
	}
}

func TestPageRulesAndBodyLimit(t *testing.T) {
	var readErr error
	h := localOnly(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, readErr = io.ReadAll(r.Body) }))
	r := httptest.NewRequest("POST", "/api/record", strings.NewReader(strings.Repeat("x", maxBody+1)))
	r.Host = "localhost:8090"
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if readErr == nil {
		t.Error("a body over the limit was read whole")
	}
	if csp := w.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'none'") {
		t.Errorf("no page rules: %q", csp)
	}
}
