// Ablauf des Anschreiben-Agenten mit nachgestellten Antworten von Gemini. Alle Namen sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEdits, cleanFacts, cleanPlan, cleanRead, compose, factKey, lengthPrompt, lint, offTarget, readPrompt, revisePrompt, sentences } from "../../web/js/features/letteragent.js";
import { buildEdits, copied, groupOf, letterPrompt, pickWeb, shared, structure, targets } from "../../web/js/features/letter.js";

const OLD = ["Ich bewerbe mich bei der Alpen AG ab März 2027 als Controller.", "Im Praktikum bei Nordlicht habe ich 12 Monatsberichte erstellt und einen Teil davon automatisiert, dadurch arbeite ich genau.", "Die Stelle passt, weil ich gern mit Daten arbeite und Ergebnisse erkläre.", "An Alpen gefällt mir die Lage und das Sortiment.", "Über ein Gespräch freue ich mich."];
const st = structure(["Max Muster", "Alpen AG", "Bewerbung als Controller", "Sehr geehrte Damen und Herren,", ...OLD, "Mit freundlichen Grüßen", "Max Muster"].map((text, n) => ({ n, text, plain: true })));
const O = { company: "Birkenhof", position: "Trainee Finance", location: "Bonn", posting: "Birkenhof sucht Trainees für Reporting und Planung.", profile: "", cv: "Nordlicht Handels GmbH\nPraktikant, 12 Monatsberichte in Excel", web: [{ url: "https://www.birkenhof.example/x", title: "Birkenhof", text: "Birkenhof baut ein Werk in Bonn." }], srcBody: OLD };
const GOOD = { 4: "ich bewerbe mich als Trainee Finance bei Birkenhof in Bonn, mit Einstieg ab März 2027.", 5: "Bei Nordlicht habe ich im Praktikum 12 Monatsberichte in Excel erstellt und dabei gelernt, genau zu arbeiten und früh nachzufragen.", 6: "Mich interessiert, wie aus einem Bericht eine Planung wird und wer danach anders entscheidet als vorher.", 7: "Dass Birkenhof gerade ein Werk in Bonn baut, macht Planung für mich zu etwas, das man später sehen kann.", 8: "Über ein persönliches Gespräch würde ich mich sehr freuen." };
const paras = (t) => ({ paragraphs: Object.entries(t).map(([n, text]) => ({ n: +n, text })), address: [1], role: "" });
const FACT = { where: "Nordlicht Handels GmbH", when: "2025", task: "Berichte schneller fertig haben", did: "12 Monatsberichte in Excel erstellt", result: "", quote: "12 Monatsberichte in Excel" };
const ROUTE = { focus: "Er macht aus Zahlen Entscheidungen", picks: ["12 Berichte bei Nordlicht"], pull: [{ task: "Planung", reason: "Folgen sehen" }], company: { fact: "Baut ein Werk", link: "Planung", src: 1 } };
const PLAN = { needs: [{ need: "Reporting", match: "belegt" }, { need: "SAP", match: "Lücke" }], routes: [ROUTE] }, TWO = { ...PLAN, routes: [ROUTE, { ...ROUTE, focus: "Er fragt früh nach", company: { fact: "Erfunden", src: 9 } }] };
/* Beantwortet jeden Aufruf nach seiner Art, a sind abweichende Antworten. Eine Liste wird der Reihe nach verbraucht. */
const KINDS = [["facts", /^Lies CV/], ["plan", /^Du planst/], ["write", /^Schreibe/], ["read", /^Du bist im Unternehmen/], ["revise", /^Überarbeite/], ["pick", /^Vergleiche je Absatz/], ["length", /^Bringe einzelne/]];
const run = async (a = {}, o = O, x = {}) => {
  const all = { facts: { facts: [] }, plan: PLAN, write: paras(GOOD), read: { best: 1, remember: "Zahlen", weak: [] }, revise: { absaetze: [] }, pick: { best: [0] }, length: { absaetze: [] }, ...a }, calls = [], steps = [];
  const r = await compose({ st, o, rand: () => 0.9, ...x, step: (t) => steps.push(t), sample: async (p, y) => { const k = KINDS.find((z) => z[1].test(p))[0]; calls.push({ k, p, tier: y.modelTier }); const v = Array.isArray(all[k]) ? all[k].shift() : all[k]; if (v instanceof Error) throw v; return { text: typeof v === "string" ? v : JSON.stringify(v), model: a.model || "gemini-helium" }; } });
  return { r, calls, steps, kinds: calls.map((c) => c.k), of: (k) => calls.filter((c) => c.k === k).map((c) => c.p) }; };
const texts = (r) => Object.fromEntries(r.ans.paragraphs.map((p) => [p.n, p.text])), edit = (n, ...l) => ({ absaetze: [{ absatz: n, saetze: l.map(([text, beleg = ""]) => ({ text, beleg })) }] });
const fail = (code) => Object.assign(new Error(code), { code });

test("Guter Entwurf: Plan und Belege stehen im Auftrag, der Text bleibt wörtlich", async () => {
  const { r, calls, kinds, of } = await run();
  assert.deepEqual(kinds, ["facts", "plan", "write", "read", "revise"]); assert.deepEqual(calls.map((c) => c.tier), ["review", "review", "text", "review", "text"]); assert.deepEqual(r.issues, []); assert.deepEqual(Object.values(texts(r)), Object.values(GOOD));
  assert.match(of("plan")[0], /Werk in Bonn/); assert.match(of("write")[0], /12 Berichte bei Nordlicht/); assert.match(of("write")[0], /Anforderungen ohne Beleg, nicht behaupten\n- SAP/); assert.match(of("write")[0], /CV des Bewerbers\nNordlicht/);
  assert.deepEqual(r.notes, ["Facts about the company come from birkenhof.example, check them"]);
  const e = buildEdits(st, r.ans, { ...O, contact: "", why: "", address: [], date: "2026-12-23" }); assert.equal(e.edits.find((x) => x.n === 6).text, GOOD[6]); assert.ok(!e.warn.some((w) => /Excel|numbers/.test(w)));
});
const CV = O.cv + "\n" + "Dort Zahlen geprüft und mit dem Lager abgestimmt. ".repeat(4), OC = { ...O, cv: CV };
test("Belege: einmal gesammelt, danach aus dem Speicher, bei neuem CV wieder neu, Erfundenes fällt weg", async () => {
  let kept = null; const cache = { get: async (k) => (kept && kept[0] === k ? kept[1] : null), set: async (k, v) => { kept = [k, v]; } };
  const facts = { facts: [FACT, { where: "Mondfabrik", did: "Raketen gebaut", quote: "Leiter der Raketenabteilung" }] }, plan = { ...PLAN, routes: [{ ...ROUTE, picks: [1, 7] }] };
  const a = await run({ facts, plan }, OC, { cache }); assert.deepEqual(a.kinds, ["facts", "plan", "write", "read", "revise"]); assert.equal(kept[1].length, 1);
  assert.match(a.of("write")[0], /Belege für p2, nur diese\n- Nordlicht Handels GmbH \| 2025/); assert.doesNotMatch(a.of("write")[0], /Mondfabrik|CV des Bewerbers\n/);
  assert.ok(!(await run({ plan }, OC, { cache })).kinds.includes("facts")); assert.ok((await run({ plan }, { ...OC, cv: CV + "Neu." }, { cache })).kinds.includes("facts"));
  assert.ok((await run({ plan }, OC, { cache: { get: async () => { throw new Error("offline"); }, set: async () => { throw new Error("offline"); } } })).r.ans); assert.notEqual(factKey(OC), factKey(O)); assert.deepEqual(cleanFacts(null, O), []);
});
test("Zwei Wege: der Leser entscheidet, der andere Entwurf hilft beim Überarbeiten. Fällt einer aus, bleibt der zweite", async () => {
  const B = { ...GOOD, 6: "Mich interessiert vor allem, was nach einem Bericht passiert und wer dann etwas anders macht." };
  const a = await run({ plan: TWO, write: [paras(GOOD), paras(B)], read: { best: 2, weak: [{ i: 2, why: "Zu allgemein" }] } });
  assert.equal(texts(a.r)[6], B[6]); assert.deepEqual(a.kinds, ["facts", "plan", "write", "write", "read", "revise"]); assert.match(a.of("read")[0], /Brief 2/); assert.match(a.of("revise")[0], /Anderer Entwurf[^]*wie aus einem Bericht/); assert.deepEqual(a.r.plan.company, []);
  assert.doesNotMatch(a.of("read")[0], /Monatsberichte in Excel\n|Alter Brief|Belege\n/); // der Leser kennt nur Anzeige und Briefe
  const flip = await run({ plan: TWO, write: [paras(GOOD), paras(B)], read: { best: 2, weak: [] } }, O, { rand: () => 0.1 }); assert.equal(texts(flip.r)[6], GOOD[6]);
  const one = await run({ plan: TWO, write: [fail("gemini_503"), paras(B)] }); assert.equal(texts(one.r)[6], B[6]); assert.doesNotMatch(one.of("read")[0], /Brief 2/);
  const none = await run({ plan: TWO, write: [paras({ ...GOOD, 5: "Hiermit habe ich maßgeblich 12 Berichte erstellt." }), paras(B)], read: "x" }); assert.equal(texts(none.r)[6], B[6]); // ohne Urteil zählt der Code
});
test("Urteil des Lesers: Nummern laufen über beide Briefe, falsche fallen weg", () => {
  const n = sentences(Object.values(GOOD).join(" ")).length, x = cleanRead(st, [GOOD, GOOD], { best: 2, weak: [{ i: n + 3, why: "Allgemein" }, { i: 1, why: "anderer Brief" }, { i: 99, why: "x" }, { i: n + 2 }] });
  assert.equal(x.best, 1); assert.deepEqual(x.weak, [{ n: 6, quote: GOOD[6], problem: "Allgemein" }]); assert.deepEqual(cleanRead(st, [GOOD], null), { best: 0, remember: "", weak: [] }); assert.match(readPrompt(st, [GOOD], O), /"remember"/);
});
const NEW = "Das Werk braucht jeden Monat Berichte wie die 12, die ich bei Nordlicht erstellt habe, und dort möchte ich mitplanen.";
test("Überarbeiten: schwache Sätze und Mängel aus dem Code gehen mit, Belegtes gilt, Erfundenes nicht", async () => {
  const bad = { ...GOOD, 8: "hiermit bitte ich um ein persönliches Gespräch in den nächsten Wochen." }, o = { write: paras(bad), read: { weak: [{ i: 4, why: "Passt zu jedem Werk" }] } };
  const a = await run({ ...o, revise: { absaetze: [...edit(4, [NEW, "12 Monatsberichte in Excel"]).absaetze, ...edit(5, ["Über ein persönliches Gespräch freue ich mich sehr."]).absaetze] } });
  assert.match(a.of("revise")[0], /Absatz 5, „hiermit“[^]*Absatz 4, „Dass Birkenhof[^]*Passt zu jedem Werk/); assert.equal(texts(a.r)[7], NEW); assert.equal(texts(a.r)[8], "Über ein persönliches Gespräch freue ich mich sehr.");
  const f = (...e) => applyEdits(st, GOOD, edit(...e), O).text;
  assert.equal(f(4, ["In SAP habe ich 40 solche Berichte gebaut, das möchte ich in Bonn wieder tun.", "12 Monatsberichte"])[7], GOOD[7]); assert.equal(f(4, [NEW, "Auszeichnung zum Gärtner"])[7], GOOD[7]); assert.deepEqual(applyEdits(st, GOOD, null, O).text, GOOD); assert.deepEqual(applyEdits(st, GOOD, { absaetze: [null, { absatz: 9, saetze: [1] }] }, O).text, GOOD);
});
test("Lange Absätze gelten nur, wenn der Vergleich sie besser findet", async () => {
  const L = [1, 2, 3].map((i) => "Mich beschäftigt an Bericht " + ["eins", "zwei", "drei"][i - 1] + ", was danach in der Planung passiert und wer dann etwas ändert.").join(" "), M = L.replace("was danach", "was später"), o = { ...O, srcBody: [OLD[0], OLD[1], L, OLD[3], OLD[4]] };
  const go = (best, rand = 0.9) => run({ write: paras({ ...GOOD, 6: L }), revise: edit(3, ...sentences(M).map((t) => [t])), pick: { best: [best] } }, o, { rand: () => rand });
  const a = await go(1); assert.deepEqual(a.kinds.slice(-1), ["pick"]); assert.equal(texts(a.r)[6], L); assert.equal(texts((await go(2)).r)[6], M); assert.equal(texts((await go(0)).r)[6], M); assert.equal(texts((await go(1, 0.1)).r)[6], M);
});
test("Sätze trennen: Abkürzungen, Daten und Namen mit Punkt bleiben ganz", () => {
  assert.deepEqual(sentences("Ich war bei E.ON Inhouse Consulting, z. B. in Essen. Am 3. März 2027 geht es los. Ende 2026. Neu!"), ["Ich war bei E.ON Inhouse Consulting, z. B. in Essen.", "Am 3. März 2027 geht es los.", "Ende 2026.", "Neu!"]);
  assert.deepEqual(sentences(""), []); assert.match(revisePrompt(st, GOOD, [], { ...O, cv: "", facts: [] }), /CV\n\(nicht verfügbar\)/);
});
test("Limit beim Planen oder Prüfen: der Brief entsteht trotzdem, mit Hinweis", async () => {
  const { r } = await run({ plan: fail("rate_limited"), read: fail("rate_limited"), revise: fail("gemini_503") }); assert.equal(r.plan, null); assert.match(r.notes.join(), /could not check/); assert.equal(r.ans.paragraphs.length, 5);
});
test("Ohne Schlüssel oder beim Schreiben bricht der Ablauf ab", async () => {
  await assert.rejects(run({ plan: fail("no_gemini_key") }), { code: "no_gemini_key" }); await assert.rejects(run({ write: fail("rate_limited") }), { code: "rate_limited" });
});
test("Ohne Anzeige kein Plan, unvollständige Antwort geht unverändert an buildEdits", async () => {
  const { r, calls } = await run({ write: { paragraphs: [{ n: 5, text: "x" }] } }, { ...O, posting: "" }); assert.equal(calls.length, 1); assert.equal(r.ans.paragraphs.length, 1);
  assert.throws(() => buildEdits(st, r.ans, O));
  const y = await run({ write: "kein JSON" }); assert.equal(y.r.ans, null);
});
test("Zählt Gemini die Absätze ab 1, gilt die Reihenfolge. Schwaches Modell wird gemeldet", async () => {
  const a = { write: { paragraphs: Object.values(GOOD).map((text, i) => ({ n: i + 1, text })) }, model: "gemini-3.5-flash-lite" };
  const { r } = await run(a); assert.deepEqual(r.ans.paragraphs.map((p) => p.n), [4, 5, 6, 7, 8]); assert.match(r.notes[0], /weaker Gemini model/);
});
test("Code findet Floskeln, Zeichen, Übertreibung, falschen Termin, Firmennamen und Wiederholung", () => {
  const p = (n, t, o = O) => lint(st, { ...GOOD, [n]: t }, o).filter((i) => i.n === n).map((i) => i.problem).join();
  assert.equal(lint(st, GOOD, O).length, 0);
  assert.match(p(4, "ich bewerbe mich bei Birkenhof ab sofort."), /März 2027/); assert.match(p(5, "Bei Nordlicht habe ich maßgeblich 12 Berichte erstellt."), /Übertrieben/); assert.match(p(5, "Bei Nordlicht habe ich 30 Berichte in SAP erstellt."), /30, SAP/);
  assert.match(p(7, "BirkenHof baut – und das ist gut."), /Gedankenstrich.*falsch geschrieben/s); assert.match(p(6, "Wie bei Nordlicht im Praktikum erstellt, reizen mich Berichte."), /Wiederholt/); assert.doesNotMatch(p(6, "Seit Nordlicht reizt mich die Planung."), /Wiederholt/); assert.equal(shared(GOOD[5], GOOD[6], O).length, 0);
});
test("Nach der Anrede mit Komma beginnt der Text klein", async () => { const { r } = await run({ write: paras({ ...GOOD, 4: "Ich" + GOOD[4].slice(3) }) }); assert.equal(r.ans.paragraphs[0].text, GOOD[4]); });
test("Kaputte Antworten für den Plan", () => {
  assert.deepEqual(cleanPlan(null, O), []); assert.deepEqual(cleanPlan({ needs: "x", routes: [{}, null] }, O), []); assert.deepEqual(cleanPlan({ routes: "x" }, O), []); const p = cleanPlan(PLAN, O); assert.equal(p[0].company.length, 1); assert.deepEqual(p[0].gaps, ["SAP"]); assert.equal(cleanPlan({ routes: [ROUTE, ROUTE, ROUTE] }, O).length, 2);
});
test("Ohne Plan und CV bleibt der Auftrag wie bisher aufgebaut", () => { const p = letterPrompt(st, { ...O, cv: "", plan: null }); assert.doesNotMatch(p, /Plan für den Brief|CV des Bewerbers\n/); assert.match(p, /"n":4,/); });
test("Ein erfundener Starttermin wird durch den aus dem alten Brief ersetzt, einer aus der Anzeige bleibt", async () => {
  const wrong = { ...GOOD, 4: "ich bewerbe mich als Trainee Finance bei Birkenhof in Bonn ab Mai 2026." };
  assert.match((await run({ write: paras(wrong) })).r.ans.paragraphs[0].text, /Bonn ab März 2027\./);
  assert.match((await run({ revise: edit(1, [wrong[4]]) })).r.ans.paragraphs[0].text, /März 2027/);
  assert.match((await run({ write: paras(wrong) }, { ...O, posting: O.posting + " Start ist im Mai 2026." })).r.ans.paragraphs[0].text, /Mai 2026/);
});
test("Absatz über das Unternehmen braucht einen Bezug zum Bewerber", async () => {
  const { r, of } = await run({ write: paras({ ...GOOD, 7: "Birkenhof baut gerade ein Werk in Bonn." }), revise: edit(4, ["Birkenhof baut gerade ein Werk in Bonn, dort möchte ich die Planung kennenlernen.", "Birkenhof baut ein Werk in Bonn"]) });
  assert.match(of("revise")[0], /Nennt nur Fakten/); assert.match(of("revise")[0], /Anlass bei der Firma, für p4\n- Baut ein Werk/); assert.match(r.ans.paragraphs[3].text, /möchte ich/);
});
/* Vorlage mit langen Absätzen: 6 und 7 sind im Entwurf zu kurz */
const BIG = [OLD[0], OLD[1], "Mich reizt die Planung, weil ich gern sehe, was aus Zahlen wird. ".repeat(6).trim(), "An Alpen gefällt mir das Sortiment, weil ich es seit Jahren kenne. ".repeat(6).trim(), OLD[4]];
const OL = { ...O, srcBody: BIG };
const line = "In der Planung bei Birkenhof möchte ich lernen, wie aus zwölf Monatsberichten ein Plan wird.", proof = "Trainees für Reporting und Planung";
const long = (n, b = proof, t = line) => ({ absatz: n, saetze: Array.from({ length: 4 }, (_, i) => ({ text: t.replace("zwölf", ["zwölf", "vielen", "einigen", "allen"][i]), beleg: b })) });
test("Zu kurze Absätze werden auf die Länge der Vorlage gebracht, der Rest bleibt", async () => {
  assert.deepEqual(offTarget(st, GOOD, OL).map((g) => g.n), [6, 7]); assert.deepEqual(offTarget(st, GOOD, O), []);
  const { r, of } = await run({ length: [{ absaetze: [long(3)] }, { absaetze: [long(4, "Birkenhof baut ein Werk in Bonn")] }] }, OL), len = of("length");
  assert.equal(len.length, 2); assert.match(of("write")[0], /\[6\] 3 bis 4 Sätze, 362 bis 408 Zeichen/); assert.match(len[0], /Absatz 3 hat \d+ Zeichen, soll 362 bis 408/); assert.doesNotMatch(len[1], /Absatz 3 hat/);
  const t = r.ans.paragraphs.map((p) => p.text.length); assert.ok(t[2] >= 362 && t[2] <= 408 && t[3] >= 362, t.join()); assert.equal(r.ans.paragraphs[1].text, GOOD[5]); assert.ok(!r.notes.some((x) => /shorter/.test(x)));
});
test("Längere Absätze ohne Beleg oder mit Erfundenem gelten nicht, der Hinweis sagt, welcher kurz blieb", async () => {
  const off = offTarget(st, GOOD, OL), f = (a) => applyEdits(st, GOOD, { absaetze: [a] }, OL);
  assert.equal(f(long(3, "Auszeichnung zum besten Gärtner Hamburgs")).text[6], GOOD[6]); assert.match(f(long(3, "Auszeichnung zum besten Gärtner Hamburgs")).why[6], /Beleg/);
  assert.match(f(long(3, proof, line.replace("lernen", "in SAP lernen"))).why[6], /SAP/); assert.equal(applyEdits(st, GOOD, null, OL).text[6], GOOD[6]);
  const { r, of } = await run({ length: "x" }, OL); assert.equal(of("length").length, 2); assert.match(r.notes.join(), /Paragraphs 3 and 4 are shorter/); assert.match(lengthPrompt(st, GOOD, off, { ...OL, facts: [] }, { 6: "SAP" }), /Das muss noch behoben werden: SAP/);
});
test("Maß für die Länge ist der hochgeladene Brief, nicht eine kürzer gewordene Kopie", () => {
  assert.equal(targets(st, { ...O, original: BIG.join("\n") })[2].goal, BIG[2].length); assert.equal(targets(st, { ...O, original: "nur ein Absatz" })[2].goal, OLD[2].length);
});
test("Erfundene Wirkung im Absatz über die Stärken fällt auf", () => {
  assert.match(lint(st, { ...GOOD, 5: "Bei Nordlicht entstand ein Bericht, der das Team um mehrere Stunden pro Woche entlastete." }, O).map((i) => i.problem).join(), /mehrere Stunden, entlastete/);
});
test("Bewerbungsdeutsch fällt auf, außer der Bewerber schreibt selbst so, und der Klang steht in jedem Schreibauftrag", () => {
  const t = { ...GOOD, 7: "Alpen bietet mir konkrete Einblicke. Das Sortiment reizt mich, und auch der Handel reizt mich." }, p = lint(st, t, O).filter((i) => i.n === 7).map((i) => i.problem).join();
  assert.match(p, /bietet mir, konkrete einblicke/); assert.match(p, /Wort reizt kommt/);
  assert.doesNotMatch(lint(st, t, { ...O, original: "Das bietet mir konkrete Einblicke." }).map((i) => i.problem).join(), /Bewerbungsdeutsch/);
  for (const x of [letterPrompt(st, O), revisePrompt(st, GOOD, [], { ...O, facts: [] }), lengthPrompt(st, GOOD, offTarget(st, GOOD, OL), { ...OL, facts: [] })]) assert.match(x, /am Tisch erzählen/);
});
test("Dieselbe Wendung zweimal im Absatz fällt auf", () => {
  const p = (t) => lint(st, { ...GOOD, 7: t }, O).map((i) => i.problem).join();
  assert.match(p("Mir gefällt der Handel, weil ich im Mittelstand arbeitete. Auch das Sortiment gefällt mir im Mittelstand."), /Wort gefällt kommt.*Wendung im Mittelstand steht zweimal/);
  assert.doesNotMatch(p("Mir gefällt der Handel im Mittelstand, und ich lernte ihn in der Planung kennen."), /zweimal|mehrmals/);
});
test("Stärken: Studium zuerst, langer Absatz auf zwei Drittel, Vergangenes im Perfekt", () => {
  const long = "x".repeat(1460); assert.equal(targets(st, { ...O, srcBody: [OLD[0], long, OLD[2], OLD[3], OLD[4]] })[1].goal, 964); assert.equal(targets(st, { ...O, srcBody: [OLD[0], "x".repeat(800), OLD[2], OLD[3], OLD[4]] })[1].goal, 800);
  const p = (t, o = O, s = st) => lint(s, { ...GOOD, 5: t }, o).filter((i) => i.n === 5).map((i) => i.problem).join(), cv = { ...O, cv: O.cv + "\nMaster an der Universität Bonn" };
  assert.match(p(GOOD[5], cv), /nicht mit dem Studium/); assert.doesNotMatch(p("Mein Studium in Bonn habe ich beendet. " + GOOD[5], cv), /Studium|Präteritum/); assert.doesNotMatch(p(GOOD[5]), /Studium/);
  assert.match(p("Bei Nordlicht entwickelte ich Berichte. Dort baute ich ein Modell, das der Leitung diente."), /Präteritum: entwickelte, baute, diente/);
  assert.doesNotMatch(p("Ich möchte lernen, was ich leite. Dort konnte ich entwickelte Modelle prüfen, und heute arbeite ich gern. In Bonn habe ich gute Noten und fundierte Kenntnisse erworben."), /Präteritum/);
  assert.doesNotMatch(p("Dort entwickelte ich Berichte.", O, { ...st, lang: "en" }), /Präteritum/);
  assert.match(letterPrompt(st, O), /Beginnt mit dem Studium/); assert.match(letterPrompt(st, O), /im Perfekt/); assert.doesNotMatch(letterPrompt({ ...st, lang: "en" }, O), /im Perfekt/);
});
test("Ein Firmenfakt darf nicht stärker sein als die Quelle", () => {
  const p = (t, web) => lint(st, { ...GOOD, 7: t }, { ...O, web: [{ url: "", title: "", text: web }] }).map((i) => i.problem).join(), t = "Mir fällt auf, dass die Töchter gar nicht unter dem Namen auftreten.";
  assert.match(p(t, "Die Töchter tragen nicht immer den Namen."), /Stärker als die Quelle: gar nicht/); assert.match(p("Mir fällt auf, dass die Töchter nie so heißen.", "Sie heißen nicht nie so."), /Stärker/);
  assert.doesNotMatch(p("Mir fällt auf, dass die Töchter nicht alle so heißen.", "Die Töchter tragen nicht immer den Namen."), /Stärker/);
});
test("Firmenregister und Branchenbücher sind keine Quelle für den Brief", () => {
  const text = "Birkenhof baut ein Werk in Bonn und verkauft dort Saatgut an Gärtnereien in der ganzen Region.";
  const r = ["https://handelsregister.ai/x", "https://firmeneintrag.creditreform.de/x", "https://www.birkenhof.example/x"].map((url) => ({ url, title: "Birkenhof", excerpts: [text] }));
  assert.deepEqual(pickWeb(r, "Birkenhof").map((x) => x.url), ["https://www.birkenhof.example/x"]);
});
test("Sprachkenntnisse fallen aus dem Absatz über die Stärken", async () => {
  const { r } = await run({ write: paras({ ...GOOD, 5: GOOD[5] + " Deutsch spreche ich als Muttersprache und Englisch auf C1-Niveau." }) });
  assert.equal(r.ans.paragraphs[1].text, GOOD[5]);
});
test("Warum diese Firma: Gründe für die Art der Stelle fallen auf, die Suche geht über den Konzern", () => {
  const o = { ...O, company: "Birkenhof Inhouse Consulting" }, p = (t, x = o) => lint(st, { ...GOOD, 7: t }, x).map((i) => i.problem).join();
  assert.match(p("Mir gefällt, dass Berater bei Birkenhof Inhouse Consulting von innen heraus arbeiten."), /Art der Stelle \(berater, von innen heraus\) und nicht, warum Birkenhof\./);
  assert.doesNotMatch(p("Mir gefällt, dass Birkenhof Inhouse Consulting das Werk in Bonn mitplant."), /Art der Stelle/); assert.doesNotMatch(p("Mich reizt die Rotation.", { ...o, why: "Rotation" }), /Art der Stelle/);
  assert.equal(groupOf("Birkenhof Inhouse Consulting GmbH"), "Birkenhof"); assert.equal(groupOf("DRIVE Consulting"), "DRIVE Consulting"); assert.equal(groupOf("Alpen SE & Co. KG"), "Alpen SE & Co. KG");
  const text = "Birkenhof baut ein Werk in Bonn und verkauft dort Saatgut an Gärtnereien in der ganzen Region.", r = ["https://birkenhof.example/inhouse-consulting", "https://birkenhof.example/werk"].map((url) => ({ url, title: "Birkenhof", excerpts: [text] }));
  assert.deepEqual(pickWeb(r, "Birkenhof Inhouse Consulting").map((x) => x.url), ["https://birkenhof.example/werk", "https://birkenhof.example/inhouse-consulting"]);
  assert.match(letterPrompt(st, o), /handelt von Birkenhof, nicht von der Einheit/);
});
test("Zahlen und Sätze von der Webseite fallen auf und werden in einer weiteren Runde ersetzt", async () => {
  const web = [{ url: "https://birkenhof.example", title: "Birkenhof", text: "Birkenhof baut ein Werk in Bonn und investiert dort 48 Millionen Euro in neue Gewächshäuser." }], o = { ...O, web };
  const p = (t) => lint(st, { ...GOOD, 7: t }, o).filter((i) => i.n === 7).map((i) => i.problem).join();
  assert.match(p("Mich freut, dass Birkenhof 48 Millionen Euro ausgibt."), /Zahl von der Webseite[^:]*: 48, Millionen/); assert.match(p("Mir fällt auf, dass man dort in neue Gewächshäuser und dass Birkenhof baut ein Werk in Bonn und wächst."), /Wörtlich aus Webseite/);
  assert.doesNotMatch(p("Mir gefällt, dass Birkenhof in Bonn wächst und dafür viel baut."), /Zahl von|Wörtlich/); assert.doesNotMatch(p("Meine 12 Berichte helfen dort."), /Zahl von/);
  assert.deepEqual(copied("Trainee Finance bei Birkenhof in Bonn", "Trainee Finance bei Birkenhof in Bonn", "Birkenhof Bonn Trainee Finance"), []);
  const bad = "Mir gefällt, dass Birkenhof 48 Millionen Euro ausgibt, denn so etwas möchte ich selbst einmal planen und bei der Umsetzung begleiten.", ok = "Mir gefällt, dass Birkenhof gerade so viel baut, denn so etwas möchte ich selbst einmal planen und bei der Umsetzung begleiten.";
  const O2 = { ...o, srcBody: [OLD[0], OLD[1], GOOD[6], ok, OLD[4]] };
  const { r, of } = await run({ write: paras({ ...GOOD, 7: bad }), length: edit(4, [ok, "Birkenhof baut ein Werk in Bonn"]) }, O2);
  assert.equal(of("length").length, 1); assert.match(of("length")[0], /Absatz 4 hat [^]*Die Länge passt[^]*Zahl von der Webseite/); assert.equal(r.ans.paragraphs[3].text, ok);
});
test("Höchstens zwei Belege, höchstens ein reiner Firmensatz, keine Muster aus Vorlagen", () => {
  const cv = { ...O, cv: "Nordlicht Handels GmbH\nSüdhang GmbH\nOstwind GmbH\n12 Berichte" }, p = (n, t, o = cv) => lint(st, { ...GOOD, [n]: t }, o).filter((i) => i.n === n).map((i) => i.problem).join();
  assert.match(p(5, "Bei Nordlicht habe ich gebaut, bei Südhang geprüft und bei Ostwind geplant."), /Mehr als zwei Belege/); assert.doesNotMatch(p(5, "Bei Nordlicht habe ich gebaut und bei Südhang geprüft."), /Mehr als/);
  assert.match(p(7, "Birkenhof baut ein Haus. Das Unternehmen wächst weiter. Dort möchte ich mitplanen."), /Nur über die Firma: 2/); assert.doesNotMatch(p(7, "Birkenhof baut ein Haus. Dort möchte ich mitplanen."), /Nur über/);
  assert.match(p(6, "Ich will nicht nur rechnen, sondern auch erklären."), /Muster nicht nur/); assert.match(p(6, "Zudem mag ich Zahlen. Außerdem erkläre ich gern."), /Mehrere Sätze fangen/);
});
test("Eigene Worte und eigene Briefe stehen im Auftrag, der Personaler sieht sie nicht", async () => {
  const o = { ...O, goal: "Ich will planen, weil ich im Lager gemerkt habe, dass mir das liegt.", samples: ["Mein eigener Ton."] }, { calls } = await run({}, o);
  for (const c of calls.filter((x) => x.k !== "facts")) assert.equal(c.p.includes("im Lager gemerkt"), c.k !== "read", c.k); assert.equal(calls.filter((c) => c.p.includes("Mein eigener Ton.")).length, 2); assert.deepEqual(lint(st, { ...GOOD, 6: "Im Lager habe ich gemerkt, dass mir das Planen liegt." }, o), []);
});
