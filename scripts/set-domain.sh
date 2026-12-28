#!/usr/bin/env bash
# Usage: scripts/set-domain.sh <domain>     puts the app on its own domain, the old address keeps working
#        scripts/set-domain.sh --redirect   after checking the new one: the old address only forwards
# Changes files only. See README "Umzug auf die eigene Domain".
set -euo pipefail
cd "$(dirname "$0")/.."
D="${1:?domain, e.g. example.com, or --redirect}"
if [ "$D" = "--redirect" ]; then
  grep -q "github.io" scripts/site-url.txt && { echo "Set the domain first"; exit 1; }
  cp scripts/site-url.txt scripts/redirect-to.txt
  echo "The old address will forward to $(cat scripts/redirect-to.txt)"; exit 0
fi
[[ "$D" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || { echo "Not a plain domain: $D"; exit 1; }
grep -q "github.io" scripts/site-url.txt || { echo "Already set to $(cat scripts/site-url.txt)"; exit 1; }
D="$D" python3 - <<'PY'
import os
d = os.environ["D"]
def swap(path, old, new):
    s = open(path, encoding="utf-8").read()
    if s.count(old) != 1: raise SystemExit(f"{path}: expected text not found, nothing changed there")
    return path, s.replace(old, new)
old = '  "https://nilsgerritzmann.github.io/bewerbungs-cockpit/",\n'
edits = [
    swap("supabase/functions/_shared/google.ts", old, old + f'  "https://{d}/",\n'),
    swap("web/privacy.html", "<li>GitHub Pages liefert die Webseite aus und erhält", "<li>Cloudflare und GitHub Pages liefern die Webseite aus und erhalten"),
    swap("web/index.html", "https://nilsgerritzmann.github.io/bewerbungs-cockpit/icons/", f"https://{d}/icons/"),
    # workers_dev off: the app should have one address only
    swap("wrangler.jsonc", '"assets": {', f'"routes": [{{ "pattern": "{d}", "custom_domain": true }}],\n  "workers_dev": false,\n  "assets": {{'),
    ("scripts/site-url.txt", f"https://{d}/\n"),
]
for path, text in edits: open(path, "w", encoding="utf-8").write(text)  # only when every text was found
PY
git diff --stat
