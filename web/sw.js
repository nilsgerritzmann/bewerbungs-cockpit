// Minimaler Service Worker: macht die App installierbar. Netzwerk zuerst, Cache nur als Notnagel für die App-Dateien.
// Anfragen an Supabase und Google werden nie gecacht.
const CACHE = "cockpit-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
// Während eines Deploys antwortet GitHub Pages vereinzelt mit 503, dann fehlt ein Modul und die Seite bleibt leer.
// Deshalb einmal kurz warten und neu fragen, danach den zuletzt gespeicherten Stand nehmen.
async function load(r) {
  let res = await fetch(r);
  if (res.status >= 500) {
    await new Promise((ok) => setTimeout(ok, 800));
    res = await fetch(r);
  }
  if (res.ok) { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); }
  else if (res.status >= 500) return (await caches.match(r)) || res;
  return res;
}
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(load(r).catch(() => caches.match(r)));
});
