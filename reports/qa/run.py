# SPDX-FileCopyrightText: 2024-2026 Zach Gastley
# SPDX-License-Identifier: AGPL-3.0-only
"""Runs the page tests against a test build, as the pipeline does:

    make site-test
    python3 reports/qa/run.py                  all of them, two at a time
    python3 reports/qa/run.py --only stack     one test, at every size
    python3 reports/qa/run.py --shard 1/8      one part of eight

Needs Chrome, Node and Go. CHROME says where Chrome is, if not the usual place
on a Mac. A test that fails runs once more by itself; if it then passes, that's
said, since it may be a real fault that only shows sometimes."""

import argparse
import importlib.util
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor

QA = pathlib.Path(__file__).resolve().parent
DESK, PHONE = "1280x900", "390x844"
# test, screen, tag, seconds it takes, what else it's told
TESTS = [
    ("beat", "1280x1000", "beat", 29),
    ("camera", "1280x800", "camera", 24),
    ("camera-start", DESK, "start1", 35),
    ("camera-start", DESK, "start2", 34, {"PART": "2"}),
    ("camera-start", DESK, "start3", 16, {"DARK": "1"}),
    ("code-panel", DESK, "panel", 11),
    ("code-panel", "360x740", "panel-phone", 11),
    ("code-sheet", PHONE, "sheet", 44),
    ("code-sheet-2", "1280x800", "sheet2", 57),
    ("color-names", DESK, "names", 20),
    ("example-sources", "1280x860", "sources", 29),
    ("example-sources", PHONE, "sources-phone", 29),
    ("examples", DESK, "examples1", 45, "1"),
    ("examples", DESK, "examples2", 34, "2"),
    ("examples", DESK, "examples3", 49, "3"),
    ("examples", PHONE, "examples3-phone", 49, "3"),
    ("features", "1280x800", "features", 49),
    ("glitch-and-tabs", DESK, "glitch", 33),
    ("glitch-and-tabs", PHONE, "glitch-phone", 33),
    ("grays", DESK, "grays", 54),
    ("hostile", DESK, "hostile", 317),
    ("layer-examples", "1280x860", "layer-examples", 56),
    ("layers", DESK, "layers", 74),
    ("layers", PHONE, "layers-phone", 74),
    ("layers-camera", DESK, "layers-camera", 80),
    ("layers-kept", DESK, "kept1", 32),
    ("layers-kept", DESK, "kept2", 30, {"PART": "2"}),
    ("layers-session", DESK, "session1", 34),
    ("layers-session", DESK, "session2", 32, {"PART": "2"}),
    ("live-sliders", "1280x1100", "sliders", 17),
    ("live-sliders", PHONE, "sliders-phone", 17),
    ("master", DESK, "master", 50),
    ("master", PHONE, "master-phone", 50),
    ("master-boxes", DESK, "boxes", 13),
    ("master-boxes", PHONE, "boxes-phone", 13),
    ("master-view", "1440x900", "view", 76),
    ("master-view", PHONE, "view-phone", 76),
    ("melody", DESK, "melody", 25),
    ("mixer", "1280x1100", "mixer", 36),
    ("mixer", PHONE, "mixer-phone", 36),
    ("monkey", DESK, "mk7", 33, "30"),
    ("packs", "", "", 55),
    ("patch-bay", "1280x1100", "bay", 26),
    ("patch-bay-camera-phone", PHONE, "bay-phone", 4),
    ("patch-bay-moving", "1280x1100", "moving", 16),
    ("pause", "1440x900", "pause", 55),
    ("phone-camera", PHONE, "phone-camera", 11),
    ("phone-canvas", PHONE, "phone-canvas", 19),
    ("phone-wires", PHONE, "phone-wires", 18),
    ("random", "1360x900", "random", 28),
    ("ready-wires", DESK, "ready", 33),
    ("record", DESK, "record", 13),
    ("record", PHONE, "record-phone", 12),
    ("record-camera", DESK, "record-camera", 11),
    ("record-long", DESK, "record-long", 7),
    ("record-long", PHONE, "record-long-phone", 7),
    ("rows", DESK, "rows", 33),
    ("rows", PHONE, "rows-phone", 33),
    ("scenes-and-wires", DESK, "scenes", 24),
    ("screens", "1280x800", "screens", 13),
    ("sound", "1280x800", "sound", 31),
    ("stack", "1280x860", "stack", 41),
    ("stack", PHONE, "stack-phone", 41),
    ("stack-code", "1280x860", "stack-code", 16),
    ("suggest", DESK, "suggest", 28),
    ("suggest", "360x740", "suggest-phone", 28),
    ("teach", "1280x860", "teach", 22),
    ("teach", PHONE, "teach-phone", 22),
    ("tempo-movement", DESK, "tempo", 25),
    ("touch", "1400x900", "touch", 11),
    ("two-windows", DESK, "windows", 9),
    ("typed-and-gone", DESK, "typed", 24),
    ("typed-and-gone", PHONE, "typed-phone", 25),
    ("wire-readings", "1280x1100", "readings", 28),
    ("wire-status", "1280x1000", "status", 16),
    ("work", "1280x800", "work", 32),
]


def part(tests, which, of):
    """The tests for one part, so that all parts take about as long."""
    parts = [[0, []] for _ in range(of)]
    for test in sorted(tests, key=lambda t: -t[3]):
        least = min(parts, key=lambda p: p[0])
        least[0] += test[3]
        least[1].append(test)
    return parts[which - 1][1]


def serve(folder):
    """Serves the folder on a free port, with the headers it will have online."""
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("serve", QA.parents[1] / "browser" / "serve.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    server = module.server(folder, 0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://localhost:{server.server_address[1]}/"


def attempt(work, url, test):
    name, size, tag, _, *more = test
    folder = work / "dk" if more and more[0] == {"DARK": "1"} else work
    env = {**os.environ, **{k: v for m in more if isinstance(m, dict) for k, v in m.items()}}
    args = [size, tag, *(m for m in more if isinstance(m, str))] if size else []
    try:
        run = subprocess.run(["node", QA / "page-tests" / f"{name}.mjs", folder, url, *args], env=env, cwd=work,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=700)
        said, code = run.stdout, run.returncode
    except subprocess.TimeoutExpired as err:
        said, code = (err.stdout or b"").decode() + "\nFAIL it never finished\n", 1
    # Some of the older tests say what failed but end as if all were well.
    bad = code or re.search(r"^ *FAIL|CRASH|^ERRORS|\bbad [1-9]", said, re.M)
    (work / f"{tag or name}.txt").write_text(said)
    return not bad, said


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("site", nargs="?", default="dist/site-test")
    ask.add_argument("--only", action="append")
    ask.add_argument("--shard", default="1/1")
    ask.add_argument("--jobs", type=int, default=2)
    ask.add_argument("--work", help="where pictures and logs go")
    opts = ask.parse_args()
    tests = [t for t in TESTS if not opts.only or t[0] in opts.only]
    tests = part(tests, *map(int, opts.shard.split("/")))
    if not tests:
        sys.exit("no such test")
    work = pathlib.Path(opts.work or tempfile.mkdtemp(prefix="page-tests-")).resolve()
    work.mkdir(parents=True, exist_ok=True)
    if not (work / "dk" / "cam.mjpeg").exists():
        subprocess.run(["go", "run", "./reports/qa/media", work], cwd=QA.parents[1], check=True)
    url = serve(opts.site)
    print(f"{len(tests)} tests on {url}, logs in {work}", flush=True)

    def report(test, passed, said, began, again=""):
        checks = len(re.findall(r"^ *ok", said, re.M))
        print(f"{'ok  ' if passed else 'FAIL'} {test[0]} {test[1]} ({checks} checks, {time.time() - began:.0f} s){again}", flush=True)

    def first(test):
        began = time.time()
        passed, said = attempt(work, url, test)
        report(test, passed, said, began)
        if not passed:
            print("\n".join("     " + line[:400] for line in said.splitlines()[-25:]), flush=True)
        return passed

    with ThreadPoolExecutor(opts.jobs) as pool:
        failed = [t for t, passed in zip(tests, pool.map(first, tests)) if not passed]
    broken = []
    for test in failed:
        began = time.time()
        passed, said = attempt(work, url, test)
        report(test, passed, said, began, " the second time, by itself")
        if not passed:
            broken.append(test)
        elif os.environ.get("GITHUB_ACTIONS"):
            print(f"::warning::{test[0]} {test[1]} failed once, then passed")
    print(f"{len(tests) - len(broken)} of {len(tests)} passed, {len(failed) - len(broken)} of them only the second time")
    sys.exit(1 if broken else 0)


main()
