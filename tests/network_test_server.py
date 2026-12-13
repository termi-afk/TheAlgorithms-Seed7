#!/usr/bin/env python3
"""Local HTTP fixture server for the network integration tests.

Serves:
  /search?...  HTML page with six eZt8xd result links
  /api?...     a URL pointing at this server's /video.mp4
  /video.mp4   deterministic binary video bytes
"""
from __future__ import annotations

import http.server
import sys

VIDEO = bytes(range(256)) * 20

HTML = (
    "<html><body>"
    '<a class="eZt8xd" href="/url?q=one">One</a>'
    '<a class="other" href="/ignored">Ignore</a>'
    '<a class="eZt8xd" href="/url?q=two">Two</a>'
    '<a class="eZt8xd" href="https://maps.example">Maps</a>'
    '<a class="eZt8xd" href="/url?q=four">Four</a>'
    '<a class="eZt8xd" href="/url?q=five">Five</a>'
    '<a class="eZt8xd" href="/url?q=six">Six</a>'
    "</body></html>"
)


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        if self.path.startswith("/search"):
            body = HTML.encode()
            content_type = "text/html; charset=utf-8"
        elif self.path.startswith("/api"):
            body = f"http://127.0.0.1:{self.server.server_port}/video.mp4".encode()
            content_type = "text/plain"
        elif self.path.startswith("/video.mp4"):
            body = VIDEO
            content_type = "application/octet-stream"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args: object) -> None:
        pass


def main() -> None:
    port = int(sys.argv[1])
    server = http.server.HTTPServer(("127.0.0.1", port), Handler)
    server.serve_forever()


if __name__ == "__main__":
    main()
