#!/bin/bash
# Installs deck-tv on a Steam Deck: the two apps, the Twitch add-on and the
# YouTube and Twitch entries in the Game Mode library. Safe to run again.
#
#   setup.sh                   install; adds the library entries only if
#                              Steam is closed
#   setup.sh --restart-steam   also closes Steam for a few seconds to add
#                              the library entries, then starts it again
set -euo pipefail

DECK_TV="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
CHROMIUM_DATA="$HOME/.var/app/org.chromium.Chromium/deck-tv"
restart_steam=0
case "${1:-}" in
    --restart-steam) restart_steam=1 ;;
    "") ;;
    *) sed -n '2,8s/^# \{0,1\}//p' "$0"; exit 2 ;;
esac

echo "== Apps (Flathub)"
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
for app in rocks.shy.VacuumTube org.chromium.Chromium; do
    if flatpak info "$app" >/dev/null 2>&1; then
        echo "$app already installed"
    else
        flatpak install --user -y --noninteractive flathub "$app"
    fi
done
# Chromium finds gamepads through udev, which its sandbox hides; without
# this the add-on never sees the controller (L1/R1 navigation).
flatpak override --user --filesystem=/run/udev:ro org.chromium.Chromium

echo "== Twitch add-on"
chmod +x "$DECK_TV/bin/"* "$DECK_TV/"*.sh
mkdir -p "$CHROMIUM_DATA"
if diff -rq "$DECK_TV/osk-extension" "$CHROMIUM_DATA/osk-extension" >/dev/null 2>&1; then
    echo "up to date"
elif pgrep -f "^/app/chromium/chrome" >/dev/null; then
    echo "Twitch is running: close it and run setup again to update the add-on."
else
    rm -rf "$CHROMIUM_DATA/osk-extension"
    cp -r "$DECK_TV/osk-extension" "$CHROMIUM_DATA/osk-extension"
    # Chromium keeps running a cached copy of the add-on's background script;
    # drop that cache so the next start loads the new one. Sites' own service
    # workers in it are rebuilt as needed.
    rm -rf "$CHROMIUM_DATA/profile/Default/Service Worker"
    echo "installed"
fi

echo "== Library entries"
if [ "$restart_steam" = 0 ] && python3 "$DECK_TV/steam_shortcuts.py" check; then
    echo "already in the library"
elif ! pgrep -x steam >/dev/null; then
    python3 "$DECK_TV/steam_shortcuts.py" add
elif [ "$restart_steam" = 1 ]; then
    "$DECK_TV/with-steam-stopped.sh" python3 "$DECK_TV/steam_shortcuts.py" add
else
    echo "Steam is running, so the entries were not added."
    echo "Run again with --restart-steam (Steam closes for a few seconds)."
    exit 2
fi
echo "Done."
