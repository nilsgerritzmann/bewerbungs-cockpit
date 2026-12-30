import test from "node:test";
import assert from "node:assert/strict";
import * as W from "../../web/js/core/search.js";
import { AREAS, entryKind, fieldOf, LABEL } from "../../supabase/functions/_shared/fields.ts";
import { GEO } from "../../supabase/functions/_shared/geo.ts";
import { fits, pickOf, wanted } from "../../supabase/functions/_shared/searchrules.ts";

W.setPlaces(GEO);
const pick = (o) => ({ ...W.empty(), ...o });

test("Oberfläche und Server haben dieselben Bereiche, Fächer und Namen", () => {
  assert.deepEqual(W.AREAS, JSON.parse(JSON.stringify(AREAS))); assert.deepEqual(W.LABEL, { ...LABEL });
});

test("Oberfläche und Server kommen bei jeder Auswahl zum selben Ergebnis", () => {
  const titles = ["Junior Consultant", "Trainee Controlling", "Trainee Audit", "Junior Mechanical Engineer", "Trainee Vertrieb", "360° Trainee", "Junior SAP Consultant", "Junior Jurist", "Spezialist", "Praktikum Controlling"], cities = [[], ["Munich"], ["Garching bei München", "Berlin"], ["Darmstadt"], ["Nirgendwo"]];
  const picks = [{}, { areas: ["cons"] }, { areas: ["fin", "eng"], fields: ["audit"], no: ["mech"] }, { areas: ["law"], no: ["law"] }, { words: ["sap"] }, { places: [{ n: "Munich", km: 25 }], remote: false }, { areas: ["cons"], places: [{ s: 5 }] }, { places: [{ n: "Frankfurt", km: 50 }, { n: "Berlin", km: 0 }] }, { entry: ["trainee"] }, { entry: ["intern"] }, { entry: ["rot"], areas: ["com"] }, { hide: ["Firma"] }, { skip: ["0"] }];
  let n = 0, yes = 0;
  for (const p of picks) for (const [i, title] of titles.entries()) for (const c of cities) for (const remote of [0, 1]) {
    const s = pick(p), { field } = fieldOf({ title }), a = W.fits([i, title, i % 2 ? "Firma" : "Andere", c, field, entryKind(title, field), remote], s), b = fits({ id: i, title, company: i % 2 ? "Firma" : "Andere", cities: c, arrangement: remote ? "Remote" : "" }, field, pickOf({ pick: s }));
    assert.equal(a, b, JSON.stringify([p, title, c, remote])); assert.deepEqual(W.wanted(s), wanted(pickOf({ pick: s }))); n++; if (a) yes++;
  }
  assert.ok(n > 1000 && yes > 200 && yes < n);
});

test("Orte: Umgangsname, Bundesland, deutsche Schreibweise, Unbekanntes", () => {
  const f = (q) => W.findPlaces(q)[0];
  assert.deepEqual(f("Rhein-Main"), [{ n: "Frankfurt", km: 50 }]); assert.deepEqual(f("NRW"), [{ s: 7 }]); assert.deepEqual(f("süddeutsch"), [{ s: 1 }, { s: 2 }]); assert.deepEqual(f("münch"), [{ n: "Munich", km: 30 }]); assert.deepEqual(W.findPlaces("Atlantis"), []); assert.deepEqual(W.findPlaces("a"), []);
});

test("Wörter werden zu Fächern", () => {
  const is = { "Trainee Controlling": ["control"], "Finance": AREAS.fin[1], "Beratung": AREAS.cons[1], "Maschinenbau": ["mech"], "M&A": ["deals"], "Vertrieb": ["sales"], "HR": ["hr"], "strategy consulting": ["cons"], "Business Analyst": ["cons"], "Astrologe": [], "Trainee": [], "": [] };
  for (const [q, l] of Object.entries(is)) assert.deepEqual(W.fieldsOf(q), l, q);
  assert.deepEqual(W.unwanted("kein Vertrieb, internationales Team, no Finance").map((x) => x.fields), [["sales"], AREAS.fin[1]]); assert.deepEqual(W.unwanted("Vertrieb, keine Reisen"), []);
  assert.ok(W.findFields("consult")[0].a === "cons" && W.findFields("wirtschaftsprüf").some((x) => x.f === "audit"));
});

test("Alte Freitexte: alles Erkannte wird Auswahl, der Rest bleibt stehen", () => {
  const s = W.fromText({ roles: "Trainee finance and controlling, Datenerzähler", industries: "Food", locations: "München, Rhein-Main, Atlantis, remote in Germany", mode: "hybrid", notes: "no pure audit, international team" });
  assert.deepEqual([s.areas, s.fields, s.words, s.no], [["fin"], [], ["Datenerzähler"], ["audit"]]); assert.deepEqual(s.places, [{ n: "Munich", km: 30 }, { n: "Frankfurt", km: 30 }], "ein Umkreis für alle");
  const mix = { places: [{ n: "Munich", km: 25 }, { s: 7 }, { n: "Frankfurt", km: 50 }] }; assert.equal(W.radius(mix), 50); assert.equal(W.radius({ places: [{ n: "Munich", km: 25 }] }), 30); assert.equal(W.radius({ places: [{ n: "Munich", km: 0 }] }), 0); assert.equal(W.radius({ places: [{ s: 7 }] }), 30);
  W.setRadius(mix, 0); assert.deepEqual(mix.places, [{ n: "Munich", km: 0 }, { s: 7 }, { n: "Frankfurt", km: 0 }]); W.addPlaces(mix, [{ n: "Berlin", km: 30 }]); assert.equal(mix.places[3].km, 0, "neuer Ort bekommt den eingestellten Umkreis");
  assert.match(W.placesShort(mix.places), /^Munich, .+, Frankfurt, Berlin$/); assert.match(W.placesShort([...mix.places, { n: "Leipzig", km: 0 }]), /^Munich, .+, Frankfurt and 2 more$/);
  for (const x of ["trainee programmes preferred", "Food", "hybrid", "place Atlantis", "no pure audit, international team"]) assert.ok(s.wish.includes(x), x);
  assert.deepEqual(W.fromText(undefined), W.empty()); assert.deepEqual(W.fromText({ locations: "Deutschland" }), W.empty());
  const t = W.toText(s); assert.equal(t.roles, "Finance, Datenerzähler"); assert.match(t.locations, /Munich and 30 km around/); assert.match(t.notes, /^no Audit and tax, /);
});

test("Ausschließen und Auswählen widersprechen sich nie", () => {
  const s = W.empty(); W.addField(s, "deals"); W.exclude(s, ["deals"]); assert.deepEqual([s.areas, s.fields, s.no, W.wantNames(s)], [["fin"], [], ["deals"], ["Finance"]]);
  W.exclude(s, AREAS.fin[1]); assert.deepEqual(s.areas, []); assert.deepEqual(W.noNames(s), ["Finance"]); W.addField(s, "bank"); assert.ok(!s.no.includes("bank")); W.addArea(s, "fin"); assert.deepEqual(s.no, []);
});

test("Ortsliste im Browser ist dieselbe wie auf dem Server, kleine Orte und Schreibweisen werden gefunden", async () => {
  const { readFile } = await import("node:fs/promises");
  const list = (await readFile(new URL("../../web/data/places.txt", import.meta.url), "utf8")).trim().split(";").map((x) => { const [n, a, o, s] = x.split("|"); return [n, +a, +o, +s]; });
  assert.deepEqual(list, GEO);
  for (const q of ["Künzelsau", "kunzelsau", "Kuenzelsau"]) assert.deepEqual(W.findPlaces(q)[0], [{ n: "Künzelsau", km: 30 }]);
  assert.deepEqual(W.findPlaces("Dotternh")[0], [{ n: "Dotternhausen", km: 30 }]); assert.equal(W.stateAt(48.14, 11.58), 2); assert.equal(W.stateAt(50.12, 8.68), 5);
});
