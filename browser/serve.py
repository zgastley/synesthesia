# SPDX-FileCopyrightText: 2024-2026 Zach Gastley
# SPDX-License-Identifier: AGPL-3.0-only
"""Serve a folder on this computer with the headers in its _headers file, as the
real host would: python3 browser/serve.py dist/site 8092"""

import functools
import http.server
import os
import sys


def server(folder, port):
    headers = []
    if os.path.exists(os.path.join(folder, "_headers")):
        with open(os.path.join(folder, "_headers")) as f:
            headers = [line.strip().split(": ", 1) for line in f if line.startswith("  ")]

    class Handler(http.server.SimpleHTTPRequestHandler):
        def end_headers(self):
            for name, value in headers:
                self.send_header(name, value)
            super().end_headers()

        def log_message(self, *args):
            pass

    return http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=folder))


if __name__ == "__main__":
    server(sys.argv[1], int(sys.argv[2])).serve_forever()
