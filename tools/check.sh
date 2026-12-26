#!/bin/bash
# Runs every automated check: shell lint, add-on syntax, browser tests, Python tests.
# CI runs this; run it before sending a change. Needs python3 and shellcheck;
# node 22+ and Chrome or Chromium for the add-on's checks and browser tests
# (skipped when missing, unless DECK_TV_REQUIRE_BROWSER=1, as in CI).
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

step "browser tests"
chrome="${CHROME:-}"
for name in google-chrome google-chrome-stable chromium chromium-browser; do
    [ -n "$chrome" ] && break
    chrome="$(command -v "$name" || true)"
done
if command -v node >/dev/null && [ -n "$chrome" ]; then
    # One file at a time: each starts its own Chrome.
    CHROME="$chrome" node --test --test-concurrency=1 tests/browser/*.test.mjs || fail "browser tests"
elif [ "${DECK_TV_REQUIRE_BROWSER:-}" = 1 ]; then
    fail "browser tests need node and Chrome or Chromium"
else
    echo "node or Chrome not found: skipping the browser tests (CI runs them)"
fi

step "python"
python3 -m py_compile deck/steam_shortcuts.py deck/bin/osk-helper.py tools/make_art.py \
    || fail "python syntax"
python3 -W error::ResourceWarning -m unittest discover -s tests || fail "python tests"
find . -name __pycache__ -prune -exec rm -rf {} +

echo
[ "$status" = 0 ] && echo "All checks passed." || echo "Some checks failed."
exit "$status"
