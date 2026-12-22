import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

// Job description immer auf Englisch: nicht englische Anzeigen brauchen einen kleinen Aufruf, englische keinen, alte Daten bleiben unverändert.
const TODAY = new Date().toISOString().slice(0, 10);
const PROFILE = { "meta/profile": { name: "Test Nutzer", done: true } };
const BASE = { company: "Acme", tab: "Acme", position: "Trainee Finance (m/w/d)", location: "Berlin", link: "https://example.com/job/1", category: "Trainee", prio: "B", phase: "merkliste", next: "", lastMove: TODAY, createdAt: TODAY, events: [], rounds: [], docs: [] };
const PENDING = { "apps/p1": { ...BASE, company: "example.com", position: "Being filled in", pending: true }, ...PROFILE };
const DE = { title: "Trainee Finance (m/w/d)", company: "Acme AG", location: "Berlin", intro: "Wir suchen dich für unser Team.",
  sections: [{ head: "Aufgaben", items: ["Du unterstützt das Controlling", "Du erstellst Berichte für die Leitung"] }, { head: "What we offer", items: ["30 days of vacation and a pension for you"] }] };
const EN = { "Wir suchen dich für unser Team.": "We are looking for you for our team.", Aufgaben: "Responsibilities", "Du unterstützt das Controlling": "You support the controlling team", "Du erstellst Berichte für die Leitung": "You prepare reports for the management" };
const STORED = { title: DE.title, location: "Berlin", intro: DE.intro, sections: DE.sections, src: BASE.link, at: TODAY + "T08:00:00.000Z" };

const google = async ({ tool, input }) => (tool === "web_fetch" && input.raw === "only" ? { results: [{ job: DE, via: "direct" }] } : undefined);
/** Gemini-Ersatz: übersetzt nach Wörterbuch und merkt sich die Eingaben. */
const translator = (seen) => async (b) => {
  const p = b.body.contents[0].parts[0].text, src = JSON.parse(p.slice(p.lastIndexOf("\n\n") + 2));
  seen.push(src);
  return JSON.stringify(Object.fromEntries(Object.entries(src).map(([k, v]) => [k, k === "lang" ? "de" : EN[v] ?? v])));
};
const openJob = async (page) => {
  await page.locator('[data-col="merkliste"] .card').click();
  await page.getByRole("button", { name: "Show description" }).click();
};

test("Neue deutsche Anzeige: Karte steht sofort, danach genau ein Aufruf nur mit den deutschen Teilen", async ({ page }) => {
  const seen = [];
  const { patches } = await mockBackend(page, { docs: PENDING, google, gemini: translator(seen) });
  await page.goto("/");
  await expect.poll(() => patches.filter((p) => p.patch.job).length, { timeout: 10_000 }).toBe(2);
  const [first, second] = patches.filter((p) => p.patch.job).map((p) => p.patch);
  expect(first).toMatchObject({ pending: false, company: "Acme", position: DE.title, job: { toEn: true } });
  expect(second.job).toMatchObject({ title: DE.title, lang: "de", en: true, intro: "We are looking for you for our team.", sections: [
    { head: "Responsibilities", items: ["You support the controlling team", "You prepare reports for the management"] }, DE.sections[1]] });
  expect(second.job.toEn).toBeUndefined();
  await page.waitForTimeout(2500);
  expect(seen).toHaveLength(1);
  expect(Object.values(seen[0])).toEqual(["", DE.intro, "Aufgaben", ...DE.sections[0].items]);
});

test("Übersetzung scheitert: Original bleibt, Knopf holt sie nach", async ({ page }) => {
  let ok = false; const seen = [], tr = translator(seen);
  const { patches } = await mockBackend(page, { docs: PENDING, google, gemini: async (b) => (ok ? tr(b) : "{}") });
  await page.goto("/");
  await expect.poll(() => patches.filter((p) => p.patch.job).length, { timeout: 10_000 }).toBe(1);
  await expect(page.locator("#toast")).toContainText("Filled in: Acme");
  await page.waitForTimeout(1000);
  ok = true;
  // Der Mock speichert nichts, deshalb steht der Stand nach dem Befüllen nur im Speicher der App
  await page.evaluate(async () => { const v = document.querySelector('script[src*="js/app.js"]').src.split("?")[1]; const { S } = await import("/js/core/state.js?" + v); Object.assign(S.apps.get("p1"), { pending: false, company: "Acme" }); });
  await openJob(page);
  await expect(page.locator("#dJob")).toContainText("Du unterstützt das Controlling");
  await page.getByRole("button", { name: "Translate to English" }).click();
  await expect(page.locator("#dJob")).toContainText("You support the controlling team");
  await expect(page.getByRole("button", { name: "Translate to English" })).toHaveCount(0);
  await expect(page.locator("#dJob")).toContainText("translated to English");
});

test("Ausstehende Übersetzung wird beim Öffnen einmal nachgeholt", async ({ page }) => {
  const seen = [];
  const { patches } = await mockBackend(page, { docs: { "apps/p1": { ...BASE, job: { ...STORED, toEn: true } }, ...PROFILE }, gemini: translator(seen) });
  await page.goto("/");
  await openJob(page);
  await expect(page.locator("#dJob")).toContainText("You support the controlling team");
  expect(seen).toHaveLength(1);
  expect(patches.filter((p) => p.patch.job)).toHaveLength(1);
});

test("Früher gespeicherte deutsche Anzeige bleibt unverändert, bis man den Knopf drückt", async ({ page }) => {
  const seen = [];
  const { patches } = await mockBackend(page, { docs: { "apps/p1": { ...BASE, job: STORED }, ...PROFILE }, gemini: translator(seen) });
  await page.goto("/");
  await openJob(page);
  await expect(page.locator("#dJob")).toContainText("Du unterstützt das Controlling");
  await page.waitForTimeout(1500);
  expect(seen).toHaveLength(0);
  expect(patches.filter((p) => p.patch.job)).toHaveLength(0);
  await page.getByRole("button", { name: "Translate to English" }).click();
  await expect(page.locator("#dJob")).toContainText("You support the controlling team");
});

test("Neu laden übersetzt vor dem Speichern", async ({ page }) => {
  const seen = [];
  const { patches } = await mockBackend(page, { docs: { "apps/p1": { ...BASE, job: STORED }, ...PROFILE }, google, gemini: translator(seen) });
  await page.goto("/");
  await openJob(page);
  await page.getByRole("button", { name: "Reload from the posting" }).click();
  await expect(page.locator("#dJob")).toContainText("You support the controlling team");
  const saved = patches.filter((p) => p.patch.job);
  expect(saved).toHaveLength(1);
  expect(saved[0].patch.job.sections[0].head).toBe("Responsibilities");
});
