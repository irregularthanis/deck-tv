#!/bin/bash
# Removes deck-tv from a Steam Deck: its library entries (Twitch, and
# YouTube if added) and their artwork, the Twitch browser profile (logins
# included), the add-on, the settings file and Chromium's access to the
# controller (/run/udev).
#
#   uninstall.sh                   entries are removed only if Steam is closed
#   uninstall.sh --restart-steam   closes Steam for a few seconds to remove them
#   uninstall.sh ... --apps        also uninstalls Chromium
#
# VacuumTube is a separate app and stays; remove it in Discover if you like.
# This folder itself is left for you to delete.
set -euo pipefail

DECK_TV="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
CHROMIUM_DATA="$HOME/.var/app/org.chromium.Chromium/deck-tv"
restart_steam=0
apps=0
for arg in "$@"; do
    case "$arg" in
        --restart-steam) restart_steam=1 ;;
        --apps) apps=1 ;;
        *) sed -n '2,/^[^#]/s/^# \{0,1\}//p' "$0"; exit 2 ;;
    esac
done

if pgrep -f "^/app/chromium/chrome|rocks.shy.VacuumTube" >/dev/null; then
    echo "YouTube or Twitch is running: close it first." >&2
    exit 1
fi

echo "== Library entries"
if ! pgrep -x steam >/dev/null; then
    python3 "$DECK_TV/steam_shortcuts.py" remove
elif [ "$restart_steam" = 1 ]; then
    "$DECK_TV/with-steam-stopped.sh" python3 "$DECK_TV/steam_shortcuts.py" remove
else
    echo "Steam is running, so the entries were left. Run again with"
    echo "--restart-steam, or remove them in Steam (Manage > Remove non-Steam game)."
fi

echo "== Twitch profile and add-on"
rm -rf "$CHROMIUM_DATA"
rm -f "$HOME/.config/deck-tv/twitch.conf"
rmdir "$HOME/.config/deck-tv" 2>/dev/null || true
echo "removed $CHROMIUM_DATA"
if [ -d "$HOME/.config/deck-tv/art" ]; then
    echo "kept your own artwork in ~/.config/deck-tv/art"
fi

echo "== Chromium setting"
# Undo setup's /run/udev access; leave other overrides alone.
overrides="$HOME/.local/share/flatpak/overrides/org.chromium.Chromium"
if [ -f "$overrides" ] && [ "$(grep -vc -e '^\[Context\]$' -e '^filesystems=/run/udev:ro;$' -e '^$' "$overrides")" = 0 ]; then
    flatpak override --user --reset org.chromium.Chromium
    echo "reset"
elif [ -f "$overrides" ]; then
    echo "Chromium has other overrides of yours; remove /run/udev:ro from"
    echo "$overrides by hand if you like."
fi

if [ "$apps" = 1 ]; then
    echo "== Apps"
    flatpak uninstall --user -y org.chromium.Chromium || true
fi
if flatpak info rocks.shy.VacuumTube >/dev/null 2>&1; then
    echo "VacuumTube is still installed; it is a separate app (remove it in Discover if you like)."
fi
echo "Done."
