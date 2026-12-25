import test from "node:test";
import assert from "node:assert/strict";
import { fromFeed, matchJob, rank } from "../../supabase/functions/_shared/jobmatch.ts";
import { AREAS, entryKind, FIELD_KEYS, fieldOf, LABEL } from "../../supabase/functions/_shared/fields.ts";
import { cityKey, km, placeOf } from "../../supabase/functions/_shared/geo.ts";
import { fits, pickOf, placesIn, wanted } from "../../supabase/functions/_shared/searchrules.ts";

const prefs = { tracks: ["cons"], cities: ["München"], degree: "master", languages: ["German", "English"], skills: ["Excel"], trainee: true };
const job = (o = {}) => ({ id: 1, title: "Junior Consultant (m/w/d)", company: "Muster GmbH", cities: ["Munich"], topics: ["Consulting"], skills: ["Excel"], education: ["bachelor degree"], language: "German", level: "0-2", arrangement: "Hybrid", requirements: "Fluency in German and English is required.", ...o });
const pick = (o) => ({ ...prefs, pick: pickOf({ pick: o }) });

test("Ortsnamen auf Deutsch und Englisch sind gleich, Zusätze stören nicht", () => {
  for (const [a, b] of [["München", "Munich"], ["Köln", "Cologne"], ["Düsseldorf", "Dusseldorf"], ["Frankfurt am Main", "Frankfurt"], ["Nürnberg", "Nuremberg"], ["Freiburg im Breisgau", "Freiburg"]]) assert.equal(cityKey(a), cityKey(b), a);
  assert.equal(placeOf("Esslingen am Neckar")?.[0], "Esslingen"); assert.equal(placeOf("Mülheim an der Ruhr")?.[0], "Mülheim"); assert.equal(placeOf("Giessen")?.[3], 5); assert.equal(placeOf("Voerde (Niederrhein)")?.[0], "Voerde"); assert.equal(placeOf("Atlantis"), undefined); assert.equal(placeOf(""), undefined);
  assert.ok(Math.abs(km(placeOf("München"), placeOf("Hamburg")) - 612) < 10);
});

test("Filialleitung, Pflege und Praktika erscheinen nicht, Bauleitung und Mechanical schon", () => {
  for (const title of ["Trainee zur Führungskraft - Filiale (m/w/d)", "Trainee zum/zur selbstständigen REWE-Kaufmann/-frau (m/w/d)", "Trainee Residenzleitung (m/w/d)", "Trainee Pflegedienstleitung", "Graduate Area Manager - bei Berlin", "Praktikum Consulting", "Intern Consulting", "Mechatroniker"]) assert.equal(matchJob(job({ title }), { ...prefs, tracks: [] }), null, title);
  for (const title of ["International Trainee Consulting", "Trainee Bauleitung", "Junior Mechanical Engineer", "Entwicklungsingenieur Mechatronik"]) assert.ok(matchJob(job({ title }), { ...prefs, tracks: [] }), title);
});

test("Zu viel Erfahrung, fremdes Fach und fehlende Sprache schließen aus", () => {
  assert.equal(matchJob(job({ level: "2-5" }), prefs), null);
  assert.equal(matchJob(job({ title: "Trainee Treasury", topics: ["Finance & Accounting"] }), prefs), null);
  assert.equal(matchJob(job(), { ...prefs, languages: ["English"] }), null);
  assert.deepEqual(matchJob(job({ requirements: "French is a plus. German required." }), prefs).con, ["Asks for French"]);
});

test("Ort, Abschluss und Thema wirken auf den Score und stehen in der Begründung", () => {
  const top = matchJob(job(), prefs);
  assert.ok(top.pro.includes(LABEL.cons) && top.pro.includes("In Munich") && top.pro.includes("Matches Excel"));
  const far = matchJob(job({ cities: ["Verl"] }), prefs);
  assert.ok(far.score < top.score && far.con.includes("Only in Verl"));
  assert.ok(matchJob(job({ cities: ["Garching bei München"] }), prefs).pro.some((x) => /^In Garching bei München, 1\d km from München$/.test(x)));
  assert.ok(matchJob(job({ education: ["postgraduate degree"] }), { ...prefs, degree: "bachelor" }).con.includes("Asks for a master's degree"));
  const other = matchJob(job({ topics: ["Healthcare"] }), prefs);
  assert.ok(other.score < top.score && other.con.includes("Mostly about Science and health"));
  assert.ok(matchJob(job({ cities: ["Deutschlandsberg"] }), prefs).con.includes("Location not stated"));
});

test("Rangliste ohne Doppelte, höchstens drei je Firma, Score höchstens 100", () => {
  const list = [job({ id: 1, cities: ["Verl"] }), job({ id: 2, company: "Muster" }), ...["A", "B", "C", "D"].map((x, i) => job({ id: 10 + i, title: `Trainee Consulting ${x}`, company: "Viele AG", skills: ["Excel", "Excel basics", "MS Excel"] }))];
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

test("Jedes Fach steht in genau einem Bereich", () => {
  const all = Object.values(AREAS).flatMap(([, f]) => f);
  assert.deepEqual([...all].sort(), [...FIELD_KEYS].sort()); assert.equal(new Set(all).size, 28);
});

test("Genau ein Fach je Titel: Tätigkeit vor Branche, Fallen", () => {
  const is = { "Trainee Marketing Strategy": "marketing", "Trainee Strategie & Geschäftsentwicklung": "strat", "Trainee in der Steuerberatung": "audit", "Trainee Data Engineering": "data", "Trainee IT Security Operations": "itsys", "Trainee Medizintechnik-Vertrieb": "sales", "Salesforce Traineeprogramm": "itsys",
    "Junior Consultant SAP": "itcons", "Junior Consultant Audit": "audit", "Junior Consultant": "cons", "Consultant - Flora Fauna Habitat": "env", "Junior Consultant Lebensmittelrecht": "law", "M&A Analyst": "deals", "Trainee Risikomanagement": "bank", "Junior Controller": "control", "Trainee Bauleitung": "build",
    "Junior Mechanical Engineer": "mech", "Elektroingenieur Netzanschluss": "elec", "Junior Software Engineer": "software", "Junior Einkäufer": "logi", "Junior Produktmanager": "product", "Junior Projektmanager": "pmx", "Trainee HR": "hr", "Personalreferent": "hr", "Trainee Public Affairs": "public", "Junior UX Designer": "creative", "Trainee Personalisierung Vertrieb": "sales", "Vertriebstrainee Agrar": "sales" };
  for (const [title, f] of Object.entries(is)) assert.equal(fieldOf({ title, topics: [] }).field, f, title);
  assert.equal(fieldOf({ title: "360° Trainee", topics: ["Finance & Accounting"] }).field, "rot"); assert.equal(entryKind("360° Trainee", "rot"), "rot"); assert.equal(entryKind("Junior Controller", "control"), "direct"); assert.equal(entryKind("Graduate Programme HR", "hr"), "trainee");
  assert.deepEqual(fieldOf({ title: "Specialist", topics: ["Logistics"] }), { field: "logi", by: "topic" }); assert.equal(fieldOf({ title: "Specialist" }).field, "");
});

test("Auswahl: Bereich zählt ganz, einzelne Fächer engen ein, Ausschluss gewinnt", () => {
  const w = (o) => wanted(pickOf({ pick: o }));
  assert.deepEqual(w({ areas: ["fin"] }), ["control", "audit", "bank", "deals"]);
  assert.deepEqual(w({ areas: ["fin", "cons"], fields: ["deals"] }), ["deals", "cons", "itcons"]);
  assert.deepEqual(w({ areas: ["fin"], no: ["audit"] }), ["control", "bank", "deals"]);
  assert.deepEqual(w({ areas: ["law"], no: ["law"] }), ["public", "edu"], "Fach und Bereich mit demselben Schlüssel");
});

test("Auswahl filtert hart: Fach, Ort mit Umkreis, Einstieg, Firma, Stelle", () => {
  const base = { areas: ["cons"], places: [{ n: "München", km: 25 }], remote: false }, m = (o, p = {}) => matchJob(job(o), pick({ ...base, ...p }));
  assert.ok(m()); assert.ok(m({ cities: ["Garching bei München"] })); assert.equal(m({ cities: ["Garching bei München"] }, { places: [{ n: "Munich", km: 0 }] }), null);
  assert.equal(m({ cities: ["Hamburg"] }), null); assert.ok(m({ cities: ["Hamburg"] }, { places: [{ s: 4 }] })); assert.ok(m({ cities: [] }), "ohne Ortsangabe bleibt sie drin"); assert.ok(m({ cities: ["DE - Bayern"] })); assert.equal(m({ cities: ["Baden-Baden"] }), null, "Stadt, kein Bundesland");
  assert.equal(m({ cities: ["Hamburg"], arrangement: "Remote" }), null); assert.ok(m({ cities: ["Hamburg"], arrangement: "Remote" }, { remote: true }));
  assert.equal(m({}, { entry: ["trainee"] }), null); assert.ok(m({}, { entry: ["direct"] }));
  assert.equal(m({}, { hide: ["Muster GmbH"] }), null); assert.equal(m({}, { skip: ["1"] }), null);
  assert.equal(m({ title: "Junior Consultant Audit" }), null); assert.equal(m({ title: "Junior Controller" }), null);
  assert.ok(m({ title: "360° Trainee" }).pro.includes("Rotation across areas")); assert.ok(m({ title: "Junior Controller" }, { words: ["controller"] }).pro.includes("Your own words are in the title"));
  assert.ok(m({ title: "Junior Controller" }, { areas: [], places: [] }), "nichts gewählt heißt alles"); assert.equal(m({ title: "Junior Controller" }, { areas: [], no: ["control"] }), null);
});

test("Auswahl aus dem Profil: Unbekanntes fällt weg, ohne Auswahl null", () => {
  assert.equal(pickOf({ roles: "Trainee" }), null); assert.equal(pickOf(undefined), null);
  const p = pickOf({ pick: { areas: ["fin", "x", "fin"], fields: "deals", places: [{ n: "Atlantis", km: 5 }, { n: "Köln", km: 9999 }, { s: 99 }, null, { s: 7 }], words: ["  a  ", 3], no: ["audit", "cons2"] } });
  assert.deepEqual([p.areas, p.fields, p.places, p.words, p.no, p.remote], [["fin"], [], [{ n: "Cologne", km: 200 }, { s: 7 }], ["a"], ["audit"], true]);
  assert.deepEqual(placesIn(["Bonn", "Berlin"], p.places), ["Bonn"]); assert.equal(fits(job(), "control", p), "", "Ort passt nicht");
});

test("Rangliste: dieselbe Stelle auf Deutsch und Englisch nur einmal, jeder gewählte Bereich kommt vor", () => {
  const two = rank([job({ id: 1, title: "Trainee HR Business Partner", topics: ["Human Resources"] }), job({ id: 2, title: "Graduate Program HR", topics: ["Human Resources"], language: "English" })], { ...prefs, tracks: ["hr"] });
  assert.equal(two.length, 1);
  const many = Array.from({ length: 30 }, (_, i) => job({ id: i + 10, company: "Beratung " + i })), hr = Array.from({ length: 8 }, (_, i) => job({ id: i + 100, company: "Firma " + i, title: "Trainee HR", topics: ["Human Resources"], cities: ["Kiel"] }));
  for (const tracks of [["hr", "cons"], ["cons", "hr"]]) { const r = rank([...many, ...hr], { ...prefs, tracks }); assert.equal(r.length, 20); assert.equal(r.filter((m) => m.track === "hr").length, 5); assert.ok(r.every((m, i) => !i || r[i - 1].score >= m.score)); }
  const rot = Array.from({ length: 12 }, (_, i) => job({ id: i + 200, company: "Haus " + i, title: "Management Trainee" }));
  assert.equal(rank(rot, prefs).length, 5, "Rotation füllt die Liste nicht auf"); assert.equal(rank(rot, { ...prefs, tracks: [] }).length, 12);
});
