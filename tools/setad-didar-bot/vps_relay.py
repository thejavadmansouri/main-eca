#!/usr/bin/env python3
"""Loopback-only HTTP relay on the Iranian VPS for Setad Iran and Didar CRM endpoints."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BIND_HOST = "127.0.0.1"
BIND_PORT = int(os.environ.get("RELAY_PORT", "18089"))
ALLOWED_GET_HOSTS = {"gw.setadiran.ir", "fe.setadiran.ir", "setadiran.ir"}
ALLOWED_POST_HOSTS = {"app.didar.me"}
MAX_GET_RETRIES = 3
MAX_POST_RETRIES = 2
RETRY_BACKOFFS = (1.0, 2.0)

SSL_CONTEXT = ssl.create_default_context()


class RelayHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        sys.stderr.write(f"[setad-relay] {self.address_string()} - {format % args}\n")

    def _send_json(self, status_code: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _forward(self, method: str, allowed_hosts: set, body_bytes: bytes = None, max_retries: int = 3) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/proxy":
            self._send_json(404, {"error": "Not Found"})
            return

        qs = urllib.parse.parse_qs(parsed.query)
        target_urls = qs.get("url") or []
        if not target_urls or not target_urls[0]:
            self._send_json(400, {"error": "Missing url parameter"})
            return

        target_url = target_urls[0]
        target_parsed = urllib.parse.urlparse(target_url)
        hostname = (target_parsed.hostname or "").lower()
        if target_parsed.scheme != "https" or hostname not in allowed_hosts:
            self._send_json(403, {"error": "Target host or scheme not allowed", "host": hostname})
            return

        if hostname == "app.didar.me":
            headers = {
                "Content-Type": "application/json; charset=utf-8",
                "Accept": "application/json",
                "User-Agent": "SetadDidarBot/1.0",
            }
        else:
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                "Accept": "application/json, text/plain, */*",
                "Origin": "https://fe.setadiran.ir",
                "Referer": "https://fe.setadiran.ir/centralboard/",
            }

        last_error = None
        for attempt in range(max_retries):
            req = urllib.request.Request(target_url, data=body_bytes, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=20, context=SSL_CONTEXT) as resp:
                    resp_body = resp.read()
                    content_type = resp.headers.get("Content-Type", "application/json; charset=utf-8")
                    self.send_response(resp.status)
                    self.send_header("Content-Type", content_type)
                    self.send_header("Content-Length", str(len(resp_body)))
                    self.end_headers()
                    self.wfile.write(resp_body)
                    return
            except urllib.error.HTTPError as exc:
                resp_body = exc.read()
                content_type = exc.headers.get("Content-Type", "application/json; charset=utf-8") if exc.headers else "text/plain; charset=utf-8"
                if exc.code == 428 or 400 <= exc.code < 500:
                    self.send_response(exc.code)
                    self.send_header("Content-Type", content_type)
                    self.send_header("Content-Length", str(len(resp_body)))
                    self.end_headers()
                    self.wfile.write(resp_body)
                    return
                last_error = f"HTTP {exc.code}: {exc.reason}"
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last_error = str(exc)

            if attempt < max_retries - 1:
                time.sleep(RETRY_BACKOFFS[attempt])

        self._send_json(502, {"error": "Upstream request failed", "detail": last_error})

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/health":
            self._send_json(200, {"ok": True, "host": "95.38.177.36", "port": BIND_PORT})
            return
        self._forward("GET", ALLOWED_GET_HOSTS, body_bytes=None, max_retries=MAX_GET_RETRIES)

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or "0")
        body_bytes = self.rfile.read(length) if length > 0 else b"{}"
        self._forward("POST", ALLOWED_POST_HOSTS, body_bytes=body_bytes, max_retries=MAX_POST_RETRIES)


def main():
    server = ThreadingHTTPServer((BIND_HOST, BIND_PORT), RelayHandler)
    sys.stderr.write(f"[setad-relay] Listening strictly on http://{BIND_HOST}:{BIND_PORT}\n")
    sys.stderr.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
