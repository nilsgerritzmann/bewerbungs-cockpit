#!/usr/bin/env bash
# Usage: scripts/build-redirect.sh <new address> <target>
# Site for the old GitHub Pages address: every page forwards to the same page on the new address, with everything behind ? and #,
# so links in mails that were sent before the move still work.
set -euo pipefail
to="${1%/}/" out="$2"
rm -rf "$out"; mkdir -p "$out/test"
cat > "$out/index.html" <<HTML
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Application Tracker has moved</title><meta name="robots" content="noindex"><link rel="canonical" href="$to">
<script>
(async function(){
  var to="$to"+location.pathname.replace(/^\/bewerbungs-cockpit\/?/,"").replace(/^\/+/,"")+location.search+location.hash;
  // the old app must not come back from its offline cache
  var clean=(async function(){try{
    var r=await navigator.serviceWorker.getRegistrations();for(var i=0;i<r.length;i++)await r[i].unregister();
    var k=await caches.keys();for(var j=0;j<k.length;j++)await caches.delete(k[j]);
  }catch(e){}})();
  await Promise.race([clean,new Promise(function(f){setTimeout(f,1500)})]);
  location.replace(to);
})();
</script></head>
<body style="font:15px system-ui;padding:40px;text-align:center"><p>Application Tracker has moved. <a href="$to">Open the new address</a></p></body></html>
HTML
for f in 404.html privacy.html admin.html test/index.html; do cp "$out/index.html" "$out/$f"; done
