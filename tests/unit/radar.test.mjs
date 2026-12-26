import test from "node:test";
import assert from "node:assert/strict";
import { FIELD_KEYS } from "../../supabase/functions/_shared/fields.ts";
import * as R from "../../supabase/functions/_shared/radarrules.ts";

const x = (o = {}) => ({ id: 7, title: "Trainee Controlling (m/w/d)", organization: "Muster GmbH", url: "https://www.muster.de/jobs/7/?utm_source=a&gh_jid=5", date_posted: "2026-12-20T10:00:00.123", countries_derived: ["Germany"], cities_derived: ["Munich", "Hamburg", "Berlin"], ai_taxonomies_a: ["Finance & Accounting"], ai_hiring_manager_name: "Erika Muster", description_text: "Ansprechpartnerin Erika Muster", ...o });
const job = (o) => R.jobOf({ id: 1, ...R.rowOf(x(o), "2026-12-25T00:00:00Z") });

test("Zeile für shared_jobs: ohne Ansprechpartner, mit Firmenschlüssel, nur Deutschland und https", () => {
  const r = R.rowOf(x(), "n");
  assert.equal(r.company_key, "muster"); assert.equal(r.url_key, "muster.de/jobs/7?gh_jid=5"); assert.equal(r.posted_at, "2026-12-20T10:00:00.123Z");
  assert.ok(!JSON.stringify(r).includes("Erika")); assert.ok(!R.FIELDS.some((f) => /manager|description/.test(f)));
  for (const o of [{ countries_derived: ["Austria"] }, { url: "http://x.de/1" }, { url: "javascript:alert(1)" }, { title: "" }, { organization: null }]) assert.equal(R.rowOf(x(o), "n"), null);
});

test("Was als offline gilt, richtet sich nach der ältesten gelieferten Stelle", () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ posted_at: new Date(Date.UTC(2026, 11, 1 + (i % 20))).toISOString() }));
  assert.equal(R.goneSince(rows), "2026-12-02T00:00:00.000Z");
  assert.equal(R.goneSince(rows.slice(0, 10)), null, "eine kleine Lieferung blendet nichts aus");
});

test("Wünsche ohne KI aus Profil und CV, Unsinn der KI fällt weg", () => {
  const w = R.wishes({ text: "M.Sc. Finance, Deutsch Muttersprache, English C1", search: { roles: "Trainee Controlling, Strategy Consulting", locations: "München, Köln und remote in Germany" } });
  const g = R.guessPrefs(w);
  assert.deepEqual(g.cities, ["München", "Köln"]); assert.equal(g.degree, "master"); assert.deepEqual(g.languages, ["German", "English"]); assert.deepEqual(g.tracks, ["control", "cons"]);
  assert.deepEqual(R.guessPrefs({ ...w, cv: "English C1" }).languages, [], "nur eine Sprache genannt: nicht filtern");
  const c = R.cleanPrefs({ tracks: ["astrology", "finance", "control"], cities: "Bonn", degree: "phd", languages: [1, "German"] }, g);
  assert.deepEqual([c.tracks, c.cities, c.degree, c.languages], [["control"], g.cities, "master", ["German"]]);
  assert.deepEqual(R.cleanPrefs(null, g).tracks, g.tracks);
  assert.notEqual(R.hashOf(w), R.hashOf({ ...w, notes: "no audit" }));
});

test("KI-Urteil: Gedankenstriche stören die Anzeige nicht, Ausgelassenes behält die Regeln", () => {
  const m = (id) => ({ job: { ...job(), id }, score: 77, track: "finance", pro: ["Finance", "In Munich"], con: ["Asks for French"] });
  const [a, b, c] = R.applyJudge([m("1"), m("2"), m("3")], { jobs: [{ id: 1, score: 130, fits: "Your internship – same field.", watch: "" }, { id: "3", score: null, fits: "x" }] });
  assert.equal(a.score, 100); assert.equal(R.reason(a.pro, a.con), "+ Your internship, same field");
  assert.equal(b.score, 77); assert.equal(R.reason(b.pro, b.con), "+ Finance, In Munich − Asks for French"); assert.equal(c.score, 77);
  assert.equal(R.applyJudge([m("1")], null)[0].score, 77);
});

test("Eintrag im Radar: Wunschort zuerst, Art der Stelle", () => {
  const d = R.radarDoc({ job: job(), score: 80, pro: "a", con: "b" }, { tracks: ["control"], cities: ["Hamburg"] }, "2026-12-25");
  assert.equal(d.ort, "Hamburg, Munich and 1 more"); assert.equal(d.kategorie, "Traineeprogramm"); assert.equal(d.status, "Neu");
  assert.equal(R.radarDoc({ job: job({ title: "Junior Consultant", ai_taxonomies_a: [], cities_derived: ["Deutschlandsberg"] }), score: 80, pro: "a", con: "" }, { tracks: [] }, "x").ort, "Germany");
});

test("Die Auswahl des Nutzers geht vor dem, was die KI liest", () => {
  const w = R.wishes({ search: { roles: "Finance", pick: { areas: ["eng"], fields: ["mech"], like: ["Trainee Engineering"] } } }), p = R.cleanPrefs({ tracks: ["hr"], degree: "master" }, R.guessPrefs(w));
  assert.deepEqual([p.tracks, p.degree, p.pick.areas], [["mech"], "master", ["eng"]]);
  assert.ok(R.judgePrompt(w, []).includes("would apply to Trainee Engineering"));
  assert.equal(R.nothing(R.wishes({ search: { pick: {} } })), false, "gespeichert und alles offen zählt"); assert.equal(R.nothing(R.wishes({})), true); assert.equal(R.nothing(R.wishes({ text: "CV ".repeat(60), search: { roles: "HR" } })), true, "CV und alte Freitexte reichen nicht");
  assert.notEqual(R.hashOf(w), R.hashOf(R.wishes({ search: { roles: "Finance", pick: { areas: ["eng"] } } })));
});

test("Suchauftrag: gültige Menge und nicht nur Finance", () => {
  assert.ok(R.QUERY.limit >= 200 && R.QUERY.limit * 0.0025 + 0.1 <= 0.62, "Die Quelle verlangt mindestens 200, je Lauf sind höchstens 0,62 $ erlaubt");
  assert.equal(new Set(R.QUERY.titleSearch).size, R.QUERY.titleSearch.length);
  for (const t of ["Entwicklungsingenieur:*", "Junior Software:*", "Junior Supply Chain:*", "Junior Marketing:*", "Junior HR"]) assert.ok(R.QUERY.titleSearch.includes(t), t);
});

test("Die Suche wächst mit den gewählten Fächern, nicht mit den Kosten", () => {
  assert.deepEqual(R.queryFor([]), R.QUERY);
  const q = R.queryFor([["mech"], [], ["hr", "mech"], ["Mein Name ist Erika"]]);
  assert.equal(q.limit, R.QUERY.limit); assert.ok(R.QUERY.titleSearch.every((t) => q.titleSearch.includes(t)));
  assert.ok(q.titleSearch.includes("Projektingenieur:*") && q.titleSearch.includes("Recruiter:*") && !q.titleSearch.includes("Controller"));
  const all = R.queryFor(FIELD_KEYS.map((f) => [f])).titleSearch.map((t) => t.toLowerCase()); assert.equal(new Set(all).size, all.length); assert.ok(all.length > 150);
  assert.ok(!JSON.stringify(q).includes("Erika")); assert.equal(new Set(q.titleSearch).size, q.titleSearch.length);
});
