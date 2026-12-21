#!/usr/bin/env bash
# Open Formula Pal in its own Chrome — the extension is loaded automatically and
# the OpenRouter key is already saved in that profile (fp-live-profile), so
# there is nothing to paste. Re-running just brings the same window back to the
# front (and opens the tab if it was closed).
#
#   scripts/open-formula-pal.sh [url]
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${FP_DEBUG_PORT:-9445}"
PROFILE="${FP_ISOLATED_PROFILE:-$HOME/AgentWorkspace/scratch/fp-live-profile}"
EXT_ID="chmafhljibdpipgmodnkcgneclkjbffc"
SETUP="chrome-extension://$EXT_ID/src/onboarding/onboarding.html"
GUIDE="https://sollama123.github.io/formula-pal/"
URL="${1:-$SETUP}"

has_tab() {
  curl -s --max-time 2 "http://127.0.0.1:$PORT/json/list" 2>/dev/null | grep -qF "\"url\": \"$1\""
}

open_tab() {
  curl -s --max-time 4 -X PUT \
    "http://127.0.0.1:$PORT/json/new?$(python3 -c 'import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=""))' "$1")" >/dev/null
}

raise() {
  local pid
  pid=$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -1 || true)
  [ -n "$pid" ] && swift scripts/raise-window.swift "$pid" >/dev/null 2>&1 || true
}

if curl -s --max-time 2 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  has_tab "$URL" || open_tab "$URL"
  raise
  echo "Formula Pal's browser was already open — raised its window."
else
  # Start on the guide (https). A chrome-extension:// start URL races the
  # extension registering and lands on ERR_BLOCKED_BY_CLIENT.
  FP_ISOLATED_PROFILE="$PROFILE" FP_DEBUG_PORT="$PORT" node scripts/run-isolated.mjs "$GUIDE"
  for _ in $(seq 1 25); do
    curl -s --max-time 2 "http://127.0.0.1:$PORT/json/list" 2>/dev/null | grep -q "$EXT_ID" && break
    sleep 0.4
  done
  has_tab "$URL" || open_tab "$URL"
  raise
fi
