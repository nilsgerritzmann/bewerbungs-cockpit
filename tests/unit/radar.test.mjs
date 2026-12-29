import test from "node:test";
import assert from "node:assert/strict";
import { TERMS } from "../../supabase/functions/_shared/terms.ts";
import { EMPLOYERS } from "../../supabase/functions/_shared/employers.ts";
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

test("Kurzprofil: ohne KI zählt, was im CV steht, Unsinn der KI fällt weg", () => {
  const cv = "M.Sc. Finance, Universität Köln\nPraktikum Controlling, Reporting in Excel und SAP\nDeutsch Muttersprache, English C1", g = R.guessCv(cv);
  assert.deepEqual([g.degree, g.languages, g.studies], ["master", ["German", "English"], ["business"]]); for (const t of ["Controlling", "Reporting", "Excel", "SAP"]) assert.ok(g.terms.includes(t), t);
  assert.deepEqual(R.guessCv("English C1").languages, [], "nur eine Sprache genannt: nichts daraus schließen"); assert.deepEqual(R.guessCv(""), { degree: "", languages: [], terms: [], studies: [] });
  const c = R.cleanCv({ degree: "phd", studies: ["astrology", "maths"], languages: [1, "German"], skills: [TERMS.indexOf("Audit") + 1, 9999, "0", null, "Python"] }, g);
  assert.deepEqual([c.degree, c.studies, c.languages], ["master", ["maths"], ["German"]]); assert.deepEqual(c.terms.slice(0, 2), ["Audit", "Python"]); assert.ok(c.terms.includes("SAP"), "Wörtliches bleibt");
  assert.deepEqual(R.cleanCv(null, g), g); assert.ok(R.cvPrompt(cv).includes("1 Excel; 2 PowerPoint")); assert.ok(R.cvPrompt("x".repeat(12000)).length < 16500, "der Aufruf bleibt klein");
});

test("Nur ein neuer CV wird neu gelesen, eine neue Auswahl nicht", () => {
  const h = (p) => R.hashOf([R.CV_V, R.wishes(p).cv]);
  assert.equal(h({ text: "CV", search: { pick: { areas: ["fin"] } } }), h({ text: "CV", search: { pick: { areas: ["eng"], places: [{ n: "Berlin", km: 50 }] } } })); assert.notEqual(h({ text: "CV" }), h({ text: "CV 2" }));
});

test("Eintrag im Radar: Wunschort zuerst, Art der Stelle", () => {
  const d = R.radarDoc({ job: job(), score: 80, pro: ["a – b", "c", "d", "e"], con: ["x"] }, { tracks: ["control"], cities: ["Hamburg"] }, "2026-12-25");
  assert.equal(d.ort, "Hamburg, Munich and 1 more"); assert.equal(d.kategorie, "Traineeprogramm"); assert.equal(d.status, "Neu"); assert.equal(d.einschaetzung, "+ a, b, c, d − x"); assert.equal(d.gefundenAm, "2026-12-25");
  assert.equal(R.radarDoc({ job: job({ title: "Junior Consultant", ai_taxonomies_a: [], cities_derived: ["Deutschlandsberg"] }), score: 80, pro: [], con: [] }, { tracks: [] }, "x").ort, "Germany");
});

test("Fächer kommen aus der Auswahl, ohne Auswahl wird nicht gesucht", () => {
  const p = R.prefsOf(R.wishes({ search: { pick: { areas: ["eng"], fields: ["mech"] } } }), R.guessCv("")); assert.deepEqual([p.tracks, p.pick.areas], [["mech"], ["eng"]]);
  assert.equal(R.nothing(R.wishes({ search: { pick: {} } })), false, "gespeichert und alles offen zählt"); assert.equal(R.nothing(R.wishes({})), true); assert.equal(R.nothing(R.wishes({ text: "CV ".repeat(60), search: { roles: "HR" } })), true, "CV und alte Freitexte reichen nicht");
});

test("Suchauftrag: gültige Menge, keine Titelwörter als Bedingung", () => {
  assert.ok(R.QUERY.limit >= 200 && R.QUERY.limit * 0.0025 + 0.1 <= 0.62, "Die Quelle verlangt mindestens 200, je Lauf sind höchstens 0,62 $ erlaubt");
  const q = R.openQuery();
  assert.equal(q.titleSearch, undefined); assert.deepEqual(q.aiExperienceLevelFilter, ["0-2"]); assert.ok(q.aiTaxonomiesPrimaryFilter.includes("Engineering") && !q.aiTaxonomiesPrimaryFilter.includes("Trades") && !q.aiTaxonomiesPrimaryFilter.includes("Logistics"));
  for (const t of q.titleExclusionSearch) assert.ok(!/trainee|consultant|graduate|junior/i.test(t), t);
  assert.equal(new Set(q.titleExclusionSearch).size, q.titleExclusionSearch.length);
});

test("Jeder zweite Lauf sucht große Arbeitgeber, zum gleichen Preis", () => {
  const q = R.bigQuery(); assert.equal(q.limit, R.QUERY.limit); assert.equal(q.titleSearch, undefined); assert.deepEqual(q.aiExperienceLevelFilter, ["0-2"]); assert.deepEqual(q.aiTaxonomiesPrimaryFilter, R.QUERY.aiTaxonomiesPrimaryFilter); for (const c of ["Siemens", "Allianz", "BMW", "KPMG", "Amazon"]) assert.ok(q.organizationSearch.includes(c), c);
  assert.equal(new Set(EMPLOYERS).size, EMPLOYERS.length); assert.ok(EMPLOYERS.every((c) => c === c.trim() && c)); assert.equal(new Set(q.titleExclusionSearch).size, q.titleExclusionSearch.length);
  assert.equal(R.nextRun("487 jobs"), "employers", "der erste Lauf nach dem Umbau"); assert.equal(R.nextRun("employers, 200 jobs"), "fields"); assert.equal(R.nextRun("fields, 200 jobs"), "employers"); assert.equal(R.runOf("employers, still running"), "employers");
});

test("Gratis gelesene Firmen werden nicht noch einmal bezahlt", () => {
  assert.deepEqual(R.without({ a: 1 }, ["Moss", "SIXT", "SIXT ", "", "AB"]), { a: 1, organizationExclusionSearch: ["SIXT", "Moss"] }); assert.deepEqual(R.without({ a: 1 }, []), { a: 1 }); assert.equal(R.without({}, Array.from({ length: 999 }, (_, i) => "Firma " + i)).organizationExclusionSearch.length, 60);
});

test("Entscheidungen werden je Stufe gezählt", () => {
  assert.deepEqual(R.tally([{ status: "In Job List", score: "90" }, { status: "Nicht relevant", score: "85" }, { status: "Nicht relevant", score: 70 }, { status: "In Job List", score: null }, { status: "Offline", score: 99 }]), [["Strong match", 1, 1], ["Good match", 0, 1], ["Worth a look", 1, 0]]);
});

test("Anfrage an die Quelle bleibt kurz und ohne Sonderzeichen", () => {
  assert.deepEqual(["K+S", "L'Oréal", "Procter & Gamble", "AUG. PRIEN Bauunternehmung (GmbH & Co. KG) - 10", "E.ON", "Coca-Cola", "Kleintierpraxis B&C GmbH", "Aircall.io, Inc."].map(R.plain), ["K S", "L Oréal", "Procter Gamble", "AUG. PRIEN Bauunternehmung GmbH Co. KG 10", "E.ON", "Coca-Cola", "Kleintierpraxis B C GmbH", "Aircall.io Inc."]);
  const big = R.bigQuery(["Generali Deutschland AG", "SAP SE"]); assert.equal(big.organizationExclusionSearch, undefined); assert.ok(!big.organizationSearch.includes("SAP")); assert.ok(big.organizationSearch.length > 150);
  for (const q of [big, R.without(R.openQuery(), Array.from({ length: 999 }, (_, i) => "Beispiel & Söhne (Süd) GmbH " + i))]) {
    for (const c of [...(q.organizationSearch ?? []), ...(q.organizationExclusionSearch ?? [])]) assert.match(c, /^[\p{L}\p{N}.\- ]+$/u);
    assert.ok(encodeURIComponent(JSON.stringify(q)).length < 8000, String(encodeURIComponent(JSON.stringify(q)).length));
  }
});

test("Ein Lauf ohne brauchbare Stelle ist erledigt, ein abgebrochener wird wiederholt", () => {
  for (const n of ["487 jobs", "employers, 200 jobs", "employers, nothing usable"]) assert.ok(R.settled(n), n);
  for (const n of ["employers, no usable jobs", "employers, started", "fields, run FAILED", ""]) assert.ok(!R.settled(n), n);
});
