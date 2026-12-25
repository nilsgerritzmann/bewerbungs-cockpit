import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// Lädt web/sw.js mit nachgebautem fetch und Cache und schickt eine Anfrage hindurch.
async function ask(answers, cached) {
  const on = {}, put = [];
  let calls = 0;
  const ctx = {
    URL, setTimeout: (f) => f(), location: { origin: "https://x.test" },
    self: { addEventListener: (n, f) => (on[n] = f) },
    fetch: async () => { const a = answers[calls++]; if (a === "offline") throw new Error("offline"); return { status: a, ok: a < 300, clone: () => a }; },
    caches: { match: async () => cached, open: async () => ({ put: (r, c) => put.push(c) }) },
  };
  vm.runInNewContext(fs.readFileSync("web/sw.js", "utf8"), ctx);
  let out;
  on.fetch({ request: { method: "GET", url: "https://x.test/js/app.js" }, respondWith: (p) => (out = p) });
  const res = await out;
  await new Promise((ok) => setImmediate(ok));
  return { res, calls, put };
}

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
