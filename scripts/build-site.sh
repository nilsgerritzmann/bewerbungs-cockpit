#!/usr/bin/env bash
# Usage: scripts/build-site.sh <live web folder> <test web folder> <target>
# Puts both versions into one site: the live app at the root, the test version under /test/.
set -euo pipefail
live="$1" test="$2" out="$3"
rm -rf "$out"; mkdir -p "$out"
cp -a "$live/." "$out/"
rm -rf "$out/test"
if [ -d "$test" ]; then
  cp -a "$test" "$out/test"
  # own name and id, so the phone installs it next to the real app
  sed -i -E 's|"name": "[^"]*"|"name": "Application Tracker Test"|; s|"short_name": "[^"]*"|"short_name": "Tracker Test"|; s|"id": "[^"]*"|"id": "application-tracker-test"|' "$out/test/manifest.webmanifest"
  sed -i -E 's|<title>[^<]*</title>|<title>Test version</title>\n<meta name="robots" content="noindex">|; s|(apple-mobile-web-app-title" content=")[^"]*|\1Tracker Test|' "$out/test/index.html"
fi
