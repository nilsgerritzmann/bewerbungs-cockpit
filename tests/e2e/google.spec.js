// Google-Verbindung: Texte und Bildanleitung je nach Stand, fehlende Häkchen nach der Rückkehr.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { mockBackend, APPS } from "./helpers.js";
import { makeDocx, readDocx } from "./word.js";
import { unzipSync } from "../../web/vendor/fflate-0.8.4/fflate.js";

const status = (calendar, gmail, docs, drafts = false) => ({ connected: calendar || gmail || docs, calendar, gmail, drafts, docs });
const open = async (page, st, { done = true, url = "/", parts = null, auth = null } = {}) => {
  if (parts) await page.addInitScript((p) => sessionStorage.setItem("googleParts", JSON.stringify(p)), parts);
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done } }, google: (q) => (q.tool === "status" ? st : {}) });
  if (auth) await page.route("**/google-auth-start", auth); // nach mockBackend, die spätere Regel gilt
  await page.goto(url);
};
const sw = (page, name) => page.getByRole("switch", { name, exact: true });
const settings = async (page) => { await page.click("#setupBtn"); await page.locator("#stDrawer").getByText("Extras", { exact: true }).filter({ visible: true }).first().click(); };

test("Extras: nichts ist vorgewählt, nur Gmail und Kalender stehen da, die Anleitung kommt erst mit dem Einschalten", async ({ page }) => {
  await open(page, status(false, false, false)); await settings(page); const rows = page.locator("#stDrawer .stsvc .strow").filter({ visible: true });
  await expect(page.getByText("These are optional.")).toBeVisible(); await expect(rows).toHaveCount(2); await expect(rows.nth(0)).toContainText("Reads only mails about your applications");
  await expect(sw(page, "Gmail")).not.toBeChecked(); await expect(sw(page, "Google Calendar")).not.toBeChecked();
  await expect(page.locator("#stDrawer > .pfoot")).toBeHidden(); await expect(page.getByText("Tick every box", { exact: true })).toHaveCount(0);
  await sw(page, "Gmail").check(); await expect(page.getByText("Tick every box", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Google", exact: true })).toBeVisible();
  await sw(page, "Gmail").uncheck(); await expect(page.locator("#stDrawer > .pfoot")).toBeHidden(); await expect(page.getByText("Tick every box", { exact: true })).toHaveCount(0);
});

test("Extras: Gmail verbunden, der Kalender lässt sich dazuschalten", async ({ page }) => {
  await open(page, status(false, true, false)); await settings(page);
  await expect(page.locator("#stDrawer > .pfoot")).toBeHidden(); await expect(sw(page, "Google Calendar")).not.toBeChecked(); await expect(sw(page, "Google Docs")).toBeHidden();
  await sw(page, "Google Calendar").check(); await expect(page.getByText("Google asks once more for the services that are switched on.")).toBeVisible();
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

test("Rückkehr mit Abbruch: eine Meldung, sonst nichts", async ({ page }) => {
  await open(page, status(false, false, false), { url: "/?google=denied" });
  await expect(page.getByText("The Google connection was cancelled.")).toHaveCount(1);
});

test("Gmail abwählen fragt nur den Rest an, ohne Dienst wird getrennt", async ({ page }) => {
  await open(page, status(true, true, true)); await settings(page);
  await sw(page, "Gmail").uncheck(); await expect(page.getByText("Google removes the old access")).toBeVisible();
  await sw(page, "Google Calendar").uncheck(); await sw(page, "Google Docs").uncheck(); await expect(page.locator("#stDrawer > .pfoot").getByRole("button", { name: "Disconnect Google" })).toBeVisible();
  await sw(page, "Google Calendar").check(); await sw(page, "Google Docs").check();
  const req = page.waitForRequest("**/functions/v1/google-auth-start"); await page.getByRole("button", { name: "Update Google" }).click();
  expect((await req).postDataJSON().parts).toEqual(["calendar", "docs"]);
});

test("Altes, weites Kalenderrecht: Hinweis auf einmal neu verbinden", async ({ page }) => {
  await open(page, { ...status(true, true, true), wide: true }); await settings(page);
  await expect(page.getByText("reconnect once to give up the rest")).toBeVisible();
});

for (const width of [1440, 390]) test("Extras passen in die Breite, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (n) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${n}-${width}.png` }); };
  const fits = () => page.evaluate(() => [...document.querySelectorAll(".ds-pop .drawer")].every((d) => d.scrollWidth <= d.clientWidth + 1));
  await open(page, status(true, false, true)); await settings(page); await shot("tab-teil");
  await page.getByText("What the app reads").click(); await expect(page.getByText("The app never sends mails.")).toBeVisible(); await page.getByText("The app never sends mails.").scrollIntoViewIfNeeded(); await shot("tab-offen"); expect(await fits()).toBe(true);
  await page.unrouteAll({ behavior: "ignoreErrors" }); await open(page, status(false, false, false)); await settings(page); await shot("extras-aus");
  await sw(page, "Gmail").check(); await page.waitForTimeout(300); await shot("extras-an"); expect(await fits()).toBe(true); expect(errors).toEqual([]);
});

test("Gmail und Kalender aus: keine Aufforderung auf der Startseite, der Kalender läuft in der App", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true }, "meta/extras": { gmail: "no" } }, google: (q) => (q.tool === "status" ? status(false, false, true) : /Gmail|Calendar/.test(q.server) ? { __error: { error: "scope_missing", status: 412 } } : {}) });
  await page.goto("/"); await expect(page.locator("#todayNote")).toContainText("Nothing planned"); await expect(page.locator(".pSugg")).toBeHidden(); await page.waitForTimeout(1500);
  await expect(page.locator(".wrap")).not.toContainText(/Google|Gmail|switched off|Connect/);
});

test("Es wird nur angefragt, was eingeschaltet ist", async ({ page }) => {
  await open(page, status(false, false, false)); await settings(page); await sw(page, "Google Calendar").check();
  const req = page.waitForRequest("**/functions/v1/google-auth-start");
  await page.getByRole("button", { name: "Connect Google", exact: true }).click();
  expect((await req).postDataJSON().parts).toEqual(["calendar"]);
});

test("Alles aus: der Knopf trennt Google, danach kommt kein Hinweis", async ({ page }) => {
  let on = true; const tools = [];
  const { sets } = await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true } }, google: (q) => { tools.push(q.tool); if (q.tool === "disconnect") { on = false; return {}; } return q.tool === "status" ? status(false, on, false) : on ? {} : { __error: { error: "not_connected", status: 412 } }; } });
  await page.goto("/"); await expect(page.locator(".pSugg h2")).toHaveText("Suggestions from Gmail"); await settings(page); await sw(page, "Gmail").uncheck();
  await page.locator("#stDrawer > .pfoot").getByRole("button", { name: "Disconnect Google" }).click(); await expect.poll(() => tools.includes("disconnect")).toBe(true);
  await expect(page.getByText("These are optional.")).toBeVisible(); await page.keyboard.press("Escape");
  await expect(page.locator(".pSugg")).toBeHidden(); expect(sets.filter((x) => x.path === "meta/extras").at(-1).data).toEqual({ gmail: "no" });
});

// Der eine Hinweis auf Gmail (features/extras.js): erst nach der ersten Bewerbung, Ablehnen gilt für immer
for (const width of [1440, 390]) test("Hinweis auf Gmail: einmal nach der ersten Bewerbung, No thanks gilt für immer, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); const shot = async (n) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${n}-${width}.png` }); };
  const { sets } = await mockBackend(page, { docs: { "apps/a2": APPS["apps/a2"], "meta/profile": { name: "Test User", done: true } }, google: (q) => (q.tool === "status" ? status(false, false, false) : { __error: { error: "not_connected", status: 412 } }) });
  const go = async (p) => { if (width < 700) await page.locator(`[data-nav="${p}"]`).click(); };
  await page.goto("/"); await expect.poll(() => page.evaluate(() => !!window.S.google)).toBe(true); await go("today"); await expect(page.locator(".pSugg")).toBeHidden(); await shot("vor-bewerbung");
  await go("pipeline"); if (width < 700) await page.locator('[data-mtab="merkliste"]').click();
  await page.locator('[data-open="a2"]').click(); await page.locator("#dMore").click(); await page.locator("#dAp").click(); await go("today");
  const hint = page.locator(".pSugg"); await expect(hint).toContainText("Want replies from companies to show up here?"); await page.waitForTimeout(400); await shot("hinweis");
  await hint.getByRole("button", { name: "Connect Gmail" }).click(); await expect(sw(page, "Gmail")).toBeVisible(); await page.keyboard.press("Escape"); await expect(page.locator("#stDrawer")).toHaveCount(0);
  await hint.getByRole("button", { name: "No thanks" }).click(); await expect(hint).toBeHidden(); expect(sets.find((x) => x.path === "meta/extras").data).toEqual({ gmail: "no" });
  await page.reload(); await expect.poll(() => page.evaluate(() => window.S.gmailAsk)).toBe("no"); await go("today"); await expect(hint).toBeHidden(); await shot("abgelehnt");
});

test("Hinweis auf Gmail bleibt aus, wenn Gmail schon verbunden war", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true }, "meta/extras": { gmail: "had" } }, google: (q) => (q.tool === "status" ? status(false, false, false) : { __error: { error: "not_connected", status: 412 } }) });
  await page.goto("/"); await expect.poll(() => page.evaluate(() => window.S.gmailAsk)).toBe("had"); await expect(page.locator(".pSugg")).toBeHidden();
});

test("Abgelaufene Verbindung: die Startseite bittet um Neuverbinden, Termine aus der App bleiben", async ({ page }) => {
  const d = new Date(), z = (n) => String(n).padStart(2, "0"), at = (h) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${h}:00:00`;
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true }, "events/own-1": { summary: "Prepare case", start: { dateTime: at(11) }, end: { dateTime: at(12) } } }, google: (q) => (q.tool === "status" ? status(true, true, false) : { __error: { error: "needs_reauth", status: 412 } }) });
  await page.goto("/"); await expect(page.locator("#todayNote")).toContainText("Reconnect Google in the settings under Extras"); await expect(page.locator("#lane")).toContainText("Prepare case");
  await expect(page.locator("#sugg")).toContainText("Reconnect Google");
});

// Das eigene Anschreiben steht in den Einstellungen, auch ohne Google (features/basefiles.js)
const LINES = ["Max Muster", "Siemens AG", "Werkstraße 5", "80333 München", "Münster, 3. November 2026", "Bewerbung als Trainee", "Sehr geehrte Frau Weber,", "hiermit bewerbe ich mich. " + "a".repeat(80), "Berichte. " + "b".repeat(80), "Die Stelle reizt mich sehr.", "Mit freundlichen Grüßen", "Max Muster"];
for (const width of [1440, 390]) test("Eigenes Anschreiben in den Einstellungen, Export mit Dateien, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); const { sets, store } = await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true } } });
  await page.goto("/"); await page.click("#setupBtn"); if (width < 700) await page.locator(".stme").click(); const row = page.locator("#stDrawer .strow").filter({ hasText: "Our simple template" }); await expect(row).toBeVisible();
  const c = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Use my own, cover letter" }).click(); await (await c).setFiles({ name: "Mein Brief.docx", mimeType: "", buffer: makeDocx(LINES) });
  await expect(page.locator("#stDrawer .strow").filter({ hasText: "Your cover letter" })).toContainText("Mein Brief.docx"); expect(sets.find((x) => x.path === "meta/letters").data.letters[0]).toMatchObject({ file: "Mein Brief.docx", lang: "de" }); expect(store.size).toBe(1);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/settings-${width}.png` }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const dl = page.waitForEvent("download"); if (!await page.getByRole("button", { name: "Export my data" }).isVisible()) await page.locator("#stDrawer .stback, #stDrawer [aria-label=Back]").first().click(); await page.getByRole("button", { name: "Export my data" }).click(); const d = await dl; expect(d.suggestedFilename()).toMatch(/^cockpit-export-.*\.zip$/);
  const z = unzipSync(new Uint8Array(fs.readFileSync(await d.path()))); expect(Object.keys(z).sort()).toEqual(["data.json", expect.stringMatching(/^files\/My documents\/User_Cover letter.*\.docx$/)]); expect(await readDocx(z[Object.keys(z).find((n) => n.endsWith("docx"))])).toEqual(LINES);
});

test("Liste der geöffneten Mails: fünf sichtbar, der Rest klappt auf, Suchen des Assistenten stehen dabei", async ({ page }) => {
  const at = Date.now() - 36e5, items = [{ q: "from:lisa rechnung", by: "assistant", at }, ...Array.from({ length: 6 }, (_, i) => ({ tid: "t" + i, from: "Acme AG <jobs@acme.de>", subject: "Mail " + i, by: i ? "check" : "assistant", at: at - i }))];
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test User", done: true }, "meta/mailLog": { items } }, google: (q) => (q.tool === "status" ? status(true, true, true) : {}) });
  await page.goto("/"); await settings(page); await page.getByRole("button", { name: "Mails the app opened" }).click(); const box = page.locator("#stDrawer .stpanes:visible");
  await expect(box.locator(".strow").first()).toContainText("Search by the assistant"); await expect(box.locator(".strow").nth(1)).toContainText("by the assistant");
  await expect(box.locator(".strow").filter({ visible: true })).toHaveCount(5); await box.getByText("Show 2 more").click(); await expect(box.locator(".strow").filter({ visible: true })).toHaveCount(7);
  await box.scrollIntoViewIfNeeded(); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/liste.png` });
});

test("Rückkehr von Google: die App speichert die Verbindung selbst und räumt die Adresse auf", async ({ page }) => {
  let body; const auth = (r) => { body = r.request().postDataJSON(); return r.fulfill({ contentType: "application/json", body: '{"ok":true}' }); };
  await open(page, status(true, false, false), { url: "/?google=confirm&gcode=abc&gstate=st", parts: ["calendar"], auth });
  await expect(page.getByText("Google is connected.")).toBeVisible();
  expect(body).toEqual({ finish: { code: "abc", state: "st" } });
  expect(new URL(page.url()).search).toBe("");
});

test("Rückkehr von Google für ein fremdes Konto wird abgelehnt", async ({ page }) => {
  const auth = (r) => r.fulfill({ status: 400, contentType: "application/json", body: '{"error":"bad_state"}' });
  await open(page, status(false, false, false), { url: "/?google=confirm&gcode=abc&gstate=other", auth });
  await expect(page.getByText("The Google connection did not work. Try again.")).toBeVisible();
});
