import test from "node:test";
import assert from "node:assert/strict";
import { adapt, applyAdapt, canAdapt, oldTies, parts } from "../../web/js/features/letteradapt.js";
import { structure } from "../../web/js/features/letter.js";

const LINES = ["Max Muster", "Siemens AG", "Werkstraße 5", "80333 München", "Münster, 3. November 2026", "Bewerbung als Trainee", "Sehr geehrte Frau Weber,",
  "hiermit bewerbe ich mich als Trainee bei Siemens ab Februar 2027.",
  "Ich habe in Münster Betriebswirtschaft studiert. In einem Praktikum habe ich Berichte für das Controlling gebaut.",
  "Projektarbeit liegt mir besonders. Bei Siemens reizt mich die Arbeit an neuen Themen im Controlling.",
  "Siemens verbinde ich seit Jahren mit guter Technik. Zudem gefällt mir das internationale Umfeld der Gruppe. München ist meine Heimat.",
  "Über ein persönliches Gespräch würde ich mich sehr freuen.", "Mit freundlichen Grüßen", "Max Muster"];
const make = (lines) => structure(lines.map((text, n) => ({ n, text, plain: true })));
const st = make(LINES), texts = st.body.map((p) => p.text);
const o = { company: "Beta GmbH", position: "Controller", location: "Köln", posting: "Beta baut Maschinen für die Landwirtschaft und arbeitet international.", cv: "Praktikum Vertrieb bei Gamma, Monatsabschluss", web: [] };
const NEU = [[1, "hiermit bewerbe ich mich als Controller bei Beta ab Februar 2027."], [5, "Bei Beta reizt mich die Arbeit an neuen Themen im Controlling."], [6, "An Beta gefällt mir, dass Maschinen für Landwirte entstehen."], [7, "Zudem gefällt mir das internationale Umfeld der Gruppe."], [8, "Die Zusammenarbeit vor Ort ist mir wichtig."]].map(([nr, satz]) => ({ nr, satz }));
const say = (...a) => { const asked = []; return { asked, sample: async (p) => { asked.push(p); return { text: JSON.stringify(a[asked.length - 1]) }; } }; };

test("Frei sind nur Einstieg, Absatz über die alte Firma und Sätze mit ihrem Namen", () => {
  assert.deepEqual(oldTies(st), ["Siemens", "München"]);
  assert.deepEqual(parts(st, texts).filter((x) => x.frei).map((x) => x.i), [1, 5, 6, 7, 8]);
});
test("Der Absatz über die Firma wird auch in kürzeren Briefen gefunden, der Schluss bleibt", () => {
  const four = make([...LINES.slice(0, 9), ...LINES.slice(10)]);
  assert.deepEqual(parts(four, four.body.map((p) => p.text)).filter((x) => x.frei).map((x) => x.p), [0, 2, 2, 2]);
});
test("Ohne alte Firma im Text übernimmt der Agent", () => {
  assert.equal(canAdapt(st), true);
  assert.equal(canAdapt(make(LINES.map((t, i) => (i > 7 ? t.replace(/Siemens|München/g, "Ihr Haus") : t)))), false);
});
test("Ein Aufruf reicht, alle anderen Sätze bleiben Wort für Wort", async () => {
  const s = say({ neu: [...NEU, { nr: 2, satz: "Eingeschmuggelt." }], reste: [4], role: "Controller" }), r = await adapt({ sample: s.sample, st, o });
  assert.equal(s.asked.length, 1); assert.deepEqual(r.bad, []);
  const t = r.ans.paragraphs.map((p) => p.text);
  assert.equal(t[1], texts[1]); assert.equal(t[4], texts[4]); assert.equal(t[2], "Projektarbeit liegt mir besonders. " + NEU[1].satz);
  assert.doesNotMatch(t.join(" "), /Siemens|München/); assert.match(r.notes.join(), /old job here, "Projektarbeit/);
});
test("Ein Satz mit altem Namen oder fremder Zahl geht einmal zurück", async () => {
  const s = say({ neu: NEU.map((x) => (x.nr === 6 ? { nr: 6, satz: "Siemens und Beta gefallen mir mit 9000 Mitarbeitern gut." } : x)) }, { neu: [NEU[2], { nr: 2, satz: "Nein." }] }), r = await adapt({ sample: s.sample, st, o });
  assert.equal(s.asked.length, 2); assert.match(s.asked[1], /Nennt noch Siemens/); assert.match(s.asked[1], /9000/); assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []);
  assert.equal(r.ans.paragraphs[1].text, texts[1]);
});
test("Scheitert die Nachbesserung, bleibt der Brief und ein Hinweis nennt den Satz", async () => {
  let n = 0; const r = await adapt({ sample: async () => { if (n++) throw new Error("limit"); return { text: JSON.stringify({ neu: NEU.filter((x) => x.nr !== 8) }) }; }, st, o });
  assert.equal(r.bad.length, 1); assert.match(r.notes[0], /München ist meine Heimat/);
});
test("Im Werdegang wird höchstens ein Satz getauscht, nur mit Beleg", () => {
  const swap = (satz) => applyAdapt(st, texts, { neu: NEU, tausch: { nr: 3, satz } }, o).texts[1];
  assert.match(swap("In einem Praktikum im Vertrieb habe ich den Monatsabschluss bei Gamma begleitet."), /Gamma/);
  assert.equal(swap("In einem Praktikum bei Omicron habe ich 14 Berichte für das Controlling gebaut."), texts[1]);
});
test("Unbrauchbare Antwort: kein Ergebnis, dann schreibt der Agent", async () => { assert.equal((await adapt({ sample: say({}).sample, st, o })).ans, null); });

const JOBS = [{ nr: 3, satz: "x" }, { nr: 4, satz: "Mich reizt es, mehrere Bereiche kennenzulernen." }], WIDE = [...NEU.map((x) => (x.nr === 5 ? { nr: 5, satz: "Bei Beta kann ich im Einkauf und in der Logistik mitarbeiten." } : x)), JOBS[1]];
test("Andere Richtung: der Absatz zur Stelle wechselt ganz, im Werdegang bis zu drei Sätze", async () => {
  const s = say({ richtung: "anders", neu: WIDE, tausch: [{ nr: 2, satz: "Ich habe Betriebswirtschaft in Münster studiert, zuletzt mit Logistik." }, { nr: 3, satz: "In einem Praktikum im Vertrieb habe ich den Monatsabschluss bei Gamma begleitet." }] }), r = await adapt({ sample: s.sample, st, o });
  assert.equal(s.asked.length, 1); assert.equal(r.wide, true); assert.doesNotMatch(r.ans.paragraphs.map((p) => p.text).join(" "), /Projektarbeit/); assert.match(r.ans.paragraphs[1].text, /Gamma/); assert.match(r.ans.paragraphs[1].text, /zuletzt/); assert.equal(r.ans.paragraphs[4].text, texts[4]);
});
test("Gleiche Richtung: der Absatz zur Stelle bleibt, auch wenn Gemini ihn ändert", () => {
  const r = applyAdapt(st, texts, { richtung: "gleich", neu: WIDE }, o); assert.match(r.texts[2], /^Projektarbeit liegt mir besonders\./); assert.deepEqual(r.bad, []);
});
test("Der Code kennt die andere Stellenart sicher: fehlende Sätze zur Stelle gehen zurück", async () => {
  const s = say({ richtung: "gleich", neu: NEU }, { neu: [JOBS[1]] }), r = await adapt({ sample: s.sample, st, o: { ...o, clash: true } });
  assert.equal(s.asked.length, 2); assert.match(s.asked[1], /begründet noch die alte Art/); assert.deepEqual(r.bad, []); assert.match(r.ans.paragraphs[2].text, /mehrere Bereiche/);
});
