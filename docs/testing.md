# Testing

- [Automated checks](#automated-checks)
- [Live Twitch check](#live-twitch-check)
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
JavaScript syntax (the latter needs Node), runs the browser tests in
`tests/browser/` (they need Node 22 or later and Chrome or Chromium; set
`CHROME` to its path if it isn't found), and runs the Python tests in
`tests/`:

- `tests/browser/remote.test.mjs`: the controller remote in headless Chrome
  with a simulated controller, against stand-in pages written for the tests
  (no Twitch code or content): seeking a five-minute "past broadcast" by
  tapping, by several taps, by holding, up to its start and end; one jump
  per seek; the bar and volume overlays; play/pause, volume, mute, the chat
  button; nothing seeking on a "live" stream; the player buttons doing
  nothing on a list page; L1/R1 everywhere.
- `tests/browser/navigation.test.mjs`: the D-pad highlight on stand-in
  home, Browse and channel pages: where it starts, moving along rows and
  between rows to the tabs and bottom bar, skipping a card's small links
  and chat, scrolling rows, holding, A and B, touch hiding it, Y opening
  search (across a page load), and over a video: A and the D-pad working
  the highlight, B hiding it, volume still working, hiding after five
  seconds; up/down bringing up the player controls and putting them away;
  X opening and closing stream info.

- `test_steam_shortcuts.py`: reading and writing Steam's `shortcuts.vdf`
  against a sample assembled byte by byte from the format; adding entries
  twice, keeping an existing entry's ID and play time, removing entries and
  getting the original file back, leaving other games alone, refusing to
  write while Steam runs, and using your own artwork where present.
- `test_osk_helper.py`: the keyboard helper with a fake `steam` command:
  what it runs, the 0.8-second debounce, rejected paths and methods,
  listening on 127.0.0.1 only, exiting with its launcher.
- `test_install.py`: the install path, run for real in a throwaway home
  folder with fake `flatpak`, `steam`, `pgrep`, `systemd-run`, `xprop`, `ssh`,
  `sshpass` and `rsync` commands: `install.sh` copying `deck/` over ssh (with
  a password through `sshpass`) and refusing a git clone; `setup.sh` on a
  fresh Deck, with `--youtube`, run twice, updating the add-on and its cache,
  waiting while Twitch runs, and with Steam running (with and without
  `--restart-steam`); `uninstall.sh` removing what setup added, keeping your
  own artwork and Chromium overrides; and the Twitch launcher's Chromium
  flags, settings file, keyboard helper, and setting the touch mode back
  after exit, with and without systemd. Real Steam and Game Mode still need
  the Deck.

GitHub Actions runs `tools/check.sh` on every push to `main` and every pull
request, with Python 3.11 and 3.14, Node 22 and the runner's Chrome; there
the browser tests can't be skipped (`DECK_TV_REQUIRE_BROWSER=1`).

## Live Twitch check

```sh
node --test tests/live/*.test.mjs   # needs network, Node 22+ and Chrome or Chromium
```

The remote depends on Twitch's mobile site: the names of its buttons and
links, which Twitch can change at any time. `tests/live/twitch.test.mjs`
opens the real m.twitch.tv in headless Chrome, set up like the Deck
(deck-tv's Android user agent from `deck/bin/twitch`, 854×534, touch), and
checks that every entry of the `TWITCH` table in `remote.js` still finds
something:

- the home page's link to Browse, and the search box on Browse;
- on a live channel (the first one listed under Live Channels): a live
  video, chat, "Show player controls" bringing up the controls with the
  chat button, "Hide player controls" putting them away, and stream info
  with its link to the channel's home page;
- on one of that channel's past broadcasts: a video with an end, and the
  player controls.

It reads the table from `remote.js`, so it checks what the remote really
uses. It visits pages signed out, like any visitor, and sends nothing.

The GitHub Actions workflow **Twitch live check** runs it every day, can
be started by hand (Actions → Twitch live check → Run workflow), and runs
on pull requests that change `remote.js`, the launcher or the check. It is
not a required check: its result also depends on Twitch and on who is
live, so it never blocks a merge. When it fails, the message names the entry that
no longer matches: update it in `remote.js`, and the stand-in pages in
`tests/browser/pages/` if Twitch's page works differently now. GitHub
pauses scheduled workflows in a repository with no activity for 60 days;
re-enable it on the Actions page.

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
- [ ] In a past broadcast: **D-pad right** shows the bar with the target 10 s
      ahead and the video jumps on release; holding goes further in growing
      steps; **D-pad left** goes back. Twitch's own time bar agrees after.
- [ ] In a live stream, **D-pad right** shows the **Live** tag and doesn't
      seek.
- [ ] **A** pauses and plays; **View / Menu** change the volume, with the
      level shown; **L3** mutes; **R3** hides and shows chat; **B** leaves
      the video.
- [ ] On the home page, the first D-pad press shows the highlight on the
      first card; the D-pad moves card by card (not to a card's title or
      channel links), down to the next row and the bottom bar; rows
      scroll sideways; **A** opens a card, **B** goes back.
- [ ] A tap hides the highlight.
- [ ] **Y** opens Browse with the search box focused and the Steam
      keyboard up; after typing and closing the keyboard, the D-pad moves
      through the results.
- [ ] On a channel page, **D-pad up** brings up Twitch's player controls
      and highlights one of them or the channel's buttons, never chat;
      **A** presses the button, **B** puts the highlight and the controls
      away, and they go by themselves after five seconds. The same works
      with chat hidden (video full screen).
- [ ] **X** on a live channel opens stream info (viewers, time live) with
      the channel's home page highlighted; **A** opens it; **X** again
      closes the panel.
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
