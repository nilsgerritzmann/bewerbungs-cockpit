import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

test("ohne Login erscheint die Anmeldeseite, nicht das Cockpit", async ({ page }) => {
  await mockBackend(page, { signedIn: false });
  await page.goto("/");
  await expect(page.locator("#loginPage")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/signed-out/);
});

test("mit Login lädt das Board mit den Bewerbungen in der richtigen Phase", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } } } });
  await page.goto("/");
  await expect(page.locator("#loginPage")).toHaveCount(0);
  await expect(page.locator('[data-col="beworben"] .card')).toContainText("Acme");
  await expect(page.locator('[data-col="merkliste"] .card')).toContainText("Beta");
  await expect(page.locator('[data-col="interviews"] .card')).toContainText("Gamma");
  expect(errors).toEqual([]);
});

test("Klick auf eine Karte öffnet den Detail-Drawer", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } } } });
  await page.goto("/");
  await page.locator('[data-col="beworben"] .card').click();
  await expect(page.locator("#scrim")).toHaveClass(/on/);
  await expect(page.locator("#drawer")).toContainText("Acme");
});

test("Einrichtungsassistent erscheint, wenn das Profil noch nicht fertig ist", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS } });
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "Setup" })).toBeVisible();
});

// Öffnet jede Hauptansicht und stellt sicher, dass dabei kein JS-Fehler auftritt.
// Fängt vor allem Umbau-Fehler (fehlende Importe, undeklarierte Variablen im Modul-Modus).
for (const [name, selector] of [
  ["Job-Radar", "#radarBtn"],
  ["Story-Katalog", "#storyBtn"],
  ["Mental-Math-Trainer", "#mathBtn"],
  ["Absagen-Archiv", "#archBtn"],
  ["Einstellungen", "#setupBtn"],
  ["Assistent", "#fab"],
]) {
  test(`Ansicht „${name}“ öffnet ohne JS-Fehler`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await mockBackend(page, { docs: { ...APPS, "apps/a9": { ...APPS["apps/a1"], company: "Nein AG", phase: "absage" }, "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } } } });
    await page.goto("/");
    await expect(page.locator('[data-col="beworben"] .card')).toBeVisible();
    if (["#storyBtn", "#mathBtn"].includes(selector)) await page.locator("#pracBtn").click();
    await page.locator(selector).click();
    await expect(page.locator(".scrim.on, #as:not([hidden])").first()).toBeVisible();
    await page.waitForTimeout(600);
    expect(errors).toEqual([]);
  });
}

test("Anmeldeseite: vier Bilder, jedes lädt, am Handy ausgeblendet", async ({ page }) => {
  await mockBackend(page, { signedIn: false });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/");
  await expect(page.locator(".lgdot")).toHaveCount(4);
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    await page.locator(".lgdot").nth(i).click();
    await expect.poll(() => page.locator(".lgshot").evaluate((x) => x.complete && x.naturalWidth)).toBe(1440);
    seen.add(await page.locator(".lgshot").getAttribute("src"));
  }
  expect(seen.size).toBe(4);
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator(".lgside")).toBeHidden();
});
