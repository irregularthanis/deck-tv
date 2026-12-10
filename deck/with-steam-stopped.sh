#!/bin/bash
# Runs a command while Steam is closed, then makes sure Steam runs again.
# Steam rewrites shortcuts.vdf from memory, so library entries can only be
# changed while it is not running.
#
#   with-steam-stopped.sh COMMAND [ARGS...]
#
# In Game Mode the session starts a new Steam within seconds of the old one
# exiting, so this waits for the old Steam process itself (not for "no Steam
# at all") and runs the command at once. steam_shortcuts.py refuses to write
# if a Steam is already running again, so losing that race fails cleanly.
set -euo pipefail

old_pids=$(pgrep -x steam || true)
if [ -n "$old_pids" ]; then
    echo "Closing Steam for a moment..."
    steam -shutdown >/dev/null 2>&1 || true
    for _ in $(seq 120); do
        alive=0
        for pid in $old_pids; do kill -0 "$pid" 2>/dev/null && alive=1; done
        [ "$alive" = 0 ] && break
        sleep 0.5
    done
    if [ "$alive" = 1 ]; then
        echo "Steam did not close within 60 s; nothing changed." >&2
        exit 1
    fi
fi

status=0
"$@" || status=$?

if [ -n "$old_pids" ]; then
    # Game Mode's session starts Steam again by itself; in Desktop Mode do it here.
    for _ in $(seq 20); do pgrep -x steam >/dev/null && break; sleep 0.5; done
    if ! pgrep -x steam >/dev/null; then
        setsid steam >/dev/null 2>&1 < /dev/null &
    fi
    echo "Steam is starting again."
fi
exit "$status"
