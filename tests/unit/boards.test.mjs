import test from "node:test";
import assert from "node:assert/strict";
import * as B from "../../supabase/functions/_shared/boardrules.ts";
import { BOARDS } from "../../supabase/functions/_shared/boardlist.ts";
import { matchJob } from "../../supabase/functions/_shared/jobmatch.ts";
import { jobOf } from "../../supabase/functions/_shared/radarrules.ts";

test("Board aus der Adresse einer Stelle", () => {
  const e = { "https://jobs.smartrecruiters.com/BoschGroup/744-x": "smartrecruiters:BoschGroup", "https://job-boards.eu.greenhouse.io/raisin/jobs/1": "greenhouse:raisin", "https://jobs.lever.co/finn/1": "lever:finn", "https://jobs.eu.lever.co/x-y/1": "levereu:x-y",
    "https://jobs.ashbyhq.com/enpal/1": "ashby:enpal", "https://mmg.recruitee.com/o/1": "recruitee:mmg", "https://oms.jobs.personio.com/job/1": "personio:oms.jobs.personio.com", "https://www.muster.de/jobs/1": "", "https://evil.com/jobs.lever.co/x": "", "quatsch": "", "https://boards.greenhouse.io/embed/job_app": "" };
  for (const [u, b] of Object.entries(e)) assert.equal(B.boardOf(u), b, u);
  assert.equal(new Set(BOARDS).size, BOARDS.length); assert.ok(BOARDS.every((b) => /^(smartrecruiters|greenhouse|lever|ashby|recruitee|personio|softgarden|teamtailor|dvinci):[\w.-]+$/.test(b)));
});

test("Nur Einstieg: Titel zählt sicher, sonst nur mit Beleg", () => {
  const k = (title, entry) => B.entryOf({ title, entry });
  for (const t of ["Trainee Finance (m/w/d)", "(Junior) Consultant", "Junior / Senior Consultant", "Absolvent Controlling", "Associate Consultant", "Praktikum Consulting", "Pflichtpraktikum Controlling", "Marketing Intern"]) assert.equal(k(t), "sure", t);
  for (const t of ["(Senior) Consultant", "Werkstudent Junior Team", "Schülerpraktikum Büro", "Quereinsteiger Labor", "Ausbildung Kauffrau", "Junior Talent Pool", "Head of Trainee Programs", "Controller"]) assert.equal(k(t), "", t);
  const w = (title, text) => B.entryOf({ title, text }); // Die Anzeige lädt Absolventen selbst ein
  assert.equal(w("Entwicklungsingenieur Mechatronik", "Du hast Maschinenbau studiert. Auch Berufseinsteiger sind willkommen."), "maybe"); assert.equal(w("Projektingenieur Energie", "Berufseinsteiger:innen, Absolvent:innen und erfahrene Ingenieur:innen sind willkommen"), "maybe");
  assert.equal(w("Entwicklungsingenieur", "Fünf Jahre Erfahrung im Maschinenbau"), ""); assert.equal(w("Senior Engineer", "Auch Berufseinsteiger"), "");
  assert.equal(k("Controller", true), "maybe"); assert.equal(k("Haustechniker", true) === "sure", false);
  // Kein Trainee oder Consultant im Titel nötig
  assert.equal(w("Controller", "Du hast studiert und erste Berufserfahrung im Controlling."), "maybe"); assert.equal(w("Referent Strategie", "0 bis 2 Jahre, Studium"), "maybe"); assert.equal(w("Analyst", "First professional experience is a plus"), "maybe");
  assert.equal(w("Controller", "Erste Erfahrung schön, mindestens 3 Jahre Berufserfahrung"), ""); assert.equal(w("Controller", "Mehrjährige Berufserfahrung, erste Praxis reicht nicht"), ""); assert.equal(w("Controller", "10-12 years"), "");
  assert.equal(w("Controller", "Seit 30 Jahren am Markt. Erste Berufserfahrung genügt."), "maybe"); assert.equal(w("Controller", "1-3 Jahre Berufserfahrung"), "maybe");
});

test("Orte: nur Deutschland", () => {
  assert.deepEqual(B.germanCities(["Berlin, Berlin, Germany; Frankfurt a. M."]), ["Berlin", "Frankfurt"]);
  assert.deepEqual(B.germanCities(["Muenchen"]), ["München"]);
  assert.deepEqual(B.germanCities(["Bad Homburg, Germany"]), ["Bad Homburg"]);
  assert.deepEqual(B.germanCities(["Remote, Germany"]), []);
  for (const p of ["Vienna, Austria", "London", "", "Amsterdam"]) assert.equal(B.germanCities([p]), null, p);
});

const XML = `<?xml version="1.0"?><workzag-jobs><position><id>1</id><subcompany>Muster &amp; Co GmbH</subcompany><office>Bonn</office><additionalOffices><office>Remote</office></additionalOffices><department>Consulting</department><name><![CDATA[Berater:in Finance]]></name>
<jobDescriptions><jobDescription><name>Deine Aufgaben</name><value><![CDATA[<ul><li>Du berätst Banken und die Kunden</li></ul>]]></value></jobDescription><jobDescription><name>Dein Profil</name><value><![CDATA[<p>Abgeschlossenes Studium und Excel, fließende Deutschkenntnisse, mail erika@muster.de</p>]]></value></jobDescription></jobDescriptions>
<employmentType>permanent</employmentType><seniority>entry-level</seniority><createdAt>2026-12-01T10:00:00+00:00</createdAt></position><position><id>2</id><office>Wien</office><name>Trainee</name><employmentType>trainee</employmentType></position></workzag-jobs>`;

test("Personio: lesen, Merkmale ableiten, keine Mailadresse, Ausland weg", async () => {
  const b = "personio:muster.jobs.personio.de", all = await B.readBoard(b, async () => XML), now = "2026-12-25T00:00:00.000Z";
  assert.equal(all.length, 2); assert.equal(B.rowFrom(b, all[1], "Muster", now), null);
  const r = B.rowFrom(b, all[0], all[0].company, now);
  assert.equal(r.source, "board:" + b); assert.equal(r.company, "Muster & Co GmbH"); assert.equal(r.url, "https://muster.jobs.personio.de/job/1"); assert.deepEqual(r.cities, ["Bonn"]);
  assert.deepEqual(r.facts.education, ["bachelor degree"]); assert.deepEqual(r.facts.skills, ["Excel"]); assert.match(r.facts.requirements, /^Languages: German\./); assert.ok(!JSON.stringify(r).includes("erika@"));
  assert.match(r.facts.tasks, /berätst Banken/);
  const m = matchJob(jobOf({ id: 5, ...r }), { tracks: ["cons"], cities: ["Bonn"], degree: "master", languages: ["German", "English"] });
  assert.ok(m.score >= 70, String(m.score));
  await assert.rejects(B.readBoard(b, async () => "<html></html>"), (e) => e.status === 404);
});

test("SmartRecruiters liest alle Seiten, Greenhouse und Recruitee stimmen", async () => {
  const seen = [], p = (i) => ({ id: "s" + i, name: "Trainee IT", company: { identifier: "Muster", name: "Muster" }, location: { city: "Köln" }, releasedDate: "2026-12-01T00:00:00Z" });
  const all = await B.readBoard("smartrecruiters:Muster", async (u) => { seen.push(u); const o = Number(new URL(u).searchParams.get("offset")); return { totalFound: 150, content: Array.from({ length: o ? 50 : 100 }, (_, i) => p(o + i)) }; });
  assert.equal(all.length, 150); assert.equal(seen.length, 2); assert.ok(all[0].detail.endsWith("/Muster/postings/s0"));
  assert.equal(B.detailText({ jobAd: { sections: { qualifications: { title: "Q", text: "<p>Studium</p>" } } } }), "Requirements\nStudium");
  assert.equal(B.detailText({ content: "&lt;p&gt;A &amp;amp; B&lt;/p&gt;" }), "A & B");
  const [o] = await B.readBoard("recruitee:m", async () => ({ offers: [{ id: 1, title: "Junior Controller", company_name: "M", careers_url: "https://m.recruitee.com/o/1", status: "published", published_at: "2026-12-01 10:00:00 UTC", locations: [{ city: "Hamburg", country_code: "DE" }], requirements: "<p>Studium</p>" }] }));
  assert.equal(o.posted, "2026-12-01T10:00:00.000Z"); assert.deepEqual(B.germanCities(o.places), ["Hamburg"]);
  await assert.rejects(B.readBoard("quatsch:x", async () => ({})));
});

test("Massenanzeigen fluten den Bestand nicht", () => {
  const many = ["Essen", "Köln", "Bonn", "Kiel", "Ulm", "Trier"].map((c, i) => ({ id: String(i), title: `Trainee Projektmanagement (m/w/d) in ${c}` }));
  assert.equal(B.trim(many).length, 4); assert.equal(B.trim([...many, { id: "x", title: "Trainee Finance" }]).length, 5);
});

test("softgarden: Board aus beiden Adressen, Liste gelesen", async () => {
  assert.equal(B.boardOf("https://wavestone.softgarden.io/job/1/x"), "softgarden:wavestone"); assert.equal(B.boardOf("https://wavestone.career.softgarden.de/jobs/1/x"), "softgarden:wavestone");
  const item = (id, title, c, l) => ({ item: { "@type": "JobPosting", title, url: "https://m.career.softgarden.de/jobs/" + id, datePosted: "2026-12-15T10:00:00+01:00", identifier: { name: "Muster AG", value: id }, hiringOrganization: { "@id": "x" }, description: "<p>Studium</p>", jobLocation: { address: { addressLocality: l, addressCountry: c } } } });
  const all = await B.readBoard("softgarden:m", async (u) => { assert.equal(u, "https://m.career.softgarden.de/jobs.feed.json"); return { dataFeedElement: [item(1, "Trainee Vertrieb", "DE", "Marl"), item(2, "Trainee", "CH", "Bern"), {}] }; });
  const rows = all.map((p) => B.rowFrom("softgarden:m", p, p.company, "2026-12-25T00:00:00.000Z"));
  assert.equal(all.length, 2); assert.deepEqual(rows[0].cities, ["Marl"]); assert.equal(rows[0].company, "Muster AG"); assert.equal(rows[1], null);
  await assert.rejects(B.readBoard("softgarden:m", async () => ({})), (e) => e.status === 404);
});

test("Teamtailor und d.vinci: Board aus der Adresse, Liste gelesen", async () => {
  assert.equal(B.boardOf("https://muster.teamtailor.com/jobs/1-x"), "teamtailor:muster"); assert.equal(B.boardOf("https://muster.dvinci-hr.com/de/jobs/5/x"), "dvinci:muster.dvinci-hr.com");
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Controller</title><description>&lt;p&gt;Studium, erste Berufserfahrung&lt;/p&gt;</description><pubDate>Thu, 12 Nov 2026 13:57:12 +0100</pubDate><link>https://muster.teamtailor.com/jobs/1</link><guid>g1</guid><company_name>Muster</company_name><tt:locations><tt:location><tt:city>Bonn</tt:city><tt:country>Germany</tt:country></tt:location></tt:locations></item></channel></rss>`;
  const [t] = await B.readBoard("teamtailor:muster", async () => rss), r = B.rowFrom("teamtailor:muster", t, t.company, "2026-12-27T00:00:00.000Z");
  assert.deepEqual([r.title, r.company, r.cities, r.source_id], ["Controller", "Muster", ["Bonn"], "g1"]);
  const [d] = await B.readBoard("dvinci:muster.dvinci-hr.com", async () => [{ id: 5, position: "Trainee Finanzen", jobPublicationURL: "https://muster.dvinci-hr.com/de/jobs/5/x", startDate: "2026-12-01T00:00:00Z", profile: "<p>Studium</p>", jobOpening: { company: { name: "Muster SE" }, location: "Essen", locations: [{ name: "Zentrale", address: { city: "Essen", country: { name: "Deutschland" } } }] } }]);
  const q = B.rowFrom("dvinci:muster.dvinci-hr.com", d, "Muster", "2026-12-27T00:00:00.000Z");
  assert.deepEqual([q.title, q.cities, q.source_id], ["Trainee Finanzen", ["Essen"], "5"]); assert.equal(d.company, "Muster SE");
  await assert.rejects(B.readBoard("teamtailor:x", async () => "<html></html>"), (e) => e.status === 404);
});
