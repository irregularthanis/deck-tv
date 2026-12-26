# Security and privacy

What deck-tv installs, what it can access, and where your logins are kept.

- [What is installed](#what-is-installed)
- [Your logins](#your-logins)
- [The Twitch add-on](#the-twitch-add-on)
- [The keyboard helper](#the-keyboard-helper)
- [VacuumTube (optional)](#vacuumtube-optional)
- [Changes to Steam and Chromium](#changes-to-steam-and-chromium)

## What is installed

Everything goes into your home folder; nothing needs root.

- Chromium, from Flathub, as a user installation; with `--youtube`, also
  VacuumTube.
- The add-on and a separate Chromium profile in
  `~/.var/app/org.chromium.Chromium/deck-tv/`.
- A Twitch entry (and, with `--youtube`, a YouTube entry) and their artwork
  in Steam's non-Steam game list.
- The deck-tv folder itself, holding the launchers.
- While Twitch runs, a small watcher, as a unit of your user's systemd
  (`deck-tv-touch-mode-<number>`), that sets Steam's touch mode back when
  Twitch ends; the unit goes away by itself after that.

deck-tv doesn't collect, send or log anything. Apart from Flathub during
setup, the only servers involved are the ones the apps themselves contact
(Twitch, and the sign-in pages you use; with `--youtube`, whatever
VacuumTube contacts).

## Your logins

- **Twitch** logins live in deck-tv's own Chromium profile, separate from
  any other browser on the Deck. Game Mode has no system keyring, so
  Chromium runs with `--password-store=basic`: if you let Chromium save
  your password, it is stored obfuscated, not encrypted with a secret.
  Anyone who can read your home folder can recover it. The login session
  itself (cookies) works the same way in any browser. If that matters to
  you, don't let Chromium save the password; the login session is enough to
  stay signed in.
- **Signing in with Google** in Twitch's login window leaves a Google
  session in the same profile. `uninstall.sh` deletes the whole profile.
- **YouTube** logins, if you added VacuumTube, are kept by VacuumTube in its
  own Flatpak data (`~/.var/app/rocks.shy.VacuumTube/`); deck-tv doesn't
  touch them, and `uninstall.sh` leaves them.

## The Twitch add-on

`deck/osk-extension/` is loaded only into deck-tv's Chromium profile. Its
permissions:

| Permission | Used for |
| --- | --- |
| Content script on all pages | Noticing taps on text fields, reading the controller for the remote (L1/R1, the player buttons, the highlight, search and stream info), hiding the pointer. All pages, so that sign-in windows (Google, Apple) are covered too; the profile is only used for Twitch |
| `debugger` | Turning on Chromium's phone touch emulation in each tab. This permission could read and change any page in the profile; the add-on only sends the two emulation commands. Chromium would normally show a warning bar for it, which the launcher hides with `--silent-debugger-extension-api` |
| `http://127.0.0.1/*` | Posting to the keyboard helper |

The add-on is about 570 lines of plain JavaScript in three files
(`background.js`, `content.js`, `remote.js`); read them before installing if
you like. The remote reads the controller and works the page's own video
and buttons. Beyond the page, it only asks the keyboard helper to open the
Steam keyboard (A on a text field, and Y for search), the same way a tap on
a text field does, and keeps a short note in the page's session storage
while Y opens Browse. It sends nothing to any server.

## The keyboard helper

`osk-helper.py` runs only while Twitch runs. It listens on
`127.0.0.1:47811` (not reachable from the network), accepts only
`POST /open`, takes no input, and its only action is running
`steam -ifrunning steam://open/keyboard`, at most once per 0.8 seconds. The
worst another program on the Deck could do with it is open the keyboard.

## VacuumTube (optional)

[VacuumTube](https://github.com/shy1132/VacuumTube) is a separate project
by shy1132, not part of deck-tv. `--youtube` installs it unchanged from
Flathub, where it is updated through Flathub like any other app; deck-tv
doesn't add to it, configure it or vouch for it. For what it accesses and
how it handles your account, see its own repository and Flathub page.

## Changes to Steam and Chromium

- **Steam's non-Steam game list** (`shortcuts.vdf`) gets deck-tv's entries;
  everything else in it is kept as it was, and the previous file is saved as
  `shortcuts.vdf.before-deck-tv`.
- **Steam's touchscreen mode** is switched to pass-through while Twitch runs
  and set back to the usual mode when it ends.
- **Chromium's Flatpak permissions** get read access to `/run/udev`, so it
  can find the controller. `uninstall.sh` takes this back.
