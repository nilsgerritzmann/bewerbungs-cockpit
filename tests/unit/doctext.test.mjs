import test from "node:test";
import assert from "node:assert/strict";
import { editRequests, paragraphs } from "../../supabase/functions/_shared/doctext.ts";

const LINES = ["Max Muster", "", "Old GmbH", "😀 Liebe Leute,", "Text eins mit Inhalt.", "Ende"];
// kleines Google-Dokument, dritte Zeile steht in einer Tabelle
function doc() {
  let i = 1; const content = [{ endIndex: 1, sectionBreak: {} }];
  LINES.forEach((t, k) => {
    if (k === 2) i += 3; // Tabelle, Zeile und Zelle belegen je eine Stelle
    const s = i, e = s + t.length + 1; i = e;
    const p = { startIndex: s, endIndex: e, paragraph: { elements: [{ startIndex: s, endIndex: e, textRun: { content: t + "\n" } }] } };
    if (k === 2) { content.push({ startIndex: s - 3, endIndex: e + 1, table: { tableRows: [{ tableCells: [{ content: [p] }] }] } }); i += 1; } else content.push(p);
  });
  return content;
}
// führt die Anfragen auf einem Zeichenfeld aus, wie es Google Docs tut
function apply(content, req) {
  const ps = paragraphs(content), buf = Array(ps.at(-1).end + 1).fill("\0");
  for (const p of ps) { [...Array(p.text.length).keys()].forEach((k) => (buf[p.start + k] = p.text[k])); buf[p.end] = "\n"; }
  for (const r of req) {
    if (r.insertText) buf.splice(r.insertText.location.index, 0, ...r.insertText.text.split(""));
    else { const { startIndex: a, endIndex: b } = r.deleteContentRange.range; assert.ok(b > a); assert.ok(!buf.slice(a, b).includes("\n"), "löscht kein Absatzende"); buf.splice(a, b - a); }
  }
  return buf.join("").replace(/\0/g, "").split("\n").slice(0, -1);
}
test("Absätze kommen in Reihenfolge, auch aus Tabellen", () => assert.deepEqual(paragraphs(doc()).map((p) => p.text), LINES));
test("Mehrere Absätze werden richtig ersetzt, geleert und gefüllt", () => {
  const c = doc(), ps = paragraphs(c);
  const out = apply(c, editRequests(ps, [{ n: 1, text: "Neu" }, { n: 2, text: "New AG\vStraße 1" }, { n: 3, text: "Guten Tag," }, { n: 4, text: "" }, { n: 5, text: "E" }, { n: 99, text: "x" }]));
  assert.deepEqual(out, ["Max Muster", "Neu", "New AG\vStraße 1", "Guten Tag,", "", "E"]);
});
test("Unveränderte Zeilen und Zeilen mit Bildern bleiben unberührt", () => {
  const ps = paragraphs(doc()); ps[2].plain = false;
  assert.deepEqual(editRequests(ps, [{ n: 0, text: "Max Muster" }, { n: 2, text: "x" }]), []);
});
test("Zeilenumbrüche im Absatz sind eigene Zeilen und bleiben beim Ersetzen erhalten", () => {
  const t = "Liebe Leute,\vText alt\v\vViele Grüße", c = [{ startIndex: 1, endIndex: t.length + 2, paragraph: { elements: [{ startIndex: 1, endIndex: t.length + 2, textRun: { content: t + "\n" } }] } }];
  const ps = paragraphs(c); assert.deepEqual(ps.map((p) => p.text), ["Liebe Leute,", "Text alt", "", "Viele Grüße"]);
  assert.deepEqual(applyLines(t, editRequests(ps, [{ n: 1, text: "Neuer Text" }, { n: 0, text: "Hallo," }])), "Hallo,\vNeuer Text\v\vViele Grüße");
});
function applyLines(t, req) {
  const b = ["", ...t.split(""), "\n"];
  for (const r of req) { if (r.insertText) b.splice(r.insertText.location.index, 0, ...r.insertText.text.split("")); else { const { startIndex: s, endIndex: e } = r.deleteContentRange.range; b.splice(s, e - s); } }
  return b.join("").replace(/\n$/, "");
}
