import test from "node:test";
import assert from "node:assert/strict";
import { fitRequests, pageCount, signatureRequests } from "../../supabase/functions/_shared/onepage.ts";

const para = (a, t, x = {}) => ({ startIndex: a, endIndex: a + t.length + 1, paragraph: { elements: [{ startIndex: a, endIndex: a + t.length + 1, textRun: { content: t + "\n", textStyle: x.size ? { fontSize: { magnitude: x.size } } : {} } }], paragraphStyle: { spaceAbove: { magnitude: 12 } }, ...x.p } });
// wie die Vorlage von Nils: Brief in einer Tabelle, dahinter eine leere Zeile
const doc = (extra = {}) => ({ documentStyle: { marginBottom: { magnitude: 36 } }, namedStyles: { styles: [{ namedStyleType: "NORMAL_TEXT", textStyle: { fontSize: { magnitude: 11 } }, paragraphStyle: { lineSpacing: 115 } }] },
  body: { content: [{ endIndex: 1, sectionBreak: {} }, { startIndex: 1, endIndex: 30, table: { tableRows: [{ tableCells: [{ content: [para(4, "Kopf")] }] }, { tableCells: [{ content: [para(12, "Text"), para(17, "", extra)] }] }] } }, para(30, "")] } });

test("Seiten zählen, der Seitenbaum zählt nicht mit", () => {
  const b = (s) => new TextEncoder().encode(s);
  assert.equal(pageCount(b("<</Type /Pages /Count 2>> <</Type /Page\n>> <</Type/Page>>")), 2);
  assert.equal(pageCount(b("<</Type /Pages /Count 1>>")), 1); assert.equal(pageCount(b("nichts")), null);
});
test("Stufe 1 fasst nur Leerraum am Ende und die Mindesthöhe der letzten Zeile an", () => {
  const r = fitRequests(doc(), 1);
  assert.deepEqual(r.filter((x) => x.updateTextStyle).map((x) => x.updateTextStyle.range.startIndex), [17, 30]);
  assert.deepEqual(r.at(-1).updateTableRowStyle.rowIndices, [1]); assert.equal(r.some((x) => x.updateDocumentStyle), false);
});
test("Eine Zeile mit Bild gilt nie als leer", () => {
  const r = fitRequests(doc({ p: { positionedObjectIds: ["bild"] } }), 1);
  assert.deepEqual(r.filter((x) => x.updateTextStyle).map((x) => x.updateTextStyle.range.startIndex), [30]);
});
test("Schrift schrumpft erst zuletzt und nie unter 9,5", () => {
  const size = (d, l) => fitRequests(d, l).filter((x) => x.updateTextStyle && x.updateTextStyle.range.startIndex < 17).map((x) => x.updateTextStyle.textStyle.fontSize.magnitude);
  assert.deepEqual(size(doc(), 3), []); assert.deepEqual(size(doc(), 4), [10.5, 10.5]); assert.deepEqual(size(doc(), 5), [10, 10]);
  const small = doc(); small.namedStyles.styles[0].textStyle.fontSize.magnitude = 9.5; assert.deepEqual(size(small, 5), []);
});

// Gruß mit schwebendem Bild, leere Zeile, Name in einer Tabelle, leere Zeile
const signed = (blank = "") => ({ ...doc(), positionedObjects: { sig: { positionedObjectProperties: { embeddedObject: { size: { height: { magnitude: 36 }, width: { magnitude: 66 } }, imageProperties: { contentUri: "https://x/sig" } } } } },
  body: { content: [para(1, "Text"), para(6, "Gruß", { p: { positionedObjectIds: ["sig"] } }), para(11, blank), para(40, "Name"), para(45, "")] } });
test("Schwebende Unterschrift kommt in die leere Zeile vor dem Namen", () => {
  const r = signatureRequests(signed());
  assert.equal(r[0].insertInlineImage.location.index, 11); assert.equal(r[0].insertInlineImage.objectSize.width.magnitude, 66); assert.equal(r[2].deletePositionedObject.objectId, "sig");
  assert.deepEqual(signatureRequests(signed("Text")), []); assert.deepEqual(signatureRequests(doc()), []);
});
test("Beim Verkleinern bleiben Gruß, Unterschrift und Name unberührt", () => {
  const at = fitRequests(signed(), 5).map((x) => (x.updateTextStyle || x.updateParagraphStyle)?.range.startIndex).filter((x) => x);
  assert.deepEqual([...new Set(at)].sort((a, b) => a - b), [1, 45]);
});
