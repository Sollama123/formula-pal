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
URL="${1:-chrome-extension://$EXT_ID/src/onboarding/onboarding.html}"

if curl -s --max-time 2 "http://127.0.0.1:$PORT/json/version" >/dev/null 2>&1; then
  curl -s --max-time 4 -X PUT \
    "http://127.0.0.1:$PORT/json/new?$(python3 -c 'import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=""))' "$URL")" >/dev/null
  echo "Formula Pal's browser is already open — opened the tab there."
else
  FP_ISOLATED_PROFILE="$PROFILE" FP_DEBUG_PORT="$PORT" node scripts/run-isolated.mjs "$URL"
fi
