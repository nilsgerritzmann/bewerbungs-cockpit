import test from "node:test";
import assert from "node:assert/strict";
import { cleanBody } from "../../supabase/functions/_shared/geminibody.ts";
import { okUrl, safeFetch } from "../../supabase/functions/_shared/safefetch.ts";
import { overDay } from "../../supabase/functions/_shared/dayrule.ts";
import { codes, invited, isLocked, matchCode, usedBy } from "../../supabase/functions/_shared/invite.ts";

const contents = [{ role: "user", parts: [{ text: "x" }] }];

test("Gemini-Anfrage: eingebaute Werkzeuge fallen weg, eigene Funktionen bleiben", () => {
  assert.deepEqual(cleanBody({ contents, tools: [{ google_search: {} }, { urlContext: {} }, { code_execution: {} }], cachedContent: "x", model: "y" }), { contents });
  assert.deepEqual(cleanBody({ contents, tools: [{ functionDeclarations: [{ name: "a" }], google_search: {} }], toolConfig: { m: 1 }, generationConfig: { candidateCount: 8, responseMimeType: "application/json" } }),
    { contents, tools: [{ functionDeclarations: [{ name: "a" }] }], toolConfig: { m: 1 }, generationConfig: { responseMimeType: "application/json" } });
  assert.equal(cleanBody({}), null);
  assert.equal(cleanBody("x"), null);
});

test("Adressen: nur öffentliche Namen", () => {
  assert.ok(okUrl("https://jobs.example.com/1"));
  for (const u of ["http://example.com", "https://localhost/", "https://localhost./", "https://127.0.0.1/", "https://2130706433/", "https://[::1]/", "https://db.internal/", "https://intranet/", "file:///etc/passwd"]) assert.equal(okUrl(u), false, u);
  assert.ok(okUrl("http://example.com", true));
});

test("Weiterleitung auf eine interne Adresse wird nicht gelesen", async (t) => {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (u) => { seen.push(u); return u.endsWith("/a") ? new Response(null, { status: 302, headers: { location: "/b" } }) : u.endsWith("/b") ? new Response("ok") : new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }); });
  const x = await safeFetch("https://example.com/a");
  assert.deepEqual([x.url, x.redirected, await x.r.text()], ["https://example.com/b", true, "ok"]);
  await assert.rejects(safeFetch("https://example.com/evil"), /not allowed/);
  assert.ok(!seen.some((u) => u.includes("169.254")));
});

test("Tagesgrenze: voller Zähler und verdrängter Zähler sperren, gestörter nicht", () => {
  assert.equal(overDay(1, 2), false);
  assert.equal(overDay(3, 2), true);
  assert.equal(overDay(0, 2), true);
  assert.equal(overDay(null, 2), false);
});

test("Einladungscode: nur neue Konten sind gesperrt, solange ein Code gesetzt ist", () => {
  const neu = { created_at: "2026-12-28T10:00:00Z" };
  assert.equal(isLocked("", neu), false);
  assert.equal(isLocked("abc", neu), true);
  assert.equal(isLocked("abc", null), true);
  assert.equal(invited({ app_metadata: { ai: true } }), true); assert.equal(invited(neu), false); assert.equal(invited(null), false);
  assert.equal(isLocked("abc", { created_at: "2026-12-20T10:00:00.5+00:00" }), false);
  assert.equal(isLocked("abc", { ...neu, app_metadata: { ai: true } }), false);
  assert.deepEqual(codes(" Anna-7, ben 8;\ncarl9,, "), ["anna-7", "ben8", "carl9"]);
  assert.equal(matchCode(" Ben 8 ", "anna-7,ben8"), "ben8");
  assert.equal(matchCode("ben", "anna-7,ben8"), "");
  assert.equal(matchCode("", ","), "");
  const users = [{ id: "u1", app_metadata: { invite: "ben8" } }];
  assert.ok(usedBy("ben8", "u2", users));
  assert.ok(!usedBy("ben8", "u1", users));
  assert.ok(!usedBy("anna-7", "u2", users));
});
