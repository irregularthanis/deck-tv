"""Tests for deck/bin/osk-helper.py, with a fake `steam` command on PATH."""
import os
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

HELPER = Path(__file__).resolve().parent.parent / "deck" / "bin" / "osk-helper.py"


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def stop(proc):
    if proc.poll() is None:
        proc.kill()
    proc.wait()


def wait_for(predicate, timeout=5.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if predicate():
            return True
        time.sleep(0.05)
    return False


class OskHelper(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="deck-tv-osk-"))
        self.addCleanup(shutil.rmtree, self.tmp)
        self.calls = self.tmp / "steam-calls"
        fake = self.tmp / "bin" / "steam"
        fake.parent.mkdir()
        fake.write_text(f'#!/bin/sh\necho "$@" >> "{self.calls}"\n')
        fake.chmod(fake.stat().st_mode | stat.S_IXUSR)
        self.env = dict(os.environ, PATH=f"{fake.parent}:{os.environ['PATH']}")
        self.port = free_port()
        # stands in for the Twitch launcher the helper watches
        self.parent = subprocess.Popen(["sleep", "60"])
        self.addCleanup(stop, self.parent)
        self.helper = self.start_helper()
        self.assertTrue(wait_for(self.listening), "helper did not start listening")

    def start_helper(self, parent=None):
        parent = parent or self.parent
        proc = subprocess.Popen(
            [sys.executable, str(HELPER), "--port", str(self.port), "--parent", str(parent.pid)],
            env=self.env)
        self.addCleanup(stop, proc)
        return proc

    def listening(self):
        try:
            socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
            return True
        except OSError:
            return False

    def request(self, path="/open", method="POST"):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method)
        try:
            with urllib.request.urlopen(req, timeout=2) as resp:
                return resp.status
        except urllib.error.HTTPError as e:
            e.close()
            return e.code

    def call_lines(self):
        return self.calls.read_text().splitlines() if self.calls.exists() else []

    def test_open_runs_steam_keyboard_url(self):
        self.assertEqual(self.request(), 204)
        self.assertTrue(wait_for(lambda: self.call_lines()))
        self.assertEqual(self.call_lines(), ["-ifrunning steam://open/keyboard"])

    def test_repeats_within_debounce_open_once(self):
        for _ in range(3):
            self.assertEqual(self.request(), 204)
        time.sleep(0.3)
        self.assertEqual(len(self.call_lines()), 1)
        time.sleep(0.8)  # past the 0.8 s debounce
        self.request()
        self.assertTrue(wait_for(lambda: len(self.call_lines()) == 2))

    def test_other_paths_and_methods_do_nothing(self):
        self.assertEqual(self.request("/close"), 404)
        self.assertEqual(self.request("/open", method="GET"), 501)
        time.sleep(0.3)
        self.assertEqual(self.call_lines(), [])

    def test_listens_on_loopback_only(self):
        addrs = {info[4][0] for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}
        for addr in addrs - {"127.0.0.1"}:
            with self.assertRaises(OSError):
                socket.create_connection((addr, self.port), timeout=0.5).close()

    def test_exits_when_launcher_is_gone(self):
        self.parent.kill()
        self.parent.wait()
        self.assertEqual(self.helper.wait(timeout=5), 0)

    def test_second_helper_on_same_port_exits_quietly(self):
        second = self.start_helper()
        self.assertEqual(second.wait(timeout=5), 0)
        self.assertEqual(self.request(), 204)  # the first one still serves

    def test_takes_over_from_a_helper_on_its_way_out(self):
        # Twitch started again right after it ended: the old helper still
        # holds the port until it notices its launcher is gone.
        new_launcher = subprocess.Popen(["sleep", "60"])
        self.addCleanup(stop, new_launcher)
        self.parent.kill()
        self.parent.wait()
        second = self.start_helper(parent=new_launcher)
        self.assertEqual(self.helper.wait(timeout=5), 0)
        self.assertTrue(wait_for(self.listening), "the new helper never took over")
        self.assertIsNone(second.poll())
        self.assertEqual(self.request(), 204)


if __name__ == "__main__":
    unittest.main()
