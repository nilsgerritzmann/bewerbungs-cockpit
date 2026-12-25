import test from "node:test";
import assert from "node:assert/strict";
import { cityKey, fromFeed, matchJob, rank } from "../../supabase/functions/_shared/jobmatch.ts";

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
