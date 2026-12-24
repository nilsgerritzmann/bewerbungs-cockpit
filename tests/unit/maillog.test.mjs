import test from "node:test";
import assert from "node:assert/strict";
import { logMerge } from "../../web/js/features/mailquery.js";

test("Liste geöffneter Mails: neueste zuerst, jede einmal, höchstens 90 Tage und 200 Einträge", () => {
  const now = 1e12, day = 864e5;
  const old = [{ tid: "a", at: now - day }, { tid: "b", at: now - 2 * day }, { tid: "alt", at: now - 91 * day }];
  assert.deepEqual(logMerge(old, [{ tid: "b", at: now - 5 }, { q: "a", at: now }], now).map((x) => x.q ? "q:" + x.q : x.tid), ["q:a", "b", "a"]);
  assert.equal(logMerge([], Array.from({ length: 300 }, (_, i) => ({ tid: "t" + i, at: now })), now).length, 200);
});
