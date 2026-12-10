# Security and privacy

What deck-tv installs, what it can access, and where your logins are kept.

- [What is installed](#what-is-installed)
- [Your logins](#your-logins)
- [The Twitch add-on](#the-twitch-add-on)
- [The keyboard helper](#the-keyboard-helper)
- [VacuumTube](#vacuumtube)
- [Changes to Steam and Chromium](#changes-to-steam-and-chromium)

## What is installed

Everything goes into your home folder; nothing needs root.

- VacuumTube and Chromium, from Flathub, as user installations.
- The add-on and a separate Chromium profile in
  `~/.var/app/org.chromium.Chromium/deck-tv/`.
- Two entries and their artwork in Steam's non-Steam game list.
- The deck-tv folder itself, holding the launchers.

deck-tv doesn't collect, send or log anything. Apart from Flathub during
setup, the only servers involved are the ones the apps themselves contact
(YouTube, Twitch, and, for features you turn on in VacuumTube, SponsorBlock,
DeArrow and Return YouTube Dislike).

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
- **YouTube** logins are kept by VacuumTube in its own Flatpak data
  (`~/.var/app/rocks.shy.VacuumTube/`).

## The Twitch add-on

`deck/osk-extension/` is loaded only into deck-tv's Chromium profile. Its
permissions:

| Permission | Used for |
| --- | --- |
| Content script on all pages | Noticing taps on text fields, reading the controller for L1/R1, hiding the pointer. All pages, so that sign-in windows (Google, Apple) are covered too; the profile is only used for Twitch |
| `debugger` | Turning on Chromium's phone touch emulation in each tab. This permission could read and change any page in the profile; the add-on only sends the two emulation commands. Chromium would normally show a warning bar for it, which the launcher hides with `--silent-debugger-extension-api` |
| `http://127.0.0.1/*` | Posting to the keyboard helper |

The add-on is about 110 lines of plain JavaScript in two files
(`background.js`, `content.js`); read them before installing if you like.

## The keyboard helper

`osk-helper.py` runs only while Twitch runs. It listens on
`127.0.0.1:47811` (not reachable from the network), accepts only
`POST /open`, takes no input, and its only action is running
`steam -ifrunning steam://open/keyboard`, at most once per 0.8 seconds. The
worst another program on the Deck could do with it is open the keyboard.

## VacuumTube

VacuumTube is a third-party app (MIT licence, about 1,300 stars on GitHub,
also on Flathub), maintained mostly by one developer. deck-tv installs it
unchanged. Things worth knowing, from a read of its source (v2.1.2):

- It loads YouTube's official TV interface; it doesn't use an unofficial
  YouTube API.
- Its network contacts besides YouTube are Google Fonts, SponsorBlock (off
  by default), DeArrow and Return YouTube Dislike (both off by default), and
  GitHub for its own update check. The Flathub build is updated through
  Flathub.
- In Game Mode it turns off Chromium's internal sandbox (`--no-sandbox`),
  and its page scripts share a JavaScript context with YouTube's page. A
  hostile script served from youtube.com would have more room than in a
  normal browser. The Flatpak sandbox still separates it from the rest of
  the system.

## Changes to Steam and Chromium

- **Steam's non-Steam game list** (`shortcuts.vdf`) gets two entries;
  everything else in it is kept as it was, and the previous file is saved as
  `shortcuts.vdf.before-deck-tv`.
- **Steam's touchscreen mode** is switched to pass-through while Twitch runs
  and set back to the usual mode when it ends.
- **Chromium's Flatpak permissions** get read access to `/run/udev`, so it
  can find the controller. `uninstall.sh` takes this back.
