// Google-Verbindung: Texte und Bildanleitung je nach Stand, fehlende Häkchen nach der Rückkehr.
import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

const status = (calendar, gmail, docs, drafts = false) => ({ connected: calendar || gmail || docs, calendar, gmail, drafts, docs });
const open = async (page, st, { done = true, url = "/", parts = null } = {}) => {
  if (parts) await page.addInitScript((p) => sessionStorage.setItem("googleParts", JSON.stringify(p)), parts);
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done } }, google: (q) => (q.tool === "status" ? st : {}) });
  await page.goto(url);
};
const sw = (page, name) => page.getByRole("switch", { name, exact: true });
const settings = async (page) => { await page.click("#setupBtn"); await page.locator("#stDrawer").getByText("Google", { exact: true }).filter({ visible: true }).first().click(); };

test("Einstellungen: nichts verbunden zeigt die Bildanleitung offen", async ({ page }) => {
  await open(page, status(false, false, false)); await settings(page);
  await expect(page.getByText("Choose what you want to connect")).toBeVisible();
  await expect(page.getByText("Tick every box", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Google", exact: true })).toBeVisible();
});

test("Einstellungen: nur zwei Dienste verbunden, der dritte lässt sich dazuschalten", async ({ page }) => {
  await open(page, status(true, true, false)); await settings(page);
  await expect(page.locator("#stDrawer > .pfoot")).toBeHidden(); await expect(sw(page, "Google Docs")).not.toBeChecked();
  await sw(page, "Google Docs").check(); await expect(page.getByText("Google asks once more for the services that are switched on.")).toBeVisible();
  await expect(page.locator("#stDrawer").getByRole("button", { name: /Google$/ }).filter({ visible: true })).toHaveCount(1); // ein Knopf für alle Dienste
});

test("Einstellungen: alles verbunden klappt die Anleitung zu", async ({ page }) => {
  await open(page, status(true, true, true)); await settings(page);
  await expect(page.locator("#stDrawer > .pfoot")).toBeHidden();
  await page.getByRole("button", { name: "More actions" }).click(); await expect(page.locator("#stDrawer .pmenu button")).toHaveText(["Reconnect Google", "Disconnect Google"]);
  await expect(page.getByText("Tick every box", { exact: true })).toBeHidden();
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
  await expect(page.getByText("Tick every box", { exact: true })).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.getByText("The Google connection was cancelled.")).toHaveCount(1);
});

test("Gmail abwählen fragt nur den Rest an, ganz ohne Dienst geht es nicht", async ({ page }) => {
  await open(page, status(true, true, true)); await settings(page);
  await sw(page, "Gmail").uncheck(); await expect(page.getByText("Google removes the old access")).toBeVisible();
  await sw(page, "Calendar").uncheck(); await sw(page, "Google Docs").uncheck(); await expect(page.getByRole("button", { name: "Update Google" })).toBeDisabled();
  await sw(page, "Calendar").check(); await sw(page, "Google Docs").check();
  const req = page.waitForRequest("**/functions/v1/google-auth-start"); await page.getByRole("button", { name: "Update Google" }).click();
  expect((await req).postDataJSON().parts).toEqual(["calendar", "docs"]);
});

test("Altes, weites Kalenderrecht: Hinweis auf einmal neu verbinden", async ({ page }) => {
  await open(page, { ...status(true, true, true), wide: true }); await settings(page);
  await expect(page.getByText("reconnect once to give up the rest")).toBeVisible();
});

for (const width of [1440, 390]) test("Google-Tab und Einrichtung passen in die Breite, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (n) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${n}-${width}.png` }); };
  const fits = () => page.evaluate(() => [...document.querySelectorAll(".ds-pop .drawer")].every((d) => d.scrollWidth <= d.clientWidth + 1));
  await open(page, status(true, false, true)); await settings(page); await shot("tab-teil");
  await page.getByText("What the app reads").click(); await expect(page.getByText("The app never sends mails.")).toBeVisible(); await page.getByText("The app never sends mails.").scrollIntoViewIfNeeded(); await shot("tab-offen"); expect(await fits()).toBe(true);
  await page.unrouteAll({ behavior: "ignoreErrors" }); await open(page, status(false, false, false), { done: false, url: "/?google=denied" });
  await expect(sw(page, "Gmail")).toBeChecked(); await page.waitForTimeout(500); await shot("einrichtung"); expect(await fits()).toBe(true); expect(errors).toEqual([]);
});

test("Ohne Gmail und Kalender: ruhiger Hinweis statt Aufforderung zum Neuverbinden", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true } }, google: (q) => (q.tool === "status" ? status(false, false, true) : /Gmail|Calendar/.test(q.server) ? { __error: { error: "scope_missing", status: 412 } } : {}) });
  await page.goto("/"); await expect(page.locator("#status")).toContainText("Gmail is switched off"); await expect(page.locator("#todayNote")).toContainText("Calendar is switched off");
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
  await expect(box.locator(".strow").nth(0)).toContainText("From your application to Beta GmbH"); await expect(box.locator(".strow").nth(1)).toContainText("Word or PDF file, gets copied to each application");
  const c = page.waitForEvent("filechooser"); await box.getByRole("button", { name: "Choose CV" }).click(); await (await c).setFiles({ name: "Mein CV.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
  await expect(box.locator(".strow").nth(1)).toContainText("Mein CV.pdf"); await expect(box.getByRole("button", { name: "Replace CV" })).toBeVisible(); await box.scrollIntoViewIfNeeded(); await shot("settings");
  docs["meta/profile"].done = false; await page.goto("/?google=connected"); await expect(page.getByText("Add your latest cover letter and CV")).toBeVisible(); await expect(page.getByRole("button", { name: "Replace cover letter" })).toBeVisible(); await shot("onboarding");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Liste der geöffneten Mails: fünf sichtbar, der Rest klappt auf, Suchen des Assistenten stehen dabei", async ({ page }) => {
  const at = Date.now() - 36e5, items = [{ q: "from:lisa rechnung", by: "assistant", at }, ...Array.from({ length: 6 }, (_, i) => ({ tid: "t" + i, from: "Acme AG <jobs@acme.de>", subject: "Mail " + i, by: i ? "check" : "assistant", at: at - i }))];
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true }, "meta/mailLog": { items } }, google: (q) => (q.tool === "status" ? status(true, true, true) : {}) });
  await page.goto("/"); await settings(page); await page.getByRole("button", { name: "Mails the app opened" }).click(); const box = page.locator("#stDrawer .stpanes:visible");
  await expect(box.locator(".strow").first()).toContainText("Search by the assistant"); await expect(box.locator(".strow").nth(1)).toContainText("by the assistant");
  await expect(box.locator(".strow").filter({ visible: true })).toHaveCount(5); await box.getByText("Show 2 more").click(); await expect(box.locator(".strow").filter({ visible: true })).toHaveCount(7);
  await box.scrollIntoViewIfNeeded(); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/liste.png` });
});
