import test from "node:test";
import assert from "node:assert/strict";
import { fixAnchors } from "../../supabase/functions/_shared/docxfix.ts";

const A = (cell = 1, from = "column") => `<wp:anchor locked="0" layoutInCell="${cell}" allowOverlap="1"><wp:positionH relativeFrom="${from}"><wp:posOffset>-81280</wp:posOffset></wp:positionH></wp:anchor>`;
const T = (...cells) => `<w:tbl><w:tblPr></w:tblPr><w:tr w:rsid="1">${cells.map((c) => `<w:tc>${c}</w:tc>`).join("")}</w:tr></w:tbl>`;

test("Unterschrift in der ersten Zelle zählt ab der Textspalte, der Abstand bleibt", () => {
  const r = fixAnchors(T(A())); assert.match(r, /layoutInCell="0"/); assert.match(r, />-81280</);
});
test("Außerhalb von Tabellen, in weiteren Zellen und bei anderen Bezügen bleibt alles gleich", () => {
  for (const x of [A(), T("", A()), T(T(A())), T(A(0)), T(A(1, "page")), T("") + A()]) assert.equal(fixAnchors(x), x);
});
