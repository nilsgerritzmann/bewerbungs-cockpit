import test from "node:test";
import assert from "node:assert/strict";
import { costUsd, overLimit, tokens } from "../../supabase/functions/_shared/usage.ts";

const U = { promptTokenCount: 1000, toolUsePromptTokenCount: 9000, candidatesTokenCount: 500, thoughtsTokenCount: 500 };

test("gelesene Seiten zählen als Eingabe, Denken als Ausgabe", () => {
  assert.deepEqual(tokens(U), { input: 10000, output: 1000 });
  assert.deepEqual(tokens(undefined), { input: 0, output: 0 });
});

test("Kosten je Modell, Flash ab 2027 doppelt, Unbekanntes eher teuer", () => {
  assert.equal(costUsd("gemini-3.5-flash-lite", U), 0.0055);
  assert.equal(costUsd("gemini-3.6-flash", U, Date.UTC(2026, 11, 31)), 0.01125);
  assert.equal(costUsd("gemini-3.6-flash", U, Date.UTC(2027, 0, 1)), 0.0225);
  assert.equal(costUsd("gemini-9-neu", U), 0.06);
});

test("Grenze je Nutzer und für alle zusammen", () => {
  const L = { user: 10, total: 50 };
  assert.equal(overLimit({ user: 9.99, total: 49 }, L), null);
  assert.equal(overLimit({ user: 10, total: 20 }, L), "user");
  assert.equal(overLimit({ user: 0, total: 50 }, L), "total");
});
