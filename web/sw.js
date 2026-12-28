// Service Worker: macht die App installierbar und das zweite Öffnen schnell.
// Dateien mit fester Version (?v=… und vendor/) kommen sofort aus dem Speicher, alles andere zuerst aus dem Netz, der Speicher ist dort nur der Notnagel.
// Anfragen an Supabase und Google werden nie gespeichert.
const CACHE = "fjuture " + self.registration.scope; // Haupt-App und Test-App teilen sich eine Adresse, aber nicht den Speicher
const FRESH = 3600e3; // so alt darf eine feste Datei sein, bevor sie im Hintergrund neu geholt wird. Fängt eine zweimal vergebene Versionsnummer ab
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.delete("cockpit-v1").then(() => self.clients.claim())));

// Je Datei bleibt nur der neueste Stand. Bei der Seite selbst zählt die Adresse ohne Parameter, dort stehen manchmal Codes von Google.
const keyOf = (r) => (r.mode === "navigate" ? r.url.split(/[?#]/)[0] : r);
async function keep(r, res) {
  const c = await caches.open(CACHE);
  await c.delete(r, { ignoreSearch: true });
  await c.put(keyOf(r), res);
}
const kept = async (r) => (await caches.open(CACHE)).match(keyOf(r));

// Während eines Deploys antwortet GitHub Pages vereinzelt mit 503, dann fehlt ein Modul und die Seite bleibt leer.
// Deshalb einmal kurz warten und neu fragen, danach den zuletzt gespeicherten Stand nehmen.
async function load(e, r) {
  let res = await fetch(r);
  if (res.status >= 500) {
    await new Promise((ok) => setTimeout(ok, 800));
    res = await fetch(r);
  }
  if (res.ok) e.waitUntil(keep(r, res.clone()).catch(() => {}));
  else if (res.status >= 500) return (await kept(r)) || res;
  return res;
}
async function stored(e, r) {
  const res = await kept(r);
  if (!res) return load(e, r);
  if (!(Date.now() - Date.parse(res.headers.get("date")) < FRESH)) e.waitUntil(load(e, r).catch(() => {}));
  return res;
}
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const fixed = (u.searchParams.has("v") || u.pathname.includes("/vendor/")) && !["reload", "no-store"].includes(r.cache);
  e.respondWith((fixed ? stored(e, r) : load(e, r)).catch(async (x) => { const old = await kept(r); if (old) return old; throw x; }));
});
