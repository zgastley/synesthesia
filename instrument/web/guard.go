// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package web

import (
	"net"
	"net/http"
	"net/url"
	"strings"
)

// localOnly keeps other websites out. The server has no login, and any page
// open in the player's browser can send requests to localhost, so without
// this a page could start recordings, load devices into Live, or (by pointing
// its own domain name at 127.0.0.1) read camera snapshots.
func localOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !trustedHost(r.Host) {
			http.Error(w, "open this page by its localhost or IP address", http.StatusForbidden)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") && crossSite(r) {
			http.Error(w, "requests from other websites aren't allowed", http.StatusForbidden)
			return
		}
		h := w.Header()
		h.Set("Content-Security-Policy", pageRules)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		r.Body = http.MaxBytesReader(w, r.Body, maxBody)
		next.ServeHTTP(w, r)
	})
}

const (
	// pageRules is what the page may load: its own files, camera snapshots
	// (data:) and nothing from anywhere else. No other page may frame it.
	pageRules = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
	maxBody   = 1 << 20
)

// trustedHost accepts localhost, IP addresses and .local names (for -addr on
// a LAN), but not ordinary domain names, which an attacker could point here.
func trustedHost(host string) bool {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	host = strings.ToLower(strings.Trim(host, "[]"))
	return host == "localhost" || strings.HasSuffix(host, ".local") || net.ParseIP(host) != nil
}

// crossSite reports whether a browser sent the request for a page from
// somewhere else. Clients that aren't browsers (curl) send neither header.
func crossSite(r *http.Request) bool {
	switch r.Header.Get("Sec-Fetch-Site") {
	case "same-origin", "none":
		return false
	case "":
	default:
		return true
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return false
	}
	u, err := url.Parse(origin)
	return err != nil || !strings.EqualFold(u.Host, r.Host)
}
