# SPDX-FileCopyrightText: 2024-2026 Zach Gastley
# SPDX-License-Identifier: AGPL-3.0-only
"""Tests the Chromesthesia Remote Script outside Ableton, with stand-ins for
Live's API. Run: python3 live-remote-script/test_bridge.py
"""

import json
import os
import socket
import sys
import time
import types
import unittest

# Stand-in for Live's _Framework.ControlSurface.
framework = types.ModuleType("_Framework")
control_surface = types.ModuleType("_Framework.ControlSurface")


class FakeControlSurface:
    def __init__(self, c_instance):
        self.logs = []
        self._song = c_instance["song"]
        self._app = c_instance["app"]

    def log_message(self, msg):
        self.logs.append(msg)

    def song(self):
        return self._song

    def application(self):
        return self._app

    def update_display(self):
        pass

    def disconnect(self):
        pass


control_surface.ControlSurface = FakeControlSurface
sys.modules["_Framework"] = framework
sys.modules["_Framework.ControlSurface"] = control_surface
sys.path.insert(0, os.path.dirname(__file__))

import Chromesthesia  # noqa: E402  (after the stand-ins exist)

# Use any free port: a running Live with the real script holds 9876.
Chromesthesia.PORT = 0


class Obj:
    def __init__(self, **kw):
        self.__dict__.update(kw)


def track(name, inp="", midi=True, armable=True, devices=()):
    t = Obj(name=name, color=0x123456, has_midi_input=midi, can_be_armed=armable, arm=False,
            devices=[Obj(name=n, class_name=c) for n, c in devices])
    if inp:
        t.input_routing_type = Obj(display_name=inp)
        t.input_routing_channel = Obj(display_name="All Channels")
    return t


def item(name, children=(), folder=False, loadable=False):
    return Obj(name=name, children=list(children), is_folder=folder, is_loadable=loadable)


class FakeBrowser:
    def __init__(self):
        self.sounds = item("Sounds", [
            item("Bass", [item("Deep Sub.adg", loadable=True), item("Rubber Bass.adg", loadable=True)], folder=True),
            item("Pad", [item("Warm Pad.adg", loadable=True)], folder=True),
        ], folder=True)
        self.drums = item("Drums", [item("606 Kit.adg", loadable=True), item("Kits", [
            item("Trap Kit.adg", loadable=True)], folder=True)], folder=True)
        # Big enough that its listing is far over macOS's 9216-byte datagram cap.
        self.packs = item("Packs", [item("A Very Long Pack Preset Name Number %03d.adg" % i, loadable=True)
                                    for i in range(300)], folder=True)
        self.plugins = item("Plug-ins", [], folder=True)
        self.loaded = []

    def load_item(self, it):
        self.loaded.append(it.name)


class BridgeTest(unittest.TestCase):
    def setUp(self):
        song = Obj(tempo=120.0, is_playing=False, tracks=[
            track("Drums", "IAC Driver (green)", devices=[("Drum Rack", "DrumGroupDevice")]),
            track("Bass", "blue", devices=[("Analog", "InstrumentVector")]),
            track("Group", midi=False, armable=False),
        ])
        self.song = song
        song.view = Obj(selected_track=None)
        self.browser = FakeBrowser()
        app = Obj(get_major_version=lambda: 11, get_minor_version=lambda: 3, get_bugfix_version=lambda: 43,
                  browser=self.browser)
        self.cs = Chromesthesia.create_instance({"song": song, "app": app})
        self.assertIsNotNone(self.cs._sock, self.cs.logs)

    def tearDown(self):
        self.cs.disconnect()

    def ask(self, req):
        return json.loads(self.cs._handle(json.dumps(req).encode()))

    def test_ping(self):
        r = self.ask({"id": 1, "cmd": "ping"})
        self.assertEqual(r, {"id": 1, "ok": True, "result": {"version": "11.3.43", "tempo": 120.0, "playing": False}})

    def test_tracks(self):
        r = self.ask({"id": 2, "cmd": "tracks"})
        self.assertTrue(r["ok"], r)
        drums, bass, group = r["result"]
        self.assertEqual(drums["input"], "IAC Driver (green)")
        self.assertEqual(drums["devices"], [{"name": "Drum Rack", "class": "DrumGroupDevice"}])
        self.assertEqual(bass["input"], "blue")
        self.assertEqual(group["input"], "")  # no input routing: reported empty, not an error
        self.assertIsNone(group["arm"])

    def test_browse(self):
        cats = self.ask({"id": 4, "cmd": "browse", "args": {"path": []}})["result"]
        self.assertEqual([c["name"] for c in cats], ["sounds", "drums", "plugins", "packs"])  # only what this Live has
        bass = self.ask({"id": 5, "cmd": "browse", "args": {"path": ["sounds", "Bass"]}})["result"]
        self.assertEqual(bass, [{"name": "Deep Sub.adg", "folder": False, "loadable": True},
                                {"name": "Rubber Bass.adg", "folder": False, "loadable": True}])
        missing = self.ask({"id": 6, "cmd": "browse", "args": {"path": ["sounds", "Nope"]}})
        self.assertFalse(missing["ok"])

    def test_search_finds_nested_items(self):
        r = self.ask({"id": 7, "cmd": "search", "args": {"path": ["drums"], "text": "kit"}})["result"]
        self.assertEqual([i["path"] for i in r["items"]], [["drums", "606 Kit.adg"], ["drums", "Kits", "Trap Kit.adg"]])
        self.assertTrue(r["complete"])

    def test_load_selects_track_then_loads(self):
        r = self.ask({"id": 8, "cmd": "load", "args": {"track": 1, "path": ["sounds", "Bass", "Deep Sub.adg"]}})
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["result"], {"loaded": "Deep Sub.adg", "track": "Bass"})
        self.assertIs(self.song.view.selected_track, self.song.tracks[1])
        self.assertEqual(self.browser.loaded, ["Deep Sub.adg"])
        # A folder can't be loaded; a bad track is an error, not a crash.
        self.assertFalse(self.ask({"id": 9, "cmd": "load", "args": {"track": 1, "path": ["sounds", "Bass"]}})["ok"])
        self.assertFalse(self.ask({"id": 10, "cmd": "load", "args": {"track": 99, "path": ["drums", "606 Kit.adg"]}})["ok"])

    def test_errors_are_reported(self):
        self.assertFalse(self.ask({"id": 3, "cmd": "explode"})["ok"])
        bad = json.loads(self.cs._handle(b"not json"))
        self.assertFalse(bad["ok"])
        self.assertIsNone(bad["id"])

    def udp_ask(self, req):
        """Send a request over UDP and reassemble the chunked reply."""
        client = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        client.sendto(json.dumps(req).encode(), self.cs._sock.getsockname())
        client.setblocking(False)
        parts, total = {}, None
        # Live ticks about ten times a second; tick until the reply is complete.
        for _ in range(200):
            self.cs.update_display()
            try:
                while True:
                    datagram = client.recv(65536)
                    header, body = datagram.split(b"\n", 1)
                    rid, n, total = header.split()
                    self.assertEqual(int(rid), req["id"])
                    self.assertLessEqual(len(datagram), 9216, "datagram over macOS's limit")
                    parts[int(n)] = body
                    total = int(total)
            except OSError:
                pass
            if total is not None and len(parts) == total:
                break
            time.sleep(0.005)
        client.close()
        self.assertEqual(len(parts), total, "reply incomplete")
        return json.loads(b"".join(parts[i] for i in range(total)))

    def test_round_trip_over_udp(self):
        reply = self.udp_ask({"id": 9, "cmd": "ping"})
        self.assertEqual(reply["id"], 9)
        self.assertTrue(reply["ok"])

    def test_large_reply_is_chunked(self):
        reply = self.udp_ask({"id": 11, "cmd": "browse", "args": {"path": ["packs"]}})
        self.assertTrue(reply["ok"], reply)
        self.assertEqual(len(reply["result"]), 300)


if __name__ == "__main__":
    unittest.main()
