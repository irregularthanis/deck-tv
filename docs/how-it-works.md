# How it works

What each part of deck-tv does, and which Game Mode problem it solves.

- [Overview](#overview)
- [Files](#files)
- [Library entries](#library-entries)
- [YouTube (optional)](#youtube-optional)
- [Twitch](#twitch)
  - [Chromium switches](#chromium-switches)
  - [Touch](#touch)
  - [Steam on-screen keyboard](#steam-on-screen-keyboard)
  - [Controller remote](#controller-remote)
  - [Mouse pointer](#mouse-pointer)
- [Setup details](#setup-details)

## Overview

In Game Mode, Steam's compositor (gamescope) shows one app at a time, full
screen, and Steam handles the controls. Desktop apps run there, but they were
written for a mouse and keyboard: browsers show a toolbar you can't reach,
take the touchscreen for a mouse, and never ask for the on-screen keyboard.
deck-tv makes Twitch's mobile site in Chromium behave like the mobile app,
with a small browser add-on, a keyboard helper and a launcher script.

## Files

| Path | Runs on | Purpose |
| --- | --- | --- |
| `deck/setup.sh` | Deck | Installs the apps, the add-on and the library entries |
| `deck/uninstall.sh` | Deck | Removes what setup added |
| `deck/with-steam-stopped.sh` | Deck | Closes Steam, runs a command, starts Steam again |
| `deck/steam_shortcuts.py` | Deck | Reads and writes Steam's `shortcuts.vdf`, copies the artwork |
| `deck/bin/youtube` | Deck | Launcher for the optional YouTube entry (runs VacuumTube) |
| `deck/bin/twitch` | Deck | Launcher for the Twitch entry |
| `deck/bin/osk-helper.py` | Deck | Opens the Steam keyboard when the add-on asks |
| `deck/osk-extension/` | Deck (Chromium) | The add-on: keyboard requests, touch, controller remote, pointer |
| `deck/art/` | Deck | Library artwork (generated) |
| `install.sh` | Other computer | Copies `deck/` to the Deck over ssh and runs setup |
| `tools/make_art.py` | Other computer | Draws the artwork in `deck/art/` (needs Pillow and Noto Sans) |
| `tools/check.sh` | Anywhere | Lint and tests; CI runs it (see [Testing](testing.md)) |
| `tests/` | Anywhere | Browser tests for the add-on (`tests/browser/`), Python tests for the scripts, the install and the launcher |
| `tests/live/` | Anywhere (network) | Live check that m.twitch.tv still has what the remote relies on |
| `.github/workflows/` | GitHub Actions | The checks on every pull request, and the daily live check |

## Library entries

Non-Steam games live in `~/.local/share/Steam/userdata/<user>/config/shortcuts.vdf`,
a binary key/value file. `steam_shortcuts.py` reads it, adds or updates an
entry named Twitch (and, with `--youtube`, one named YouTube) whose program
is the launcher in `deck/bin/`, and writes it back. It never touches other
entries; adding and then removing deck-tv's entries gives back the original
file byte for byte.

Each entry has an app ID. A new entry gets the ID older Steam versions
computed for shortcuts (a CRC32 of the program path and name, with the top
bit set; current Steam accepts any ID); an entry that is already there keeps
its ID, so play time and artwork stay with it. The artwork goes to
`config/grid/` under that ID: `<id>p.png`
(portrait, library grid), `<id>.png` (wide, recent games), `<id>_hero.png`
(banner), `<id>_logo.png` and `<id>_icon.png`. A file of the same name in
`~/.config/deck-tv/art/` (for example `twitchp.png`) is used instead of the
one in `deck/art/`.

Steam holds the list in memory and writes it out when it closes, which would
undo any change made while it runs. That is why entries are only changed
while Steam is closed (`with-steam-stopped.sh`). In Game Mode, Steam's
session starts a new Steam within seconds of the old one exiting, so the
script waits for the old Steam process itself to exit (not for "no Steam at
all") and writes at once; `steam_shortcuts.py` refuses to write if a Steam
is already running again, so losing that race fails cleanly instead of
being overwritten later. In Desktop Mode the script starts Steam again
itself.

## YouTube (optional)

With `--youtube`, setup installs
[VacuumTube](https://github.com/shy1132/VacuumTube), a separate project by
shy1132, from Flathub, and adds a library entry whose launcher,
`deck/bin/youtube`, is one line: `flatpak run rocks.shy.VacuumTube`.
VacuumTube does all the work itself: it detects Game Mode from the
`SteamOS=1` and `SteamGamepadUI=1` variables Steam sets and starts full
screen, and YouTube's TV interface it wraps already has large targets, its
own on-screen keyboard and touch support. deck-tv changes nothing in it;
the entry is the same as VacuumTube's **Add to Steam** in Desktop Mode, plus
artwork.

## Twitch

`deck/bin/twitch`:

1. starts `osk-helper.py`;
2. starts a watcher that will put Steam's touch mode back when the launcher
   ends, and switches the touch mode for Twitch after a few seconds (see
   [Touch](#touch));
3. runs Chromium with deck-tv's own profile
   (`~/.var/app/org.chromium.Chromium/deck-tv/profile`) and the add-on.

### Chromium switches

| Switch | Why |
| --- | --- |
| `--kiosk https://m.twitch.tv/` | Full screen, no toolbar or tabs |
| `--user-data-dir=…` | deck-tv's own profile, apart from any other Chromium use |
| `--user-agent=<Android Chrome>` | Twitch picks its mobile site by the browser's identity; the mobile site is designed for touch |
| `--force-device-scale-factor=1.5` | Larger text and targets on the 7-inch screen |
| `--force-dark-mode` | Pages that follow the system theme render dark |
| `--touch-events=enabled` | Pages see touch support, as in a phone browser |
| `--load-extension=…` | The deck-tv add-on |
| `--silent-debugger-extension-api` | Hides the "extension is debugging this browser" bar (see [Touch](#touch)) |
| `--ozone-platform=x11` | Game Mode runs apps under XWayland |
| `--password-store=basic` | Game Mode has no keyring; without this Chromium waits for one |
| `--enable-features=Vaapi…` | Ask for hardware video decoding, to save battery. Chromium still follows its GPU blocklist: overriding it (`--ignore-gpu-blocklist`, used before) froze the Deck within minutes on the SteamOS 3.9 releases it was tried on. Also enabled: `OverscrollHistoryNavigation`, Chromium's swipe-to-go-back gesture |
| `--autoplay-policy=no-user-gesture-required` | Streams start without an extra tap |
| `--no-first-run`, `--no-default-browser-check` | No welcome page or default-browser question |
| `--disable-features=Translate,TranslateUI,MediaRouter` | No translation offers or casting menu |

### Touch

Two separate problems:

1. **Taps only moved the pointer.** Steam tells gamescope how to treat the
   touchscreen through the `STEAM_TOUCH_CLICK_MODE` property on display `:0`.
   For non-Steam games it is 1, where a touch moves the pointer and should
   click, but Chromium received no clicks. The launcher sets it to 4, which
   passes touches through. Steam sets its own value when the game window
   gets focus, so the launcher sets 4 after 4 and again after 10 seconds
   (not once it has ended, if Twitch closes before).
   Steam ends the launcher on **Exit game** without letting it clean up, so
   a watcher waits for the launcher to end and sets the mode back to 1
   (`RESTORE_TOUCH_MODE` in `twitch.conf`).
   Steam also ends every process the game started, so the watcher is
   started through `systemd-run --user`, as a unit of the user's own
   systemd outside the game (`deck-tv-touch-mode-<pid>`). Where that is
   not available it falls back to a detached process.
2. **Dragging selected text instead of scrolling.** Even with touches passed
   through, Chromium sees the touchscreen as a mouse: it reports no touch
   points to pages. The add-on's background script attaches Chromium's
   debugger interface (`chrome.debugger`) to every tab and turns on the
   phone emulation that DevTools uses (`Emulation.setTouchEmulationEnabled`,
   and `Emulation.setEmitTouchEventsForMouse` with the `mobile`
   configuration). Chromium then turns mouse input into touch gestures:
   drags scroll with momentum, and pages see a touchscreen.

### Steam on-screen keyboard

Steam opens its keyboard by itself only for its own interface and for games
that ask for it. The add-on's content script watches for taps on text
fields (inputs, text areas, editable areas) and, on a tap, sends a message to
its background script, which posts to `http://127.0.0.1:47811/open`.
`osk-helper.py` listens there and runs `steam -ifrunning steam://open/keyboard`.

- Only a tap opens the keyboard. When Twitch moves focus to a field by
  itself (for example to chat), nothing happens.
- The helper ignores repeats within 0.8 seconds, listens only on
  127.0.0.1, and has no other action.
- It exits by itself within two seconds of the launcher ending. When
  Twitch starts again before that, the new helper waits up to three
  seconds for the old one to free the port, then takes over.
- The port, 47811, is fixed, and not a setting in `twitch.conf`: the
  helper and the add-on must use the same one, and the add-on's
  `background.js` has it written in (an add-on can't read the launcher's
  settings). Earlier versions let `twitch.conf` move the helper with
  `PORT`, which would have left the add-on posting to a port nobody
  listened on, and the keyboard never opening; the launcher now sets the
  port after reading `twitch.conf`. Only the tests move it, with the
  `DECK_TV_TEST_PORT` environment variable, so a test helper never meets a
  real one.

### Controller remote

`remote.js`, a second content script in the top page only, reads the
controller through the browser's Gamepad API. Steam presents the Deck's
controls as a standard gamepad, and in Game Mode it sends no key presses of
its own for them. Chromium finds gamepads through udev, which the Flatpak
sandbox hides, so setup gives Chromium read access to `/run/udev`.

- **L1 and R1** call `history.back()` and `history.forward()` on every page:
  kiosk mode has no back button.
- **The player buttons** act only while a video is being watched: the
  largest `<video>` covering at least half the page's width and height.
  Lists and menus have none, so the buttons do nothing there. A, the
  volume buttons and L3 work on the `<video>` element itself; B goes back.
- **R3** presses Twitch's own chat button. Twitch shows that button only
  with the player controls on screen, so the remote first presses Twitch's
  (visually hidden) "Show player controls" button when it isn't there.
- **Seeking.** Twitch's mobile player has a `<video>` with a finite
  `duration` for past broadcasts and clips, and an infinite one for live
  streams, where only a few seconds are buffered. For a finite one, each
  press or repeat moves a target, shown on the remote's own bar, and the
  video's `currentTime` is set once, 0.6 seconds after the last press, so
  that holding the button doesn't make the video buffer at every step.
  Twitch's own controls follow that change. The steps are 10 seconds,
  30 seconds after two seconds held and 60 seconds after five, repeating
  every 0.25 seconds after the first 0.4.
- **Overlay.** The bar, the volume level, the Live tag and the highlight
  ring are drawn in a shadow root over the page, and never take taps.
- **Highlight.** On lists, and over a video after up or down, the D-pad
  moves a ring between *targets*: links, buttons, fields and tabs on the
  page, minus chat (`chat-scroller`, `chat-input` and the Cheer and Emote
  buttons) and anything inside another target. A card on Twitch is a big
  picture with five or so small links under it (title, channel, game,
  tags, more actions), so small targets in the 110 px under a picture of
  10,000 px² or more are left out, and A on the picture opens the card.
  Each press picks the nearest target whose middle lies past that side of
  the current one: distance along the direction plus three times the gap
  across it. Off-screen targets are scrolled into view, including rows
  that scroll sideways. A touch hides the ring; over a video it also hides
  after five seconds without input, back to watching.
- **Player controls.** From watching, up and down first press Twitch's
  hidden "Show player controls" button: with chat hidden the video fills
  the page and nothing else could be highlighted. Shown that way the
  controls stay until "Hide player controls" is pressed, which the remote
  does when the highlight goes away. Controls already on screen are left
  alone.
- **Stream info.** X presses the channel button at the top of the side
  panel ("Open channel metadata"). Twitch's panel shows the viewer count
  and time live, and links to the channel's home page; the remote
  highlights that link. X again presses "Close stream information".
  (Twitch's **Share** button does nothing in Chromium on Linux: it needs
  the system share sheet, `navigator.share`, which Linux Chromium lacks.)
- **Search.** Y focuses the search box if the page has one. Otherwise it
  presses the bottom bar's link to Browse (or loads `/directory`), notes
  this in `sessionStorage` in case a new page loads, waits up to eight
  seconds for the box, focuses it and asks the keyboard helper for the
  Steam keyboard.
- Everything that depends on Twitch's page is in one table at the top of
  `remote.js` (Twitch's button labels). When Twitch changes them, the
  button that needs them does nothing; the rest keeps working.
- While the Steam keyboard is open, Steam keeps the buttons for the
  keyboard, and the page receives none.

### Mouse pointer

The content script hides the pointer with a style sheet and shows it again
only while a real mouse or trackpad moves, for two seconds.

## Setup details

- Both apps are installed per user (`flatpak install --user`) from Flathub.
  If one is already installed system-wide, setup uses that copy.
- The add-on is copied into Chromium's own data folder, because the Flatpak
  sandbox can't read arbitrary paths.
- Chromium keeps running a cached copy of an add-on's background script
  even after the files change. When the add-on changes, setup therefore
  copies the new version and deletes the profile's `Service Worker` folder
  (only while Twitch is closed). Twitch's own service worker is rebuilt on
  the next visit.
