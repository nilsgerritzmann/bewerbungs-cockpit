import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// Lädt web/sw.js mit nachgebautem fetch und Cache und schickt eine Anfrage hindurch.
const old = (hours) => ({ name: "alt", headers: { get: () => new Date(Date.now() - hours * 3600e3).toUTCString() } });
async function ask(answers, cached, req = {}) {
  const on = {}, put = [], gone = [], wait = [];
  let calls = 0;
  const ctx = {
    URL, Date, setTimeout: (f) => f(), location: { origin: "https://x.test" },
    self: { addEventListener: (n, f) => (on[n] = f), registration: { scope: "https://x.test/" } },
    fetch: async () => { const a = answers[calls++]; if (a === "offline") throw new Error("offline"); return { status: a, ok: a < 300, clone: () => a }; },
    caches: { open: async () => ({ match: async () => cached, put: async (k, c) => { put.push(c); gone.push(k.url || k); }, delete: async () => true }) },
  };
  vm.runInNewContext(fs.readFileSync("web/sw.js", "utf8"), ctx);
  let out;
  on.fetch({ request: { method: "GET", url: "https://x.test/js/app.js", ...req }, respondWith: (p) => (out = p), waitUntil: (p) => wait.push(p) });
  const res = await out.catch((e) => e);
  for (let i = 0; i < wait.length; i++) await wait[i];
  await new Promise((ok) => setImmediate(ok));
  return { res, calls, put, keys: gone };
}
const FIXED = { url: "https://x.test/js/app.js?v=1" };

test("gute Antwort: ein Aufruf, wird gespeichert", async () => {
  const r = await ask([200]);
  assert.deepEqual([r.res.status, r.calls, r.put], [200, 1, [200]]);
});
test("503 und dann gut: einmal wiederholt", async () => {
  const r = await ask([503, 200]);
  assert.deepEqual([r.res.status, r.calls], [200, 2]);
});
test("zweimal 503: gespeicherter Stand, sonst die Fehlerantwort, nie gespeichert", async () => {
  assert.equal((await ask([503, 503], "alt")).res, "alt");
  const r = await ask([503, 503]);
  assert.deepEqual([r.res.status, r.put], [503, []]);
});
test("404 wird nicht wiederholt und nicht gespeichert", async () => {
  const r = await ask([404], "alt");
  assert.deepEqual([r.res.status, r.calls, r.put], [404, 1, []]);
});
test("ohne Netz: gespeicherter Stand", async () => {
  assert.equal((await ask(["offline"], "alt")).res, "alt");
});
test("ohne Netz und ohne gespeicherten Stand: der Fehler bleibt ein Fehler", async () => {
  assert.equal((await ask(["offline"])).res.message, "offline");
});
test("feste Version: sofort aus dem Speicher, ohne Netz", async () => {
  const r = await ask([200], old(0.5), FIXED);
  assert.deepEqual([r.res.name, r.calls], ["alt", 0]);
});
test("feste Version, älter als eine Stunde: sofort aus dem Speicher, danach im Hintergrund erneuert", async () => {
  const r = await ask([200], old(2), FIXED);
  assert.deepEqual([r.res.name, r.calls, r.put], ["alt", 1, [200]]);
  assert.equal((await ask(["offline"], old(2), FIXED)).res.name, "alt");
});
test("Reload app holt auch feste Versionen aus dem Netz", async () => {
  assert.equal((await ask([200], old(0.5), { ...FIXED, cache: "reload" })).res.status, 200);
});
test("die Seite selbst kommt aus dem Netz und wird ohne Codes aus der Adresse gespeichert", async () => {
  const r = await ask([200], old(0.5), { url: "https://x.test/?gcode=geheim", mode: "navigate" });
  assert.deepEqual([r.res.status, r.keys], [200, ["https://x.test/"]]);
});
