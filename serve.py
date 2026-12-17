#!/usr/bin/env python3
"""Run cineplex-quick-check on your own computer.

Serves this folder at http://localhost:8000 and passes the page's read-only
API calls on to Cineplexx, for when the browser won't let the page call
Cineplexx directly. Only the four GET endpoints the page uses are forwarded.
Standard library only: no packages to install.

    python3 serve.py          # then open http://localhost:8000
    python3 serve.py 8080     # another port
"""
import http.server
import os
import re
import sys
import urllib.error
import urllib.request

UPSTREAM = "https://app.cineplexx.mk/api/v1"
ALLOWED = re.compile(
    r"^/api/v1/(cinemas|cinemas/\d+/sessions|movies|movies/[A-Za-z0-9]+|seat-plan/\d+/\d+)(\?[A-Za-z0-9=&%._-]*)?$"
)


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/"):
            return self.proxy()
        return super().do_GET()

    def proxy(self):
        if not ALLOWED.match(self.path):
            self.send_error(404, "Not an allowed Cineplexx endpoint")
            return
        url = UPSTREAM + self.path[len("/api/v1"):]
        req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "cineplex-quick-check"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                body, status = r.read(), r.status
        except urllib.error.HTTPError as e:
            body, status = e.read(), e.code
        except Exception as e:  # network trouble
            self.send_error(502, f"Cineplexx did not answer: {e}")
            return
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Open http://localhost:{port}/?api=local  (Ctrl+C to stop)")
    server.serve_forever()


if __name__ == "__main__":
    main()
