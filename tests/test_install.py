"""Tests for the install path: install.sh, deck/setup.sh, deck/uninstall.sh,
deck/with-steam-stopped.sh and the Twitch launcher deck/bin/twitch.

The real scripts run in a throwaway home folder standing in for the Deck's,
with fake flatpak, steam, pgrep, systemd-run, xprop, ssh, sshpass and rsync
commands on PATH that log how they were called, and a sleep that returns at
once. They check what lands where, the Steam library entries, what uninstall
leaves behind, and how the launcher starts Chromium and restores Steam's
touch mode. They prove nothing about real Steam or Game Mode: that still
takes the Deck (see docs/testing.md).
"""
import os
import re
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "deck"))
sys.path.insert(0, str(REPO / "tests"))
import steam_shortcuts as ss  # noqa: E402
from test_steam_shortcuts import FIXTURE  # noqa: E402

REAL_SLEEP = shutil.which("sleep")
CHROMIUM = "org.chromium.Chromium"
VACUUMTUBE = "rocks.shy.VacuumTube"
SEP = "\x1f"

# Each fake logs one line per call: its name and arguments, joined by SEP,
# in one write, so calls from background processes never interleave.
LOG = 'line=$(printf "%s\\037" "$(basename "$0")" "$@"); printf "%s\\n" "$line" >> "$FAKE/calls"\n'

FAKES = {
    "flatpak": LOG + r'''
overrides="$HOME/.local/share/flatpak/overrides"
case "$1" in
    remote-add) ;;
    info) grep -qx "$2" "$FAKE/installed" 2>/dev/null || exit 1 ;;
    install) echo "${!#}" >> "$FAKE/installed" ;;
    uninstall) grep -vx "${!#}" "$FAKE/installed" > "$FAKE/installed.new" || true
               mv "$FAKE/installed.new" "$FAKE/installed" ;;
    override)
        if [ "$3" = --reset ]; then
            rm -f "$overrides/$4"
        elif [ ! -f "$overrides/$4" ]; then
            mkdir -p "$overrides"
            printf '[Context]\nfilesystems=%s;\n' "${3#--filesystem=}" > "$overrides/$4"
        fi ;;
    run)
        [ -f "$FAKE/quick-exit" ] && exit 0
        # stay up until the launcher has set its touch mode twice, as a
        # Chromium that keeps running would
        for _ in $(seq 200); do
            [ "$(grep -c 'MODE.4' "$FAKE/calls")" -ge 2 ] && break
            sleep 0
        done ;;
    *) exit 1 ;;
esac
''',
    "pgrep": r'''
case "$1" in
    -x) [ "$2" = steam ] && [ -f "$FAKE/steam.pid" ] && kill -0 "$(cat "$FAKE/steam.pid")" 2>/dev/null \
            && { cat "$FAKE/steam.pid"; exit 0; } ;;
    -f) [ -f "$FAKE/chrome-running" ] && { echo 99999; exit 0; } ;;
esac
exit 1
''',
    "steam": LOG + r'''
if [ "$1" = -shutdown ] && [ -f "$FAKE/steam.pid" ]; then
    kill "$(cat "$FAKE/steam.pid")"
    rm -f "$FAKE/steam.pid"
fi
''',
    "systemd-run": LOG + r'''
[ -f "$FAKE/no-systemd" ] && exit 1
while [ "${1#--}" != "$1" ]; do shift; done
"$@" </dev/null >/dev/null 2>&1 &
''',
    "xprop": LOG,
    "ssh": LOG + r'''
shift
HOME="$FAKE_DECK_HOME" exec bash -c "$*"
''',
    "sshpass": LOG + r'''
[ "$1" = -e ] && [ -n "${SSHPASS:-}" ] || exit 3
shift
exec "$@"
''',
    "rsync": LOG + r'''
src="${*: -2:1}"
last="${!#}"
dest="$FAKE_DECK_HOME/${last#*:}"
rm -rf "$dest"
mkdir -p "$dest"
cp -a "$src/." "$dest/"
''',
    # returns at once; with $FAKE/slow-sleep, takes a tenth of the time asked
    "sleep": f'''
[ -f "$FAKE/slow-sleep" ] && exec "{REAL_SLEEP}" "$(awk "BEGIN {{ print $1 / 10 }}")"
exec "{REAL_SLEEP}" 0.01
''',
}


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_for(predicate, timeout=5.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if predicate():
            return True
        time.sleep(0.05)
    return predicate()


class Deck:
    """A throwaway home folder with deck/ copied in as ~/deck-tv, a Steam user
    and the fake commands."""

    def __init__(self, test, vdf=FIXTURE):
        self.test = test
        self.tmp = Path(tempfile.mkdtemp(prefix="deck-tv-install-"))
        test.addCleanup(shutil.rmtree, self.tmp)
        self.home = self.tmp / "home"
        self.fake = self.tmp / "fake"
        self.bin = self.tmp / "bin"
        for d in (self.home, self.fake, self.bin):
            d.mkdir()
        for name, body in FAKES.items():
            path = self.bin / name
            path.write_text("#!/bin/bash\n" + body)
            path.chmod(path.stat().st_mode | stat.S_IXUSR)
        self.deck_tv = self.home / "deck-tv"
        self.user = self.home / ".local/share/Steam/userdata/12345/config"
        self.user.mkdir(parents=True)
        self.vdf = self.user / "shortcuts.vdf"
        if vdf is not None:
            self.vdf.write_bytes(vdf)
        self.chromium = self.home / ".var/app/org.chromium.Chromium/deck-tv"
        self.overrides = self.home / ".local/share/flatpak/overrides" / CHROMIUM
        self.env = {
            "PATH": f"{self.bin}:{os.environ['PATH']}",
            "HOME": str(self.home),
            "FAKE": str(self.fake),
            "FAKE_DECK_HOME": str(self.home),
            "LANG": "C.UTF-8",
        }
        self.steam_proc = None

    def copy_deck(self):
        shutil.copytree(REPO / "deck", self.deck_tv)

    def run(self, *args, env=None, timeout=60):
        # Output goes to files, not pipes: the launcher leaves background jobs
        # holding its stdout, and reading a pipe until they close it would
        # keep the exited launcher unreaped, which its own watcher waits on.
        with tempfile.TemporaryFile("w+") as out, tempfile.TemporaryFile("w+") as err:
            proc = subprocess.run(
                ["bash", *map(str, args)], env=dict(self.env, **(env or {})),
                stdout=out, stderr=err, text=True, timeout=timeout)
            out.seek(0)
            err.seek(0)
            proc.stdout, proc.stderr = out.read(), err.read()
        return proc

    def setup(self, *args):
        return self.run(self.deck_tv / "setup.sh", *args)

    def uninstall(self, *args):
        return self.run(self.deck_tv / "uninstall.sh", *args)

    def calls(self, name=None):
        path = self.fake / "calls"
        lines = path.read_text().splitlines() if path.exists() else []
        calls = [line.rstrip(SEP).split(SEP) for line in lines]
        return [c[1:] for c in calls if c[0] == name] if name else calls

    def installed(self):
        path = self.fake / "installed"
        return path.read_text().split() if path.exists() else []

    def entries(self):
        return list(ss.load(self.vdf)["shortcuts"].values())

    def names(self):
        return [e["AppName"] for e in self.entries()]

    def grid(self):
        grid = self.user / "grid"
        return sorted(p.name for p in grid.iterdir()) if grid.exists() else []

    def start_steam(self):
        self.steam_proc = subprocess.Popen([REAL_SLEEP, "60"])
        self.test.addCleanup(self.stop_steam)
        # reap it as soon as the fake `steam -shutdown` kills it, so that
        # kill -0 in with-steam-stopped.sh sees it gone
        threading.Thread(target=self.steam_proc.wait, daemon=True).start()
        (self.fake / "steam.pid").write_text(str(self.steam_proc.pid))

    def stop_steam(self):
        if self.steam_proc.poll() is None:
            self.steam_proc.kill()

    def chrome_running(self, running=True):
        flag = self.fake / "chrome-running"
        flag.touch() if running else flag.unlink(missing_ok=True)


class Setup(unittest.TestCase):
    def setUp(self):
        self.deck = Deck(self)
        self.deck.copy_deck()

    def assertOk(self, result):
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Done.", result.stdout)

    def test_fresh_install(self):
        d = self.deck
        self.assertOk(d.setup())
        self.assertEqual(d.installed(), [CHROMIUM])
        self.assertIn(["remote-add", "--user", "--if-not-exists", "flathub",
                       "https://dl.flathub.org/repo/flathub.flatpakrepo"], d.calls("flatpak"))
        # the add-on, copied file for file
        for f in (REPO / "deck/osk-extension").iterdir():
            self.assertEqual((d.chromium / "osk-extension" / f.name).read_bytes(), f.read_bytes(), f.name)
        # Chromium may read udev, so the add-on sees the controller
        self.assertEqual(d.overrides.read_text(), "[Context]\nfilesystems=/run/udev:ro;\n")
        # the launchers are executable
        for name in ("twitch", "youtube", "osk-helper.py"):
            self.assertTrue(os.access(d.deck_tv / "bin" / name, os.X_OK), name)

    def test_fresh_install_adds_twitch_and_keeps_other_games(self):
        d = self.deck
        self.assertOk(d.setup())
        self.assertEqual(d.names(), ["Some Emulator", "Another Game", "Twitch"])
        twitch = d.entries()[2]
        self.assertEqual(twitch["Exe"], f'"{d.deck_tv}/bin/twitch"')
        self.assertEqual(twitch["StartDir"], f'"{d.deck_tv}"')
        appid = twitch["appid"] & 0xFFFFFFFF
        self.assertEqual(d.grid(), sorted(f"{appid}{s}.png" for s in ss.ART_SUFFIXES))
        self.assertEqual(twitch["icon"], str(d.user / "grid" / f"{appid}_icon.png"))

    def test_without_a_shortcuts_file(self):
        d = Deck(self, vdf=None)
        d.copy_deck()
        self.assertOk(d.setup())
        self.assertEqual(d.names(), ["Twitch"])

    def test_youtube_option(self):
        d = self.deck
        self.assertOk(d.setup("--youtube"))
        self.assertEqual(d.installed(), [CHROMIUM, VACUUMTUBE])
        self.assertEqual(d.names(), ["Some Emulator", "Another Game", "YouTube", "Twitch"])
        youtube = d.entries()[2]
        self.assertEqual(youtube["Exe"], f'"{d.deck_tv}/bin/youtube"')

    def test_second_run_changes_nothing(self):
        d = self.deck
        self.assertOk(d.setup())
        before = d.vdf.read_bytes()
        installs = [c for c in d.calls("flatpak") if c[0] == "install"]
        second = d.setup()
        self.assertOk(second)
        self.assertIn(f"{CHROMIUM} already installed", second.stdout)
        self.assertIn("up to date", second.stdout)
        self.assertIn("already in the library", second.stdout)
        self.assertEqual([c for c in d.calls("flatpak") if c[0] == "install"], installs)
        self.assertEqual(d.vdf.read_bytes(), before)

    def test_new_add_on_replaces_the_old_one_and_its_cache(self):
        d = self.deck
        self.assertOk(d.setup())
        stale = d.chromium / "osk-extension" / "old.js"
        stale.write_text("// from an older version")
        cache = d.chromium / "profile/Default/Service Worker"
        cache.mkdir(parents=True)
        (cache / "script").write_text("cached")
        result = d.setup()
        self.assertOk(result)
        self.assertIn("installed", result.stdout.split("== Twitch add-on")[1])
        self.assertFalse(stale.exists())
        self.assertFalse(cache.exists())
        self.assertTrue((d.chromium / "osk-extension/remote.js").exists())

    def test_add_on_is_left_while_twitch_runs(self):
        d = self.deck
        self.assertOk(d.setup())
        stale = d.chromium / "osk-extension" / "old.js"
        stale.write_text("// from an older version")
        d.chrome_running()
        result = d.setup()
        self.assertOk(result)
        self.assertIn("Twitch is running: close it and run setup again", result.stdout)
        self.assertTrue(stale.exists())

    def test_steam_running_leaves_the_library_alone(self):
        d = self.deck
        d.start_steam()
        result = d.setup()
        self.assertEqual(result.returncode, 2, result.stdout + result.stderr)
        self.assertIn("Run again with --restart-steam", result.stdout)
        self.assertEqual(d.vdf.read_bytes(), FIXTURE)
        self.assertEqual(d.calls("steam"), [])

    def test_restart_steam_closes_it_adds_entries_and_starts_it(self):
        d = self.deck
        d.start_steam()
        result = d.setup("--restart-steam")
        self.assertOk(result)
        self.assertEqual(d.names(), ["Some Emulator", "Another Game", "Twitch"])
        # closed first, then started again (Desktop Mode: nothing else restarts it)
        # started again in the background: wait for it
        self.assertTrue(wait_for(lambda: d.calls("steam") == [["-shutdown"], []]), d.calls("steam"))
        self.assertIn("Steam is starting again.", result.stdout)

    def test_unknown_option_prints_usage(self):
        result = self.deck.setup("--bogus")
        self.assertEqual(result.returncode, 2)
        self.assertIn("setup.sh [--restart-steam] [--youtube]", result.stdout)
        self.assertEqual(self.deck.calls(), [])

    def test_usage_is_the_whole_header(self):
        result = self.deck.setup("--bogus")
        self.assertTrue(result.stdout.startswith("Installs deck-tv"), result.stdout)
        self.assertIn("project, from Flathub and add a YouTube entry for it", result.stdout)
        self.assertNotIn("set -euo", result.stdout)


class Uninstall(unittest.TestCase):
    def setUp(self):
        self.deck = d = Deck(self)
        d.copy_deck()
        result = d.setup("--youtube")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        (d.chromium / "profile/Default").mkdir(parents=True)
        (d.chromium / "profile/Default/Login Data").write_text("logins")
        conf = d.home / ".config/deck-tv/twitch.conf"
        conf.parent.mkdir(parents=True)
        conf.write_text("SCALE=1.25\n")

    def test_removes_everything_it_added(self):
        d = self.deck
        result = d.uninstall()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(d.names(), ["Some Emulator", "Another Game"])
        self.assertEqual(d.vdf.read_bytes(), FIXTURE)
        self.assertEqual(d.grid(), [])
        self.assertFalse(d.chromium.exists())
        self.assertFalse((d.home / ".config/deck-tv").exists())
        self.assertFalse(d.overrides.exists())
        # the apps stay unless asked; VacuumTube is named as a separate app
        self.assertEqual(d.installed(), [CHROMIUM, VACUUMTUBE])
        self.assertIn("VacuumTube is still installed", result.stdout)
        # the folder itself is left for the owner to delete
        self.assertTrue((d.deck_tv / "setup.sh").exists())

    def test_apps_option_uninstalls_chromium_only(self):
        d = self.deck
        result = d.uninstall("--apps")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(d.installed(), [VACUUMTUBE])

    def test_keeps_own_artwork(self):
        d = self.deck
        art = d.home / ".config/deck-tv/art/twitchp.png"
        art.parent.mkdir()
        art.write_bytes(b"png")
        result = d.uninstall()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertTrue(art.exists())
        self.assertIn("kept your own artwork", result.stdout)
        self.assertFalse((d.home / ".config/deck-tv/twitch.conf").exists())

    def test_keeps_other_chromium_overrides(self):
        d = self.deck
        mine = "[Context]\nfilesystems=/run/udev:ro;home;\n"
        d.overrides.write_text(mine)
        result = d.uninstall()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(d.overrides.read_text(), mine)
        self.assertIn("Chromium has other overrides of yours", result.stdout)

    def test_refuses_while_twitch_runs(self):
        d = self.deck
        before = d.vdf.read_bytes()
        d.chrome_running()
        result = d.uninstall()
        self.assertEqual(result.returncode, 1)
        self.assertIn("close it first", result.stderr)
        self.assertEqual(d.vdf.read_bytes(), before)
        self.assertTrue((d.chromium / "profile/Default/Login Data").exists())

    def test_steam_running_leaves_the_entries(self):
        d = self.deck
        before = d.vdf.read_bytes()
        d.start_steam()
        result = d.uninstall()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Steam is running, so the entries were left", result.stdout)
        self.assertEqual(d.vdf.read_bytes(), before)
        self.assertFalse(d.chromium.exists())

    def test_unknown_option_prints_the_whole_usage(self):
        d = self.deck
        result = d.uninstall("--bogus")
        self.assertEqual(result.returncode, 2)
        self.assertTrue(result.stdout.startswith("Removes deck-tv"), result.stdout)
        self.assertIn("This folder itself is left for you to delete.", result.stdout)
        self.assertNotIn("set -euo", result.stdout)
        self.assertTrue(d.chromium.exists())

    def test_restart_steam_removes_the_entries(self):
        d = self.deck
        d.start_steam()
        result = d.uninstall("--restart-steam")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(d.vdf.read_bytes(), FIXTURE)
        # started again in the background: wait for it
        self.assertTrue(wait_for(lambda: d.calls("steam") == [["-shutdown"], []]), d.calls("steam"))


class InstallOverSsh(unittest.TestCase):
    """install.sh, with ssh and rsync faked to act on the throwaway home."""

    def setUp(self):
        self.deck = Deck(self)

    def install(self, *args, env=None):
        return self.deck.run(REPO / "install.sh", *args, env=env)

    def test_copies_deck_and_runs_setup(self):
        d = self.deck
        result = self.install("deck@steamdeck", "--youtube")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Done.", result.stdout)
        self.assertEqual(sorted(p.name for p in d.deck_tv.iterdir()),
                         sorted(p.name for p in (REPO / "deck").iterdir()))
        self.assertEqual(d.names(), ["Some Emulator", "Another Game", "YouTube", "Twitch"])
        self.assertEqual(d.entries()[3]["Exe"], f'"{d.deck_tv}/bin/twitch"')
        rsync = d.calls("rsync")
        self.assertEqual(rsync, [["-a", "--delete", "-e", "ssh", f"{REPO}/deck/", "deck@steamdeck:deck-tv/"]])
        self.assertEqual([c[0] for c in d.calls("ssh")], ["deck@steamdeck", "deck@steamdeck"])

    def test_default_host(self):
        result = self.install()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual({c[0] for c in self.deck.calls("ssh")}, {"deck@steamdeck"})

    def test_options_without_a_host_use_the_default_host(self):
        d = self.deck
        result = self.install("--youtube")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual({c[0] for c in d.calls("ssh")}, {"deck@steamdeck"})
        self.assertEqual(d.calls("rsync")[0][-1], "deck@steamdeck:deck-tv/")
        self.assertEqual(d.names(), ["Some Emulator", "Another Game", "YouTube", "Twitch"])

    def test_unknown_option_prints_usage_and_touches_nothing(self):
        d = self.deck
        for args in (["deck@steamdeck", "--bogus"], ["--help"]):
            result = self.install(*args)
            self.assertEqual(result.returncode, 2, args)
            self.assertTrue(result.stdout.startswith("Installs deck-tv on a Steam Deck from another computer"),
                            result.stdout)
            self.assertIn("./install.sh [user@host] [--restart-steam] [--youtube]", result.stdout)
        self.assertEqual(d.calls(), [])

    def test_password_goes_through_sshpass(self):
        d = self.deck
        result = self.install("deck@10.0.0.2", env={"SSHPASS": "secret"})
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(d.calls("rsync")[0][3], "sshpass -e ssh")
        self.assertEqual(len(d.calls("sshpass")), 2)
        # the password is never on a command line
        self.assertNotIn("secret", (d.fake / "calls").read_text())

    def test_refuses_a_git_clone_on_the_deck(self):
        d = self.deck
        (d.deck_tv / ".git").mkdir(parents=True)
        result = self.install("deck@steamdeck")
        self.assertEqual(result.returncode, 1)
        self.assertIn("is a git clone", result.stderr)
        self.assertEqual(d.calls("rsync"), [])


class Launcher(unittest.TestCase):
    """deck/bin/twitch, as Steam starts it from the library entry."""

    def setUp(self):
        self.deck = d = Deck(self)
        d.copy_deck()
        self.port = free_port()
        self.conf = d.home / ".config/deck-tv/twitch.conf"
        self.conf.parent.mkdir(parents=True)
        self.conf.write_text("")

    def launch(self, *args):
        # a free port for the keyboard helper, so a real one is never in the way
        result = self.deck.run(self.deck.deck_tv / "bin/twitch", *args,
                               env={"DECK_TV_TEST_PORT": str(self.port)})
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        runs = [c for c in self.deck.calls("flatpak") if c[0] == "run"]
        self.assertEqual(len(runs), 1)
        return runs[0]

    def touch_modes(self):
        modes = []
        for c in self.deck.calls("xprop"):
            self.assertEqual(c[:5], ["-root", "-f", "STEAM_TOUCH_CLICK_MODE", "32c", "-set"])
            self.assertEqual(c[5], "STEAM_TOUCH_CLICK_MODE")
            modes.append(c[6])
        return modes

    def test_chromium_flags(self):
        d = self.deck
        run = self.launch()
        self.assertEqual(run[1], CHROMIUM)
        flags = run[2:]
        self.assertIn(f"--user-data-dir={d.chromium}/profile", flags)
        self.assertIn(f"--load-extension={d.chromium}/osk-extension", flags)
        self.assertEqual(flags[flags.index("--kiosk") + 1], "https://m.twitch.tv/")
        agent = next(f for f in flags if f.startswith("--user-agent="))
        self.assertIn("Android", agent)
        self.assertIn("Mobile Safari", agent)
        for flag in ("--force-device-scale-factor=1.5", "--ozone-platform=x11", "--force-dark-mode",
                     "--touch-events=enabled", "--password-store=basic",
                     "--autoplay-policy=no-user-gesture-required"):
            self.assertIn(flag, flags)
        self.assertTrue(any(f.startswith("--enable-features=") and "VaapiVideoDecoder" in f for f in flags))
        # overriding the GPU blocklist went with the Deck's freezes (PR #4)
        self.assertNotIn("--ignore-gpu-blocklist", flags)

    def test_url_argument_and_settings_file(self):
        self.conf.write_text("SCALE=1.25\nEXTRA_FLAGS=(--disable-gpu --lang=pt-BR)\n")
        run = self.launch("https://m.twitch.tv/directory")
        flags = run[2:]
        self.assertEqual(flags[flags.index("--kiosk") + 1], "https://m.twitch.tv/directory")
        self.assertIn("--force-device-scale-factor=1.25", flags)
        self.assertEqual(flags[-2:], ["--disable-gpu", "--lang=pt-BR"])

    def test_sets_touch_mode_and_restores_it_after_exit(self):
        self.launch()
        self.assertTrue(wait_for(lambda: self.touch_modes()[-1:] == ["1"]),
                        f"touch mode not restored: {self.touch_modes()}")
        self.assertEqual(self.touch_modes(), ["4", "4", "1"])
        watcher = self.deck.calls("systemd-run")
        self.assertEqual(len(watcher), 1)
        self.assertEqual(watcher[0][:3], ["--user", "--quiet", "--collect"])
        self.assertRegex(watcher[0][3], r"^--unit=deck-tv-touch-mode-\d+$")

    def test_restores_touch_mode_without_systemd(self):
        (self.deck.fake / "no-systemd").touch()
        self.launch()
        self.assertTrue(wait_for(lambda: self.touch_modes()[-1:] == ["1"]),
                        f"touch mode not restored: {self.touch_modes()}")

    def test_chromium_quitting_at_once_leaves_touch_mode_restored(self):
        # Chromium gone before the launcher sets touch mode 4 (at 4 s and 10 s,
        # here 0.4 s and 1 s): nothing may set 4 after the watcher's restore.
        (self.deck.fake / "slow-sleep").touch()
        (self.deck.fake / "quick-exit").touch()
        self.launch()
        self.assertTrue(wait_for(lambda: self.touch_modes()[-1:] == ["1"]),
                        f"touch mode not restored: {self.touch_modes()}")
        time.sleep(1.5)
        self.assertEqual(self.touch_modes(), ["1"])

    def listening(self):
        try:
            socket.create_connection(("127.0.0.1", self.port), timeout=0.2).close()
            return True
        except OSError:
            return False

    def report_helper(self):
        """Make the fake Chromium note whether the helper listened on the
        test's port while it ran."""
        flatpak = self.deck.bin / "flatpak"
        flatpak.write_text(flatpak.read_text().replace(
            "    run)\n",
            f"    run)\n        (exec 3<>/dev/tcp/127.0.0.1/{self.port}) 2>/dev/null"
            " && touch \"$FAKE/helper-up\"\n"
            "        for _ in $(seq 200); do [ -f \"$FAKE/helper-up\" ] && break; sleep 0;"
            f" (exec 3<>/dev/tcp/127.0.0.1/{self.port}) 2>/dev/null && touch \"$FAKE/helper-up\"; done\n"))

    def test_keyboard_helper_runs_while_twitch_runs_and_stops_after(self):
        listening = self.listening
        self.report_helper()
        self.launch()
        self.assertTrue((self.deck.fake / "helper-up").exists(), "helper never listened")
        self.assertTrue(wait_for(lambda: not listening()), "helper still running after the launcher")

    def test_port_in_the_settings_file_is_ignored(self):
        # the add-on can't follow a moved port, so twitch.conf can't move it
        self.conf.write_text(f"PORT={free_port()}\n")
        self.report_helper()
        self.launch()
        self.assertTrue((self.deck.fake / "helper-up").exists(), "helper not on the launcher's own port")

    def test_add_on_and_launcher_agree_on_the_port(self):
        background = (REPO / "deck/osk-extension/background.js").read_text()
        launcher = (REPO / "deck/bin/twitch").read_text()
        add_on_port = re.search(r"http://127\.0\.0\.1:(\d+)/open", background).group(1)
        launcher_port = re.search(r'^PORT="\$\{DECK_TV_TEST_PORT:-(\d+)\}"$', launcher, re.M).group(1)
        self.assertEqual(add_on_port, launcher_port)


if __name__ == "__main__":
    unittest.main()
