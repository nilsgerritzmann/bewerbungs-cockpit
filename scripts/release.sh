#!/usr/bin/env bash
# Usage: scripts/release.sh 1.2.3   (macOS and Linux)
# Sets the app version, puts it behind every file address (?v=...), so browsers fetch fresh files after each release,
# and lists all modules in index.html, so browsers fetch them at once instead of one import level after the other.
set -euo pipefail
export V="${1:?version, e.g. 1.2.3}" DAY="$(date +%F)"
cd "$(dirname "$0")/../web"
perl -pi -e 's/VERSION = "[^"]*"/VERSION = "$ENV{V}"/; s/RELEASED = "[^"]*"/RELEASED = "$ENV{DAY}"/' js/version.js
# module imports: "./x.js" and "../config.js", with or without an old ?v=
perl -pi -e 's#(from ["\x27](?:\.\.?/[a-z/]+|\.\./config)\.js)(?:\?v=[^"\x27]*)?(["\x27])#$1?v=$ENV{V}$2#g' js/*.js js/core/*.js js/features/*.js
# page: script and stylesheets (settings.css and css/*.css)
perl -pi -e 's#(src="js/(?:boot|app|admin)\.js)(?:\?v=[^"]*)?"#$1?v=$ENV{V}"#; s#(href="(?:settings|css/[a-z]+)\.css)(?:\?v=[^"]*)?"#$1?v=$ENV{V}"#' index.html admin.html
# the admin page is not part of the app. crossorigin on the font is required, without it the browser loads it twice
export LINKS="$(
  echo '<link rel="preload" as="font" type="font/woff2" crossorigin href="vendor/fonts/manrope-latin.woff2">'
  ls vendor/supabase-js-*/supabase.js | sed 's#.*#<link rel="modulepreload" href="&">#'
  find config.js js -name '*.js' ! -path js/admin.js ! -path js/charts.js | LC_ALL=C sort | sed "s#.*#<link rel=\"modulepreload\" href=\"&?v=$V\">#"
)"
perl -0pi -e 's#(<!-- preload:[^\n]*\n).*?(<!-- /preload -->)#$1$ENV{LINKS}\n$2#s' index.html
echo "version $V, $(grep -c modulepreload index.html) modules"
