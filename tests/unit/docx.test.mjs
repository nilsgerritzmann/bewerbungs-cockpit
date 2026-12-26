import test from "node:test";
import assert from "node:assert/strict";
import { accept, edit, fit, lines, moved, openDocx, pdfFonts, plainLines } from "../../web/js/features/docx.js";
import { fieldEdits, fields, structure } from "../../web/js/features/letter.js";
import { editDocx, makeDocx, readDocx } from "../e2e/word.js";
import { firstOnePage, isZip, cleanTries } from "../../supabase/functions/_shared/pdfrules.ts";
import fs from "node:fs";

const L = ["Max Muster", "Weg 1, 48143 Münster, 0251 1234567", "Siemens AG", "Werkstraße 5", "80333 München", "Münster, 3. November 2026", "Bewerbung als Trainee", "Sehr geehrte Frau Weber,", "Absatz eins & mehr.", "Absatz zwei.", "Absatz drei.", "Absatz vier.", "Absatz fünf.", "Mit freundlichen Grüßen", "Max Muster"];
test("Word: Text lesen, tauschen und wieder lesen", async () => {
  const b = makeDocx(L); assert.deepEqual(await readDocx(b), L);
  const edits = [{ n: 6, text: "Bewerbung <neu> & gut" }, { n: 9, text: "Zeile a\nZeile b" }], t = await readDocx(await editDocx(b, edits));
  assert.equal(t[6], "Bewerbung <neu> & gut"); assert.deepEqual(t.slice(9, 12), ["Zeile a", "Zeile b", "Absatz drei."]); assert.equal(moved(edits, 10), 11); assert.equal(moved(edits, 9), 9);
});
test("Word: gleiche Datei bleibt unverändert, wenn sich kein Text ändert", async () => { const d = await openDocx(new Uint8Array(makeDocx(L))); assert.equal(edit(d.doc, L.map((text, n) => ({ n, text }))), d.doc); });
test("Verfolgte Änderungen gelten als angenommen", () => { const x = accept('<w:p><w:r><w:t>Alt</w:t></w:r><w:del w:id="1"><w:r><w:delText>weg</w:delText></w:r></w:del><w:ins w:id="2"><w:r><w:t> neu</w:t></w:r></w:ins></w:p>'); assert.equal(lines(x)[0].text, "Alt neu"); });
test("Enger setzen ändert den Text nicht", async () => { const d = await openDocx(new Uint8Array(makeDocx(L))); for (let l = 1; l <= 5; l++) assert.deepEqual(plainLines(fit(d.doc, d.styles, l)[0]).map((x) => x.text), L); });
test("Schriften: bekannte bleiben, fremde werden für das PDF ersetzt und genannt", async () => {
  const f = async (n) => { const d = await openDocx(new Uint8Array(makeDocx(L, n))); return pdfFonts({ doc: d.doc, styles: d.styles, theme: d.theme }); };
  assert.deepEqual((await f("Calibri")).fonts, []); const a = await f("Aptos"); assert.deepEqual(a.fonts, ["Aptos"]); assert.match(a.parts.styles, /Liberation Sans/); assert.doesNotMatch(a.parts.styles, /Aptos/);
});
test("Blocksatz: unsere Vorlage hat ihn, bei eigener Vorlage bleibt er, auch in neuen Absätzen", async () => {
  const d = await openDocx(new Uint8Array(fs.readFileSync("web/files/letter.docx"))), t = plainLines(d.doc), both = (x) => (x.match(/<w:jc w:val="both"\/>/g) || []).length; assert.equal(both(d.doc), 5);
  const n = t.find((l) => l.text === "{{p2}}").n, x = edit(d.doc, [{ n, text: "Eins\nZwei" }]); assert.equal(both(x), 6); assert.equal(both(fit(x, d.styles, 5)[0]), 6);
});
test("Unsere Vorlage hat alle Platzhalter und den Aufbau eines Briefs", async () => {
  const t = await readDocx(fs.readFileSync("web/files/letter.docx")); for (const k of ["name", "contact", "address", "place_date", "subject", "greeting", "p1", "p2", "p3", "p4", "p5", "closing"]) assert.ok(t.join("\n").includes("{{" + k + "}}"), k);
});

const st = () => structure(L.map((text, n) => ({ n, text: n > 7 && n < 13 ? text + " Ich arbeite gern mit Zahlen und Berichten.".repeat(3) : text, plain: true })));
test("Felder: Anschrift, Betreff, Anrede, Absätze, Kontaktzeile nur bei der Vorlage", () => {
  assert.deepEqual(fields(st(), "Siemens AG").map((f) => f.label), ["Address", "Subject", "Greeting", "Which job", "Your strengths", "Why this job", "Why this company", "Closing"]);
  const c = fields(st(), "Siemens AG", true)[0]; assert.deepEqual([c.label, c.ns], ["Your contact details", [1]]);
});
test("Felder: Anschrift verteilt sich auf ihre Zeilen, Absätze werden zu Absätzen", () => {
  const a = { label: "Address", ns: [2, 3, 4] }; assert.deepEqual(fieldEdits(a, "A\nB\nC\nD"), [{ n: 2, text: "A" }, { n: 3, text: "B" }, { n: 4, text: "C\vD" }]); assert.deepEqual(fieldEdits(a, "A\nB\n").map((x) => x.text), ["A", "B", ""]);
  assert.deepEqual(fieldEdits({ label: "Which job", ns: [8] }, "Eins  \n\n\nZwei"), [{ n: 8, text: "Eins\nZwei" }]); assert.equal(fieldEdits({ label: "Which job", ns: [8] }, "Eins\nZwei", true)[0].text, "Eins\n\nZwei");
  assert.deepEqual(fieldEdits({ label: "Subject", ns: [6] }, "Neu\nhier"), [{ n: 6, text: "Neu hier" }]);
});
const pdf = (n) => new TextEncoder().encode("%PDF-1.7\n" + "<</Type /Page /Parent 1 0 R>>\n".repeat(n));
test("PDF-Server: nimmt die erste Fassung mit einer Seite, sonst die Urfassung", async () => {
  assert.equal(isZip(new Uint8Array(makeDocx(L))), true); assert.equal(isZip(new TextEncoder().encode("%PDF-1.7 aaaaaaaa")), false);
  const seen = [], run = (pages) => firstOnePage(new Uint8Array([0]), cleanTries([1, 2, 3].map((i) => ({ "word/document.xml": "<a" + i + "/>", "word/styles.xml": "<s/>" }))), (f, p) => new Uint8Array([+p["word/document.xml"][2]]), async (f) => { seen.push(f[0]); return pdf(pages[f[0]]); });
  const r = await run([2, 2, 1, 1]); assert.deepEqual([r.pages, r.level], [1, 2]); const n = await run([2, 2, 2, 2]); assert.ok(n.pages === 2);
});
