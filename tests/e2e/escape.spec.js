import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// Mehrere Escape-Handler hängen am document. Ihre Reihenfolge entscheidet, was bei Escape passiert.
// Sichert sie ab: Escape schließt erst das Termin-Popover, der Kalender bleibt ausgeklappt.
const pad = (n) => String(n).padStart(2, "0");
const d = new Date();
const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const EVENT = { id: "ev1", summary: "Interview Acme", start: { dateTime: `${day}T10:00:00` }, end: { dateTime: `${day}T11:00:00` } };

test.use({ viewport: { width: 1440, height: 900 } });

test("Escape: erst Popover schließen, dann Kalender einklappen", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockBackend(page, {
    docs: { ...APPS, "meta/profile": { name: "Test Nutzer", done: true } },
    google: async ({ tool }) => (tool === "list_events" ? { items: [EVENT] } : { results: [] }),
  });
  await page.goto("/");
  await expect(page.locator(".blk").first()).toBeVisible();
  await page.locator("#calExp").click();
  await expect(page.locator(".lay.cx")).toHaveCount(1, { timeout: 5000 });
  await page.locator(".blk").first().click();
  await expect(page.locator("#evPop")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#evPop")).toHaveCount(0);
  await expect(page.locator(".lay.cx")).toHaveCount(1); // Kalender bleibt ausgeklappt
  await page.keyboard.press("Escape");
  await expect(page.locator(".lay.cx")).toHaveCount(0, { timeout: 5000 });
  expect(errors).toEqual([]);
});
