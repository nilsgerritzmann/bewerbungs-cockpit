// Google-Verbindung: Texte und Bildanleitung je nach Stand, fehlende Häkchen nach der Rückkehr.
import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

const status = (calendar, gmail, docs) => ({ connected: calendar || gmail || docs, calendar, gmail, docs });
const open = async (page, st, { done = true, url = "/", parts = null } = {}) => {
  if (parts) await page.addInitScript((p) => sessionStorage.setItem("googleParts", JSON.stringify(p)), parts);
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done } }, google: (q) => (q.tool === "status" ? st : {}) });
  await page.goto(url);
};
const settings = async (page) => { await page.click("#setupBtn"); await page.locator("#stDrawer").getByText("Google", { exact: true }).first().click(); };

test("Einstellungen: nichts verbunden zeigt die Bildanleitung offen", async ({ page }) => {
  await open(page, status(false, false, false)); await settings(page);
  await expect(page.getByText("One sign in connects Calendar, Gmail and Google Docs")).toBeVisible();
  await expect(page.getByText("Tick Calendar, Gmail and Documents")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Google", exact: true })).toBeVisible();
});

test("Einstellungen: ältere Verbindung ohne Docs weist darauf hin", async ({ page }) => {
  await open(page, status(true, true, false)); await settings(page);
  await expect(page.getByText("Google Docs is still missing")).toBeVisible();
  await expect(page.locator("#stDrawer").getByRole("button", { name: /onnect/ }).filter({ visible: true })).toHaveCount(1); // ein Knopf für alle Dienste
});

test("Einstellungen: alles verbunden klappt die Anleitung zu", async ({ page }) => {
  await open(page, status(true, true, true)); await settings(page);
  await expect(page.getByRole("button", { name: "Reconnect Google" })).toBeVisible();
  await expect(page.getByText("Tick Calendar, Gmail and Documents")).toBeHidden();
});

test("Rückkehr mit fehlendem Häkchen nennt den Dienst", async ({ page }) => {
  await open(page, status(true, false, true), { url: "/?google=connected", parts: ["calendar", "gmail", "docs"] });
  await expect(page.getByText("Gmail is not connected. Connect again and tick every box at Google.")).toBeVisible();
});

test("Rückkehr nach einem einzelnen Dienst meldet Erfolg", async ({ page }) => {
  await open(page, status(true, false, false), { url: "/?google=connected", parts: ["calendar"] });
  await expect(page.getByText("Google is connected.")).toBeVisible();
});

test("Einrichtung: Abbruch steht einmal da, ohne Meldung über den Knöpfen", async ({ page }) => {
  await open(page, status(false, false, false), { done: false, url: "/?google=denied" });
  await expect(page.getByText("Tick Calendar, Gmail and Documents")).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.getByText("The Google connection was cancelled.")).toHaveCount(1);
});

test("Ein Klick fragt alle drei Dienste zusammen an", async ({ page }) => {
  await open(page, status(false, false, false)); await settings(page);
  const req = page.waitForRequest("**/functions/v1/google-auth-start");
  await page.getByRole("button", { name: "Connect Google", exact: true }).click();
  expect((await req).postDataJSON().parts).toEqual(["calendar", "gmail", "docs"]);
});

// Anschreiben und CV liegen in Einrichtung und Einstellungen, sobald Google Docs verbunden ist (features/basefiles.js)
const LETTERS = { "meta/letters": { letters: [{ id: "brief0000001", company: "Beta GmbH", at: "2026-12-20" }, { id: "brief0000002", file: "Anschreiben.docx", at: "2026-12-01" }], cv: null } };
for (const width of [1440, 390]) test("Eigene Dateien in Einstellungen und Einrichtung, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); const shot = async (n) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${n}-${width}.png` }); };
  const docs = { ...APPS, "meta/profile": { name: "Test User", done: true }, ...LETTERS };
  await mockBackend(page, { docs, google: (q) => (q.tool === "status" ? status(true, true, true) : q.tool === "import_file" ? { id: "neu000000001", name: q.input.name, url: "https://drive.google.com/x" } : {}) });
  await page.goto("/"); await settings(page); const box = page.locator("#stDrawer .psec").filter({ hasText: "Your documents" });
  await expect(box.locator(".strow").nth(0)).toContainText("From your application to Beta GmbH"); await expect(box.locator(".strow").nth(1)).toContainText("PDF or Word file, optional");
  const c = page.waitForEvent("filechooser"); await box.getByRole("button", { name: "Choose CV" }).click(); await (await c).setFiles({ name: "Mein CV.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(box.locator(".strow").nth(1)).toContainText("Mein CV.pdf"); await expect(box.getByRole("button", { name: "Replace CV" })).toBeVisible(); await box.scrollIntoViewIfNeeded(); await shot("settings");
  docs["meta/profile"].done = false; await page.goto("/?google=connected"); await expect(page.getByText("Add your latest cover letter and CV")).toBeVisible(); await expect(page.getByRole("button", { name: "Replace cover letter" })).toBeVisible(); await shot("onboarding");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
