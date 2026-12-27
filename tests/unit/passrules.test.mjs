import test from "node:test";
import assert from "node:assert/strict";
import { CAP, refuse } from "../../supabase/functions/_shared/passrules.ts";
import { isTest, noteStage } from "../../supabase/functions/_shared/stage.ts";

const NONE = { until: null, total: 0, used: 0, real: false, ended: null, open: false, job_usd: 0, pass_usd: 0, free_usd: 0 };
const PASS = { ...NONE, until: "2027-03-27T00:00:00Z", total: 30, real: true };
const code = (k, s) => refuse(k, s)?.code ?? null;

test("ohne Pass sind nur die bezahlten Dinge zu", () => {
  for (const k of ["letter", "briefing", "training", "assistant", "mail"]) assert.equal(code(k, NONE), "no_pass", k);
  for (const k of ["job", "radar", "", undefined]) assert.equal(code(k, NONE), null, String(k));
});
test("eine erfundene Art kostet höchstens die freie Grenze", () => {
  assert.equal(code("job", { ...NONE, free_usd: CAP.free }), "ai_limit");
  assert.equal(code("irgendwas", { ...NONE, free_usd: 1 }), "ai_limit");
});
test("aufgebraucht sperrt nur neue Bewerbungen", () => {
  const all = { ...PASS, used: 30 };
  assert.equal(code("letter", { ...PASS, used: 29 }), null);
  assert.equal(code("letter", all), "no_pass"); assert.equal(code("briefing", all), "no_pass");
  assert.equal(code("letter", { ...all, open: true }), null); assert.equal(code("assistant", all), null);
});
test("Kostengrenzen je Bewerbung und je Pass", () => {
  assert.equal(code("letter", { ...PASS, open: true, job_usd: "1.000000" }), "ai_limit");
  assert.equal(code("assistant", { ...PASS, pass_usd: 15 }), "ai_limit");
  assert.equal(code("assistant", { ...PASS, pass_usd: 15, total: 60 }), null);
});
test("die Kopie der Testversion erkennt sich an der Adresse", () => {
  for (const [u, t] of [["https://x.supabase.co/functions/v1/gemini-test", true], ["http://localhost/gemini-test/", true], ["http://localhost/gemini", false], ["http://localhost/gemini?x=-test", false]]) { noteStage(u); assert.equal(isTest(), t, u); }
});
