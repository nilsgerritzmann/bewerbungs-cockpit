import test from "node:test";
import assert from "node:assert/strict";
import { granted, narrows, wanted } from "../../supabase/functions/_shared/scopes.ts";
const A = "https://www.googleapis.com/auth/", CAL = A + "calendar.events.owned", OLD = A + "calendar.events", GM = [A + "gmail.readonly", A + "gmail.compose"], DOC = A + "drive.file";

test("Status: altes Kalenderrecht zählt weiter und ist als weit markiert, Lesen und Entwürfe getrennt", () => {
  assert.deepEqual(granted([OLD, ...GM, DOC].join(" ")), { calendar: true, gmail: true, drafts: true, docs: true, wide: true });
  assert.deepEqual(granted(CAL), { calendar: true, gmail: false, drafts: false, docs: false, wide: false });
  assert.deepEqual(granted(GM[0]), { calendar: false, gmail: true, drafts: false, docs: false, wide: false });
  assert.deepEqual(granted(undefined), { calendar: false, gmail: false, drafts: false, docs: false, wide: false });
});
test("Anfrage: genau die gewählten Dienste, add behält die verbundenen", () => {
  assert.deepEqual(wanted(["docs", "calendar"], false, GM.join(" ")), [CAL, DOC]);
  assert.deepEqual(wanted(["docs"], true, [OLD, ...GM].join(" ")), [CAL, ...GM, DOC]);
  assert.deepEqual(wanted(["docs"], true, ""), [DOC]);
  assert.deepEqual(wanted(["drafts"], true, [CAL, GM[0]].join(" ")), [CAL, ...GM]);
  assert.deepEqual(wanted(["quatsch"], true, DOC), []);
  assert.deepEqual(wanted(null, false, ""), []);
});
test("Widerruf nur, wenn etwas wegfällt", () => {
  assert.equal(narrows([CAL, DOC].join(" "), [CAL, ...GM, DOC]), false);
  assert.equal(narrows(OLD, [CAL]), true);
  assert.equal(narrows([CAL, ...GM].join(" "), [CAL]), true);
  assert.equal(narrows("openid email " + CAL, [CAL]), false);
  assert.equal(narrows(undefined, [CAL]), false);
});
