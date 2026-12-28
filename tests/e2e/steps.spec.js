// Next steps auf Today (features/steps.js): feste Regeln, höchstens drei, das Dringendste zuerst, nie KI.
import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const job = (company, phase, moved = 0, o = {}) => ({ company, position: "Analyst", phase, prio: "B", location: "Berlin", country: "Germany", next: "", lastMove: iso(-moved), rounds: [], events: [], docs: [], ...o });
const round = (n, name = "Interview 1", prep = {}) => ({ rounds: [{ name, state: "next", prep: { facts: { date: iso(n) + "T10:00" }, ...prep } }] });
const ROUTINE = { "meta/profile": { name: "Test Nutzer", done: true } };
async function open(page, apps, { width = 1440, google = false } = {}) {
  const errors = []; let ai = 0; page.on("pageerror", (e) => errors.push(e.message)); await page.setViewportSize({ width, height: 900 });
  const docs = { ...ROUTINE }; for (const [k, v] of Object.entries(apps)) docs[k.includes("/") ? k : "apps/" + k] = v;
  await mockBackend(page, { docs, gemini: () => { ai++; return {}; }, google: ({ tool }) => (tool === "status" ? { connected: google, calendar: google, gmail: google } : tool === "list_events" ? { events: [] } : tool === "search_threads" ? { threads: [] } : {}) });
  await page.goto("/"); await expect(page.locator(width > 700 ? "#board" : "#mnav")).toBeVisible();
  return { errors, ai: () => ai, big: page.locator("#steps .nsbig"), rows: page.locator("#steps .nsrow") };
}

test("Reihenfolge nach Dringlichkeit, höchstens drei, jeder Schritt öffnet nur die Ansicht", async ({ page }) => {
  const s = await open(page, { q: job("Quiet GmbH", "beworben", 9), iv: job("Nord AG", "interviews", 2, round(2)), cl: job("Zeta KG", "anschreiben", 4), sv: job("Kappa AG", "merkliste", 5), of: job("Fresh AG", "beworben", 2) });
  await expect(s.big).toContainText("Nord AG · In 2 days"); await expect(s.big).toContainText("Prepare for Interview 1");
  await expect(s.rows).toHaveCount(2); await expect(s.rows.nth(0)).toContainText("Ask for an update"); await expect(s.rows.nth(0)).toContainText("Quiet GmbH · 9 days quiet"); await expect(s.rows.nth(1)).toContainText("Write cover letter");
  await s.big.click(); await expect(page.locator("#drawer h2").first()).toHaveText("Prepare interview 1"); await expect(page.getByRole("button", { name: "Start deep research" })).toBeVisible(); await page.keyboard.press("Escape");
  await expect(page.locator("#scrim")).toBeHidden(); await s.rows.nth(0).click(); await expect(page.locator("#stP h2")).toHaveText("Follow up?");
  await page.getByRole("button", { name: "I followed up" }).click(); await page.keyboard.press("Escape"); await expect(page.locator("#steps")).not.toContainText("Quiet GmbH");
  expect(s.ai()).toBe(0); expect(s.errors).toEqual([]);
});

const CASES = [
  ["Termin heute", job("X", "interviews", 1, round(0)), "Today", "Prepare for Interview 1"],
  ["Termin morgen, Briefing da", job("X", "interviews", 1, round(1, "Interview 2", { briefing: { interview: {} } })), "Tomorrow", "Go over Interview 2"],
  ["Termin gestern", job("X", "interviews", 1, round(-1)), "Yesterday", "Note how Interview 1 went"],
  ["Interview ohne Termin", job("X", "interviews", 1), "No date yet", "Prepare the interview"],
  ["Test mit Frist", job("X", "test", 1, { next: "Do the online test", nextDue: iso(3) }), "In 3 days", "Do the online test"],
  ["Angebot", job("X", "angebot", 1), "1 day open", "Review the offer"],
  ["Gespeichert", job("X", "merkliste", 3), "Saved 3 days ago", "Start your application"],
];
for (const [name, a, when, text] of CASES) test(`Regel: ${name}`, async ({ page }) => {
  const s = await open(page, { x: a }); await expect(s.big).toContainText("X · " + when); await expect(s.big).toContainText(text); await expect(s.rows).toHaveCount(0);
  await s.big.click(); await expect(page.locator("#scrim")).toBeVisible(); expect(s.ai()).toBe(0); expect(s.errors).toEqual([]);
});

const start = (o) => ({ v: 2, letter: { id: "l1", name: "Brief" }, ...o });
for (const [name, st, text] of [["angefangen", start({ status: "copied" }), "Finish cover letter"], ["fertig", start({ status: "done" }), "Check your cover letter"], ["heruntergeladen", start({ status: "done", got: true }), "Did you send it?"]])
  test(`Anschreiben ${name}`, async ({ page }) => { const s = await open(page, { x: job("X", "anschreiben", 1), "starts/x": st }); await expect(s.big).toContainText(text); });

for (const [name, a] of [["frisch beworben", job("X", "beworben", 3)], ["zu lange still", job("X", "beworben", 45)], ["Absage", job("X", "absage", 9)], ["Termin in drei Wochen", job("X", "interviews", 1, round(21))], ["offline", job("X", "merkliste", 9, { postingOffline: true })]])
  test(`Nichts zu tun: ${name}`, async ({ page }) => { const s = await open(page, { x: a }); await expect(page.locator("#steps")).toContainText("Nothing to do right now"); await expect(s.big).toHaveCount(0); });

test("Ohne Gmail volle Breite, mit Gmail daneben", async ({ page }) => {
  await open(page, { x: job("X", "beworben", 9) }); const lay = await page.locator(".lay").boundingBox(); expect((await page.locator(".pSteps").boundingBox()).width).toBeCloseTo(lay.width, 0); await expect(page.locator(".pSugg")).toBeHidden();
});

test("Handy: unter dem Tagesplan, leer ganz weg", async ({ page }) => {
  const s = await open(page, { x: job("X", "beworben", 9), y: job("Eine sehr lange Firma mit Namen GmbH & Co. KG", "anschreiben", 4) }, { width: 390 });
  await expect(s.big).toBeVisible(); expect((await page.locator(".pSteps").boundingBox()).y).toBeGreaterThan((await page.locator("#mDay").boundingBox()).y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await s.big.click(); await page.getByRole("button", { name: "I followed up" }).click(); await page.locator("#dX").click(); await expect(s.big).toContainText("Eine sehr lange"); expect(s.errors).toEqual([]);
});
test("Handy: ohne Schritte kein Bereich", async ({ page }) => { await open(page, { x: job("X", "beworben", 1) }, { width: 390 }); await expect(page.locator(".pSteps")).toBeHidden(); });
