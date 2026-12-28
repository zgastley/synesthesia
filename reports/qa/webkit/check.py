# SPDX-FileCopyrightText: 2024-2026 Zach Gastley
# SPDX-License-Identifier: AGPL-3.0-only
"""Checks that finished notes and removed layers stop costing anything in WebKit,
which every iPhone browser uses. If they go on, a phone stutters after a while.
On a Mac, with a test build being served:

    python3 reports/qa/webkit/check.py http://localhost:18093/
"""

import pathlib
import re
import subprocess
import sys
import tempfile

here = pathlib.Path(__file__).resolve().parent
tool = pathlib.Path(tempfile.mkdtemp()) / "wk"
subprocess.run(["swiftc", "-O", here / "wk.swift", "-o", tool], check=True)
said = subprocess.run([tool, sys.argv[1], "430x900", here / "long.txt"], stdout=subprocess.PIPE, text=True, timeout=240).stdout
print(said)

# The sound thread's share of a processor, at each step.
load = {name.strip(): int(share) for name, share in re.findall(r"^(.{34}) clock .*?AudioWorklet (\d+)%", said, re.M)}
bad = 0


def check(what, passed):
    global bad
    bad += not passed
    print("ok  " if passed else "FAIL", what)


one, two = load.get("one layer", 0), load.get("two layers", 0)
check("the sound was measured at every step", len(load) == 5 and one > 0)
if not bad:
    check("two layers don't cost more with time", load["two layers, 35 s on"] <= two * 1.4 + 2)
    check("a removed layer stops costing", load["one again"] <= one * 1.4 + 2)
    check("and so do four more", load["one, after 4 more came and went"] <= one * 1.4 + 2)
check("nothing went wrong on the page", "errors:[]" in said)
sys.exit(1 if bad else 0)
