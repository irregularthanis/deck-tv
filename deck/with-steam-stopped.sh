#!/bin/bash
# Runs a command while Steam is closed, then starts Steam again.
# Steam rewrites shortcuts.vdf from memory, so library entries can only be
# changed while it is not running.
#
#   with-steam-stopped.sh COMMAND [ARGS...]
set -euo pipefail

was_running=0
if pgrep -x steam >/dev/null; then
    was_running=1
    echo "Closing Steam for a moment..."
    steam -shutdown >/dev/null 2>&1 || true
    for _ in $(seq 60); do pgrep -x steam >/dev/null || break; sleep 1; done
    if pgrep -x steam >/dev/null; then
        echo "Steam did not close within 60 s; nothing changed." >&2
        exit 1
    fi
fi

status=0
"$@" || status=$?

if [ "$was_running" = 1 ]; then
    # Game Mode's session starts Steam again by itself; in Desktop Mode do it here.
    sleep 5
    if ! pgrep -x steam >/dev/null; then
        setsid steam >/dev/null 2>&1 < /dev/null &
    fi
    echo "Steam is starting again."
fi
exit "$status"
