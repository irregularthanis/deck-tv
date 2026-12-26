# deck-tv

Twitch on the Steam Deck in Game Mode, behaving like the mobile app: it
starts from the library like a game, you tap and swipe as on a phone, text
fields open the Steam on-screen keyboard, and **Steam → Exit game** closes
it.

Optionally, setup can also add YouTube through
[VacuumTube](https://github.com/shy1132/VacuumTube), as a convenience. See
[YouTube (optional)](#youtube-optional).

![Library artwork: Twitch, and YouTube when added](docs/images/library-art.png)

- [What you get](#what-you-get)
- [Requirements](#requirements)
- [Install](#install)
  - [On the Deck](#on-the-deck)
  - [From another computer](#from-another-computer)
- [Using it](#using-it)
  - [Controller](#controller)
- [YouTube (optional)](#youtube-optional)
- [Settings](#settings)
  - [Your own artwork](#your-own-artwork)
- [Updating](#updating)
- [Uninstall](#uninstall)
- [More documentation](#more-documentation)
- [Contributing](#contributing)
- [Licence and credits](#licence-and-credits)

## What you get

A **Twitch** entry in the Game Mode library, with its own artwork. It opens
Chromium full screen on Twitch's mobile site, in a browser profile of its
own, with:

- phone-style touch: tap to click, swipe to scroll with momentum, no text
  selection when you drag;
- the Steam on-screen keyboard opening when you tap a text field (search,
  chat, login);
- a controller remote, like a TV app's: play, pause, volume and seeking
  on the buttons, the D-pad moving a highlight through pages, **Y** for
  search, **X** for stream info, and **L1/R1** for back and forward, since
  full-screen mode has no toolbar;
- dark mode, and no mouse pointer on screen.

## Requirements

- A Steam Deck running SteamOS 3.x. deck-tv was built and tested on
  SteamOS 3.9.5 to 3.9.10; other SteamOS handhelds may work, but haven't
  been tried.
- An internet connection for the first setup: it installs Chromium from
  Flathub (several hundred MB, less if its runtime is already installed).
- A few minutes in Desktop Mode, or ssh access from another computer.

Nothing is installed outside your home folder, and no root password is
needed.

## Install

The installer adds the library entry to Steam's list of non-Steam games.
Steam keeps that list in memory and writes it back when it closes, so
entries can only be added while Steam is closed: with `--restart-steam` the
installer closes Steam for a few seconds and starts it again. **Don't run it
in the middle of a game.** A backup of the previous list is kept next to it
as `shortcuts.vdf.before-deck-tv`.

Add `--youtube` to any setup or install command below to also get the
YouTube entry; see [YouTube (optional)](#youtube-optional).

### On the Deck

1. Switch to Desktop Mode (Steam button → Power → Switch to Desktop).
2. Open **Konsole** and run:

   ```sh
   git clone https://github.com/irregularthanis/deck-tv.git ~/deck-tv
   ~/deck-tv/deck/setup.sh --restart-steam
   ```

   Without git, download the ZIP from the green **Code** button on GitHub,
   extract it, and run `deck/setup.sh --restart-steam` from the extracted
   folder. Keep the folder: the library entry starts the launcher in it.
3. Switch back to Game Mode (the **Return to Gaming Mode** icon on the
   desktop). Twitch is in the library, under **Non-Steam**.

### From another computer

The Deck needs ssh turned on. Once, in Desktop Mode, in Konsole:

```sh
passwd                          # set a password for the deck user, if you have none
sudo systemctl enable --now sshd
```

Then, on the other computer:

```sh
git clone https://github.com/irregularthanis/deck-tv.git
cd deck-tv
./install.sh deck@steamdeck --restart-steam     # or deck@<the Deck's IP address>
```

This copies `deck/` to `~/deck-tv` on the Deck and runs the same setup there.
Game Mode can stay open while it runs.

## Using it

- Tap **Log in** to sign in once; the login stays in deck-tv's own Chromium
  profile.
- Tap any text field and the Steam on-screen keyboard opens. If it doesn't,
  press **Steam + X**.
- Swipe to scroll, as on a phone.
- **L1** goes back a page, **R1** forward. The first press after starting may
  only wake the controller up; press again.
- Quit with **Steam button → Exit game**.

### Controller

The controller works like a TV app's remote, in two modes.

**Browsing** (lists, menus, the search page): the D-pad moves a purple
highlight, as on a TV.

| Button | Does |
| --- | --- |
| **D-pad** | Move the highlight (hold to keep moving). A card counts as one item; chat is skipped |
| **A** | Press the highlighted item (on a text field: the Steam keyboard opens) |
| **B** | Back |
| **Y** | Search: opens Browse with the search box and the Steam keyboard |
| **X** | On a channel: stream info (viewers, time live), with the channel's home page highlighted: **A** opens the profile and its videos. **X** again or **B** closes it, and so do five seconds without a press while the video is on screen |
| **L1 / R1** | Back / forward |

A touch on the screen hides the highlight; the next D-pad press brings it
back.

**Watching** (a video plays and nothing is highlighted):

| Button | Does |
| --- | --- |
| **A** | Play / pause |
| **B** | Leave the video (back) |
| **D-pad left / right** | Past broadcasts and clips: seek 10 s back / forward. Hold to go faster (30 s, then 60 s steps). A bar shows where you'll land; the video jumps when you let go. Live streams can't be rewound, so these show a **Live** tag instead |
| **View / Menu** (⧉ / ☰) | Player volume down / up |
| **L3** (click the left stick) | Mute / unmute |
| **R3** (click the right stick) | Hide / show chat |
| **D-pad up / down** | Bring up Twitch's player controls (Settings for quality, pause, mute, chat, full screen) and highlight them and the buttons beside the player (Follow…). Then the D-pad moves, **A** presses, **B** puts it all away again; it also goes away after five seconds |
| **X** | Stream info, as above |
| **Y** | Search |
| **L1 / R1** | Back / forward (on every page) |

Touch, the trackpads and the Deck's own volume buttons work as before.

## YouTube (optional)

For YouTube, deck-tv has nothing of its own to add.
[VacuumTube](https://github.com/shy1132/VacuumTube) by shy1132 already does
the job: it wraps YouTube's own TV interface, starts full screen in Game
Mode, and has touch and controller support, an on-screen keyboard, ad
blocking and SponsorBlock. It is a separate project, with its own licence
and its own [issue tracker](https://github.com/shy1132/VacuumTube/issues);
please report YouTube problems there, not here.

`--youtube` is only a convenience. It installs VacuumTube unchanged from
Flathub and adds a **YouTube** library entry with artwork matching
deck-tv's. You get the same result without deck-tv by installing VacuumTube
from Discover in Desktop Mode, then right-clicking it in the application
menu and choosing **Add to Steam**.

A tip for long sessions: VacuumTube's **Block Continue Watching** setting
stops YouTube from pausing with "Video paused. Continue watching?" when you
haven't touched the screen for a while.

## Settings

Twitch reads `~/.config/deck-tv/twitch.conf` at every start, if it exists.
All lines are optional:

```sh
SCALE=1.75                                    # page zoom (default 1.5)
URL=https://m.twitch.tv/directory/following   # start page (default https://m.twitch.tv/)
EXTRA_FLAGS=(--mute-audio)                    # more Chromium switches
TOUCH_MODE=4                                  # touchscreen mode while Twitch runs (default 4, pass-through)
RESTORE_TOUCH_MODE=1                          # mode set again when Twitch ends (default 1, Steam's usual)
USER_AGENT="Mozilla/5.0 (Linux; Android …"    # identity Twitch sees (default: a phone's Chrome)
```

See [Troubleshooting](docs/troubleshooting.md) for when to change
`TOUCH_MODE` or `USER_AGENT`.

### Your own artwork

deck-tv's library artwork is deliberately plain. To use other images (for
example the services' official logos, which deck-tv can't ship), put them in
`~/.config/deck-tv/art/` on the Deck, named like the files in
[`deck/art/`](deck/art):

| File | Size | Shown as |
| --- | --- | --- |
| `twitchp.png` | 600×900 | portrait tile in the library grid |
| `twitch.png` | 920×430 | wide tile (recent games) |
| `twitch_hero.png` | 1920×620 | banner on the game's page |
| `twitch_logo.png` | transparent, about 800×300 | logo over the banner |
| `twitch_icon.png` | 256×256 | icon |

and the same with `youtube` for the YouTube entry. Any file you leave out
falls back to deck-tv's. Then run setup with `--restart-steam`: it copies
your images into Steam's artwork folder and restarts Steam, so the library
shows them. Setup uses your files every time it writes the entries, and
`uninstall.sh` leaves the folder alone.

## Updating

**deck-tv**: in the folder you installed from, `git pull`, then run setup
again (`deck/setup.sh` on the Deck, or `./install.sh deck@steamdeck` from
another computer). Close Twitch first. Setup leaves library entries that are
already there alone, so `--restart-steam` isn't needed.

**Chromium** (and VacuumTube, if you added it) updates through Discover in
Desktop Mode, or with `flatpak update --user`. deck-tv's options live in its
launcher, not in the app, so they survive these updates.

**SteamOS updates** don't touch any of this: everything is in your home
folder, which SteamOS updates leave alone.

What an app or Steam update could break, and what still works then, is in
[Troubleshooting](docs/troubleshooting.md#after-an-update).

## Uninstall

With Twitch (and YouTube) closed, in Konsole on the Deck or over ssh:

```sh
~/deck-tv/deck/uninstall.sh --restart-steam    # if you cloned the repo on the Deck
~/deck-tv/uninstall.sh --restart-steam         # if you installed with install.sh
```

This removes deck-tv's library entries and their artwork, its Chromium
profile (including your Twitch login), the add-on and the settings file;
your own artwork in `~/.config/deck-tv/art/` stays. Add
`--apps` to uninstall Chromium too. VacuumTube, if you added it, stays: it's
a separate app, which you can remove in Discover. Then delete the `deck-tv`
folder.

## More documentation

- [How it works](docs/how-it-works.md): what each part does, and why it's
  needed in Game Mode.
- [Troubleshooting](docs/troubleshooting.md): the keyboard doesn't open, taps
  don't register, scrolling selects text, and more.
- [Security and privacy](docs/security-and-privacy.md): what is installed,
  what permissions it has, and where your logins are kept.
- [Testing](docs/testing.md): the automated checks, and the checklist for
  trying a change on a Deck.

## Contributing

Issues and pull requests are welcome. Run `tools/check.sh` before sending a
change (CI runs it too), and for anything that touches how Twitch behaves
on the Deck, go through the [manual checklist](docs/testing.md#manual-checks-on-a-deck).

## Licence and credits

deck-tv is MIT-licensed; see [LICENSE](LICENSE).

[VacuumTube](https://github.com/shy1132/VacuumTube) is by shy1132 and
contributors, MIT-licensed, and isn't part of deck-tv; `--youtube` only
installs it from Flathub. deck-tv is not affiliated with or endorsed by
Valve, Twitch, YouTube or Google; the library artwork is original and
doesn't use their logos.
