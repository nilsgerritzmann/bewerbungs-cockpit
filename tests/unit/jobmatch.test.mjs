import test from "node:test";
import assert from "node:assert/strict";
import { cityKey, fromFeed, matchJob, rank, tracksOf } from "../../supabase/functions/_shared/jobmatch.ts";

const prefs = { tracks: ["consulting"], cities: ["München"], degree: "master", languages: ["German", "English"], skills: ["Excel"], trainee: true };
const job = (o = {}) => ({ id: 1, title: "Junior Consultant (m/w/d)", company: "Muster GmbH", cities: ["Munich"], topics: ["Consulting"], skills: ["Excel"], education: ["bachelor degree"], language: "German", level: "0-2", arrangement: "Hybrid", requirements: "Fluency in German and English is required.", ...o });

test("Ortsnamen auf Deutsch und Englisch sind gleich", () => {
  for (const [a, b] of [["München", "Munich"], ["Köln", "Cologne"], ["Düsseldorf", "Dusseldorf"], ["Frankfurt am Main", "Frankfurt"], ["Nürnberg", "Nuremberg"], ["Freiburg im Breisgau", "Freiburg"]]) assert.equal(cityKey(a), cityKey(b), a);
});

test("Filialleitung, Pflege und Praktika erscheinen nicht", () => {
  for (const title of ["Trainee zur Führungskraft - Filiale (m/w/d)", "Trainee zum/zur selbstständigen REWE-Kaufmann/-frau (m/w/d)", "Trainee Residenzleitung (m/w/d)", "Trainee Pflegedienstleitung", "Graduate Area Manager - bei Berlin", "Praktikum Consulting", "Intern Consulting"]) assert.equal(matchJob(job({ title }), prefs), null, title);
  assert.ok(matchJob(job({ title: "International Trainee Consulting" }), prefs), "International ist kein Intern");
});

test("Zu viel Erfahrung, fremde Richtung und fehlende Sprache schließen aus", () => {
  assert.equal(matchJob(job({ level: "2-5" }), prefs), null);
  assert.equal(matchJob(job({ title: "Trainee Treasury", topics: ["Finance & Accounting"] }), prefs), null);
  assert.equal(matchJob(job(), { ...prefs, languages: ["English"] }), null);
  assert.deepEqual(matchJob(job({ requirements: "French is a plus. German required." }), prefs).con, ["Asks for French"]);
});

test("Ort, Abschluss und Fach wirken auf den Score und stehen in der Begründung", () => {
  const top = matchJob(job(), prefs);
  assert.ok(top.pro.includes("Consulting") && top.pro.includes("In Munich") && top.pro.includes("Matches Excel"));
  const far = matchJob(job({ cities: ["Verl"] }), prefs);
  assert.ok(far.score < top.score && far.con.includes("Only in Verl"));
  assert.ok(matchJob(job({ education: ["postgraduate degree"] }), { ...prefs, degree: "bachelor" }).con.includes("Asks for a master's degree"));
  const media = matchJob(job({ title: "Junior Consultant Media" }), prefs);
  assert.ok(media.score < top.score && media.con.includes("Partly Marketing"));
  assert.ok(matchJob(job({ cities: ["Deutschlandsberg"] }), prefs).con.includes("Location not stated"));
});

test("Rangliste ohne Doppelte, höchstens drei je Firma, Score höchstens 100", () => {
  const list = [job({ id: 1, cities: ["Verl"] }), job({ id: 2, company: "Muster" }), ...["A", "B", "C", "D"].map((x, i) => job({ id: 10 + i, title: `Trainee Strategy ${x}`, company: "Viele AG", skills: ["Excel", "Excel basics", "MS Excel"] }))];
  const r = rank(list, prefs);
  assert.equal(r.filter((m) => m.job.company.startsWith("Muster")).length, 1);
  assert.equal(r.find((m) => m.job.company.startsWith("Muster")).job.id, 2, "die Anzeige am Wunschort gewinnt");
  assert.equal(r.filter((m) => m.job.company === "Viele AG").length, 3);
  assert.ok(r.every((m, i) => m.score <= 100 && (!i || r[i - 1].score >= m.score)));
});

test("Datensatz der Quelle wird ohne Ansprechpartner übernommen", () => {
  const j = fromFeed({ id: 7, title: " Trainee ", organization: "X AG", ai_hiring_manager_name: "Erika Muster", cities_derived: null });
  assert.deepEqual(j.cities, []);
  assert.ok(!JSON.stringify(j).includes("Erika"));
});

test("Beratung zuerst: reine Beratung vor SAP, Prüfung und Medien, Fachfremdes fällt weit zurück", () => {
  const s = (o) => matchJob(job(o), prefs)?.score ?? 0;
  const pure = s({ topics: ["Consulting", "Finance & Accounting"] });
  assert.ok(pure > s({ title: "Junior Consultant SAP", topics: ["Consulting", "Technology"] }));
  assert.ok(pure > s({ title: "Junior Consultant Audit", topics: ["Consulting", "Finance & Accounting"] }));
  assert.ok(pure > s({ topics: ["Retail", "Marketing", "Sales", "Consulting"] }), "Consultant im Titel, aber Beratung kaum Thema");
  const eco = { title: "(Junior) Consultant - Flora Fauna Habitat", topics: ["Environmental & Sustainability", "Consulting"] };
  assert.ok(pure - s(eco) >= 25); assert.ok(matchJob(job(eco), prefs).con.includes("Centres on environmental topics"));
  assert.ok(matchJob(job(eco), { ...prefs, fields: ["environment"] }).score > s(eco) + 30, "mit passendem Studium zählt sie voll");
  assert.ok(pure - s({ title: "Junior Consultant Lebensmittelrecht", topics: ["Legal", "Consulting"] }) >= 25);
});

test("Fachrichtung aus dem Titel: Fallen", () => {
  const t = (title) => tracksOf(job({ title, topics: [] })).title;
  assert.deepEqual(t("Salesforce Traineeprogramm"), ["tech"]);
  assert.deepEqual(t("Trainee Marketing Strategy"), ["marketing"]);
  assert.deepEqual(t("Trainee Strategie & Geschäftsentwicklung"), ["consulting"]);
  assert.deepEqual(t("Trainee in der Steuerberatung"), ["finance"]);
  assert.deepEqual(t("Trainee Data Engineering"), ["tech"]);
  assert.deepEqual(t("Trainee IT Security Operations"), ["tech"]);
  assert.deepEqual(t("Trainee Medizintechnik-Vertrieb"), ["sales"]);
});

test("Ohne Fach im Titel zählt das Hauptthema, allgemeine Themen zählen nicht", () => {
  const o = { title: "360° Trainee" }, p = { ...prefs, tracks: ["finance"] };
  const a = matchJob(job({ ...o, topics: ["Management & Leadership", "Finance & Accounting", "Consulting"] }), p).score, b = matchJob(job({ ...o, topics: ["Technology", "Consulting", "Finance & Accounting"] }), p).score;
  assert.ok(a - b >= 20);
  assert.equal(matchJob(job({ ...o, topics: ["Technology", "Sales", "Marketing", "Logistics", "Finance & Accounting"] }), p), null);
});

test("Rangliste: dieselbe Stelle auf Deutsch und Englisch nur einmal, wichtigste Richtung kommt vor", () => {
  const two = rank([job({ id: 1, title: "Trainee HR Business Partner", topics: ["Human Resources"] }), job({ id: 2, title: "Graduate Program HR", topics: ["Human Resources"], language: "English" })], { ...prefs, tracks: ["hr"] });
  assert.equal(two.length, 1);
  const many = Array.from({ length: 30 }, (_, i) => job({ id: i + 10, company: "Beratung " + i })), hr = Array.from({ length: 8 }, (_, i) => job({ id: i + 100, company: "Firma " + i, title: "Trainee HR", topics: ["Human Resources"], cities: ["Kiel"] }));
  const r = rank([...many, ...hr], { ...prefs, tracks: ["hr", "consulting"] });
  assert.equal(r.length, 20); assert.equal(r.filter((m) => m.track === "hr").length, 5);
});
