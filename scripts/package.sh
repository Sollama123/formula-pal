#!/usr/bin/env bash
# Build a distributable zip of the extension for friends.
#   scripts/package.sh            -> dist/formula-pal-<version>.zip
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(python3 -c "import json;print(json.load(open('extension/manifest.json'))['version'])")
mkdir -p dist
OUT="dist/formula-pal-${VERSION}.zip"
rm -f "$OUT"

# Zip the CONTENTS of extension/ (manifest.json at the zip root), excluding cruft.
( cd extension && zip -r -q "../${OUT}" . -x '*.DS_Store' -x '__MACOSX/*' )

# The install guide offers a one-click download from GitHub Pages. Keep the
# committed copy in docs/ in sync with every release build.
cp "$OUT" docs/formula-pal.zip

echo "Built ${OUT}"
echo "Synced docs/formula-pal.zip"
unzip -l "$OUT" | tail -n +2 | head -40
echo "…"
echo "Total files: $(unzip -l "$OUT" | awk 'END{print $2}')"
