#!/bin/bash
# Installs deck-tv on a Steam Deck: Chromium, the Twitch add-on, Chromium's
# access to the controller (/run/udev) and the Twitch entry in the Game Mode
# library. Safe to run again.
#
#   setup.sh [--restart-steam] [--youtube]
#
#   --restart-steam   close Steam for a few seconds to add the library
#                     entries, then start it again (needed while Steam runs)
#   --youtube         convenience: also install VacuumTube, a separate
#                     project, from Flathub and add a YouTube entry for it
set -euo pipefail

DECK_TV="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
CHROMIUM_DATA="$HOME/.var/app/org.chromium.Chromium/deck-tv"
restart_steam=0
entries=(twitch)
apps=(org.chromium.Chromium)
for arg in "$@"; do
    case "$arg" in
        --restart-steam) restart_steam=1 ;;
        --youtube) entries+=(youtube); apps+=(rocks.shy.VacuumTube) ;;
        *) sed -n '2,/^[^#]/s/^# \{0,1\}//p' "$0"; exit 2 ;;
    esac
done

echo "== Apps (Flathub)"
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
for app in "${apps[@]}"; do
    if flatpak info "$app" >/dev/null 2>&1; then
        echo "$app already installed"
    else
        flatpak install --user -y --noninteractive flathub "$app"
    fi
done
# Chromium finds gamepads through udev, which its sandbox hides; without
# this the add-on never sees the controller (the whole controller remote).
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
if [ "$restart_steam" = 0 ] && python3 "$DECK_TV/steam_shortcuts.py" check "${entries[@]}"; then
    echo "already in the library"
elif ! pgrep -x steam >/dev/null; then
    python3 "$DECK_TV/steam_shortcuts.py" add "${entries[@]}"
elif [ "$restart_steam" = 1 ]; then
    "$DECK_TV/with-steam-stopped.sh" python3 "$DECK_TV/steam_shortcuts.py" add "${entries[@]}"
else
    echo "Steam is running, so the entries were not added."
    echo "Run again with --restart-steam (Steam closes for a few seconds)."
    exit 2
fi
echo "Done."
