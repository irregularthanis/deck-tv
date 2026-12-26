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

# The host is optional: an argument starting with - is already an option.
host=deck@steamdeck
if [ $# -gt 0 ] && [ "${1#-}" = "$1" ]; then
    host=$1
    shift
fi
here="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"

for arg in "$@"; do
    case "$arg" in
        --restart-steam | --youtube) ;;
        *) sed -n '2,/^[^#]/s/^# \{0,1\}//p' "$0"; exit 2 ;;
    esac
done

ssh=(ssh)
[ -n "${SSHPASS:-}" ] && ssh=(sshpass -e ssh)

if "${ssh[@]}" "$host" 'test -e ~/deck-tv/.git'; then
    echo "The Deck's ~/deck-tv is a git clone; run deck/setup.sh there instead." >&2
    exit 1
fi
rsync -a --delete -e "${ssh[*]}" "$here/deck/" "$host:deck-tv/"
"${ssh[@]}" "$host" "bash ~/deck-tv/setup.sh $*"
