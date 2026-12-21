#!/usr/bin/env bash
# Open Formula Pal in its own Chrome — the extension is loaded automatically and
# the OpenRouter key is already saved in that profile (fp-live-profile), so
# there is nothing to paste. Re-running just opens another tab in the same window.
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

open_tab() {
  curl -s --max-time 4 -X PUT \
    "http://127.0.0.1:$PORT/json/new?$(python3 -c 'import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=""))' "$1")" >/dev/null
}

if curl -s --max-time 2 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  open_tab "$URL"
  echo "Formula Pal's browser is already open — opened the tab there."
else
  # Start on the guide (https). A chrome-extension:// start URL races the
  # extension registering and lands on ERR_BLOCKED_BY_CLIENT.
  FP_ISOLATED_PROFILE="$PROFILE" FP_DEBUG_PORT="$PORT" node scripts/run-isolated.mjs "$GUIDE"
  for _ in $(seq 1 25); do
    curl -s --max-time 2 "http://127.0.0.1:$PORT/json/list" 2>/dev/null | grep -q "$EXT_ID" && break
    sleep 0.4
  done
  open_tab "$URL"
fi
