# SPDX-FileCopyrightText: 2024-2026 Zach Gastley
# SPDX-License-Identifier: AGPL-3.0-only
"""Chromesthesia bridge for Ableton Live 11.

A Remote Script that lets the Chromesthesia app ask Live about the current
set. It listens for JSON requests on a local-only UDP port and answers each
one. The only change it makes to a set is loading a browser item onto a
track when asked (load); Live's undo reverts it.

Install: copy this folder to
    ~/Music/Ableton/User Library/Remote Scripts/Chromesthesia
restart Live, then in Preferences > Link, Tempo & MIDI pick "Chromesthesia"
as a Control Surface (Input and Output: None).

Protocol: a request is one JSON datagram:
    {"id": 7, "cmd": "tracks", "args": {}}
The reply is JSON too:
    {"id": 7, "ok": true, "result": ...}  or  {"id": 7, "ok": false, "error": "..."}
but split into datagrams, since macOS caps a UDP datagram at 9216 bytes.
Each datagram is a header line "<id> <part> <parts>\n" (part counts from 0)
followed by that part's bytes; concatenating the parts gives the JSON.
Commands:
    ping                                  Live version, tempo, playing
    tracks                                tracks, their MIDI inputs and devices
    browse  {"path": [...]}               children of a browser path; [] lists categories
    search  {"path": [...], "text": "kit"}  loadable items under path whose name contains text
    load    {"track": 3, "path": [...]}   load the item at path onto track 3

A browser path starts with a category (sounds, drums, instruments, plugins,
...) followed by item names, e.g. ["sounds", "Bass", "Deep Sub.adg"].

Live runs Remote Scripts on Python 3.7: keep the syntax compatible.
"""

import json
import socket

from _Framework.ControlSurface import ControlSurface

HOST = "127.0.0.1"  # local only: nothing outside this Mac can reach it
PORT = 9876
MAX_PER_TICK = 32  # requests handled per display update (~10 per second)
CHUNK = 8000  # reply bytes per datagram, under macOS's 9216-byte UDP limit
MAX_CHILDREN = 400  # items returned by browse (UDP replies must stay < 64KB)
MAX_VISIT = 1500  # browser items search may look at, so Live never stalls

# Browser categories, as attributes of Live's Browser object. Only those
# this Live version has are offered.
CATEGORIES = [
    "sounds", "drums", "instruments", "audio_effects", "midi_effects", "max_for_live",
    "plugins", "clips", "samples", "packs", "user_library", "current_project",
]


def create_instance(c_instance):
    return Chromesthesia(c_instance)


class Chromesthesia(ControlSurface):
    def __init__(self, c_instance):
        ControlSurface.__init__(self, c_instance)
        self._sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind((HOST, PORT))
            sock.setblocking(False)
            self._sock = sock
            self.log_message("Chromesthesia: listening on %s:%d" % (HOST, PORT))
        except OSError as e:
            self.log_message("Chromesthesia: could not listen on %s:%d: %s" % (HOST, PORT, e))

    def disconnect(self):
        if self._sock is not None:
            self._sock.close()
            self._sock = None
        ControlSurface.disconnect(self)

    # Live calls update_display on its main thread about ten times a second.
    # Requests are handled there, so touching the set is safe.
    def update_display(self):
        ControlSurface.update_display(self)
        if self._sock is None:
            return
        for _ in range(MAX_PER_TICK):
            try:
                data, addr = self._sock.recvfrom(65536)
            except OSError:  # nothing waiting (non-blocking socket)
                return
            self._reply(addr, self._handle(data))

    def _reply(self, addr, reply):
        """Send a reply in datagrams of at most CHUNK bytes plus a header."""
        req_id = json.loads(reply.decode("utf-8")).get("id")
        parts = [reply[i:i + CHUNK] for i in range(0, len(reply), CHUNK)] or [b""]
        for n, part in enumerate(parts):
            header = ("%s %d %d\n" % (req_id, n, len(parts))).encode("utf-8")
            try:
                self._sock.sendto(header + part, addr)
            except OSError as e:  # never let a send failure escape into Live
                self.log_message("Chromesthesia: reply %s part %d failed: %s" % (req_id, n, e))
                return

    def _handle(self, data):
        req_id = None
        try:
            req = json.loads(data.decode("utf-8"))
            req_id = req.get("id")
            result = self._dispatch(req.get("cmd"), req.get("args") or {})
            reply = {"id": req_id, "ok": True, "result": result}
        except Exception as e:  # report every failure to the app instead of dropping it
            reply = {"id": req_id, "ok": False, "error": "%s: %s" % (type(e).__name__, e)}
        return json.dumps(reply).encode("utf-8")

    def _dispatch(self, cmd, args):
        if cmd == "ping":
            app = self.application()
            return {
                "version": "%d.%d.%d" % (app.get_major_version(), app.get_minor_version(), app.get_bugfix_version()),
                "tempo": self.song().tempo,
                "playing": self.song().is_playing,
            }
        if cmd == "tracks":
            return [self._track(i, t) for i, t in enumerate(self.song().tracks)]
        if cmd == "browse":
            path = args.get("path") or []
            if not path:
                browser = self.application().browser
                return [{"name": c, "folder": True, "loadable": False}
                        for c in CATEGORIES if getattr(browser, c, None) is not None]
            return [self._item(c) for c in list(self._find(path).children)[:MAX_CHILDREN]]
        if cmd == "search":
            return self._search(args.get("path") or [], (args.get("text") or "").lower(),
                                int(args.get("limit") or 50))
        if cmd == "load":
            return self._load(int(args["track"]), args.get("path") or [])
        raise ValueError("unknown command %r" % (cmd,))

    def _find(self, path):
        """The browser item at path (category, then names)."""
        item = getattr(self.application().browser, path[0], None)
        if item is None:
            raise ValueError("no browser category %r" % (path[0],))
        for name in path[1:]:
            match = None
            for child in item.children:
                if child.name == name:
                    match = child
                    break
            if match is None:
                raise ValueError("%r not found in %s" % (name, " / ".join(path)))
            item = match
        return item

    def _item(self, item):
        return {"name": item.name, "folder": bool(item.is_folder), "loadable": bool(item.is_loadable)}

    def _search(self, path, text, limit):
        """Loadable items under path whose name contains text, breadth-first,
        looking at no more than MAX_VISIT items."""
        found, visited = [], 0
        queue = [(self._find(path), list(path))]
        while queue and len(found) < limit and visited < MAX_VISIT:
            item, at = queue.pop(0)
            for child in item.children:
                visited += 1
                child_path = at + [child.name]
                if child.is_loadable and text in child.name.lower():
                    found.append({"name": child.name, "path": child_path})
                    if len(found) >= limit:
                        break
                if child.is_folder:
                    queue.append((child, child_path))
        return {"items": found, "complete": not queue and visited < MAX_VISIT}

    def _load(self, track_index, path):
        tracks = self.song().tracks
        if not 0 <= track_index < len(tracks):
            raise ValueError("no track %d" % (track_index + 1,))
        item = self._find(path)
        if not item.is_loadable:
            raise ValueError("%r can't be loaded" % (item.name,))
        track = tracks[track_index]
        self.song().view.selected_track = track  # load_item loads onto the selected track
        self.application().browser.load_item(item)
        return {"loaded": item.name, "track": track.name}

    def _track(self, index, track):
        info = {
            "index": index,
            "name": track.name,
            "color": track.color,
            "midi": bool(track.has_midi_input),
            "devices": [{"name": d.name, "class": d.class_name} for d in track.devices],
            "input": "",
            "input_channel": "",
            "arm": None,
        }
        try:
            info["input"] = track.input_routing_type.display_name
            info["input_channel"] = track.input_routing_channel.display_name
        except Exception:
            pass  # group and return tracks have no input
        if track.can_be_armed:
            info["arm"] = bool(track.arm)
        return info
