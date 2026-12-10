#!/bin/bash
# Installs deck-tv on a Steam Deck from another computer over ssh: copies
# deck/ to ~/deck-tv on the Deck and runs its setup.sh there.
#
#   ./install.sh [user@host] [--restart-steam] [--youtube]
#
# The options are setup.sh's (see deck/setup.sh); default host: deck@steamdeck
#
# The Deck needs ssh turned on (see README). With a password instead of a
# key, install sshpass and run:  SSHPASS='your password' ./install.sh ...
set -euo pipefail

host="${1:-deck@steamdeck}"
shift || true
here="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"

ssh=(ssh)
[ -n "${SSHPASS:-}" ] && ssh=(sshpass -e ssh)

if "${ssh[@]}" "$host" 'test -e ~/deck-tv/.git'; then
    echo "~/deck-tv on the Deck is a git clone; run deck/setup.sh there instead." >&2
    exit 1
fi
rsync -a --delete -e "${ssh[*]}" "$here/deck/" "$host:deck-tv/"
"${ssh[@]}" "$host" "bash ~/deck-tv/setup.sh $*"
