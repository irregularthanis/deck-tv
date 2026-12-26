# Testing

- [Automated checks](#automated-checks)
- [Live Twitch check](#live-twitch-check)
- [How the tests work](#how-the-tests-work)
  - [Browser tests](#browser-tests)
  - [Live check](#live-check)
  - [Install and launcher tests](#install-and-launcher-tests)
  - [Other Python tests](#other-python-tests)
  - [On GitHub Actions](#on-github-actions)
  - [No accounts or credentials](#no-accounts-or-credentials)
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
`tests/`.

Browser tests:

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
  X opening stream info, and X, B or five idle seconds closing it; the
  scripts loading without errors on those pages.

Python tests:

- `test_steam_shortcuts.py`: reading and writing Steam's `shortcuts.vdf`
  against a sample assembled byte by byte from the format; adding entries
  twice, keeping an existing entry's ID and play time, removing entries and
  getting the original file back, leaving other games alone, refusing to
  write while Steam runs, and using your own artwork where present; an
  entry from another deck-tv folder left alone; no Steam user yet, the
  usage text, and `remove` refusing entry names.
- `test_osk_helper.py`: the keyboard helper with a fake `steam` command:
  what it runs, the 0.8-second debounce, rejected paths and methods,
  listening on 127.0.0.1 only, exiting with its launcher, and taking over
  from the helper of a launch that just ended.
- `test_install.py`: the install path, run for real in a throwaway home
  folder with fake `flatpak`, `steam`, `pgrep`, `systemd-run`, `xprop`, `ssh`,
  `sshpass` and `rsync` commands: `install.sh` copying `deck/` over ssh (with
  a password through `sshpass`, with or without a host given), refusing
  a git clone, and stopping at an unknown option before connecting;
  `setup.sh` on a fresh Deck, with `--youtube`, run twice, updating the add-on and its cache,
  waiting while Twitch runs, and with Steam running (with and without
  `--restart-steam`); `uninstall.sh` removing what setup added, keeping your
  own artwork and Chromium overrides; and the Twitch launcher's Chromium
  flags, settings file, keyboard helper (on the port the add-on uses,
  whatever the settings file says), and setting the touch mode back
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
checks that the entries of the `TWITCH` table in `remote.js` still find
something:

- the home page's link to Browse, and the search box on Browse, also when
  loading Browse's address directly;
- on a live channel (the first one linked on Browse → All): a live
  video, chat, "Show player controls" bringing up the controls with the
  chat button, "Hide player controls" putting them away, and stream info
  with its link to the channel's home page;
- on one of that channel's past broadcasts: a video with an end, and the
  player controls.

It reads the table from `remote.js`, so it checks what the remote really
uses. It visits pages signed out, like any visitor, and sends nothing.
Signed out, Twitch shows chat's lines but not its input box or the Cheer
and Emote buttons, so those entries (part of `skip`, and `skipNames`) are
only checked on a Deck: the highlight must never land on chat (see
[Twitch](#twitch) below).

The GitHub Actions workflow **Twitch live check** runs it every day, can
be started by hand (Actions → Twitch live check → Run workflow), and runs
on pull requests that change `remote.js`, the launcher, the browser test
driver (`tests/browser/chrome.mjs`) or the check. It is
not a required check: its result also depends on Twitch and on who is
live, so it never blocks a merge. When it fails, the message names the entry that
no longer matches: update it in `remote.js`, and the stand-in pages in
`tests/browser/pages/` if Twitch's page works differently now. GitHub
pauses scheduled workflows in a repository with no activity for 60 days;
re-enable it on the Actions page.

## How the tests work

The sections above say what each test checks; this one says how. Nothing
is installed for them: the browser tests and the live check use only
Node's own `node:test`, `fetch` and `WebSocket`, the Python tests only the
standard library.

### Browser tests

`tests/browser/chrome.mjs` is a small driver for headless Chrome. For each
test file it starts one Chrome with a new, empty profile in a temporary
folder (deleted afterwards), and talks to it over the Chrome DevTools
Protocol. `tools/check.sh` runs the files one after another, so only one
Chrome runs at a time. If Chrome hasn't started within 30 s, the driver
stops it and the test fails, so a stuck Chrome can't keep a run from ending.

Before a test page's own scripts run, the driver adds:

- **A stand-in controller.** `navigator.getGamepads()` returns a standard
  gamepad, `window.__pad`, with the Deck's button numbers (`BUTTON` in
  `chrome.mjs`). `tap(button)` sets a button pressed for 120 ms;
  `hold(button, ms)` for longer. The remote reads it the way it reads the
  real controller on the Deck: by polling.
- **Spies.** `history.back()` and `history.forward()` are recorded in
  `window.__history` instead of navigating, and messages the add-on sends
  to its background script (asking for the Steam keyboard) in
  `window.__messages`.
- **The add-on.** `content.js` and `remote.js` from `deck/osk-extension/`,
  as they are in the repo, each waiting for the page's `<html>` like a
  Chromium content script. An error while loading either one is kept in
  `window.__scriptErrors`, and a test checks that there is none.

The pages they run against, in `tests/browser/pages/`, are written for the
tests and hold no Twitch code or content. `player.js` gives them a player
that behaves like Twitch's mobile one where the remote depends on it: a
hidden "Show player controls" button, controls that stay until "Hide player
controls" is pressed, and a chat button that only exists while the controls
are shown. Options in the page's address cover the ways Twitch's player has
been seen to differ: `show=text` names the show button by its text,
`chatDelay=ms` adds the chat button late (`-1`: never), `twitchMute=1` sets
the volume to 0 a moment after muting and back after unmuting.

- `vod.html`: a past broadcast; the "video" is a five-minute silent WAV
  made in the page, so it has an end and can be seeked.
- `live.html`: a live stream, from a canvas, so it has no end.
- `list.html`, `home.html`, `browse.html`: lists of cards, tabs and a bottom
  bar, a search page.
- `channel.html`: a channel page with its video, side buttons, chat with an
  input box, and a stream info panel.

A test presses buttons and then looks at the page: the video's
`currentTime`, `paused` and `volume`; `window.clicked`, which records every
click on an element with a `data-test` name; the remote's overlay text
(`overlay("seek")`, from its shadow DOM); and which element the highlight
ring is around (`highlighted()`, matched by position to a `data-test`
element). Waits are a little longer than the remote's own: a seek test
waits 900 ms because the remote jumps 600 ms after the last press.

### Live check

`tests/live/twitch.test.mjs` uses the same driver, but without the add-on
and against the real m.twitch.tv. Chrome is set up like the Deck: the user
agent is read from `deck/bin/twitch`, the window is 854×534 at scale 1.5,
and touch is on. The `TWITCH` table is read from `remote.js` and put into
each page, so the check uses the remote's own selectors and names, never
copies that could drift.

It accepts the cookie banner when there is one, then waits up to 8 s for
each entry. It finds a live channel from the links on Browse → All, and one
of that channel's past broadcasts from its videos page, so it needs nobody
in particular to be live. The last test prints the channel and broadcast
it used. On GitHub Actions a failed run is tried once more a minute later,
so a passing problem on Twitch's side doesn't fail the check.

### Install and launcher tests

`tests/test_install.py` runs the real `install.sh`, `deck/setup.sh`,
`deck/uninstall.sh`, `deck/with-steam-stopped.sh` and `deck/bin/twitch`
with bash, as on the Deck, but in a temporary folder that stands in for the
Deck's home:

- `deck/` copied to `~/deck-tv`, as `install.sh` puts it;
- a Steam user, `~/.local/share/Steam/userdata/12345`, whose
  `shortcuts.vdf` already holds two other games (the sample from
  `test_steam_shortcuts.py`).

Commands that would touch the system or the network are replaced by small
fakes, put first on `PATH`:

| Fake | Does |
| --- | --- |
| `flatpak` | keeps a list of "installed" apps; writes and resets the override file the way Flatpak does; `run` stands in for Chromium and stays up until the launcher has set the touch mode |
| `pgrep` | says Steam runs while a test's stand-in Steam process is alive, and Twitch runs while the test says so |
| `steam` | `-shutdown` ends the stand-in Steam process |
| `systemd-run` | runs the touch-mode watcher in the background, or fails, to test the `setsid` fallback |
| `xprop` | records the touch modes set |
| `ssh`, `sshpass`, `rsync` | act on the temporary home instead of a Deck |
| `sleep` | returns at once, so the launcher's waits take no time |

Every fake records how it was called in a log, one line per call, and the
tests read that log. Everything else is real: bash, Python,
`steam_shortcuts.py` editing the shortcuts file, the keyboard helper
listening on its port, `cp`, `rm` and `chmod`. The tests then look at the
temporary home: which files are there, what the shortcuts file holds (read
with `steam_shortcuts.py`), what was removed.

Two details: a test that needs the launcher's real order of events makes
the fake `sleep` take a tenth of the time asked instead of none; and the
scripts' output goes to files, not pipes, because the launcher's
background jobs keep its output open after it exits.

### Other Python tests

- `test_steam_shortcuts.py` builds its sample `shortcuts.vdf` byte by byte
  from Steam's format, not with the module's own writer, so the module is
  checked against the format and not against itself. Each test works in a
  temporary Steam folder and ignores your own `~/.config/deck-tv/art`.
- `test_osk_helper.py` starts the real keyboard helper on a free port, with
  a fake `steam` command that records what it was asked to open, and a
  `sleep` process standing in for the Twitch launcher it watches.

### On GitHub Actions

`.github/workflows/ci.yml` runs on every pull request and every push to
`main`: two jobs, **Checks (Python 3.11)** and **Checks (Python 3.14)**,
each with Node 22 and the runner's Google Chrome. In each job, the
**Install and launcher tests** step runs `tests/test_install.py` on its
own, listing every test in its log, so its result shows separately in the
run's view. The **Lint and tests** step then runs `tools/check.sh`, the
same as locally: shellcheck, the add-on checks, the browser tests and all
the Python tests, the install tests again included (they take about five
seconds). It runs even when the step before failed, so one failure doesn't
hide another. Both jobs must pass before a pull request can be merged.

`.github/workflows/twitch-live.yml` runs the live check (see
[Live Twitch check](#live-twitch-check)).

### No accounts or credentials

No test signs in to anything or uses a password, token or key. Neither
workflow uses GitHub secrets, and both can only read the repository. Every
Chrome starts with a new, empty profile, so nothing comes from a browser
you use; the live check sees Twitch the way a signed-out visitor does. The
password and "Login Data" file in `test_install.py` are made-up
placeholders, there to check that a password stays off command lines and
that uninstall removes the Twitch profile.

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

- [ ] Change the add-on's background script visibly: in
      `deck/osk-extension/background.js`, comment out the two lines in
      `EMULATION`. Close Twitch, run `deck/setup.sh`: it prints "installed",
      and on the next start a drag selects text instead of scrolling.
      Undo the change and run setup again: scrolling is back. (Chromium
      caches the add-on's background script; this checks that setup clears
      the cache.)

### Uninstall

- [ ] `deck/uninstall.sh --restart-steam` removes the entries and their
      artwork from the library, and the Twitch login with them;
      `~/.config/deck-tv/art/` is still there.
- [ ] Other non-Steam games are still there, with their artwork.
- [ ] `deck/setup.sh --restart-steam` afterwards installs cleanly again.
