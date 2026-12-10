#!/bin/bash
# Runs every automated check: shell lint, add-on syntax, Python tests.
# CI runs this; run it before sending a change. Needs python3, shellcheck
# and node (node only for the add-on's JavaScript syntax check).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."

status=0
step() { echo; echo "== $*"; }
fail() { echo "FAILED: $*" >&2; status=1; }

step "shellcheck"
shellcheck -S style deck/*.sh deck/bin/twitch deck/bin/youtube install.sh tools/*.sh \
    || fail shellcheck

step "add-on"
python3 -c 'import json, sys; json.load(open(sys.argv[1]))' deck/osk-extension/manifest.json \
    || fail "manifest.json is not valid JSON"
if command -v node >/dev/null; then
    for f in deck/osk-extension/*.js; do
        node --check "$f" || fail "$f"
    done
else
    echo "node not found: skipping the JavaScript syntax check (CI runs it)"
fi

step "python"
python3 -m py_compile deck/steam_shortcuts.py deck/bin/osk-helper.py tools/make_art.py \
    || fail "python syntax"
python3 -W error::ResourceWarning -m unittest discover -s tests || fail "python tests"
find . -name __pycache__ -prune -exec rm -rf {} +

echo
[ "$status" = 0 ] && echo "All checks passed." || echo "Some checks failed."
exit "$status"
