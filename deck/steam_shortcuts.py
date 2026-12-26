#!/usr/bin/env python3
"""Add or update deck-tv's entries in Steam's non-Steam games.

Edits userdata/<user>/config/shortcuts.vdf (binary VDF) and copies the
artwork into userdata/<user>/config/grid (your own from ~/.config/deck-tv/art
where present). Steam rewrites shortcuts.vdf from
memory, so add and remove refuse to run while Steam is running.

    steam_shortcuts.py add [ENTRY...]     add or update entries (default: twitch)
    steam_shortcuts.py check [ENTRY...]   exit 0 if every Steam user has them
    steam_shortcuts.py remove             remove all deck-tv entries and artwork
    steam_shortcuts.py list               print the non-Steam entries

ENTRY is twitch or youtube.
"""
import shutil
import subprocess
import sys
import zlib
from pathlib import Path

DECK_TV = Path(__file__).resolve().parent
STEAM = Path.home() / ".local/share/Steam"
ENTRIES = [
    {"key": "youtube", "name": "YouTube", "exe": DECK_TV / "bin/youtube"},
    {"key": "twitch", "name": "Twitch", "exe": DECK_TV / "bin/twitch"},
]
ART_SUFFIXES = ["p", "", "_hero", "_logo", "_icon"]
# Your own artwork: a file here with the same name as one in deck/art/
# (twitchp.png, youtube_hero.png, ...) is used instead of deck-tv's.
CUSTOM_ART = Path.home() / ".config/deck-tv/art"

# --- binary VDF -------------------------------------------------------------

MAP, STR, INT, END = 0, 1, 2, 8


def _cstr(data, i):
    j = data.index(b"\0", i)
    return data[i:j].decode("utf-8", "surrogateescape"), j + 1


def _read_map(data, i):
    out = {}
    while True:
        kind = data[i]
        i += 1
        if kind == END:
            return out, i
        name, i = _cstr(data, i)
        if kind == MAP:
            out[name], i = _read_map(data, i)
        elif kind == STR:
            out[name], i = _cstr(data, i)
        elif kind == INT:
            out[name] = int.from_bytes(data[i:i + 4], "little", signed=True)
            i += 4
        else:
            raise ValueError(f"unknown VDF type {kind} at byte {i - 1}")


def load(path):
    if not path.exists():
        return {"shortcuts": {}}
    data = path.read_bytes()
    out, _ = _read_map(data, 0)
    return out


def _write_map(m):
    out = bytearray()
    for name, value in m.items():
        key = name.encode("utf-8", "surrogateescape") + b"\0"
        if isinstance(value, dict):
            out += bytes([MAP]) + key + _write_map(value)
        elif isinstance(value, int):
            out += bytes([INT]) + key + value.to_bytes(4, "little", signed=True)
        else:
            out += bytes([STR]) + key + str(value).encode("utf-8", "surrogateescape") + b"\0"
    return bytes(out) + bytes([END])


def dump(m):
    return _write_map(m)

# --- Steam ------------------------------------------------------------------


def shortcut_appid(exe, name):
    """Unsigned 32-bit id Steam gives a shortcut; grid files are named by it."""
    return (zlib.crc32((exe + name).encode()) & 0xFFFFFFFF) | 0x80000000


def to_signed(n):
    return n - (1 << 32) if n >= 1 << 31 else n


def steam_running():
    return subprocess.run(["pgrep", "-x", "steam"], stdout=subprocess.DEVNULL).returncode == 0


def user_dirs():
    if not (STEAM / "userdata").is_dir():  # Steam not set up, nobody signed in yet
        return []
    return [d for d in (STEAM / "userdata").iterdir()
            if d.is_dir() and d.name.isdigit() and d.name != "0"]


def add(user, entries):
    cfg = user / "config"
    cfg.mkdir(exist_ok=True)
    path = cfg / "shortcuts.vdf"
    vdf = load(path)
    shortcuts = vdf.setdefault("shortcuts", {})
    grid = cfg / "grid"
    grid.mkdir(exist_ok=True)

    for entry in entries:
        exe = f'"{entry["exe"]}"'
        found = next((k for k, v in shortcuts.items()
                      if isinstance(v, dict) and v.get("AppName") == entry["name"]
                      and v.get("Exe") == exe), None)
        if found is None:
            found = str(max((int(k) for k in shortcuts if k.isdigit()), default=-1) + 1)
            shortcuts[found] = {}
        sc = shortcuts[found]
        # keep the id of an entry we made before, so artwork and play time stay
        appid = sc["appid"] & 0xFFFFFFFF if "appid" in sc else shortcut_appid(exe, entry["name"])
        icon = grid / f"{appid}_icon.png"
        sc.update({
            "appid": to_signed(appid),
            "AppName": entry["name"],
            "Exe": exe,
            "StartDir": f'"{DECK_TV}"',
            "icon": str(icon),
            "ShortcutPath": "",
            "LaunchOptions": sc.get("LaunchOptions", ""),
            "IsHidden": 0,
            "AllowDesktopConfig": 1,
            "AllowOverlay": 1,
            "OpenVR": 0,
            "Devkit": 0,
            "DevkitGameID": "",
            "DevkitOverrideAppID": 0,
            "LastPlayTime": sc.get("LastPlayTime", 0),
            "FlatpakAppID": "",
            "tags": sc.get("tags", {}),
        })
        for suffix in ART_SUFFIXES:
            name = f'{entry["key"]}{suffix}.png'
            src = CUSTOM_ART / name if (CUSTOM_ART / name).is_file() else DECK_TV / "art" / name
            shutil.copyfile(src, grid / f"{appid}{suffix}.png")
        gameid = (appid << 32) | 0x02000000
        signed = gameid - (1 << 64) if gameid >= 1 << 63 else gameid
        print(f'{entry["name"]}: appid {appid}, start with: steam steam://rungameid/{signed}')

    if path.exists():
        shutil.copyfile(path, path.with_suffix(".vdf.before-deck-tv"))
    tmp = path.with_suffix(".vdf.tmp")
    tmp.write_bytes(dump(vdf))
    tmp.replace(path)


def ours(sc):
    return isinstance(sc, dict) and any(
        sc.get("AppName") == e["name"] and sc.get("Exe") == f'"{e["exe"]}"' for e in ENTRIES)


def remove(user):
    path = user / "config/shortcuts.vdf"
    vdf = load(path)
    shortcuts = vdf.get("shortcuts", {})
    gone = [sc for sc in shortcuts.values() if ours(sc)]
    if not gone:
        return
    for sc in gone:
        appid = sc["appid"] & 0xFFFFFFFF
        for suffix in ART_SUFFIXES:
            (user / "config/grid" / f"{appid}{suffix}.png").unlink(missing_ok=True)
        print(f'removed {sc["AppName"]} (appid {appid})')
    # Steam numbers the entries 0, 1, 2, ...: renumber what is left
    vdf["shortcuts"] = {str(i): sc for i, sc in enumerate(sc for sc in shortcuts.values() if not ours(sc))}
    shutil.copyfile(path, path.with_suffix(".vdf.before-deck-tv"))
    tmp = path.with_suffix(".vdf.tmp")
    tmp.write_bytes(dump(vdf))
    tmp.replace(path)


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "list"
    if cmd not in ("add", "check", "remove", "list"):
        sys.exit(__doc__)
    if cmd == "remove" and sys.argv[2:]:
        sys.exit("remove takes no ENTRY: it removes all of deck-tv's entries")
    keys = sys.argv[2:] or ["twitch"]
    unknown = set(keys) - {e["key"] for e in ENTRIES}
    if unknown:
        sys.exit(f"unknown entry {', '.join(sorted(unknown))}; use twitch or youtube")
    chosen = [e for e in ENTRIES if e["key"] in keys]
    users = user_dirs()
    if not users:
        sys.exit("no Steam user found under " + str(STEAM / "userdata"))
    if cmd == "list":
        for user in users:
            for k, v in load(user / "config/shortcuts.vdf").get("shortcuts", {}).items():
                print(user.name, k, v.get("appid", 0) & 0xFFFFFFFF, v.get("AppName"), v.get("Exe"))
    elif cmd == "check":
        for user in users:
            names = {(v.get("AppName"), v.get("Exe")) for v in
                     load(user / "config/shortcuts.vdf").get("shortcuts", {}).values()
                     if isinstance(v, dict)}
            if any((e["name"], f'"{e["exe"]}"') not in names for e in chosen):
                sys.exit(1)
    else:  # add or remove
        if steam_running():
            sys.exit("Steam is running: it would overwrite shortcuts.vdf. Stop it first"
                     " (with setup.sh: run it again with --restart-steam).")
        for user in users:
            if cmd == "add":
                add(user, chosen)
            else:
                remove(user)

if __name__ == "__main__":
    main()
