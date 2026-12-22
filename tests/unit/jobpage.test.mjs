import test from "node:test";
import assert from "node:assert/strict";
import { cleanMarkdown, itemprop, itempropPlace, looksLikeJob, normJobUrl, renderedPage } from "../../supabase/functions/_shared/jobpage.ts";

test("Adressen aus Trefferlisten führen zur einzelnen Anzeige", () => {
  const cases = {
    "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4504557357&start=24": "https://www.linkedin.com/jobs/view/4504557357",
    "https://de.linkedin.com/jobs/view/trainee-m-w-d-controlling-at-strabag-4504557357?trk=x": "https://www.linkedin.com/jobs/view/4504557357",
    "https://de.indeed.com/jobs?q=trainee&l=Berlin&vjk=0a1b2c3d4e5f6071": "https://de.indeed.com/viewjob?jk=0a1b2c3d4e5f6071",
    "https://qiagen.wd502.myworkdayjobs.com/de-DE/QIAGEN/details/Finance-Intern_JR00001262?q=finance": "https://qiagen.wd502.myworkdayjobs.com/de-DE/QIAGEN/job/Finance-Intern_JR00001262",
    "https://facturee.jobs.personio.com/job/2932027?language=de": "https://facturee.jobs.personio.com/job/2932027?language=de",
  };
  for (const [a, b] of Object.entries(cases)) assert.equal(normJobUrl(a), b);
});

test("Anzeige wird von Menü, Cookie-Hinweis und Anmeldeseite unterschieden", () => {
  const pad = "Wir sind ein Team mit viel Freude an der Arbeit. ".repeat(20);
  assert.ok(looksLikeJob("Deine Aufgaben Reporting. Dein Profil Studium. " + pad));
  assert.ok(looksLikeJob("Responsibilities close the books. Requirements degree in finance. " + pad));
  assert.ok(!looksLikeJob("Cookies akzeptieren. Anmelden. Jobs suchen. " + pad));
  assert.ok(!looksLikeJob("Aufgaben und Profil, aber viel zu kurz"));
});

test("Markdown behält den Wortlaut und verliert Menü, Bilder und Linkziele", () => {
  const body = "# Trainee (m/w/d)\n\n## Aufgaben\n* " + "Du unterstützt das Controlling. ".repeat(40) + "\n[Jetzt bewerben](https://x.de/a_(b)?c=1)";
  const t = cleanMarkdown("[Home](https://x.de)\n![Logo](https://x.de/l.png)\n" + body);
  assert.ok(t.startsWith("# Trainee (m/w/d)"));
  assert.ok(t.endsWith("Jetzt bewerben"));
  assert.ok(!t.includes("https://"));
});

test("Seite im Browser laden: Text, Fehler und fehlender Schlüssel", async (t) => {
  assert.deepEqual(await renderedPage("https://x.de", undefined), { text: "", why: "render: no key" });
  const f = t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ results: [{ url: "https://x.de", title: "Trainee", full_content: "Aufgaben und Profil" }] })));
  assert.deepEqual(await renderedPage("https://x.de", "k"), { text: "Trainee\nAufgaben und Profil", why: "render 200, text 19" });
  f.mock.mockImplementation(async () => new Response("{}", { status: 402 }));
  assert.deepEqual(await renderedPage("https://x.de", "k"), { text: "", why: "render 402" });
});

test("SuccessFactors: Firma und Ort stehen im Attribut, nicht im folgenden Knopftext", () => {
  const sf = '<span itemprop="jobLocation" itemscope><span itemprop="address" itemscope><meta itemprop="streetAddress" content="Weissenhorn, DE, 89264"></span></span><meta itemprop="hiringOrganization" content="PERI"> <div><a>Jetzt bewerben »</a></div><span itemprop="title" class="x">Werkstudent Controlling</span>';
  assert.equal(itemprop(sf, "hiringOrganization"), "PERI");
  assert.equal(itemprop(sf, "title"), "Werkstudent Controlling");
  assert.equal(itempropPlace(sf), "Weissenhorn, DE");
  assert.equal(itemprop("<meta itemprop=\"name\"><b>Jetzt bewerben</b>", "name"), "");
  assert.equal(itempropPlace('<span itemprop="addressLocality">Ludwigshafen</span>'), "Ludwigshafen");
});
