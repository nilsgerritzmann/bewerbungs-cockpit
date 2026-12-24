#!/usr/bin/env bash
# Usage: scripts/check-site.sh <address> <supabase url> <publishable key>
# Checks the page, its version file and the sign-in service. Three tries each, so a short hiccup is no alarm.
set -uo pipefail
site="${1%/}/" sb="$2" key="$3" pause="${PAUSE:-20}" bad=0
try() { # name, text the answer must contain, curl arguments
  local name="$1" want="$2" out; shift 2
  for i in 1 2 3; do
    out="$(curl -sfL -m 20 "$@")" && grep -q "$want" <<<"$out" && { echo "ok   $name"; return; }
    [ "$i" = 3 ] || sleep "$pause"
  done
  echo "FAIL $name"; bad=1
}
try "App page" 'js/app.js' "$site"
try "App files" 'VERSION = ' "${site}js/version.js"
try "Sign-in (Supabase)" '"version"' -H "apikey: $key" "$sb/auth/v1/health"
exit $bad
