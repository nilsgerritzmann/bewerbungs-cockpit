import test from "node:test";
import assert from "node:assert/strict";
import { clash, dirOf, jobKinds, pickTpl, roleText } from "../../web/js/features/lettertpl.js";

const st = (t, body = "Ich bewerbe mich.") => ({ subject: t ? { text: t } : null, body: [{ text: body }] });
const REWE = { id: "rewe", dir: "Inhouse consulting", about: "Bewerbung als Consultant im Inhouse Consulting", lang: "de" }, BASF = { id: "basf", dir: "Trainee", about: "Bewerbung als Trainee Supply Chain", lang: "de" }, MKT = { id: "mkt", dir: "Eventmanagement", about: "Bewerbung als Eventmanagerin", lang: "de" };
test("Richtung aus dem Betreff, sonst aus dem Einstieg", () => {
  assert.equal(dirOf(st(REWE.about)), "Inhouse consulting"); assert.equal(dirOf(st("Bewerbung um das Traineeprogramm Finance")), "Trainee"); assert.equal(dirOf(st("Bewerbung als Controller (m/w/d), Kennziffer 7")), "Controller"); assert.equal(dirOf(st("Application for the position of Data Analyst")), "Data Analyst");
  assert.equal(dirOf(st("", "hiermit bewerbe ich mich als Werkstudent.")), "Working student"); assert.equal(dirOf(st("")), "General"); assert.equal(roleText("Bewerbung auf die Stelle als Referentin Kommunikation"), "Referentin Kommunikation");
});
test("Die passende Vorlage gewinnt, auch wenn eine andere neuer ist", () => {
  const p = (position, job) => pickTpl([REWE, BASF, MKT], { position, job }, "de");
  assert.deepEqual(p("Trainee Logistik (m/w/d)"), { id: "basf", hit: true }); assert.equal(p("Junior Managers Program").id, "basf"); assert.equal(p("Inhouse Consultant").id, "rewe"); assert.equal(p("Eventmanager").id, "mkt"); assert.deepEqual(p("Bäcker"), { id: "rewe", hit: false });
  assert.equal(p("Einstieg bei Bosch", { sections: [{ head: "Das Traineeprogramm", items: ["Als Trainee lernst du alles kennen"] }] }).id, "basf"); assert.equal(pickTpl([], {}), null);
});
test("Andere Stellenart nur, wenn beide Seiten eine nennen", () => {
  assert.equal(clash(REWE.about, { position: "Trainee Einkauf" }), true); assert.equal(clash(REWE.about, { position: "Trainee Inhouse Consulting" }), false); assert.equal(clash(REWE.about, { position: "Controller" }), false); assert.deepEqual(jobKinds({ position: "Internal Auditor" }), []);
});
