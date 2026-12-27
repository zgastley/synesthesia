// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only

package live

import (
	"strings"

	"github.com/zgastley/synesthesia/instrument/settings"
)

// Group is a set of browser items suggested for a role, from one place in
// Live's browser.
type Group struct {
	Title string   `json:"title"`
	Path  []string `json:"path"`
	Items []Item   `json:"items"`
}

// soundKeywords picks Sounds folders that suit a role, by name, so the
// suggestions follow however this Live version names its folders.
var soundKeywords = map[string][]string{
	settings.RoleBass:  {"bass"},
	settings.RolePad:   {"pad", "ambient", "string"},
	settings.RoleLead:  {"lead", "synth keys"},
	settings.RoleArp:   {"pluck", "mallet", "synth keys", "rhythmic"},
	settings.RoleColor: {"mallet", "bell", "ambient", "piano"},
	settings.RoleDrum:  {"drum", "percussion"},
}

// Suggest lists browser items suited to a role: matching Sounds folders,
// and for drums the Drums category's kits.
func (c *Client) Suggest(role string, perGroup int) ([]Group, error) {
	var groups []Group
	if role == settings.RoleDrum {
		if items, err := c.Browse([]string{"drums"}); err == nil {
			groups = appendGroup(groups, "Drum kits", []string{"drums"}, items, perGroup)
		}
	}
	sounds, err := c.Browse([]string{"sounds"})
	if err != nil {
		if len(groups) > 0 {
			return groups, nil
		}
		return nil, err
	}
	for _, folder := range sounds {
		if !folder.Folder || !matchesAny(folder.Name, soundKeywords[role]) {
			continue
		}
		items, err := c.Browse(folder.Path)
		if err != nil {
			continue
		}
		groups = appendGroup(groups, "Sounds · "+folder.Name, folder.Path, items, perGroup)
	}
	return groups, nil
}

func appendGroup(groups []Group, title string, path []string, items []Item, limit int) []Group {
	g := Group{Title: title, Path: path}
	for _, it := range items {
		if it.Loadable && len(g.Items) < limit {
			g.Items = append(g.Items, it)
		}
	}
	if len(g.Items) == 0 {
		return groups
	}
	return append(groups, g)
}

func matchesAny(name string, words []string) bool {
	name = strings.ToLower(name)
	for _, w := range words {
		if strings.Contains(name, w) {
			return true
		}
	}
	return false
}
