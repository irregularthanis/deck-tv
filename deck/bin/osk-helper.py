#!/usr/bin/env python3
"""Open the Steam on-screen keyboard when the Twitch add-on asks.

Listens on 127.0.0.1 only. Its one action is opening the keyboard, so it
takes no input beyond the path. It exits when the launcher that started it
is gone, so a killed game leaves nothing behind.
"""
import argparse
import http.server
import os
import subprocess
import threading
import time

OPEN_COMMAND = ["steam", "-ifrunning", "steam://open/keyboard"]
DEBOUNCE_S = 0.8


class Handler(http.server.BaseHTTPRequestHandler):
    last_open = 0.0
    lock = threading.Lock()

    def do_POST(self):
        if self.path != "/open":
            self.send_error(404)
            return
        with Handler.lock:
            now = time.monotonic()
            if now - Handler.last_open >= DEBOUNCE_S:
                Handler.last_open = now
                subprocess.Popen(OPEN_COMMAND, stdin=subprocess.DEVNULL,
                                 stdout=subprocess.DEVNULL,
                                 stderr=subprocess.DEVNULL,
                                 start_new_session=True)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


def watch_parent(pid, server):
    while True:
        time.sleep(2)
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            server.shutdown()
            return


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=47811)
    parser.add_argument("--parent", type=int, default=os.getppid())
    args = parser.parse_args()
    # A helper from an earlier launch may still hold the port for up to two
    # seconds, until it notices its launcher is gone: wait for it to go.
    server = None
    for _ in range(30):
        try:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
            break
        except OSError:
            time.sleep(0.1)
    if server is None:
        return  # another helper serves this port and isn't going away
    threading.Thread(target=watch_parent, args=(args.parent, server),
                     daemon=True).start()
    server.serve_forever()


if __name__ == "__main__":
    main()
