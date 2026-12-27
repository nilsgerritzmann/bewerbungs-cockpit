// Zurück per Geste (features/back.js). page.goBack() ist dasselbe Ereignis wie Wischen vom Rand oder die Android-Geste.
import { test, expect } from "@playwright/test";
import { mockBackend, tab } from "./helpers.js";

const job = (company, phase) => ({ company, position: "Analyst", phase, prio: "B", location: "Berlin", country: "Germany", next: "", lastMove: "2026-01-01", rounds: [], events: [], docs: [] });
const DOCS = { "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } }, "apps/iv": job("Nord AG", "interviews") };
async function open(page, width = 390) {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); await page.setViewportSize({ width, height: 844 });
  await mockBackend(page, { docs: DOCS, google: ({ tool }) => (tool === "status" ? { connected: false } : {}) });
  await page.goto("/"); await expect(page.locator(width > 700 ? "#board" : "#mnav")).toBeVisible();
  return errors;
}
const depth = (page) => page.evaluate(() => history.state?.fj || 0);

test("Handy: Stelle, Blatt, Seite gehen nacheinander zurück, die App bleibt offen", async ({ page }) => {
  const errors = await open(page); await tab(page, "pipeline"); await page.locator('[data-open="iv"]').click(); await page.locator(".mphb").click();
  await expect.poll(() => depth(page)).toBe(3);
  await page.goBack(); await expect(page.getByRole("dialog", { name: "Move to" })).toHaveCount(0); await expect(page.locator("#dT")).toBeVisible();
  await page.goBack(); await expect(page.locator("#scrim")).toBeHidden(); await expect(page.locator("h1")).toHaveText("Pipeline");
  await page.goBack(); await expect(page.locator("h1")).toHaveText("Today"); expect(await depth(page)).toBe(0); expect(errors).toEqual([]);
});

test("Handy: Schließen mit dem Knopf räumt den Verlauf auf", async ({ page }) => {
  const errors = await open(page); await tab(page, "pipeline"); await page.locator('[data-open="iv"]').click(); await expect.poll(() => depth(page)).toBe(2);
  await page.locator("#dX").click(); await expect.poll(() => depth(page)).toBe(1);
  await tab(page, "radar"); await expect.poll(() => depth(page)).toBe(2); await page.goBack(); await expect(page.locator("#scrim")).toBeHidden(); await expect(page.locator("h1")).toHaveText("Pipeline");
  await tab(page, "today"); await expect.poll(() => depth(page)).toBe(0); expect(errors).toEqual([]);
});

test("Handy: in den Einstellungen erst zur Liste, dann raus", async ({ page }) => {
  const errors = await open(page); await page.locator("#setupBtn").click(); const d = page.locator("#stDrawer");
  await d.locator(".stgo, .strow button, button.strow").first().click(); await expect(d).not.toHaveClass(/\broot\b/);
  await page.goBack(); await expect(d).toHaveClass(/\broot\b/);
  await page.goBack(); await expect(d).toHaveCount(0); expect(await depth(page)).toBe(0); expect(errors).toEqual([]);
});

test("Rechner: Zurück im Browser schließt das Fenster", async ({ page }) => {
  const errors = await open(page, 1280); await page.locator('#board [data-open="iv"]').first().click(); await expect(page.locator("#dT")).toBeVisible();
  await page.goBack(); await expect(page.locator("#scrim")).toBeHidden(); expect(errors).toEqual([]);
});
