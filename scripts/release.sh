#!/usr/bin/env bash
# Usage: scripts/release.sh 1.2.3
# Sets the app version and puts it behind every file address (?v=...), so browsers fetch fresh files after each release.
set -euo pipefail
V="${1:?version, e.g. 1.2.3}"
cd "$(dirname "$0")/../web"
sed -i '' -E "s|VERSION = \"[^\"]*\"|VERSION = \"$V\"|; s|RELEASED = \"[^\"]*\"|RELEASED = \"$(date +%F)\"|" js/version.js
# module imports: "./x.js" and "../config.js", with or without an old ?v=
sed -i '' -E "s#(from [\"'](\.\.?/[a-z/]+|\.\./config)\.js)(\?v=[^\"']*)?([\"'])#\1?v=$V\4#g" js/*.js js/core/*.js js/features/*.js
# page: script and stylesheets (settings.css and css/*.css)
sed -i '' -E "s#(src=\"js/(boot|app|admin)\.js)(\?v=[^\"]*)?\"#\1?v=$V\"#; s#(href=\"(settings|css/[a-z]+)\.css)(\?v=[^\"]*)?\"#\1?v=$V\"#" index.html admin.html
echo "version $V"; grep -n "?v=" index.html admin.html js/*.js | cut -c1-120
