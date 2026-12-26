import test from "node:test";
import assert from "node:assert/strict";
import { addressLines, buildEdits, contactName, fileName, greetLine, letterPrompt, contactText, personIn, personOf, pickAddress, roleOf, setDate, structure, subjectLine, toTarget } from "../../web/js/features/letter.js";

const T = ["Max Muster", "Hauptstraße 1", "48143 Münster", "", "Siemens AG", "Frau Weber", "Werkstraße 5", "80333 München", "", "Münster, 3. November 2026", "", "Bewerbung als Trainee Finance", "", "Sehr geehrte Frau Weber,", "",
  "hiermit bewerbe ich mich als Trainee Finance bei Siemens in München ab April 2027.", "", "In drei Praktika habe ich 12 Berichte mit Excel gebaut und Abläufe vereinfacht. Dabei habe ich gelernt, genau zu arbeiten.", "", "Die Stelle reizt mich, weil ich Zahlen und Technik verbinde.", "", "Siemens finde ich spannend, weil ich Industrie mag.", "", "Über ein persönliches Gespräch freue ich mich.", "", "Mit freundlichen Grüßen", "Max Muster"];
const paras = (l = T) => l.map((text, n) => ({ n, text, plain: true }));
const BODY = [15, 17, 19, 21, 23];
const ans = (o = {}) => ({ paragraphs: BODY.map((n) => ({ n, text: "Neuer Absatz mit genug Inhalt für die Prüfung bei Bosch, Nummer steht hier nicht " + "x".repeat(20) })), address: [4, 5, 6, 7], oldCompany: "Siemens AG", companyAddress: [], ...o });
const O = { company: "Bosch GmbH", position: "Data Analyst", location: "Stuttgart", contact: "Anna Klein, HR", why: "Weil Technik", address: ["Bosch GmbH", "Allee 2", "70173 Stuttgart"], profile: "", posting: "Bosch sucht dich", date: "2026-12-23" };
const at = (r, n) => r.edits.find((e) => e.n === n)?.text;

test("Aufbau: Betreff, Datum, Anrede, fünf Absätze", () => {
  const s = structure(paras());
  assert.equal(s.subject.n, 11); assert.equal(s.date.n, 9); assert.equal(s.greeting.n, 13); assert.deepEqual(s.body.map((p) => p.n), BODY); assert.equal(s.lang, "de"); assert.equal(s.gap, true);
});
test("Ohne Anrede oder Grußformel wird nichts geraten", () => {
  assert.equal(structure(paras(T.filter((x) => !x.startsWith("Sehr")))), null);
  assert.equal(structure(paras(T.filter((x) => !x.startsWith("Mit freund")))), null);
});
test("Englischer Brief wird erkannt", () => {
  const s = structure(paras(["Acme Ltd", "Application for Analyst", "Dear Ms Smith,", "a".repeat(210), "Kind regards,", "Max"]));
  assert.equal(s.lang, "en"); assert.equal(s.subject.n, 1);
});
test("Datum behält Ort und Schreibweise", () => {
  assert.equal(setDate("Münster, 3. November 2026", "2026-12-23", "de"), "Münster, 23. Dezember 2026");
  assert.equal(setDate("Münster, den 03.11.2026", "2026-01-05", "de"), "Münster, den 05.01.2026");
  assert.equal(setDate("November 3, 2026", "2026-12-23", "en"), "December 23, 2026");
  assert.equal(setDate("3 November 2026", "2026-12-23", "en"), "23 December 2026");
});
test("Anrede rät kein Geschlecht", () => {
  assert.equal(greetLine("Frau Dr. Anna von Berg, HR", "de"), "Sehr geehrte Frau Dr. von Berg,");
  assert.equal(greetLine("Herr Jan Koch", "de"), "Sehr geehrter Herr Koch,");
  assert.equal(greetLine("Anna Klein, HR, a@b.de", "de"), "Guten Tag Anna Klein,");
  assert.equal(greetLine("Ms Smith", "en"), "Dear Ms Smith,");
  assert.equal(greetLine("HR Team", "de"), "Sehr geehrte Damen und Herren,");
  assert.equal(greetLine("jobs@bosch.de", "de"), "Sehr geehrte Damen und Herren,");
  assert.equal(greetLine("", "en"), "Dear Sir or Madam,");
});
test("Kopf kommt aus Code, überzählige Adresszeilen werden geleert", () => {
  const r = buildEdits(structure(paras()), ans(), O);
  assert.deepEqual([4, 5, 6, 7].map((n) => at(r, n)), ["Bosch GmbH", "Anna Klein", "Allee 2", "70173 Stuttgart"]);
  const e = buildEdits(structure(paras()), ans(), { ...O, contact: "" }); assert.deepEqual([4, 5, 6, 7].map((n) => at(e, n)), ["Bosch GmbH", "Allee 2", "70173 Stuttgart", ""]);
  assert.equal(at(r, 9), "Münster, 23. Dezember 2026"); assert.equal(at(r, 11), "Bewerbung als Data Analyst"); assert.equal(at(r, 13), "Guten Tag Anna Klein,");
  assert.deepEqual(r.warn, []); assert.equal(at(r, 0), undefined);
});
test("Mehr Adresszeilen als Platz landen in der letzten Zeile", () => {
  const r = buildEdits(structure(paras()), ans({ address: [4, 5] }), O);
  assert.equal(at(r, 5), "Anna Klein\vAllee 2\v70173 Stuttgart");
});
test("Adresse aus der Anzeige nur, wenn sie dort wörtlich steht", () => {
  const o = { ...O, address: [], posting: "Bosch GmbH, Allee 2, 70173 Stuttgart" }, a = ["Bosch GmbH", "Allee 2", "70173 Stuttgart"];
  assert.deepEqual(buildEdits(structure(paras()), ans({ companyAddress: a }), o).address, a);
  const r = buildEdits(structure(paras()), ans({ companyAddress: ["Bosch GmbH", "Erfunden 9", "11111 Nirgends"] }), o);
  assert.equal(r.address, null); assert.match(r.warn.join(), /Add the company address/);
});
test("Warnt bei alter Firma und erfundener Zahl", () => {
  const x = ans(); x.paragraphs[2].text += " Bei Siemens habe ich 35 Berichte gebaut."; x.paragraphs[1].text += " 12 Berichte.";
  const w = buildEdits(structure(paras()), x, O).warn.join(" | ");
  assert.match(w, /still mentions Siemens/); assert.match(w, /35/); assert.doesNotMatch(w, /12/);
});
test("Unvollständige Antwort ändert nichts", () => {
  const x = ans(); x.paragraphs.pop(); assert.throws(() => buildEdits(structure(paras()), x, O)); assert.throws(() => buildEdits(structure(paras()), null, O));
});
test("KI darf Datum, Betreff und Absender nicht als Adresse überschreiben", () => {
  const r = buildEdits(structure(paras()), ans({ address: [9, 11, 13, 99] }), O);
  assert.equal(at(r, 9), "Münster, 23. Dezember 2026"); assert.equal(at(r, 11), "Bewerbung als Data Analyst");
});
test("Dateiname und Prompt", () => {
  assert.equal(fileName("Muster", "A/B: GmbH", "Cover letter", "2026-12-23"), "Muster_A B GmbH_Cover letter_2026-12-23");
  const p = letterPrompt(structure(paras()), { ...O, why: "Meine Oma arbeitete dort" }); assert.match(p, /Meine Oma/); assert.match(p, /\[15\] hiermit/);
});
const B3 = ["hiermit bewerbe ich mich als Trainee Finance bei Nordlicht in Hamburg ab April 2027, weil mich die Aufgabe sehr anspricht.", "In drei Praktika habe ich 12 Berichte gebaut und dabei gelernt, genau zu arbeiten und Abläufe zu vereinfachen.", "Über ein Gespräch freue ich mich."];
const S = (head, close = "Mit freundlichen Grüßen", greet = "Sehr geehrte Frau Weber,") => structure(paras([...head, greet, ...B3, close]));
test("Viele Anreden und Grußformeln werden erkannt", () => {
  for (const c of ["MfG", "Freundliche Grüße aus Münster", "Mit freundlichem Gruß", "Viele Grüße".normalize("NFD"), "Best,", "Yours sincerely,"]) assert.ok(S(["Bewerbung als Trainee"], c), c);
  for (const g of ["Guten Morgen Frau Weber,", "To whom it may concern,"]) assert.ok(S(["Bewerbung als Trainee"], undefined, g), g);
});
test("Betreff vor dem Datum, Starttermin im Betreff und Geburtsdatum werden nicht verwechselt", () => {
  let s = S(["Bewerbung als Trainee", "Hamburg, 3. November 2026"]); assert.equal(s.subject.n, 0); assert.equal(s.date.n, 1);
  s = S(["Hamburg, 3. November 2026", "Bewerbung als Trainee ab 1.4.2027"]); assert.equal(s.subject.n, 1); assert.equal(s.date.n, 0);
  assert.equal(S(["geb. 3.11.1998", "Bewerbung als Trainee"]).date, null);
});
test("Land, Mail oder Ansprechpartner gelten nicht als Betreff", () => { for (const x of ["Deutschland", "max@x.de", "Frau Weber", "Nordlicht GmbH", "20457 Hamburg"]) assert.equal(S(["Nordlicht GmbH", x]).subject, null, x); });
test("Zählt Gemini selbst von 1 an, gilt die Reihenfolge der Absätze", () => {
  const x = ans(); x.paragraphs = x.paragraphs.map((p, i) => ({ n: i + 1, text: "Absatz " + "abcde"[i] + " " + "x".repeat(60) }));
  const r = buildEdits(structure(paras()), x, O); assert.match(at(r, 15), /^Absatz a/); assert.match(at(r, 23), /^Absatz e/);
  x.paragraphs = x.paragraphs.slice(0, 4); assert.equal(at(buildEdits(structure(paras()), x, O), 23), "");
  x.paragraphs = [{ n: 15, text: "x".repeat(300) }]; assert.throws(() => buildEdits(structure(paras()), x, O));
  assert.match(letterPrompt(structure(paras()), O), /"n":15,.*"n":23,/);
});
test("Ansprechpartner bleibt in der Adresse, Zusatz m/w/d fällt im Betreff weg", () => {
  const r = buildEdits(structure(paras()), ans(), { ...O, contact: "Herr Jan Koch, HR", position: "Junior Controller (m/w/d)" });
  assert.deepEqual([4, 5, 6, 7].map((n) => at(r, n)), ["Bosch GmbH", "Herrn Jan Koch", "Allee 2", "70173 Stuttgart"]);
  assert.equal(at(r, 11), "Bewerbung als Junior Controller");
  assert.equal(subjectLine("Analyst (all genders) (Berlin)", "en"), "Application for Analyst (Berlin)");
  assert.equal(contactName("HR Team", "de"), "");
});
test("Ohne eigenen Grund weist die App auf den Absatz zum Unternehmen hin", () => assert.match(buildEdits(structure(paras()), ans(), { ...O, why: "" }).warn.join(), /no reason for this company/));
test("Grußformel mit Unterschrift als Bild wird erkannt", () => {
  const p = paras(); p[25].plain = false; assert.equal(p[25].text, "Mit freundlichen Grüßen"); assert.equal(structure(p).closing.n, 25);
});
test("Warnt bei Programmen, die nur in der Anzeige stehen", () => {
  const x = ans(); x.paragraphs[2].text += " Meine Kenntnisse in SAP und Excel helfen dabei.";
  const w = buildEdits(structure(paras()), x, { ...O, posting: "Kenntnisse in SAP und Excel" }).warn.join(" | "); assert.match(w, /Check SAP, not found/); // Excel steht im alten Brief
});
test("Station im Werdegang gilt nicht als alte Firma, wortgleiche lange Absätze werden gemeldet", () => {
  const p = paras(); p[17].text = "In meinem Praktikum bei Horváth habe ich viel gelernt. " + "y".repeat(300);
  const x = ans({ oldCompany: "Horváth" }); x.paragraphs[1].text = p[17].text; x.paragraphs[3].text += " Siemens";
  const w = buildEdits(structure(p), x, O).warn.join(" | ");
  assert.doesNotMatch(w, /mentions Horváth/); assert.match(w, /mentions Siemens/); assert.match(w, /Paragraph 2 is unchanged/);
});
const HITS = [["https://www.registercheck.de/x", "Die **E.ON Inhouse Consulting GmbH** mit Sitz in Essen und Geschäftsanschrift Brüsseler Platz 1, 45131 Essen ist unter HRB 24332 eingetragen."],
  ["https://handelsregister.ai/x", "E.ON Inhouse Consulting GmbH\n<dt>Anschrift</dt>\n<dd>Brüsseler Platz 1, 45131 Essen</dd>\n45128 Essen"],
  ["https://www.companyhouse.de/x", "# E.ON Inhouse Consulting GmbH\n\nBrüsselerpl. 1, 45131 Essen"],
  ["https://www.energycareer.net/x", "E.ON Inhouse Consulting GmbH  \nBrüsseler Platz 1  \n45131 Essen"],
  ["https://online-handelsregister.de/x", "E.ON Inhouse Consulting GmbH [Brüsseler Platz 1 • 45131 Essen](http://maps.google.de/x) Geschäftsanschrift: Hohenzollernstraße 24, 45128 Essen."],
  ["https://andere.de/x", "Andere GmbH, Falsche Straße 9, 45131 Essen"]].map(([url, t]) => ({ url, title: "", excerpts: [t] }));
test("Anschrift aus Suchtreffern: nur mehrfach belegt, mit Rechtsform und passendem Ort", () => {
  assert.deepEqual(pickAddress(HITS, "E.ON Inhouse Consulting", "Essen, Germany"), ["E.ON Inhouse Consulting GmbH", "Brüsseler Platz 1", "45131 Essen"]);
  assert.equal(pickAddress(HITS.slice(0, 1), "E.ON Inhouse Consulting", "Essen"), null);
  assert.equal(pickAddress(HITS, "E.ON Inhouse Consulting", "München"), null);
  assert.equal(pickAddress(HITS, "Siemens", "Essen"), null);
  assert.deepEqual(pickAddress([{ url: "https://www.rewe-group.com/i", title: "REWE Group", excerpts: ["REWE Group, Domstr. 20, D-50668 Köln"] }], "REWE Group", "Köln"), ["REWE Group", "Domstr. 20", "50668 Köln"]);
});
test("Stellenbezeichnung wird ergänzt, aber nicht umbenannt", () => {
  assert.equal(roleOf("Consultant im Inhouse Consulting", "Consultant (m/w/d)"), "Consultant im Inhouse Consulting");
  assert.equal(roleOf("Senior Manager", "Consultant"), "Consultant"); assert.equal(roleOf("", "Consultant"), "Consultant");
  assert.equal(at(buildEdits(structure(paras()), ans({ role: "Data Analyst im Einkauf" }), O), 11), "Bewerbung als Data Analyst im Einkauf");
});
test("Neu schreiben füllt eine beim ersten Mal geleerte Adresszeile wieder", () => {
  const l = [...T]; l[4] = "Bosch"; l[5] = "Stuttgart"; l[6] = ""; l[7] = "";
  const r = buildEdits(structure(paras(l)), ans({ address: [4, 5] }), { ...O, contact: "", address: [], found: ["Bosch GmbH", "Allee 2", "70173 Stuttgart"], again: true });
  assert.deepEqual([4, 5, 6].map((n) => at(r, n)), ["Bosch GmbH", "Allee 2", "70173 Stuttgart"]); assert.match(r.warn.join(), /web search/); assert.deepEqual(r.address, ["Bosch GmbH", "Allee 2", "70173 Stuttgart"]);
});
const EON = ["", "Nils Muster", "n@x.de | +49 178 000 0000", "linkedin.com/in/x", "E.ON Inhouse Consulting", "Essen", "", "Münster, 23. Dezember 2026", "Bewerbung als Consultant", "Sehr geehrte Damen und Herren,", ...[1, 2, 3, 4, 5].map((i) => "Entwurf " + i + " " + "z".repeat(80)), "Mit freundlichen Grüßen"];
test("Adresszeilen erkennt der Code auch, wenn die KI keine nennt", () => {
  const st = structure(paras(EON)); assert.deepEqual(addressLines(st, "E.ON Inhouse Consulting"), [4, 5]);
  assert.deepEqual(addressLines(structure(paras(["Max Muster", "Hauptstraße 1", "Bewerbung als X", ...EON.slice(9)])), "Bosch"), []); // ohne Anhaltspunkt nicht raten
  const r = buildEdits(st, { paragraphs: st.body.map((p) => ({ n: p.n, text: "Neu " + "x".repeat(80) })), address: [] }, { ...O, company: "E.ON Inhouse Consulting", contact: "", address: ["E.ON Inhouse Consulting GmbH", "Brüsseler Platz 1", "45131 Essen"], again: true });
  assert.deepEqual([4, 5, 6].map((n) => at(r, n)), ["E.ON Inhouse Consulting GmbH", "Brüsseler Platz 1", "45131 Essen"]); assert.doesNotMatch(r.warn.join(), /No address lines/);
});
test("Neu schreiben nimmt den ursprünglichen Brief als Grundlage und trifft die richtigen Zeilen", () => {
  const src = structure(paras()), st = structure(paras(EON));
  const a = toTarget({ paragraphs: BODY.map((n, i) => ({ n, text: "abcde"[i] })), address: [4, 5] }, src, st);
  assert.deepEqual(a.paragraphs, [10, 11, 12, 13, 14].map((n, i) => ({ n, text: "abcde"[i] }))); assert.deepEqual(a.address, []);
  assert.deepEqual(toTarget({ paragraphs: [1, 2, 3, 4, 5].map((n) => ({ n, text: "t" + n })) }, src, st).paragraphs[4], { n: 14, text: "t5" });
  const w = buildEdits(st, { ...a, paragraphs: a.paragraphs.map((p) => ({ n: p.n, text: "Kurz " + "x".repeat(40) })) }, { ...O, srcBody: ["y".repeat(2000)] }).warn.join(); assert.match(w, /much shorter/);
});

test("Kontaktperson wird in jeder üblichen Schreibweise erkannt", () => {
  const P = {
    "Frau Sabine Weber": "Frau Sabine Weber", "Sabine Weber": "Sabine Weber", "Sabine Weber, Recruiterin": "Frau Sabine Weber", "Sabine Weber - HR": "Sabine Weber", "Ansprechpartner: Sabine Weber": "Sabine Weber",
    "Ihre Ansprechpartnerin Sabine Weber": "Frau Sabine Weber", "Sabine Weber +49 251 123456": "Sabine Weber", "Sabine Weber\nTel. 02306 123456": "Sabine Weber", "REMONDIS, Sabine Weber": "Sabine Weber", "Recruiting, Sabine Weber": "Sabine Weber",
    "Sabine Weber HR": "", "Bei Fragen hilft Ihnen Frau Dr. Sabine Weber gerne weiter.": "Frau Dr. Sabine Weber", "Sabine Weber // 0151 0001234 // jobs@firma.de": "Sabine Weber", "Your contact person is Mr. Jan van der Berg, phone 0251 123456": "Herr Jan van der Berg",
    "If you have any questions, please contact Ms. Weber.": "Frau Weber", "Anna-Lena Müller-Schmidt (HR)": "Anna-Lena Müller-Schmidt", "Frau Weber Recruiting": "Frau Weber", "Herrn Jan Koch": "Herr Jan Koch", "Contact: Jan Koch, Head of Finance": "Jan Koch",
    "Recruiting-Team: 0151 0001234 // jobs@firma.de": "", "HR Team": "", "Human Resources": "", "Talent Acquisition": "", "jobs@firma.de": "", "Frau/Herr": "", "Contact us for more information": "", "Beta GmbH, Allee 2, 48143 Münster": "", "": "",
  };
  for (const [k, v] of Object.entries(P)) assert.equal(personOf(k), v, k);
  assert.equal(greetLine("Ansprechpartner: Frau Sabine Weber", "de"), "Sehr geehrte Frau Weber,"); assert.equal(greetLine("Sie haben Fragen? Herr Dr. Koch hilft", "en"), "Dear Mr Dr. Koch,");
  assert.equal(greetLine("Frau Anna von der Heide", "de"), "Sehr geehrte Frau von der Heide,"); assert.equal(contactName("Contact: Mr Jan Koch", "de"), "Herrn Jan Koch");
});
test("Kontaktperson steht nur in der Anzeige", () => {
  const j = (head, ...items) => ({ intro: "", sections: [{ head: "Tasks", items: ["Support Frau Holle projects"] }, { head, items }] });
  assert.equal(personIn(j("Additional information", "Sabine Weber // 0151 0001234 // jobs@firma.de")), "Sabine Weber");
  assert.equal(personIn(j("Contact", "Do you have questions?", "Ms. Sabine Weber", "0251 123456")), "Frau Sabine Weber");
  assert.equal(personIn(j("How to apply", "If you have questions, please contact Mr. Jan Koch.")), "Herr Jan Koch");
  assert.equal(personIn(j("Benefits", "Personal contact with Max Mustermann Stiftung")), "");
  assert.equal(personIn(j("Benefits", "Sports")), ""); assert.equal(personIn(null), "");
  assert.equal(personIn(j("Contact", "REMONDIS Recycling", "Sabine Weber"), "REMONDIS"), "Sabine Weber");
  const r = j("Contact", "REMONDIS GmbH & Co. KG, Region West", "Kevin Muster", "Your contact to our recruiting team: 0151 0001234", "bewerbungen@firma.de");
  assert.equal(personIn(r, "REMONDIS"), "Kevin Muster"); assert.equal(personOf(r.sections[1].items.join(", ")), "Kevin Muster");
  assert.equal(contactText(r, "REMONDIS"), "Kevin Muster, Your contact to our recruiting team: 0151 0001234, bewerbungen@firma.de");
  assert.equal(contactText(j("Contact", "Recruiting Team", "jobs@firma.de"), "Firma"), "Recruiting Team, jobs@firma.de"); assert.equal(contactText(null), "");
  assert.equal(contactText(j("Contact", "Anna Weber, HR"), "Firma"), "Anna Weber, HR"); assert.equal(contactText(j("Contact", "Ms. Anna Weber (Recruiter) // a@b.de"), "Firma"), "Frau Anna Weber, Recruiter, a@b.de");
});
test("Ohne Adresse steht nur der erste Ort im Brief", () => {
  for (const [location, want] of [["Frankfurt, Munich and 7 more", "Frankfurt"], ["Münster, Germany", "Münster"], ["Berlin and 2 more", "Berlin"]]) {
    const r = buildEdits(structure(paras()), ans(), { ...O, contact: "", address: [], location }); assert.deepEqual([at(r, 4), at(r, 5)], ["Bosch GmbH", want]);
  }
});
