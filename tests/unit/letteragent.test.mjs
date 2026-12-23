// Ablauf des Anschreiben-Agenten mit nachgestellten Antworten von Gemini. Alle Namen sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanIssues, cleanPlan, compose, lint, takeRevision } from "../../web/js/features/letteragent.js";
import { buildEdits, letterPrompt, shared, structure } from "../../web/js/features/letter.js";

const OLD = ["Ich bewerbe mich bei der Alpen AG ab März 2027 als Controller.", "Im Praktikum bei Nordlicht habe ich 12 Monatsberichte erstellt und einen Teil davon automatisiert, dadurch arbeite ich genau.", "Die Stelle passt, weil ich gern mit Daten arbeite und Ergebnisse erkläre.", "An Alpen gefällt mir die Lage und das Sortiment.", "Über ein Gespräch freue ich mich."];
const st = structure(["Max Muster", "Alpen AG", "Bewerbung als Controller", "Sehr geehrte Damen und Herren,", ...OLD, "Mit freundlichen Grüßen", "Max Muster"].map((text, n) => ({ n, text, plain: true })));
const O = { company: "Birkenhof", position: "Trainee Finance", location: "Bonn", posting: "Birkenhof sucht Trainees für Reporting und Planung.", profile: "", cv: "Nordlicht Handels GmbH\nPraktikant, 12 Monatsberichte in Excel", web: [{ url: "https://www.birkenhof.example/x", title: "Birkenhof", text: "Birkenhof baut ein Werk in Bonn." }], srcBody: OLD };
const GOOD = { 4: "ich bewerbe mich als Trainee Finance bei Birkenhof in Bonn, mit Einstieg ab März 2027.", 5: "Bei Nordlicht habe ich im Praktikum 12 Monatsberichte in Excel erstellt und dabei gelernt, genau zu arbeiten und früh nachzufragen.", 6: "Mich interessiert, wie aus einem Bericht eine Planung wird und wer danach anders entscheidet als vorher.", 7: "Dass Birkenhof gerade ein Werk in Bonn baut, macht Planung hier zu etwas, das man später sehen kann.", 8: "Über ein persönliches Gespräch würde ich mich sehr freuen." };
const paras = (t) => ({ paragraphs: Object.entries(t).map(([n, text]) => ({ n: +n, text })), address: [1], role: "" });
const PLAN = { needs: [{ need: "Reporting", proof: "12 Berichte" }, { proof: "x" }], pull: [{ task: "Planung", reason: "Folgen sehen" }], company: [{ fact: "Baut ein Werk", link: "", src: 1 }, { fact: "Erfunden", src: 9 }], drop: ["Lage"] };
const run = async (a, o = O) => { const calls = [], steps = []; const r = await compose({ st, o, step: (t) => steps.push(t), sample: async (p, x) => { calls.push([x.modelTier, p]); const v = a.shift(); if (v instanceof Error) throw v; return { text: typeof v === "string" ? v : JSON.stringify(v), model: a.model || "gemini-helium" }; } }); return { r, calls, steps }; };
const fail = (code) => Object.assign(new Error(code), { code });

test("Guter Entwurf: drei Aufrufe, keine Überarbeitung, Plan und CV stehen im Auftrag", async () => {
  const { r, calls, steps } = await run([PLAN, paras(GOOD), { issues: [] }]);
  assert.deepEqual(calls.map((c) => c[0]), ["review", "text", "review"]); assert.equal(steps.length, 3); assert.deepEqual(r.issues, []);
  assert.match(calls[0][1], /Werk in Bonn/); assert.match(calls[1][1], /Reporting → 12 Berichte/); assert.match(calls[1][1], /CV des Bewerbers\nNordlicht/); assert.doesNotMatch(calls[1][1], /Erfunden/);
  assert.deepEqual(r.notes, ["Facts about the company come from birkenhof.example, check them"]);
  const e = buildEdits(st, r.ans, { ...O, contact: "", why: "", address: [], date: "2026-12-23" }); assert.equal(e.edits.find((x) => x.n === 6).text, GOOD[6]); assert.ok(!e.warn.some((w) => /Excel|numbers/.test(w)));
});
test("Mängel aus Code und Prüfung gehen in einen Aufruf, nur bemängelte Absätze ändern sich", async () => {
  const bad = { ...GOOD, 7: "Birkenhof beeindruckt mich, weil es ein Unternehmen mit einer sehr langen und stolzen Geschichte ist." };
  const { r, calls } = await run([PLAN, paras(bad), { issues: [{ n: 6, quote: "eine Planung wird", problem: "Zu vage", fix: "Nenne die Aufgabe" }, { n: 5, quote: "steht dort gar nicht", problem: "x" }] }, { paragraphs: [{ n: 7, text: GOOD[7] }, { n: 6, text: "Mich interessiert die Planung, weil sich dort zeigt, ob ein Bericht wirklich etwas verändert hat." }, { n: 8, text: "Ungefragt geändert, das darf nicht übernommen werden, nein." }] }]);
  assert.equal(calls.length, 4); assert.equal(calls[3][0], "text"); assert.match(calls[3][1], /nur die Absätze 6, 7 zurück/i);
  const t = Object.fromEntries(r.ans.paragraphs.map((p) => [p.n, p.text])); assert.equal(t[7], GOOD[7]); assert.match(t[6], /wirklich etwas/); assert.equal(t[8], GOOD[8]); assert.equal(r.issues.length, 2);
});
test("Limit beim Planen oder Prüfen: der Brief entsteht trotzdem, mit Hinweis", async () => {
  const { r } = await run([fail("rate_limited"), paras(GOOD), fail("gemini_503")]); assert.equal(r.plan, null); assert.match(r.notes.join(), /could not check/); assert.equal(r.ans.paragraphs.length, 5);
  const x = await run([PLAN, paras({ ...GOOD, 4: "hiermit bewerbe ich mich als Trainee Finance bei Birkenhof ab März 2027." }), { issues: [] }, fail("rate_limited")]); assert.match(x.r.notes.join(), /could not improve/);
});
test("Ohne Schlüssel oder beim Schreiben bricht der Ablauf ab", async () => {
  await assert.rejects(run([fail("no_gemini_key")]), { code: "no_gemini_key" }); await assert.rejects(run([PLAN, fail("rate_limited")]), { code: "rate_limited" });
});
test("Ohne Anzeige kein Plan, unvollständige Antwort geht unverändert an buildEdits", async () => {
  const { r, calls } = await run([{ paragraphs: [{ n: 5, text: "x" }] }], { ...O, posting: "" }); assert.equal(calls.length, 1); assert.equal(r.ans.paragraphs.length, 1);
  assert.throws(() => buildEdits(st, r.ans, O));
  const y = await run([PLAN, "kein JSON"]); assert.equal(y.r.ans, null);
});
test("Zählt Gemini die Absätze ab 1, gilt die Reihenfolge. Schwaches Modell wird gemeldet", async () => {
  const a = [PLAN, { paragraphs: Object.values(GOOD).map((text, i) => ({ n: i + 1, text })) }, { issues: [] }]; a.model = "gemini-3.5-flash-lite";
  const { r } = await run(a); assert.deepEqual(r.ans.paragraphs.map((p) => p.n), [4, 5, 6, 7, 8]); assert.match(r.notes[0], /weaker Gemini model/);
});
test("Code findet Floskeln, Zeichen, Übertreibung, falschen Termin, Firmennamen und Wiederholung", () => {
  const p = (n, t, o = O) => lint(st, { ...GOOD, [n]: t }, o).filter((i) => i.n === n).map((i) => i.problem).join();
  assert.equal(lint(st, GOOD, O).length, 0);
  assert.match(p(4, "ich bewerbe mich bei Birkenhof ab sofort."), /März 2027/); assert.match(p(5, "Bei Nordlicht habe ich maßgeblich 12 Berichte erstellt."), /Übertrieben/); assert.match(p(5, "Bei Nordlicht habe ich 30 Berichte in SAP erstellt."), /30, SAP/);
  assert.match(p(7, "BirkenHof baut – und das ist gut."), /Gedankenstrich.*falsch geschrieben/s); assert.match(p(6, "Wie bei Nordlicht reizt mich die Planung."), /Wiederholt/); assert.equal(shared(GOOD[5], GOOD[6], O).length, 0);
});
test("Überarbeitung gilt nur, wenn sie nicht schlechter ist", () => {
  const is = [{ n: 6 }], t = (text) => takeRevision(st, GOOD, { paragraphs: [{ n: 6, text }] }, is, O)[6];
  assert.equal(t("Kurz."), GOOD[6]); assert.equal(t(GOOD[6] + " x".repeat(120)), GOOD[6]); assert.equal(t("Mich interessiert vor allem die Planung in SAP, weil dort aus Berichten Entscheidungen werden."), GOOD[6]);
  assert.equal(takeRevision(st, GOOD, null, is, O)[6], GOOD[6]);
});
test("Nach der Anrede mit Komma beginnt der Text klein", async () => { const { r } = await run([PLAN, paras({ ...GOOD, 4: "Ich" + GOOD[4].slice(3) }), { issues: [] }]); assert.equal(r.ans.paragraphs[0].text, GOOD[4]); });
test("Kaputte Antworten für Plan und Prüfung", () => {
  assert.equal(cleanPlan(null), null); assert.equal(cleanPlan({ needs: "x", pull: [{}] }), null); assert.deepEqual(cleanPlan(PLAN, O.web).company.length, 1);
  assert.deepEqual(cleanIssues({ issues: [null, { n: 99, problem: "x" }, { n: 6, problem: "" }] }, GOOD), []);
});
test("Ohne Plan und CV bleibt der Auftrag wie bisher aufgebaut", () => { const p = letterPrompt(st, { ...O, cv: "", plan: null }); assert.doesNotMatch(p, /Plan für den Brief|CV des Bewerbers\n/); assert.match(p, /"n":4,/); });
