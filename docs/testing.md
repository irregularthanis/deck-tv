# Testing

- [Automated checks](#automated-checks)
- [Manual checks on a Deck](#manual-checks-on-a-deck)
  - [Install](#install)
  - [Twitch](#twitch)
  - [Closing](#closing)
  - [YouTube entry](#youtube-entry)
  - [Updating the add-on](#updating-the-add-on)
  - [Uninstall](#uninstall)

## Automated checks

```sh
tools/check.sh
```

This runs shellcheck on the shell scripts, checks the add-on's manifest and
JavaScript syntax (the latter needs Node), and runs the Python tests in
`tests/`:

- `test_steam_shortcuts.py`: reading and writing Steam's `shortcuts.vdf`
  against a sample assembled byte by byte from the format; adding entries
  twice, keeping an existing entry's ID and play time, removing entries and
  getting the original file back, leaving other games alone, refusing to
  write while Steam runs, and using your own artwork where present.
- `test_osk_helper.py`: the keyboard helper with a fake `steam` command:
  what it runs, the 0.8-second debounce, rejected paths and methods,
  listening on 127.0.0.1 only, exiting with its launcher.

GitHub Actions runs `tools/check.sh` on every push to `main` and every pull
request, with Python 3.11 and 3.14.

## Manual checks on a Deck

The rest depends on Game Mode itself (gamescope, Steam's keyboard and touch
handling, Chromium on the real controller), so it is checked by hand before
a release. It takes about five minutes. Commands run over ssh or in Konsole.

### Install

- [ ] `deck/setup.sh --restart-steam` finishes with "Done."; Steam closes and
      comes back.
- [ ] Twitch is in the library under **Non-Steam**, with deck-tv's artwork
      (grid, banner and logo).
- [ ] Running `deck/setup.sh` again reports everything as already done and
      doesn't touch Steam.
- [ ] With an image in `~/.config/deck-tv/art/` (for example
      `twitchp.png`), `deck/setup.sh --restart-steam` shows it in the
      library, and the other images stay deck-tv's.

### Twitch

- [ ] Starts full screen on Twitch's mobile site, without a toolbar.
- [ ] Pages are dark, where Twitch offers a dark look.
- [ ] A tap clicks (for example the cookie banner's button).
- [ ] A swipe scrolls with momentum and doesn't select text.
- [ ] Tapping the search box opens the Steam keyboard, and typing works.
- [ ] In the login window (including **Sign in with Google**), tapping a
      field opens the Steam keyboard.
- [ ] **L1** goes back and **R1** forward (after one wake-up press at most).
- [ ] No mouse pointer is shown; moving the right trackpad shows it, and it
      hides again after two seconds.
- [ ] While it runs:
      `DISPLAY=:0 xprop -root STEAM_TOUCH_CLICK_MODE` prints 4.

### Closing

- [ ] **Steam button → Exit game** returns to the library.
- [ ] Nothing is left running:
      `pgrep -af 'osk-helper|/app/chromium/chrome'` prints nothing.
- [ ] The touch mode is back: `DISPLAY=:0 xprop -root STEAM_TOUCH_CLICK_MODE`
      prints 1.
- [ ] The watcher is gone too:
      `systemctl --user list-units --all 'deck-tv-touch-mode-*'` lists no units.
- [ ] Taps work normally in another game.

### YouTube entry

With `deck/setup.sh --restart-steam --youtube`:

- [ ] The YouTube entry appears with its artwork; Twitch is unchanged.
- [ ] It starts VacuumTube full screen, and **Exit game** closes it.

### Updating the add-on

- [ ] Change something visible in `deck/osk-extension/` (for example the
      pointer timeout), close Twitch, run `deck/setup.sh`: it prints
      "installed", and the next start shows the change. (Chromium caches the
      add-on's background script; this checks that setup clears the cache.)

### Uninstall

- [ ] `deck/uninstall.sh --restart-steam` removes the entries and their
      artwork from the library, and the Twitch login with them;
      `~/.config/deck-tv/art/` is still there.
- [ ] Other non-Steam games are still there, with their artwork.
- [ ] `deck/setup.sh --restart-steam` afterwards installs cleanly again.
