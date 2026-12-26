# Troubleshooting

Commands below run in Konsole in Desktop Mode, or over ssh while the Deck is
in Game Mode.

- [The entries don't show up in the library](#the-entries-dont-show-up-in-the-library)
- [Taps move the pointer but don't click](#taps-move-the-pointer-but-dont-click)
- [Dragging selects text instead of scrolling](#dragging-selects-text-instead-of-scrolling)
- [The keyboard doesn't open](#the-keyboard-doesnt-open)
- [L1 and R1 do nothing](#l1-and-r1-do-nothing)
- [Player buttons do nothing](#player-buttons-do-nothing)
- [Touch behaves oddly in other games after Twitch](#touch-behaves-oddly-in-other-games-after-twitch)
- [Twitch shows the desktop site](#twitch-shows-the-desktop-site)
- [After an update](#after-an-update)
- [Starting from scratch](#starting-from-scratch)

## The entries don't show up in the library

Setup only adds them while Steam is closed. Run it again with
`--restart-steam`:

```sh
~/deck-tv/deck/setup.sh --restart-steam      # or ~/deck-tv/setup.sh, if installed with install.sh
```

Look under **Non-Steam** in the library. If they're there but without
artwork, restart Steam once.

If Steam's own list was damaged, the list from before deck-tv's last change
is at `~/.local/share/Steam/userdata/<user>/config/shortcuts.vdf.before-deck-tv`.
Close Steam and copy it over `shortcuts.vdf` to go back.

## Taps move the pointer but don't click

The launcher switches the touchscreen to pass-through a few seconds after
Twitch opens. Wait for the page to load and tap again. To check the mode
while Twitch runs:

```sh
DISPLAY=:0 xprop -root STEAM_TOUCH_CLICK_MODE    # 4 while Twitch runs
```

If it stays at 1, set `TOUCH_MODE` in `~/.config/deck-tv/twitch.conf` to try
another value (Steam's modes: 1 click, 4 pass-through).

## Dragging selects text instead of scrolling

The add-on's touch emulation isn't active. Most often Chromium is still
running a cached old version of the add-on: close Twitch and run setup
again, which clears the cache when the add-on changed. If that doesn't help,
delete the cache by hand with Twitch closed:

```sh
rm -rf ~/.var/app/org.chromium.Chromium/deck-tv/profile/Default/"Service Worker"
```

## The keyboard doesn't open

Press **Steam + X** to open it by hand; that always works.

To check the pieces while Twitch runs:

```sh
pgrep -af osk-helper                                  # the helper should be running
curl -X POST http://127.0.0.1:47811/open              # should open the keyboard
grep -a 'open/keyboard' ~/.local/share/Steam/logs/console_log.txt | tail -3
```

If `curl` gets no answer and no helper is running, another program may be
using port 47811, which the helper needs (it is fixed: the add-on posts
there). Check with `ss -ltnp | grep 47811` while Twitch runs.

If `curl` opens the keyboard but tapping a field doesn't, the add-on isn't
loaded or is out of date: see
[Dragging selects text instead of scrolling](#dragging-selects-text-instead-of-scrolling).

## L1 and R1 do nothing

- Press once more: browsers only see a controller after its first button
  press.
- Check that Chromium may read udev (setup sets this):

  ```sh
  flatpak override --user --show org.chromium.Chromium    # should list /run/udev:ro
  ```

## Player buttons do nothing

- Check that L1 and R1 work first (see above): the same controller access
  is needed.
- The player buttons only act while a video fills most of the page, not on
  lists or channel pages without a stream playing. With the highlight up
  over a video, the D-pad and A work the highlight: press B to get back to
  the player.
- Twitch's **Share** button does nothing on the Deck: it needs a phone's
  share sheet, which Chromium on Linux doesn't have.
- **X** opens stream info only on a channel page, where Twitch has it.
- If the highlight skips something you want, or lands on chat, Twitch has
  changed its page: please open an issue, with the page's address.
- D-pad left and right only seek in past broadcasts and clips; live
  streams show a **Live** tag instead.
- If R3 stopped hiding chat after a Twitch update, Twitch has renamed its
  chat button: please open an issue.

## Touch behaves oddly in other games after Twitch

If Twitch was killed in an unusual way, the touchscreen can stay in
pass-through mode. Set it back to Steam's usual mode:

```sh
DISPLAY=:0 xprop -root -f STEAM_TOUCH_CLICK_MODE 32c -set STEAM_TOUCH_CLICK_MODE 1
```

## Twitch shows the desktop site

Twitch picks the site by the browser's identity. If it ever stops serving the
mobile site to the identity in `deck/bin/twitch`, set a current phone
browser's identity in `twitch.conf`:

```sh
USER_AGENT="Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
```

## After an update

deck-tv relies on a few things that an app or Steam update could change:

| If this changes | What stops working | What still works |
| --- | --- | --- |
| Chromium stops loading add-ons from the command line (Google Chrome already did; Chromium hasn't) | Automatic keyboard, phone-style touch, the controller remote (L1/R1, player buttons, highlight), hidden pointer | Twitch itself, taps, **Steam + X** for the keyboard |
| Steam changes how it sets the touch mode | Taps in Twitch may only move the pointer | The trackpad and buttons in Twitch |
| Twitch changes its mobile site | Layout, possibly the mobile site itself | The desktop site, with the same add-on |

Open an issue with what you see if one of these happens. Problems with the
optional YouTube entry are VacuumTube's: report them in
[its issue tracker](https://github.com/shy1132/VacuumTube/issues), unless
the entry itself doesn't start.

## Starting from scratch

```sh
~/deck-tv/deck/uninstall.sh --restart-steam      # or ~/deck-tv/uninstall.sh
~/deck-tv/deck/setup.sh --restart-steam          # add --youtube if you had the YouTube entry
```

This also signs you out of Twitch.
