import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

// Recherche: je Teil genau ein Aufruf mit Google-Suche, keine Werkzeugschleife. Quellen, die nicht aus der Suche stammen, fallen raus.
const TODAY = new Date().toISOString().slice(0, 10);
const DOCS = {
  "meta/profile": { name: "Test Nutzer", done: true },
  "apps/g1": { company: "Gamma SE", tab: "Gamma", position: "Trainee Finance", phase: "interviews", prio: "A", lastMove: TODAY, events: [], rounds: [{ name: "Interview 1", prep: { interviewers: [{ name: "Anna Weber", role: "Head of Finance" }] } }] },
};
const G = "https://www.glassdoor.de/Interview/gamma-1.htm", R = "https://www.reddit.com/r/finance/gamma";
const ANS = {
  interviewer: { name: "Anna Weber", title: "Head of Finance", explain: "Leitet Finance.", seniority: 4, focus: ["Controlling"], path: ["Gamma, 2020 bis heute"], url: "https://gamma.com/team/weber", match: "sicher", matchWhy: "Firmenseite", srcs: [{ label: "Team", url: "https://gamma.com/team/weber", date: "" }] },
  interview: { format: { length: "45 min", type: "Video", case: "nein", language: "Deutsch" }, lookFor: [{ text: "Analytik", src: G }], roleNeeds: [{ text: "Excel", src: "https://erfunden.example/x" }],
    questions: Array.from({ length: 9 }, (_, n) => ({ text: "Frage " + n, category: "behavioral", level: 1, srcs: [{ label: "G", url: G, date: "2026-05" }] })),
    candidates: { summary: ["a", "b", "c"], reports: [{ src: "Glassdoor", role: "Trainee", country: "DE", date: "2026-05", excerpt: "freundlich", url: G }] } },
  process: { overview: "Zwei Runden.", stages: [1, 2, 3].map((n) => ({ label: "Schritt " + n, minutes: 10, text: "Text", types: [{ name: "behavioral", example: "Tell me", tip: "STAR", src: R }], src: R, check: { status: "confirmed", note: "ok", url: G } })),
    criteria: [{ name: "Werte", text: "Werte", src: "https://gamma.com/werte", check: { status: "unverified", note: "", url: "" } }], method: [{ name: "STAR", text: "STAR", src: R }], challenge: "Dünne Quellen.",
    facts: Array.from({ length: 6 }, (_, n) => ({ text: "Fakt " + n, src: R, kind: "reports" })) },
  company: { about: "Gamma macht Dinge.", hq: "Essen", site: "Essen", employees: { value: 1000, year: "2025", src: "https://gamma.com/ir" },
    kpis: ["Umsatz", "EBIT", "Wachstum"].map((l) => ({ label: l, unit: l === "Wachstum" ? "%" : "Mrd. EUR", values: [2021, 2022, 2023, 2024, 2025].map((y) => ({ fy: String(y), v: 1 + y - 2021 })), src: "https://gamma.com/ir" })),
    mix: [{ name: "A", share: 60 }, { name: "B", share: 40 }], mixSrc: "https://gamma.com/ir",
    news: Array.from({ length: 5 }, (_, n) => ({ title: "News " + n, date: "2026-11-0" + (n + 1), src: "Handelsblatt", why: "relevant", url: "https://www.handelsblatt.com/gamma-" + n })) },
};
const partOf = (p) => (p.includes("Nachlauf.") ? "check" : p.includes("Teil Interviewer") ? "interviewer" : p.includes("Teil Interview.") ? "interview" : p.includes("Teil Ablauf") ? "process" : p.includes("Teil Firma") ? "company" : "check");

test("Recherche: vier Teile mit je einem Aufruf, nicht belegte Quellen fallen raus", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const parts = []; let ai = 0;
  await mockBackend(page, {
    docs: DOCS,
    google: async ({ server, tool, input }) => {
      if (server === "Parallel Search" && tool === "web_research") {
        expect(input.resolve).toBe(true);
        const p = partOf(input.input); parts.push(p);
        return { answer: JSON.stringify(ANS[p] || {}), queries: ["gamma " + p], results: [{ url: G }, { url: R }, { url: "https://www.handelsblatt.com/gamma-0" }] };
      }
      if (tool === "list_events") return { items: [] };
      return undefined;
    },
    gemini: async () => { ai++; return "{}"; },
  });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last", String(Date.now())));
  await page.goto("/");
  await expect(page.locator("body")).toContainText("Gamma");
  const v = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => s.includes("app.js")).split("?v=")[1]);
  const res = await page.evaluate(async (v) => { const m = await import("/js/features/research.js?v=" + v); return m.researchDry("g1", 0); }, v);
  expect(parts.sort()).toEqual(["check", "company", "interview", "interviewer", "process"]); // ein Nachlauf für die Lücke roleNeeds
  expect(res.calls).toBe(5); // vorher 20 bis 60 Aufrufe
  expect(ai).toBe(0); // keine Werkzeugschleife über die Funktion gemini
  const b = res.briefing;
  expect(b.interview.questions).toHaveLength(9);
  expect(b.interview.roleNeeds.missing).toBe(true); // erfundene Quelle entfernt, Liste als nicht gefunden markiert
  expect(b.company.kpis[0].src).toBe("https://gamma.com/ir"); // Quelle der Firma selbst bleibt
  expect(b.company.news.length).toBeGreaterThanOrEqual(1);
  expect(b.log.queries).toContain("gamma company");
  expect(errors).toEqual([]);
});

test("Recherche ohne Google-Suche: Trefferseiten einmal, Seiten in zwei kurzen Aufrufen lesen, dann je Teil auswerten", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const reads = []; let finds = 0; const parts = []; const prompts = {};
  await mockBackend(page, {
    docs: DOCS,
    google: async ({ server, tool, input }) => {
      if (server === "Parallel Search" && tool === "web_sources") return { wiki: ["https://en.wikipedia.org/wiki/Gamma"], news: [], search: [] };
      if (server === "Parallel Search" && tool === "web_research" && !input.urls) return { __error: { status: 429, error: "rate_limited" } };
      if (server === "Parallel Search" && tool === "web_research" && input.input.includes("Suchergebnisseiten")) {
        finds++; expect(input.urls.every((u) => u.startsWith("https://html.duckduckgo.com/html/?q="))).toBe(true);
        const qs = input.urls.map((u) => decodeURIComponent(u.split("?q=")[1]));
        const pick = (re, url, title) => qs.findIndex((q) => re.test(q)) + 1 > 0 ? [{ page: qs.findIndex((q) => re.test(q)) + 1, url, title }] : [];
        const hits = [...pick(/questions glassdoor/, G, "Glassdoor").map((h) => ({ ...h, snippet: "Candidates were asked why Gamma and to walk through a P&L case in round two" })), ...pick(/reddit/, R, "Reddit"), ...pick(/annual report/, "https://gamma.com/ir", "IR"), { page: 1, url: "https://html.duckduckgo.com/y.js?ad" }];
        const txt = JSON.stringify({ hits });
        return { answer: finds === 2 ? txt.slice(0, -5) : txt, results: [] }; // zweite Hälfte bricht ab, Treffer werden trotzdem gerettet
      }
      if (server === "Parallel Search" && tool === "web_research" && input.input.includes("Lies jede Seite oben")) {
        reads.push(input.urls);
        return { answer: input.urls.map((u) => u + "\n- Fakt").join("\n"), results: input.urls.map((u) => ({ url: u, status: "URL_RETRIEVAL_STATUS_SUCCESS" })), meta: input.urls.length };
      }
      if (server === "Parallel Search" && tool === "parallel_search") return input.objective.startsWith("Current job title") ? { results: [{ url: "https://de.linkedin.com/in/test-person", title: "Test Person LinkedIn", excerpts: ["Head of Controlling bei Gamma SE seit 2024"] }] } : { results: [{ url: "https://www.glassdoor.de/Interview/gamma-2.htm", title: "Gamma Interview", excerpts: ["Asked to present a business case"] }] };
      if (tool === "list_events") return { items: [] };
      return undefined;
    },
    gemini: async (b) => {
      const p = partOf(JSON.stringify(b.body.contents)); parts.push(p); prompts[p] = JSON.stringify(b.body.contents);
      const o = JSON.parse(JSON.stringify(ANS[p] || {}));
      if (p === "interview") o.questions.push({ text: "Erfundene Quelle", category: "behavioral", level: 1, srcs: [{ label: "G", url: "https://www.glassdoor.de/Interview/gamma-erfunden-E999.htm", date: "" }] });
      return JSON.stringify(o);
    },
  });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last", String(Date.now())));
  await page.goto("/");
  await expect(page.locator("body")).toContainText("Gamma");
  const v = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => s.includes("app.js")).split("?v=")[1]);
  const res = await page.evaluate(async (v) => { const m = await import("/js/features/research.js?v=" + v); return m.researchDry("g1", 0); }, v);
  expect(res.mode).toBe("read");
  expect(finds).toBe(3); // Trefferseiten einmal für alle Teile, in drei Gruppen
  expect(reads).toHaveLength(2); // zwei kurze Leseaufrufe
  expect(reads.flat()).toContain("https://en.wikipedia.org/wiki/Gamma");
  expect(reads.flat()).not.toContain(G); // Glassdoor sperrt den Seitenleser, der Kurztext aus der Trefferliste zählt
  expect(prompts.interview).toContain("walk through a P&L case");
  expect(prompts.interview).toContain("Asked to present a business case"); // Parallel Search liefert Erfahrungsberichte
  if (prompts.interviewer) expect(prompts.interviewer).toContain("Head of Controlling bei Gamma SE");
  expect(res.parallel).toBeGreaterThan(0);
  expect(reads.flat().some((u) => u.includes("y.js"))).toBe(false); // Werbetreffer fliegen raus
  expect(parts.filter((p) => p !== "check").sort()).toEqual(["company", "interview", "interviewer", "process"]);
  expect(res.briefing.interview.questions.filter((q) => q.srcs && q.srcs.length)).toHaveLength(9); // Glassdoor-Treffer mit Kurztext bleibt Quelle
  expect(JSON.stringify(res.briefing)).not.toContain("erfunden-E999"); // gleicher Host, aber nie gelesen: fliegt raus
  expect(errors).toEqual([]);
});

// Glassdoor leitet von .com auf .de um und behält den englischen Pfad: "Seite nicht gefunden". Links werden auf den deutschen Pfad umgeschrieben.
test("Briefing: Glassdoor-Links zeigen auf die deutsche Seite", async ({ page }) => {
  await mockBackend(page, { docs: DOCS });
  await page.goto("/");
  const v = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => s.includes("app.js")).split("?v=")[1]);
  const out = await page.evaluate(async (v) => { const m = await import("/js/features/prep.js?v=" + v); return [
    m.gdDe("https://www.glassdoor.com/Interview/Procter-and-Gamble-Finance-Manager-Interview-Questions-EI_IE544.0,18_KO19,34.htm"),
    m.gdDe("https://www.glassdoor.com/Reviews/Procter-and-Gamble-Reviews-E544.htm"),
    m.gdDe("https://www.kununu.com/de/x")]; }, v);
  expect(out).toEqual(["https://www.glassdoor.de/Vorstellungsgespräch/Procter-and-Gamble-Finance-Manager-Fragen-im-Vorstellungsgespräch-EI_IE544.0,18_KO19,34.htm", "https://www.glassdoor.de/Bewertungen/Procter-and-Gamble-Bewertungen-E544.htm", "https://www.kununu.com/de/x"]);
});
