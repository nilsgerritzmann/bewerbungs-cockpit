import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// CV als Datei: lesen im Browser, Name und Ort vorausfüllen, Text ohne Kontaktdaten speichern
const DOCX = "UEsDBBQAAAAIANkEml05+b8ESwEAAI0CAAARAAAAd29yZC9kb2N1bWVudC54bWyFUstOwzAQ/JVVziFpQRRU9UFaQEBbCdGgnt1km5ra68gP0v4YJ279MexKgISQchlrveMZ7awH470U8I7acEXDqJt0IkAqVMmpGkav+f3ZdTQeDZp+qQonkSx4Ppl+M4y21tb9NDXFFiUziaqRfG+jtGTWl7pKG6XLWqsCjfFyUqTnnU4vlYxTFCTXqjyEsw6gA9jRHNdIRjC3GaShDqhPWP+lPiliBibITc1RtNIXzljUDVZwEcNlp9e7gtnxQ1Drw7fgc4N7JmuBSaFku1WyLBJYMB8NJ6Q1czG8rPIHyJgPq91xhXpnrCtD3DNFxmq3s34/ILmFaZY/ZuCohKUSvFwpz21VXHLpBPvRyMgczEljkeXzbBLD88FufXNz/NRQcoTMmQa1dVS1at+is35SWDjrAza1DkPGcEeV4OF+2v1HIv1ef/r7tUZfUEsBAhQDFAAAAAgA2QSaXTn5vwRLAQAAjQIAABEAAAAAAAAAAAAAAIABAAAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAABAAEAPwAAAHoBAAAAAA==";
const shot = (page, n) => (process.env.SHOT ? page.screenshot({ path: `${process.env.SHOT}/${n}.png` }) : null);
const saved = (m) => m.sets.filter((x) => x.path === "meta/profile").at(-1)?.data;
let pdf, empty;
test.beforeAll(async ({ browser }) => {
  const p = await browser.newPage(), make = async (h) => { await p.setContent(h); return p.pdf({ format: "A4" }); };
  pdf = await make(`<h1>Lena Beispiel</h1><p>Musterweg 3, 48143 Münster</p><p>lena@example.com, +49 151 23456789</p><h2>Ausbildung</h2><p>M.Sc. Finance, Universität Münster</p><h2>Erfahrung</h2><p>Praktikum Controlling mit Reporting in Excel und SAP</p><p>Werkstudentin Wirtschaftsprüfung, IFRS und Jahresabschluss</p>`);
  empty = await make(`<div style="height:200px;background:#ccc"></div>`); await p.close();
});
const upload = async (page, name, buffer) => { const c = page.waitForEvent("filechooser"); await page.getByRole("button", { name: /^(Upload|Replace) CV$/ }).click(); await (await c).setFiles({ name, mimeType: "", buffer }); };

for (const width of [1440, 390]) test(`Einrichtung: CV hochladen füllt Name und Ort (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 }); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const m = await mockBackend(page, { docs: {} }); await page.goto("/"); await page.getByRole("button", { name: "Set it up in 2 minutes" }).click(); const box = page.locator("#obBox"), note = box.locator('[role="status"]');
  await expect(box).toContainText("Word or PDF, or drop it here"); await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled(); await shot(page, "setup-leer-" + width);
  await upload(page, "scan.pdf", empty); await expect(note).toContainText("it may be a scan"); await expect(box.locator("textarea")).toBeVisible(); await shot(page, "setup-scan-" + width);
  await upload(page, "Lena CV.pdf", pdf); await expect(box).toContainText("Lena CV.pdf"); await expect(note).toHaveText("Ready to use"); await expect(page.getByLabel("Name")).toHaveValue("Lena Beispiel"); await expect(page.getByLabel("City")).toHaveValue("Münster");
  await expect(box.locator("textarea")).toHaveCount(0); await expect(box.locator(".oblnk")).toHaveCount(0); await shot(page, "setup-cv-" + width);
  await page.getByRole("button", { name: "Continue" }).click(); await expect(page.getByRole("heading", { name: "What do you want to do" })).toBeVisible();
  const p = saved(m); expect([p.name, p.city, p.cv.file]).toEqual(["Lena Beispiel", "Münster", "Lena CV.pdf"]); expect(p.text).toContain("Praktikum Controlling mit Reporting"); expect(p.text).not.toMatch(/@|23456789/); expect(errors).toEqual([]);
});

for (const width of [1440, 390]) test(`Settings: CV steht unter Account, eine neue Datei gilt sofort (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 }); const search = { pick: { areas: ["eng"] }, roles: "Engineering" };
  const m = await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Jo Test", city: "Berlin", text: "Alter Text", done: true, search } } }); await page.goto("/"); await page.locator("#setupBtn").click();
  if (width < 700) { await shot(page, "account-start-" + width); await page.locator(".stme").click(); } const box = page.locator(".cvbox"); await expect(box).toContainText("Added as text"); await shot(page, "account-" + width);
  await box.getByRole("button", { name: "Show text" }).click(); await expect(box.locator("textarea")).toHaveValue("Alter Text"); await shot(page, "account-text-" + width); await box.locator("textarea").fill("Neuer Text"); await page.locator("#stDrawer .stsave .btn").click(); await expect(page.locator("#stDrawer .stmsg")).toHaveText("Saved");
  expect([saved(m).text, saved(m).name]).toEqual(["Neuer Text", "Jo Test"]);
  await upload(page, "cv.txt", Buffer.from("x")); await expect(box.locator(".note")).toHaveText("Please use a Word (docx) or PDF file");
  await upload(page, "Jonas.docx", Buffer.from(DOCX, "base64")); await expect(box.locator(".note")).toHaveText(/^Jonas\.docx, /);
  let p = saved(m); expect([p.name, p.city, p.cv.file]).toEqual(["Jo Test", "Berlin", "Jonas.docx"]); expect(p.search).toEqual(search); expect(p.text).toContain("CATIA und SolidWorks"); expect(p.text).not.toContain("@");
  await expect(box.locator("textarea")).toBeHidden(); await expect(box.locator(".lglink")).toBeHidden(); await shot(page, "account-file-" + width);
});
for (const width of [1440, 390]) test(`Einstellungen: Beweggrund für alle Anschreiben ändern (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 }); const m = await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Jo Test", goal: "Alt", done: true } } }); await page.goto("/"); await page.locator("#setupBtn").click(); if (width < 700) await page.locator(".stme").click();
  const f = page.getByLabel("What you want from your job"); await expect(f).toHaveValue("Alt"); await f.fill("Ich will planen, das habe ich im Verein gemerkt."); await shot(page, "settings-grund-" + width); await page.locator("#stDrawer").getByRole("button", { name: "Save", exact: true }).click(); await expect.poll(() => saved(m)?.goal).toBe("Ich will planen, das habe ich im Verein gemerkt."); expect(saved(m).name).toBe("Jo Test");
});
