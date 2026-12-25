// Ladezeichen in den Settings, verständliche Gründe auf der Karte, Mental math und feste Texte im Briefing auf Englisch
import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

const DONE = { "meta/profile": { name: "Test Person", city: "Berlin", done: true } };
const JOB = { company: "Acme", position: "Analyst", phase: "interviews", prio: "A", category: "Trainee", rounds: [], events: [], notes: "", createdAt: "2026-12-01" };
const GERMAN = /[äöüÄÖÜß]|\b(ist|sind|und|dann|also|mal|von|durch|Null|Nullen|Rest|Probe|Ergebnis|Zahlen?|stellig)\b/;

test("Settings öffnen sofort, auch wenn Google noch nicht geantwortet hat", async ({ page }) => {
  let answer; const wait = new Promise((r) => { answer = r; });
  await mockBackend(page, { docs: { ...DONE, "apps/a1": JOB }, google: async ({ tool }) => { if (tool === "status") { await wait; return { connected: true, calendar: true, gmail: true, docs: false }; } return undefined; } });
  await page.goto("/");
  await expect(page.locator(".card, .mrow").first()).toBeVisible();
  await page.locator("#setupBtn").click();
  const d = page.locator("#stDrawer");
  await expect(d).toBeVisible({ timeout: 1000 });
  await expect(d.locator(".pfoot")).toHaveCount(1);
  await d.getByRole("tab", { name: "Google" }).click();
  await expect(d.getByText("Checking your Google connection")).toBeVisible();
  await expect(d.locator(".pfoot")).toHaveCount(0);
  await d.getByRole("tab", { name: "Profile" }).click();
  await d.getByPlaceholder("First and last name").fill("Neuer Name");
  answer();
  await expect(d.getByText("Checking your Google connection")).toHaveCount(0);
  await expect(d.getByPlaceholder("First and last name")).toHaveValue("Neuer Name"); // die späte Antwort stört das Tippen nicht
  await d.getByRole("tab", { name: "Google" }).click();
  await expect(d.getByText("What the app reads")).toBeVisible();
  await expect(d.getByRole("button", { name: "More actions" })).toBeVisible();
});

test("Settings: Google nicht erreichbar heißt nicht, dass Google getrennt ist", async ({ page }) => {
  let down = true;
  await mockBackend(page, { docs: { ...DONE, "apps/a1": JOB }, google: async ({ tool }) => { if (tool !== "status") return undefined; if (down) return { __error: { error: "google_down", status: 502 } }; return { connected: true, calendar: true, gmail: false, docs: false }; } });
  await page.goto("/");
  await expect(page.locator(".card, .mrow").first()).toBeVisible();
  await page.locator("#setupBtn").click();
  const d = page.locator("#stDrawer");
  await d.getByRole("tab", { name: "Google" }).click();
  await expect(d.getByText("Google could not be checked right now")).toBeVisible();
  await expect(d.getByRole("button", { name: "Connect Google" })).toHaveCount(0);
  down = false;
  await d.getByRole("button", { name: "Try again" }).click();
  await expect(d.getByText("What the app reads")).toBeVisible();
});

test("Settings während des Ladens schließen und wieder öffnen", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await mockBackend(page, { docs: { ...DONE, "apps/a1": JOB }, google: async ({ tool }) => { if (tool !== "status") return undefined; await new Promise((r) => setTimeout(r, 700)); return { connected: false }; } });
  await page.goto("/");
  await expect(page.locator(".card, .mrow").first()).toBeVisible();
  await page.locator("#setupBtn").click();
  await expect(page.locator("#stDrawer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#stDrawer")).toHaveCount(0);
  await page.locator("#setupBtn").click();
  await page.locator("#stDrawer").getByRole("tab", { name: "Google" }).click();
  await expect(page.locator("#stDrawer").getByRole("button", { name: "Connect Google" })).toBeVisible();
  await expect(page.locator("#stDrawer")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("Alte technische Gründe auf der Karte werden verständlich", async ({ page }) => {
  await mockBackend(page, { docs: { ...DONE, "apps/a1": { ...JOB, phase: "merkliste", link: "https://x.example/1", position: "Not found: page could not be read: HTTP 403 upstream_error (parallel)" } } });
  await page.goto("/");
  const card = page.locator(".card").first();
  await expect(card).toContainText("Position not found, the page could not be read");
  await expect(card).not.toContainText("403");
  await card.click();
  await expect(page.locator("#dFail")).toBeVisible(); // die Hilfe zum Ausfüllen erscheint weiter
});

test("Mental math: Aufgaben, Arten und Rechenwege sind englisch", async ({ page }) => {
  await mockBackend(page, { docs: { ...DONE, "apps/a1": JOB } });
  await page.goto("/");
  await expect(page.locator(".card, .mrow").first()).toBeVisible();
  const seen = await page.evaluate(async () => {
    const out = [];
    document.getElementById("mathBtn").click();
    const g = (id) => document.getElementById("g-" + id);
    for (let l = 1; l <= 10; l++) {
      for (let i = 0; i < 24; i++) {
        out.push(g("badge").textContent, g("task").dataset.txt);
        g("ans").value = "-7"; g("form").requestSubmit();
        out.push(g("pen").textContent, g("steps").textContent);
        g("form").requestSubmit();
      }
      document.querySelectorAll('#g-ops button[data-d="1"]').forEach((b) => b.click());
    }
    document.querySelectorAll("#g-grid .gc").forEach((b) => out.push(b.title));
    return out;
  });
  expect(seen.length).toBeGreaterThan(900);
  expect(seen.filter((t) => GERMAN.test(t))).toEqual([]);
  expect(seen.filter((t) => /\d,\d{1,2}(?!\d)/.test(t))).toEqual([]); // kein Dezimalkomma mehr
});

test("Mental math versteht Punkt und Komma", async ({ page }) => {
  await mockBackend(page, { docs: { ...DONE, "apps/a1": JOB } });
  await page.goto("/");
  const r = await page.evaluate(async () => {
    const url = performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.includes("/features/math.js"));
    const { parse } = await import(url);
    return [["2,100", 2100], ["2.100", 2100], ["2100", 2100], ["2,5", 2.5], ["2.5", 2.5], ["2.125", 2.125], ["2,125", 2.125], ["14,286", 100 / 7, 0.1], ["0,125", 1], ["1,234,567", 1], ["1.234.567", 1], ["1,234.5", 1], ["1.234,5", 1], ["12 %", 12], ["−4", -4], ["1,2,3", 1], ["abc", 1], ["", 1]].map((a) => String(parse(...a)));
  });
  expect(r).toEqual(["2100", "2100", "2100", "2.5", "2.5", "2.125", "2.125", "14.286", "0.125", "1234567", "1234567", "1234.5", "1234.5", "12", "-4", "NaN", "NaN", "NaN"]);
});

test("Briefing: feste Gründe erscheinen auf Englisch, auch in alten Briefings", async ({ page }) => {
  const m = (reason) => ({ missing: true, reason });
  const briefing = { interviewer: m("Teillauf fehlgeschlagen rate_limited"), process: m("Keine Angabe gefunden"),
    interview: { format: { length: "30 Minuten", type: m("Keine Angabe mit Quelle gefunden"), case: m("Eigener Grund der KI"), language: "Deutsch" }, lookFor: m("Nicht belegbar"), roleNeeds: m("Keine Anzeige mit Link gespeichert"), questions: m("Nach Nachlauf nicht gefunden"), candidates: { summary: m("Zu wenige Berichte für drei Punkte"), reports: m("x") } },
    company: { about: "Text", hq: "Kiel", employees: m("Keine Angabe mit Quelle gefunden"), site: m("Kein Ort gespeichert"), kpis: [{ label: "Sales", unit: "bn", src: "https://a.example", values: [{ fy: 2024, v: 1.5 }, { fy: 2025, v: 1.75 }], growth: [null, 16.7] }], mix: m("Produktmix ohne belastbare Quelle oder Summe nicht rund 100"), news: m("Keine Meldung der letzten Monate gefunden") } };
  await mockBackend(page, { docs: { ...DONE, "apps/a1": { ...JOB, rounds: [{ name: "Interview 1", state: "next", prep: { status: "done", facts: {}, interviewers: [], notes: "", briefing } }] } } });
  await page.goto("/");
  await expect(page.locator(".card, .mrow").first()).toBeVisible();
  const url = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.includes("/features/prep.js")));
  await page.evaluate(async (u) => (await import(u)).openBriefing("a1", 0), url);
  const d = page.locator("#drawer");
  await expect(d).toContainText("Nothing found with a source");
  await expect(d).toContainText("Eigener Grund der KI"); // Texte der KI bleiben
  await expect(d).toContainText("No posting with a link saved");
  await expect(d).not.toContainText(/Keine |Nicht belegbar|Nachlauf|Zu wenige/);
  await d.getByRole("tab", { name: "Company" }).click();
  await expect(d).toContainText("1.75 bn");
  await expect(d).toContainText("+16.7 % vs prior year");
  await expect(d).toContainText("No news from the last months");
  await d.getByRole("tab", { name: "Interviewer" }).click();
  await expect(d).toContainText("This part of the research did not work");
});

test("Plan erkennt den Ablauf auch in englischen Briefings", async ({ page }) => {
  const S = "https://a.example/x", st = (label, types = []) => ({ label, minutes: 10, text: "Text", types: types.map((name) => ({ name })), src: S });
  const q = (text, category) => ({ text, category, level: 1, sure: true, srcs: [{ url: S }] });
  for (const last of ["Candidate questions", "Questions from the candidate", "Q&A"]) {
    const briefing = { interview: { questions: [q("Tell me about a time", "behavioral")] }, company: {}, process: { stages: [st("Welcome and introduction"), st("Main questions", ["behavioral", "situational"]), st(last)] } };
    const { patches } = await mockBackend(page, { docs: { ...DONE, "apps/a1": { ...JOB, rounds: [{ name: "Interview 1", state: "next", prep: { status: "done", facts: {}, interviewers: [], notes: "", briefing } }] } } });
    await page.goto("/");
    await expect(page.locator(".card, .mrow").first()).toBeVisible();
    const url = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.includes("/features/plan.js")));
    await page.evaluate(async (u) => (await import(u)).createPlan("a1", 0), url);
    await expect.poll(() => patches.findLast((p) => p.patch.rounds)?.patch.rounds[0].prep.plan?.topics.map((t) => t.cat)).toEqual(["intro", "behavioral", "situational", "ownq"]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});
