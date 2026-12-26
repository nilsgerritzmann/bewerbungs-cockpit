// Ablauf des Anschreiben-Agenten mit nachgestellten Antworten von Gemini. Alle Namen sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILD, check, cleanPlan, compose, editPrompt, lint, merge, MODEL, readParts, sentences, shorten, textOf, toSlots, writePrompt } from "../../web/js/features/letteragent.js";
import { buildEdits, copied, groupOf, letterPrompt, pickWeb, shared, sizes, structure, targets } from "../../web/js/features/letter.js";

const OLD = ["Ich bewerbe mich bei der Alpen AG ab März 2027 als Controller.", "Im Praktikum bei Nordlicht habe ich 12 Monatsberichte erstellt und einen Teil davon automatisiert, dadurch arbeite ich genau.", "Die Stelle passt, weil ich gern mit Daten arbeite und Ergebnisse erkläre.", "An Alpen gefällt mir die Lage und das Sortiment.", "Über ein Gespräch freue ich mich."];
const st = structure(["Max Muster", "Alpen AG", "Bewerbung als Controller", "Sehr geehrte Damen und Herren,", ...OLD, "Mit freundlichen Grüßen", "Max Muster"].map((text, n) => ({ n, text, plain: true })));
const O = { company: "Birkenhof", position: "Trainee Finance", location: "Bonn", posting: "Birkenhof sucht Trainees für Reporting und Planung.", profile: "", cv: "Nordlicht Handels GmbH\nPraktikant, 12 Monatsberichte in Excel", web: [{ url: "https://www.birkenhof.example/x", title: "Birkenhof", text: "Birkenhof baut ein Werk in Bonn." }], srcBody: OLD };
const GOOD = { 4: "ich bewerbe mich als Trainee Finance bei Birkenhof in Bonn, mit Einstieg ab März 2027.", 5: "Bei Nordlicht habe ich im Praktikum 12 Monatsberichte in Excel erstellt und dabei gelernt, genau zu arbeiten und früh nachzufragen.", 6: "Mich interessiert, wie aus einem Bericht eine Planung wird und wer danach anders entscheidet als vorher.", 7: "Dass Birkenhof gerade ein Werk in Bonn baut, macht Planung für mich zu etwas, das man später sehen kann.", 8: "Über ein persönliches Gespräch würde ich mich sehr freuen." };
const PLAN = { needs: [{ need: "Reporting", proof: "12 Berichte" }, { proof: "x" }], pull: [{ task: "Planung", reason: "Folgen sehen" }], company: [{ fact: "Baut ein Werk", link: "", src: 1 }, { fact: "Erfunden", src: 9 }], drop: ["Lage"] };
const fail = (code) => Object.assign(new Error(code), { code });

test("Sätze trennen: Abkürzungen, Daten und Namen mit Punkt bleiben ganz", () => {
  assert.deepEqual(sentences("Ich war bei E.ON Inhouse Consulting, z. B. in Essen. Am 3. März 2027 geht es los. Ende 2026. Neu!"), ["Ich war bei E.ON Inhouse Consulting, z. B. in Essen.", "Am 3. März 2027 geht es los.", "Ende 2026.", "Neu!"]);
  assert.deepEqual(sentences(""), []);
});
test("Code findet Floskeln, Zeichen, Übertreibung, falschen Termin, Firmennamen und Wiederholung", () => {
  const p = (n, t, o = O) => lint(st, { ...GOOD, [n]: t }, o).filter((i) => i.n === n).map((i) => i.problem).join();
  assert.equal(lint(st, GOOD, O).length, 0);
  assert.match(p(4, "ich bewerbe mich bei Birkenhof ab sofort."), /März 2027/); assert.match(p(5, "Bei Nordlicht habe ich maßgeblich 12 Berichte erstellt."), /Übertrieben/); assert.match(p(5, "Bei Nordlicht habe ich 30 Berichte in SAP erstellt."), /30, SAP/);
  assert.match(p(7, "BirkenHof baut – und das ist gut."), /Gedankenstrich.*falsch geschrieben/s); assert.match(p(6, "Wie bei Nordlicht im Praktikum erstellt, reizen mich Berichte."), /Wiederholt/); assert.doesNotMatch(p(6, "Seit Nordlicht reizt mich die Planung."), /Wiederholt/); assert.equal(shared(GOOD[5], GOOD[6], O).length, 0);
});
test("Kaputte Antworten für den Plan", () => {
  assert.equal(cleanPlan(null), null); assert.equal(cleanPlan({ needs: "x", pull: [{}] }), null); assert.deepEqual(cleanPlan(PLAN, O.web).company.length, 1);
});
test("Ohne Plan und CV bleibt der Auftrag wie bisher aufgebaut", () => { const p = letterPrompt(st, { ...O, cv: "", plan: null }); assert.doesNotMatch(p, /Plan für den Brief|CV des Bewerbers\n/); assert.match(p, /"n":4,/); });
/* Vorlage mit langen Absätzen: 6 und 7 sind im Entwurf zu kurz */
const BIG = [OLD[0], OLD[1], "Mich reizt die Planung, weil ich gern sehe, was aus Zahlen wird. ".repeat(6).trim(), "An Alpen gefällt mir das Sortiment, weil ich es seit Jahren kenne. ".repeat(6).trim(), OLD[4]];
test("Maß für die Länge ist der hochgeladene Brief, nicht eine kürzer gewordene Kopie", () => {
  assert.equal(targets(st, { ...O, original: BIG.join("\n") })[2].goal, BIG[2].length); assert.equal(targets(st, { ...O, original: "nur ein Absatz" })[2].goal, OLD[2].length);
});
test("Erfundene Wirkung im Absatz über die Stärken fällt auf", () => {
  assert.match(lint(st, { ...GOOD, 5: "Bei Nordlicht entstand ein Bericht, der das Team um mehrere Stunden pro Woche entlastete." }, O).map((i) => i.problem).join(), /mehrere Stunden, entlastete/);
});
test("Textbausteine fallen auf, außer der Bewerber schreibt selbst so, und der Klang steht in jedem Schreibauftrag", () => {
  const t = { ...GOOD, 7: "Alpen bietet mir konkrete Einblicke. Das Sortiment reizt mich, und auch der Handel reizt mich." }, p = lint(st, t, O).filter((i) => i.n === 7).map((i) => i.problem).join();
  assert.match(p, /bietet mir, konkrete einblicke/); assert.match(p, /Wort reizt kommt/);
  assert.doesNotMatch(lint(st, t, { ...O, original: "Das bietet mir konkrete Einblicke." }).map((i) => i.problem).join(), /Textbaustein/);
  for (const x of [letterPrompt(st, O), writePrompt(st, O), editPrompt(st, readParts(LETTER), [], O)]) assert.match(x, /gehoben, sachlich/);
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
  assert.match(letterPrompt(st, O), /beginnt mit dem Studium/); assert.match(letterPrompt(st, O), /im Perfekt/); assert.doesNotMatch(letterPrompt({ ...st, lang: "en" }, O), /im Perfekt/);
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
test("Warum diese Firma: Gründe für die Art der Stelle fallen auf, die Suche geht über den Konzern", () => {
  const o = { ...O, company: "Birkenhof Inhouse Consulting" }, p = (t, x = o) => lint(st, { ...GOOD, 7: t }, x).map((i) => i.problem).join();
  assert.match(p("Mir gefällt, dass Berater bei Birkenhof Inhouse Consulting von innen heraus arbeiten."), /Art der Stelle \(berater, von innen heraus\) und nicht, warum Birkenhof\./);
  assert.doesNotMatch(p("Mir gefällt, dass Birkenhof Inhouse Consulting das Werk in Bonn mitplant."), /Art der Stelle/); assert.doesNotMatch(p("Mich reizt die Rotation.", { ...o, why: "Rotation" }), /Art der Stelle/);
  assert.equal(groupOf("Birkenhof Inhouse Consulting GmbH"), "Birkenhof"); assert.equal(groupOf("DRIVE Consulting"), "DRIVE Consulting"); assert.equal(groupOf("Alpen SE & Co. KG"), "Alpen SE & Co. KG");
  const text = "Birkenhof baut ein Werk in Bonn und verkauft dort Saatgut an Gärtnereien in der ganzen Region.", r = ["https://birkenhof.example/inhouse-consulting", "https://birkenhof.example/werk"].map((url) => ({ url, title: "Birkenhof", excerpts: [text] }));
  assert.deepEqual(pickWeb(r, "Birkenhof Inhouse Consulting").map((x) => x.url), ["https://birkenhof.example/werk", "https://birkenhof.example/inhouse-consulting"]);
  assert.match(letterPrompt(st, o), /handelt von Birkenhof, nicht von der Einheit/);
});
test("Zahlen und Sätze von der Webseite fallen auf", async () => {
  const web = [{ url: "https://birkenhof.example", title: "Birkenhof", text: "Birkenhof baut ein Werk in Bonn und investiert dort 48 Millionen Euro in neue Gewächshäuser." }], o = { ...O, web };
  const p = (t) => lint(st, { ...GOOD, 7: t }, o).filter((i) => i.n === 7).map((i) => i.problem).join();
  assert.match(p("Mich freut, dass Birkenhof 48 Millionen Euro ausgibt."), /Zahl von der Webseite[^:]*: 48, Millionen/); assert.match(p("Mir fällt auf, dass man dort in neue Gewächshäuser und dass Birkenhof baut ein Werk in Bonn und wächst."), /Wörtlich aus Webseite/);
  assert.doesNotMatch(p("Mir gefällt, dass Birkenhof in Bonn wächst und dafür viel baut."), /Zahl von|Wörtlich/); assert.doesNotMatch(p("Meine 12 Berichte helfen dort."), /Zahl von/);
  assert.deepEqual(copied("Trainee Finance bei Birkenhof in Bonn", "Trainee Finance bei Birkenhof in Bonn", "Birkenhof Bonn Trainee Finance"), []);
});
/* Ein ganzer Brief nach dem Bauplan, ohne Mängel */
const S = (rolle, satz, beleg = "") => ({ rolle, satz, beleg });
const P2 = "Trainees für Reporting und Planung", CV2 = "Praktikant, 12 Monatsberichte in Excel";
const LETTER = {
  einstieg: [S("bewerbung", "Auf die Position als Trainee Finance in Bonn bewerbe ich mich mit einem Einstieg ab März 2027.")],
  werdegang: [S("abschluss", "Meine kaufmännische Grundlage habe ich mir bei Nordlicht erarbeitet, wo ich im Rahmen eines Praktikums das monatliche Berichtswesen unterstützt habe.", CV2), S("vertiefung", "Schwerpunkt meiner Tätigkeit war dabei die Aufbereitung der Kennzahlen, die ich eigenständig in Excel zusammengeführt und geprüft habe.", CV2), S("station1", "Insgesamt habe ich dort 12 Monatsberichte erstellt und die zugrunde liegenden Daten mit den beteiligten Bereichen abgestimmt.", CV2), S("ergebnis1", "Einen Teil dieser Berichte habe ich automatisiert, sodass die wiederkehrenden Auswertungen seither nach einem festen Muster entstehen können.", "einen Teil davon automatisiert"), S("fazit", "Aus dieser Tätigkeit bringe ich Genauigkeit im Umgang mit Zahlen und Erfahrung in der Gestaltung wiederkehrender Abläufe mit.")],
  stelle: [S("kern", "Die Position als Trainee Finance entspricht meinem Wunsch, Zahlen nicht allein aufzubereiten, sondern ihre Bedeutung für Entscheidungen zu verstehen.", "gern mit Daten arbeite"), S("grund", "Besonders schätze ich den Moment, in dem ich ein Resultat so erklären kann, dass andere damit weiterarbeiten.", "Ergebnisse erkläre"), S("aufgabe1", "Deshalb überzeugt mich die Verbindung von Reporting und Planung, weil Rückblick und Vorausschau hier ineinandergreifen.", P2), S("aufgabe2", "In der Planung möchte ich lernen, wie sich Annahmen begründen und später an der tatsächlichen Entwicklung messen lassen.", P2), S("ziel", "Langfristig will ich mich fachlich auf die Unternehmenssteuerung konzentrieren.")],
  unternehmen: [S("kern", "An Birkenhof überzeugt mich, dass dort gegenwärtig in einen eigenen Standort investiert wird.", "Birkenhof baut ein Werk in Bonn"), S("fakt", "Sichtbar wird diese Haltung an dem Werk, das derzeit in Bonn errichtet wird und die Fertigung vor Ort verankert.", "Birkenhof baut ein Werk in Bonn"), S("bezug", "Für mich zählt das, weil ich Zahlen am liebsten dort betrachte, wo ihre Folgen unmittelbar zu erkennen sind.", "gern mit Daten arbeite"), S("fakt2", "Ein solches Vorhaben verlangt über Jahre hinweg eine verlässliche Abstimmung zwischen Bau und Betrieb.", "Birkenhof baut ein Werk in Bonn"), S("ausblick", "Zum Gelingen dieses Vorhabens möchte ich mit sorgfältig begründeten Auswertungen beitragen.")],
  schluss: [S("gespraech", "Gern erläutere ich Ihnen meine Beweggründe in einem persönlichen Gespräch.")],
  role: "Trainee Finance", address: [1] };
const copy = () => structuredClone(LETTER), put = (k, i, satz, beleg = "") => { const x = copy(); x[k][i] = { ...x[k][i], satz, beleg }; return x; };
const found = (x, n, o = O, s = st) => check(s, readParts(x), o).filter((i) => i.n === n).map((i) => i.problem).join(" ");
const run = async (a, o = O, s = st) => { const calls = [], steps = []; const r = await compose({ st: s, o, step: (t) => steps.push(t), sample: async (p, x) => { calls.push([x.modelTier, p]); const v = a.shift(); if (v instanceof Error) throw v; return { text: typeof v === "string" ? v : JSON.stringify(v), model: a.model || "gemini-helium" }; } }); return { r, calls, steps }; };
test("Ein Brief nach dem Bauplan kommt ohne Nachbessern durch: Plan, Schreiben, Lektorat", async () => {
  assert.deepEqual(check(st, readParts(LETTER), O), []);
  const { r, calls } = await run([PLAN, LETTER, {}]); assert.deepEqual(calls.map((c) => c[0]), ["text", "text", "text"]);
  assert.match(calls[1][1], /Plan, daran hältst du dich[^]*Reporting → 12 Berichte/); assert.doesNotMatch(calls[1][1], /Erfunden/); assert.match(calls[1][1], /12 Monatsberichte in Excel/);
  assert.deepEqual(r.ans.paragraphs.map((p) => p.n), [4, 5, 6, 7, 8]); assert.match(r.ans.paragraphs[0].text, /^auf die Position/); assert.match(r.ans.paragraphs[3].text, /^An Birkenhof/); assert.match(r.notes.join(), /birkenhof\.example/);
  assert.equal(buildEdits(st, r.ans, { ...O, date: "2026-12-27", contact: "", address: [] }).changes.filter((c) => /Paragraph/.test(c.label)).length, 5);
});
test("Die drei Hauptteile sind klar getrennt", () => {
  assert.match(found(put("stelle", 1, "Bei Birkenhof möchte ich lernen, wie sich Annahmen begründen und an der Entwicklung messen lassen."), 2), /Nennt das Unternehmen/);
  assert.match(found(put("werdegang", 4, "Diese Genauigkeit bringe ich zu Birkenhof mit, wo sie im Berichtswesen täglich gebraucht wird."), 1), /Nennt das Unternehmen/);
  assert.match(found(put("unternehmen", 0, "Mich überzeugt ein Unternehmen, das gegenwärtig in einen eigenen Standort investiert und dort langfristig plant."), 3), /erste Satz nennt Birkenhof nicht/);
  assert.match(found(put("stelle", 0, "Zahlen möchte ich nicht allein aufbereiten, sondern ihre Bedeutung für spätere Entscheidungen verstehen lernen."), 2), /nicht klar, dass es jetzt um die Stelle geht/);
});
test("Zu einfache Sprache, Alltagswörter und Abschrift aus dem Muster fallen auf", () => {
  const x = copy(); x.stelle = ["Die Stelle passt gut zu mir.", "Ich arbeite gern mit Daten.", "Ich erkläre gern Ergebnisse.", "Ich lerne dort Planung."].map((t) => S("kern", t)); assert.match(found(x, 2), /Zu einfach gebaut/); assert.match(found(x, 2), /Zu viele Sätze beginnen mit Ich/); assert.match(found(x, 2), /Zu kurz/);
  assert.match(found(put("unternehmen", 1, "Mich lockt, dass man dort derzeit ein Werk errichtet und die Fertigung vor Ort verankert."), 3), /Umgangssprachlich: lockt, man/);
  assert.match(found(put("stelle", 1, "Mir ist klar, dass eine nachvollziehbare Darstellung Dossiers von der ersten Gliederung bis zur Einreichung trägt."), 2), /Aus dem Muster abgeschrieben/);
  for (const l of ["de", "en"]) for (const t of MODEL[l]) assert.doesNotMatch(t, /[–—;:]/);
});
test("Ein Satz mit erfundenem Beleg fällt auf, Themensatz und Ausblick brauchen keinen", () => {
  assert.match(found(put("stelle", 1, LETTER.stelle[1].satz, "Auszeichnung als bester Gärtner Hamburgs"), 2), /Beleg steht in keiner Unterlage/); assert.doesNotMatch(found(put("stelle", 0, LETTER.stelle[0].satz, "Auszeichnung als bester Gärtner"), 2), /Beleg/);
});
test("Lektorat ersetzt nur Absätze, die dadurch nicht schlechter werden, danach gezieltes Nachbessern", async () => {
  const bad = put("stelle", 1, "Bei Birkenhof mag ich, dass man viele Sachen lernt."), worse = { werdegang: [S("abschluss", "Ich habe in SAP gearbeitet.")] };
  const { r, calls, steps } = await run([PLAN, bad, worse, { stelle: LETTER.stelle }]); assert.equal(calls.length, 4); assert.equal(steps.length, 4);
  assert.match(calls[2][1], /Diese Mängel stehen fest[^]*Warum die Stelle[^]*Nennt das Unternehmen/); assert.match(calls[3][1], /nur diese Absätze zurück, jeden vollständig, stelle\./);
  assert.deepEqual(textOf(r.parts), textOf(readParts(LETTER)));
  assert.equal(merge(st, readParts(LETTER), null, O)[2][0].t, LETTER.stelle[0].satz);
});
test("Fällt Plan oder Lektorat aus, entsteht der Brief trotzdem. Ohne Schlüssel oder beim Schreiben bricht er ab", async () => {
  const { r } = await run([fail("quota"), LETTER, fail("quota")]); assert.equal(r.plan, null); assert.match(r.notes.join(), /could not check/); assert.equal(r.ans.paragraphs.length, 5);
  await assert.rejects(run([fail("no_gemini_key")]), { code: "no_gemini_key" }); await assert.rejects(run([PLAN, fail("quota")]), { code: "quota" });
  assert.throws(() => buildEdits(st, {}, O)); assert.deepEqual((await run([PLAN, { einstieg: [] }])).r.ans, {}); assert.doesNotMatch((await run([LETTER, {}, {}, {}], { ...O, posting: "" })).calls[0][1], /Du planst/);
  const lite = [PLAN, LETTER, {}]; lite.model = "gemini-3.5-flash-lite"; assert.match((await run(lite)).r.notes.join(), /weaker Gemini/);
});
test("Starttermin bleibt der aus dem alten Brief, Sprachkenntnisse fallen weg", async () => {
  const x = put("einstieg", 0, "Auf die Position als Trainee Finance in Bonn bewerbe ich mich ab Mai 2026."); x.werdegang.splice(3, 0, S("station2", "Deutsch spreche ich als Muttersprache und Englisch verhandlungssicher."));
  const { r } = await run([PLAN, x, {}, {}, {}]); assert.match(r.ans.paragraphs[0].text, /ab März 2027/); assert.doesNotMatch(r.ans.paragraphs[1].text, /Muttersprache/);
  assert.match((await run([PLAN, x, {}, {}, {}], { ...O, posting: O.posting + " Start ist im Mai 2026." })).r.ans.paragraphs[0].text, /Mai 2026/);
});
test("Für eine Seite fallen freiwillige Sätze der Reihe nach weg, die Pflicht bleibt", () => {
  let p = readParts(LETTER); const cut = []; for (let c; (c = shorten(p)); p = c.parts) cut.push(c.cut);
  assert.deepEqual(cut, [LETTER.unternehmen[3].satz, LETTER.werdegang[1].satz, LETTER.stelle[3].satz]); assert.deepEqual(p.map((l) => l.length), [1, 4, 4, 4, 1]);
});
test("Der Aufbau bleibt gleich, auch wenn die Vorlage weniger oder mehr Absätze hat, und jeder Teil bekommt genug Platz", () => {
  const T = ["a", "b", "c", "d", "e"], sl = (m) => toSlots({ body: Array.from({ length: m }, (_, i) => ({ n: i })) }, T).map((p) => p.text);
  assert.deepEqual(sl(3), ["a", "b", "c\nd\ne"]); assert.deepEqual(sl(5), T); assert.deepEqual(sl(7), [...T, "", ""]);
  const z = sizes(st, O); assert.ok(z[1].goal >= 600 && z[2].goal >= 500 && z[3].goal >= 500); assert.ok(sizes(st, { ...O, srcBody: OLD.map(() => "x".repeat(3000)) }).reduce((n, g) => n + g.goal, 0) < 3100); assert.equal(BUILD.length, 5);
});
test("Antwort auf die einmalige Frage steht in jedem Auftrag und gilt als belegt", async () => {
  const goal = "Ich will planen, weil ich im Lager 7 Touren verteilt habe.", { calls } = await run([PLAN, LETTER, {}], { ...O, goal });
  assert.equal(calls.length, 3); for (const c of calls) assert.ok(c[1].includes(goal)); assert.deepEqual(lint(st, { ...GOOD, 5: GOOD[5] + " Im Lager habe ich 7 Touren verteilt." }, { ...O, goal }), []);
  assert.equal(letterPrompt(st, { ...O, goal: "" }), letterPrompt(st, O)); assert.doesNotMatch(writePrompt(st, O), /beruflich will und woran/);
});
