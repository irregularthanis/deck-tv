"""Tests for deck/steam_shortcuts.py, which edits Steam's non-Steam game list.

The fixture is assembled byte by byte from Steam's binary VDF layout, not
with the module's own writer, so the round-trip tests check the module
against the format rather than against itself.
"""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

DECK = Path(__file__).resolve().parent.parent / "deck"
sys.path.insert(0, str(DECK))
import steam_shortcuts as ss  # noqa: E402

# Binary VDF: 0x00 map, 0x01 string, 0x02 int32 little-endian, 0x08 end of map.
def s(name, value):
    return b"\x01" + name.encode() + b"\x00" + value.encode() + b"\x00"


def i32(name, value):
    return b"\x02" + name.encode() + b"\x00" + value.to_bytes(4, "little", signed=True)


def m(name, *children):
    return b"\x00" + name.encode() + b"\x00" + b"".join(children) + b"\x08"


def existing_entry(index, appid, name, exe):
    """An entry the way Steam writes one for a game added by hand."""
    return m(str(index),
             i32("appid", appid), s("AppName", name), s("Exe", exe),
             s("StartDir", '"/home/deck/"'), s("icon", ""), s("ShortcutPath", ""),
             s("LaunchOptions", "--fullscreen"), i32("IsHidden", 0),
             i32("AllowDesktopConfig", 1), i32("AllowOverlay", 1), i32("OpenVR", 0),
             i32("Devkit", 0), s("DevkitGameID", ""), i32("DevkitOverrideAppID", 0),
             i32("LastPlayTime", 1765000000), s("FlatpakAppID", ""),
             m("tags", s("0", "favorite")))


# The whole file is one root map holding "shortcuts"; Steam ends it with the
# root map's own 0x08 and nothing after it.
FIXTURE = (m("shortcuts",
             existing_entry(0, -1558396989, "Some Emulator", '"/usr/bin/flatpak"'),
             existing_entry(1, -1000, "Another Game", '"/run/media/sd/game.AppImage"'))
           + b"\x08")

TWITCH = [e for e in ss.ENTRIES if e["key"] == "twitch"]
BOTH = ss.ENTRIES


class SteamUser:
    """A temporary Steam userdata/<id> folder with the fixture in it."""

    def __init__(self, test, data=FIXTURE):
        self.dir = Path(tempfile.mkdtemp(prefix="deck-tv-test-"))
        test.addCleanup(shutil.rmtree, self.dir)
        self.user = self.dir / "userdata" / "12345"
        (self.user / "config").mkdir(parents=True)
        self.vdf = self.user / "config" / "shortcuts.vdf"
        if data is not None:
            self.vdf.write_bytes(data)
        # never pick up the developer's own ~/.config/deck-tv/art
        self.custom_art = self.dir / "custom-art"
        patcher = mock.patch.object(ss, "CUSTOM_ART", self.custom_art)
        patcher.start()
        test.addCleanup(patcher.stop)

    def entries(self):
        return list(ss.load(self.vdf)["shortcuts"].values())

    def names(self):
        return [e["AppName"] for e in self.entries()]

    def grid(self):
        return sorted(p.name for p in (self.user / "config" / "grid").iterdir())


def quiet(fn, *args):
    with mock.patch("builtins.print"):
        return fn(*args)


class VdfFormat(unittest.TestCase):
    def test_reads_steam_layout(self):
        v = ss.load(SteamUser(self).vdf)
        entry = v["shortcuts"]["0"]
        self.assertEqual(entry["AppName"], "Some Emulator")
        self.assertEqual(entry["appid"], -1558396989)
        self.assertEqual(entry["tags"], {"0": "favorite"})

    def test_round_trip_is_byte_identical(self):
        self.assertEqual(ss.dump(ss.load(SteamUser(self).vdf)), FIXTURE)

    def test_missing_file_is_an_empty_list(self):
        self.assertEqual(ss.load(SteamUser(self, data=None).vdf), {"shortcuts": {}})

    def test_unknown_type_is_rejected(self):
        with self.assertRaises(ValueError):
            ss._read_map(b"\x07bad\x00", 0)

    def test_non_ascii_names_survive(self):
        data = m("shortcuts", m("0", s("AppName", "Pokémon ポケモン"))) + b"\x08"
        user = SteamUser(self, data)
        self.assertEqual(ss.dump(ss.load(user.vdf)), data)


class AppIds(unittest.TestCase):
    def test_top_bit_set(self):
        self.assertGreaterEqual(ss.shortcut_appid('"/x"', "X"), 1 << 31)

    def test_to_signed(self):
        self.assertEqual(ss.to_signed(0xFFFFFFFF), -1)
        self.assertEqual(ss.to_signed(5), 5)


class AddEntries(unittest.TestCase):
    def test_adds_twitch_and_keeps_others(self):
        user = SteamUser(self)
        before = user.entries()
        quiet(ss.add, user.user, TWITCH)
        after = user.entries()
        self.assertEqual(after[:2], before)
        self.assertEqual([e["AppName"] for e in after[2:]], ["Twitch"])
        self.assertEqual(after[2]["Exe"], f'"{DECK / "bin" / "twitch"}"')

    def test_copies_all_artwork(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, TWITCH)
        appid = user.entries()[2]["appid"] & 0xFFFFFFFF
        self.assertEqual(user.grid(), sorted(f"{appid}{sfx}.png" for sfx in ss.ART_SUFFIXES))

    def test_adding_twice_does_not_duplicate(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, BOTH)
        first = user.entries()
        quiet(ss.add, user.user, BOTH)
        self.assertEqual(user.entries(), first)

    def test_existing_entry_keeps_its_id_and_play_time(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, TWITCH)
        v = ss.load(user.vdf)
        v["shortcuts"]["2"]["appid"] = -123456789  # an id Steam assigned
        v["shortcuts"]["2"]["LastPlayTime"] = 1765432100
        user.vdf.write_bytes(ss.dump(v))
        quiet(ss.add, user.user, TWITCH)
        twitch = user.entries()[2]
        self.assertEqual(twitch["appid"], -123456789)
        self.assertEqual(twitch["LastPlayTime"], 1765432100)
        self.assertIn(f"{-123456789 & 0xFFFFFFFF}p.png", user.grid())

    def test_entry_from_another_copy_is_left_alone(self):
        # a Twitch entry from another deck-tv folder, whose path starts with ours
        other = f'"{ss.DECK_TV}-old/bin/twitch"'
        data = m("shortcuts", existing_entry(0, -7, "Twitch", other)) + b"\x08"
        user = SteamUser(self, data)
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual([e["Exe"] for e in user.entries()], [other, f'"{ss.DECK_TV}/bin/twitch"'])

    def test_twitch_only_run_keeps_youtube(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, BOTH)
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual(sorted(user.names()[2:]), ["Twitch", "YouTube"])

    def test_works_without_existing_file(self):
        user = SteamUser(self, data=None)
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual(user.names(), ["Twitch"])

    def test_keeps_backup_of_previous_file(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual(user.vdf.with_suffix(".vdf.before-deck-tv").read_bytes(), FIXTURE)


class RemoveEntries(unittest.TestCase):
    def test_add_then_remove_restores_original(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, BOTH)
        quiet(ss.remove, user.user)
        self.assertEqual(user.vdf.read_bytes(), FIXTURE)
        self.assertEqual(user.grid(), [])

    def test_remove_renumbers_remaining_entries(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, BOTH)
        v = ss.load(user.vdf)
        # put a user's game after deck-tv's entries
        v["shortcuts"]["4"] = dict(v["shortcuts"]["0"], AppName="Added Later")
        user.vdf.write_bytes(ss.dump(v))
        quiet(ss.remove, user.user)
        shortcuts = ss.load(user.vdf)["shortcuts"]
        self.assertEqual(list(shortcuts), ["0", "1", "2"])
        self.assertEqual(shortcuts["2"]["AppName"], "Added Later")

    def test_leaves_same_named_game_from_elsewhere(self):
        data = m("shortcuts", existing_entry(0, -5, "Twitch", '"/usr/bin/flatpak"')) + b"\x08"
        user = SteamUser(self, data)
        quiet(ss.remove, user.user)
        self.assertEqual(user.vdf.read_bytes(), data)

    def test_remove_without_entries_changes_nothing(self):
        user = SteamUser(self)
        quiet(ss.remove, user.user)
        self.assertEqual(user.vdf.read_bytes(), FIXTURE)
        self.assertFalse(user.vdf.with_suffix(".vdf.before-deck-tv").exists())


class CustomArtwork(unittest.TestCase):
    def grid_bytes(self, user, suffix):
        appid = next(e["appid"] for e in user.entries() if e["AppName"] == "Twitch") & 0xFFFFFFFF
        return (user.user / "config" / "grid" / f"{appid}{suffix}.png").read_bytes()

    def test_own_file_replaces_the_default(self):
        user = SteamUser(self)
        user.custom_art.mkdir()
        (user.custom_art / "twitchp.png").write_bytes(b"my portrait")
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual(self.grid_bytes(user, "p"), b"my portrait")

    def test_missing_files_fall_back_to_defaults(self):
        user = SteamUser(self)
        user.custom_art.mkdir()
        (user.custom_art / "twitchp.png").write_bytes(b"my portrait")
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual(self.grid_bytes(user, "_hero"), (DECK / "art" / "twitch_hero.png").read_bytes())

    def test_re_adding_keeps_own_artwork(self):
        user = SteamUser(self)
        user.custom_art.mkdir()
        (user.custom_art / "twitch_logo.png").write_bytes(b"my logo")
        quiet(ss.add, user.user, TWITCH)
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual(self.grid_bytes(user, "_logo"), b"my logo")

    def test_without_folder_uses_defaults(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, TWITCH)
        self.assertEqual(self.grid_bytes(user, "p"), (DECK / "art" / "twitchp.png").read_bytes())


class CommandLine(unittest.TestCase):
    def run_main(self, user, *args, steam_running=False):
        argv = ["steam_shortcuts.py", *args]
        with mock.patch.object(ss, "STEAM", user.dir), \
             mock.patch.object(ss, "steam_running", return_value=steam_running), \
             mock.patch.object(sys, "argv", argv), \
             mock.patch("builtins.print"):
            try:
                ss.main()
                return 0
            except SystemExit as e:
                return e.code if isinstance(e.code, int) else 1

    def test_check_reports_missing_then_present(self):
        user = SteamUser(self)
        self.assertEqual(self.run_main(user, "check"), 1)
        self.assertEqual(self.run_main(user, "add"), 0)
        self.assertEqual(self.run_main(user, "check"), 0)
        self.assertEqual(self.run_main(user, "check", "twitch", "youtube"), 1)
        self.assertEqual(self.run_main(user, "add", "twitch", "youtube"), 0)
        self.assertEqual(self.run_main(user, "check", "twitch", "youtube"), 0)

    def test_refuses_to_write_while_steam_runs(self):
        user = SteamUser(self)
        self.assertNotEqual(self.run_main(user, "add", steam_running=True), 0)
        self.assertNotEqual(self.run_main(user, "remove", steam_running=True), 0)
        self.assertEqual(user.vdf.read_bytes(), FIXTURE)

    def test_unknown_entry_is_rejected(self):
        user = SteamUser(self)
        self.assertNotEqual(self.run_main(user, "add", "netflix"), 0)
        self.assertEqual(user.vdf.read_bytes(), FIXTURE)

    def exit_message(self, steam_dir, *args):
        with mock.patch.object(ss, "STEAM", steam_dir), \
             mock.patch.object(ss, "steam_running", return_value=False), \
             mock.patch.object(sys, "argv", ["steam_shortcuts.py", *args]):
            with self.assertRaises(SystemExit) as caught:
                ss.main()
        return str(caught.exception.code)

    def test_no_steam_user_yet_is_reported(self):
        steam = Path(tempfile.mkdtemp(prefix="deck-tv-test-"))
        self.addCleanup(shutil.rmtree, steam)
        for cmd in ("check", "add", "remove", "list"):
            self.assertIn("no Steam user found", self.exit_message(steam, cmd), cmd)

    def test_usage_without_a_steam_user(self):
        steam = Path(tempfile.mkdtemp(prefix="deck-tv-test-"))
        self.addCleanup(shutil.rmtree, steam)
        self.assertIn("steam_shortcuts.py add [ENTRY...]", self.exit_message(steam, "--help"))

    def test_remove_takes_no_entries(self):
        user = SteamUser(self)
        quiet(ss.add, user.user, BOTH)
        before = user.vdf.read_bytes()
        self.assertIn("remove takes no ENTRY", self.exit_message(user.dir, "remove", "youtube"))
        self.assertEqual(user.vdf.read_bytes(), before)

    def test_user_zero_is_ignored(self):
        user = SteamUser(self)
        (user.dir / "userdata" / "0" / "config").mkdir(parents=True)
        self.assertEqual(self.run_main(user, "add"), 0)
        self.assertFalse((user.dir / "userdata" / "0" / "config" / "shortcuts.vdf").exists())


if __name__ == "__main__":
    unittest.main()
