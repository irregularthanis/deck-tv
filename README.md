# deck-tv

YouTube and Twitch as two entries in the Steam Deck's Game Mode library,
built to be used with touch alone: start them like a game, tap and swipe like
on a phone, type with the Steam on-screen keyboard, and quit with
**Steam → Exit game**. Made for watching on a treadmill or exercise bike, but
it works anywhere the Deck is in your hands or on a stand.

![The two library entries](docs/images/library-art.png)

- [What you get](#what-you-get)
- [Requirements](#requirements)
- [Install](#install)
  - [On the Deck](#on-the-deck)
  - [From another computer](#from-another-computer)
- [Using it](#using-it)
- [Settings](#settings)
- [Updating](#updating)
- [Uninstall](#uninstall)
- [More documentation](#more-documentation)
- [Licence and credits](#licence-and-credits)

## What you get

| Library entry | What it runs | Highlights |
| --- | --- | --- |
| **YouTube** | [VacuumTube](https://github.com/shy1132/VacuumTube) from Flathub: YouTube's own TV interface in a desktop wrapper | Big touch targets, YouTube's on-screen keyboard for search, built-in ad blocking (on by default), optional SponsorBlock |
| **Twitch** | Chromium from Flathub, full screen on Twitch's mobile site | Phone-style scrolling, dark mode, the Steam keyboard opens when you tap a text field, **L1/R1** go back/forward, no mouse pointer, a browser profile of its own |

Both entries get their own artwork, so they look like any other game in the
library.

## Requirements

- A Steam Deck running SteamOS 3.x. deck-tv was built and tested on
  SteamOS 3.9.5; other SteamOS handhelds may work, but haven't been tried.
- An internet connection for the first setup: it installs VacuumTube and
  Chromium from Flathub (around 1 GB together, less if their runtimes are
  already installed).
- A few minutes in Desktop Mode, or ssh access from another computer.

Nothing is installed outside your home folder, and no root password is
needed.

## Install

The installer adds the two library entries to Steam's list of non-Steam
games. Steam keeps that list in memory and writes it back when it closes, so
the entries can only be added while Steam is closed: with
`--restart-steam` the installer closes Steam for a few seconds and starts it
again. **Don't run it in the middle of a game.** A backup of the previous
list is kept next to it as `shortcuts.vdf.before-deck-tv`.

### On the Deck

1. Switch to Desktop Mode (Steam button → Power → Switch to Desktop).
2. Open **Konsole** and run:

   ```sh
   git clone https://github.com/irregularthanis/deck-tv.git ~/deck-tv
   ~/deck-tv/deck/setup.sh --restart-steam
   ```

   Without git, download the ZIP from the green **Code** button on GitHub,
   extract it, and run `deck/setup.sh --restart-steam` from the extracted
   folder. Keep the folder: the library entries start the launchers in it.
3. Switch back to Game Mode (the **Return to Gaming Mode** icon on the
   desktop). YouTube and Twitch are in the library, under **Non-Steam**.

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

**YouTube**

- Sign in from VacuumTube's settings if you want your subscriptions; YouTube
  Premium works as usual.
- Search uses YouTube's own on-screen keyboard, so the Steam keyboard is
  rarely needed.
- VacuumTube's own settings (ad blocking, SponsorBlock and so on) are in
  YouTube's settings menu. For workouts, turn on **Block Continue Watching**:
  it stops YouTube pausing with "Video paused. Continue watching?" when you
  haven't touched the screen for a while.

**Twitch**

- Tap **Log in** to sign in once; the login stays in deck-tv's own Chromium
  profile.
- Tap any text field (search, chat, login) and the Steam on-screen keyboard
  opens. If it doesn't, press **Steam + X**.
- Swipe to scroll, as on a phone.
- **L1** goes back a page, **R1** forward. The first press after starting may
  only wake the controller up; press again.

**Both**: quit with **Steam button → Exit game**.

## Settings

Twitch reads `~/.config/deck-tv/twitch.conf` at every start, if it exists.
All lines are optional:

```sh
SCALE=1.75                                    # page zoom (default 1.5)
URL=https://m.twitch.tv/directory/following   # start page (default https://m.twitch.tv/)
EXTRA_FLAGS=(--mute-audio)                    # more Chromium switches
```

YouTube has no deck-tv settings; use VacuumTube's own.

## Updating

**deck-tv**: in the folder you installed from, `git pull`, then run setup
again (`deck/setup.sh` on the Deck, or `./install.sh deck@steamdeck` from
another computer). Close Twitch first. Setup leaves library entries that are
already there alone, so `--restart-steam` isn't needed.

**VacuumTube and Chromium** update through Discover in Desktop Mode, or with
`flatpak update --user`. deck-tv's options live in its launchers, not in the
apps, so they survive these updates.

**SteamOS updates** don't touch any of this: everything is in your home
folder.

What an update could break, and what still works then, is in
[Troubleshooting](docs/troubleshooting.md#after-an-update).

## Uninstall

With YouTube and Twitch closed, in Konsole on the Deck (or over ssh):

```sh
~/deck-tv/deck/uninstall.sh --restart-steam    # if you cloned the repo on the Deck
~/deck-tv/uninstall.sh --restart-steam         # if you installed with install.sh
```

This removes the two library entries and their artwork, deck-tv's Chromium
profile (including your Twitch login), the add-on and the settings file. Add
`--apps` to uninstall VacuumTube and Chromium too. Then delete the `deck-tv`
folder.

## More documentation

- [How it works](docs/how-it-works.md): what each part does, and why it's
  needed in Game Mode.
- [Troubleshooting](docs/troubleshooting.md): the keyboard doesn't open, taps
  don't register, scrolling selects text, and more.
- [Security and privacy](docs/security-and-privacy.md): what is installed,
  what permissions it has, and where your logins are kept.

## Licence and credits

MIT; see [LICENSE](LICENSE).

YouTube in Game Mode is [VacuumTube](https://github.com/shy1132/VacuumTube)
by shy1132 (MIT), installed unchanged from Flathub. deck-tv is not affiliated
with or endorsed by Valve, YouTube, Google or Twitch; the library artwork is
original and doesn't use their logos.
