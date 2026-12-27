import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { mockBackend, APPS, tab } from "./helpers.js";

// Bewerbungsordner in der App (features/files.js, drive.js, pdfview.js): Tab Documents, PDF-Fenster, Explorer. Google Drive ist nachgestellt, die PDFs sind echt.
const GDOC = "application/vnd.google-apps.document", PDF = "application/pdf", DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const SHOT = process.env.SHOT;
let pdf1, pdf2;
test.beforeAll(async ({ browser }) => {
  const p = await browser.newPage(), sheet = (t) => `<div style="height:247mm;font:11pt Arial;break-after:page"><h1>${t}</h1>${"<p>Grüße aus Münster, hiermit bewerbe ich mich als Business Analyst und freue mich auf ein Gespräch.</p>".repeat(9)}</div>`;
  const make = async (h) => { await p.setContent(h); return (await p.pdf({ format: "A4", margin: { top: "20mm", bottom: "20mm", left: "20mm", right: "20mm" } })).toString("base64"); };
  pdf1 = await make(sheet("Anschreiben")); pdf2 = await make(sheet("Lebenslauf") + sheet("Seite zwei")); await p.close();
});

const at = (min) => new Date(Date.now() - min * 60000).toISOString();
const F = (id, name, mime, folder, modified) => ({ id, name, mime, folder, modified, url: "https://docs.google.com/document/d/" + id });
const DIR = (id, name, mine = false) => ({ id, name, mine, url: "https://drive.google.com/drive/folders/" + id });
const ref = (f) => ({ id: f.id, name: f.name, url: f.url });
function world() {
  const pdf = F("pdf000000001", "Muster_Beta GmbH_Cover letter_2026-12-23.pdf", PDF, "ordnerbeta01", at(5)), cv = F("kopiecv00001", "Muster_Beta GmbH_CV_2026-12-23.pdf", PDF, "ordnerbeta01", at(30)), letter = F("kopiebrief01", "Muster_Beta GmbH_Cover letter_2026-12-23", GDOC, "ordnerbeta01", at(8));
  return { root: DIR("wurzel000001", "Applications"), folders: [DIR("ordnerbeta01", "Beta GmbH"), DIR("ordneracme01", "Acme AG"), DIR("eigene000001", "My documents", true)],
    files: [letter, cv, pdf, F("vorlage00001", "Muster_Cover letter_2026-11-09", GDOC, "eigene000001", at(60000)), F("eigencv00001", "Muster_CV_2026-11-09.pdf", PDF, "eigene000001", at(60000)), F("acmecv000001", "Muster_Acme AG_CV_2026-12-18.docx", DOCX, "ordneracme01", at(9000))], letter, cv, pdf };
}
const start = (w, x = {}) => ({ v: 2, appId: "a2", company: "Beta GmbH", status: "pdf", at: "2026-12-23", folder: { id: "ordnerbeta01", name: "Beta GmbH", url: "https://drive.google.com/drive/folders/ordnerbeta01" }, letter: ref(w.letter), cv: ref(w.cv), pdf: ref(w.pdf), changes: [], warn: [], ...x });
const APP = { ...APPS["apps/a2"], phase: "beworben", position: "Business Analyst", events: [], docs: [] };

async function boot(page, { w = world(), st, app = {}, fail = {}, gate } = {}) {
  const log = [], errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (/pdf page|preview/.test(m.text())) errors.push(m.text()); });
  const m = await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Max Muster", done: true, text: "Praktikum" }, "apps/a2": { ...APP, ...app }, ...(st === null ? {} : { "starts/a2": st || start(w) }) },
    google: async (b) => {
      if (b.server === "Google" && b.tool === "status") return { connected: true, calendar: true, gmail: true, docs: true };
      if (b.server !== "Google Docs") return undefined;
      log.push(b); if (gate) await gate(b); const f = fail[b.tool]; if (f) return { __error: f };
      const i = b.input, x = w.files.find((y) => y.id === (i.id || i.replace));
      if (b.tool === "list_files") return { root: w.root, folders: w.folders, files: w.files.filter((y) => !y.trashed) };
      if (b.tool === "read_file") return !x || x.trashed ? { __error: { error: "file_gone", status: 404 } } : { mime: PDF, data: x.bytes || (/_CV_/.test(x.name) ? pdf2 : pdf1) };
      if (b.tool === "trash_file") { x.trashed = true; return ref(x); } if (b.tool === "restore_file") { x.trashed = false; return ref(x); }
      if (b.tool === "make_pdf") { w.pdf.modified = new Date().toISOString(); return ref(w.pdf); }
      if (b.tool === "make_folders") { w.root = w.root || DIR("wurzel000001", "Applications"); return { folders: i.companies.map((n) => { let d = w.folders.find((y) => y.name === n); if (!d) w.folders.push(d = DIR("neu" + n.replace(/\W/g, "") + "000001", n)); return { id: d.id, name: d.name, url: d.url }; }) }; }
      if (b.tool === "add_file") { if (x) { x.mime = i.mime; x.name = x.name.replace(/\.\w+$/, ".pdf"); x.modified = new Date().toISOString(); return ref(x); } const n = F("neu000000001", i.name, i.mime, i.folder, new Date().toISOString()); w.files.push(n); return ref(n); }
    } });
  await page.goto("/"); if (page.viewportSize().width <= 700) await tab(page, "pipeline"); await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible();
  return { ...m, w, log, errors };
}
const openDocs = async (page) => { await page.evaluate(async () => (await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/detail.js")))).openDetail("a2")); await page.getByRole("tab", { name: /^Documents/ }).click(); };
const D = (page) => page.locator("#drawer"), B = (page, name) => D(page).getByRole("button", { name, exact: true });
const painted = (page, n = 0) => expect.poll(() => page.locator(".fxpage canvas").nth(n).evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 3]) k++; return k; }).catch(() => 0)).toBeGreaterThan(200);
const shot = async (page, n) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: `${SHOT}/${n}.png` }); } };
// Nichts ragt heraus: kein seitliches Scrollen im Fenster, Knöpfe innerhalb des Bildschirms
const tidy = async (page) => expect(await D(page).evaluate((d) => { const W = innerWidth, out = []; if (d.scrollWidth > d.clientWidth + 1) out.push("drawer " + d.scrollWidth); d.querySelectorAll("button,a.btn,h2,h3,.chip").forEach((e) => { if (e.closest(".fxbox,.ptabs,[hidden]")) return; const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1)) out.push(e.textContent || e.title); }); return out; })).toEqual([]);

test("Tab Documents: Abschnitte, Reihenfolge, Download", async ({ page }) => {
  const { errors } = await boot(page); await openDocs(page);
  await expect(page.getByRole("tab", { name: "Documents 3" })).toBeVisible();
  await expect(page.locator("#dDocs h3")).toHaveText(["Ready to send", "Draft"]);
  await expect(page.locator("#dDocs .fxt")).toHaveText(["Cover letter", "CV", "Cover letter"]);
  await expect(page.locator("#dDocs .fxrow .note").first()).toHaveText(/^PDF · (Today|Yesterday), \d\d:\d\d$/);
  await expect(page.locator("#dDocs").getByRole("link", { name: "Edit" })).toHaveAttribute("href", /kopiebrief01/);
  await tidy(page); await shot(page, "tab-1512");
  const dl = page.waitForEvent("download"); await page.locator("#dDocs").getByRole("button", { name: "Download" }).nth(1).click();
  expect((await dl).suggestedFilename()).toBe("Muster_Beta GmbH_CV_2026-12-23.pdf"); await expect(page.locator("#toast")).toHaveText("CV downloaded"); expect(errors).toEqual([]);
});

test("PDF-Fenster: Seiten, Zoom, Dateiliste, Zurück", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { errors, log } = await boot(page); await openDocs(page); await page.locator("#dDocs .fxgo").first().click();
  await painted(page); await expect(page.locator(".fxhd h2")).toHaveText("Cover letter"); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 1"); await expect(page.locator(".fxtext")).toContainText("Grüße aus Münster");
  await expect(D(page).getByRole("link", { name: "Edit in Google Docs" })).toHaveAttribute("href", /kopiebrief01/); await tidy(page); await shot(page, "viewer-1440");
  await page.locator(".fxside .fxgo").nth(1).click(); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 2"); await painted(page);
  await B(page, "Next page").click(); await expect(page.locator(".fxcnt")).toHaveText("Page 2 of 2"); await painted(page, 1); await expect(B(page, "Next page")).toBeDisabled();
  await page.locator(".fxbox").evaluate((b) => { b.scrollTop = 0; }); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 2");
  await page.locator(".fxbox").evaluate((b) => { b.scrollTop = b.scrollHeight; }); await expect(page.locator(".fxcnt")).toHaveText("Page 2 of 2");
  const width = () => page.locator(".fxpage").first().evaluate((e) => e.offsetWidth), w0 = await width();
  await B(page, "Zoom in").click(); expect(await width()).toBeGreaterThan(w0); await B(page, "Fit to width").click(); expect(await width()).toBe(w0);
  await B(page, "Hide files").click(); await expect(page.locator(".fxside")).toBeHidden(); await expect.poll(width).toBeGreaterThan(w0); await B(page, "Show files").click(); await expect.poll(width).toBe(w0);
  await page.locator(".fxside .fxgo").nth(2).click(); await expect(D(page).getByRole("button", { name: "Update PDF" })).toBeVisible(); await expect(page.locator(".fxhd .chip")).toHaveText("Google Docs"); await painted(page); await shot(page, "viewer-draft-1440");
  expect(log.filter((x) => x.tool === "read_file")).toHaveLength(3);
  await D(page).getByRole("button", { name: "Beta GmbH" }).click(); await expect(page.locator("#dDocs")).toBeVisible(); expect(errors).toEqual([]);
});

test("Veraltetes PDF: Hinweis, Update, danach weg", async ({ page }) => {
  const w = world(); w.letter.modified = at(1); const { log, errors } = await boot(page, { w }); await openDocs(page); await page.locator("#dDocs .fxgo").first().click(); await painted(page);
  await expect(page.locator(".fxnote")).toContainText("The draft changed after this PDF was made"); await shot(page, "viewer-outdated");
  await page.locator(".fxnote").getByRole("button", { name: "Update PDF" }).click(); await expect(page.locator(".fxnote")).toHaveCount(0); await painted(page);
  expect(log.find((x) => x.tool === "make_pdf").input).toEqual({ id: "kopiebrief01", pdfId: "pdf000000001" }); expect(errors).toEqual([]);
});

test("Update in einer späteren Phase lässt den nächsten Schritt stehen", async ({ page }) => {
  const w = world(); w.letter.modified = at(1); const { patches } = await boot(page, { w, app: { phase: "interviews", next: "Interview Wed" } }); await openDocs(page); await page.locator("#dDocs .fxgo").first().click();
  await page.locator(".fxnote").getByRole("button").click(); await expect(page.locator(".fxnote")).toHaveCount(0); expect(patches.some((p) => "next" in p.patch)).toBe(false);
});

test("Entfernen mit Undo", async ({ page }) => {
  const { w, sets, errors } = await boot(page); await openDocs(page); await page.locator("#dDocs .fxgo").nth(2).click();
  await B(page, "More actions").click(); await expect(D(page).locator(".pmenu button")).toHaveText(["Open in Google Drive", "Remove from folder"]); await page.keyboard.press("Tab");
  await page.locator(".fxside .fxgo").first().click(); await B(page, "More actions").click(); await expect(D(page).locator(".pmenu button")).toHaveText(["Open in Google Drive", "Replace file", "Remove from folder"]); await shot(page, "viewer-menu");
  await B(page, "Remove from folder").click(); await expect(page.locator("#toast")).toContainText("Cover letter removed"); expect(w.pdf.trashed).toBe(true); expect(sets.at(-1).data).toMatchObject({ status: "review", pdf: null });
  await expect(page.locator(".fxempty")).toContainText("Nothing to show");
  await page.locator("#toast button.btn").click(); await expect.poll(() => sets.at(-1).data.status).toBe("pdf"); await expect(page.locator(".fxside .fxrow")).toHaveCount(3); expect(errors).toEqual([]);
});

test("Datei fehlt in Drive: Hinweis, Try again, neues PDF", async ({ page }) => {
  const w = world(); w.pdf.trashed = true; const { log } = await boot(page, { w }); await openDocs(page); await expect(page.getByRole("tab", { name: "Documents 2" })).toBeVisible();
  await page.evaluate(async () => (await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/files.js")))).openViewer("a2", "pdf000000001"));
  await expect(page.locator(".fxnote.bad")).toContainText("This file was deleted"); await expect(B(page, "Create PDF")).toBeVisible(); await tidy(page); await shot(page, "viewer-gone");
  w.pdf.trashed = false; await B(page, "Try again").click(); await painted(page); expect(log.some((x) => x.tool === "make_pdf")).toBe(false);
});

test("Word-Datei: Hinweis und Ersetzen durch ein PDF", async ({ page }) => {
  const w = world(); w.cv.mime = DOCX; w.cv.name = "Muster_Beta GmbH_CV_2026-12-23.docx"; const { log } = await boot(page, { w }); await openDocs(page); await page.locator("#dDocs .fxgo").nth(1).click();
  await expect(page.locator(".fxempty")).toContainText("No preview for Word files"); await expect(page.locator(".fxhd .chip")).toHaveText("Word"); await shot(page, "viewer-word");
  const c = page.waitForEvent("filechooser"); await B(page, "Replace with a PDF").click(); await (await c).setFiles({ name: "neu.pdf", mimeType: PDF, buffer: Buffer.from(pdf2, "base64") });
  await painted(page); expect(log.find((x) => x.tool === "add_file").input).toMatchObject({ replace: "kopiecv00001", mime: PDF });
});

test("Add file im Tab, falsches Format wird abgelehnt", async ({ page }) => {
  const { log } = await boot(page); await openDocs(page); const add = async (f) => { const c = page.waitForEvent("filechooser"); await page.locator("#dDocs").getByRole("button", { name: "Add file" }).click(); await (await c).setFiles(f); };
  await add({ name: "bild.png", mimeType: "image/png", buffer: Buffer.from("x") }); await expect(page.locator("#toast")).toHaveText("Choose a PDF or Word file"); expect(log.some((x) => x.tool === "add_file")).toBe(false);
  await add({ name: "Zeugnis.pdf", mimeType: PDF, buffer: Buffer.from(pdf1, "base64") }); await expect(page.locator("#dDocs .fxt").filter({ hasText: "Zeugnis" })).toBeVisible(); await expect(page.getByRole("tab", { name: "Documents 4" })).toBeVisible(); expect(log.find((x) => x.tool === "add_file").input.folder).toBe("ordnerbeta01");
});

test("Laden, Fehler, nicht verbunden, kaputtes PDF", async ({ page }) => {
  let free; const gate = new Promise((r) => { free = r; }), fail = {}; const w = world(); w.pdf.bytes = Buffer.from("kein pdf").toString("base64");
  await boot(page, { w, fail, gate: (b) => (b.tool === "list_files" ? gate : null) }); await openDocs(page); await expect(page.getByLabel("Loading files")).toBeVisible(); await shot(page, "tab-loading");
  fail.list_files = { error: "tool_error", status: 500 }; free(); await expect(page.locator("#dDocs")).toContainText("Your files could not be loaded"); await shot(page, "tab-error");
  fail.list_files = { error: "needs_reauth", status: 412 }; await page.locator("#dDocs").getByRole("button", { name: "Try again" }).click(); await expect(page.locator("#dDocs")).toContainText("Google is not connected"); await expect(page.locator("#dDocs").getByRole("button", { name: "Connect Google" })).toBeVisible(); await shot(page, "tab-disconnected");
  delete fail.list_files; await page.getByRole("tab", { name: "Overview" }).click(); await page.waitForTimeout(100); await page.evaluate(() => { const n = Date.now; Date.now = () => n() + 60000; }); await page.getByRole("tab", { name: /^Documents/ }).click(); await expect(page.locator("#dDocs .fxrow")).toHaveCount(3);
  await page.locator("#dDocs .fxgo").first().click(); await expect(page.locator(".fxempty")).toContainText("This PDF cannot be shown here");
});

test("Vor dem Start: leer mit Hinweis, eigene Links bleiben sichtbar", async ({ page }) => {
  const { log } = await boot(page, { st: null, app: { phase: "anschreiben" } }); await openDocs(page); await expect(page.locator("#dDocs")).toContainText("No documents yet"); await shot(page, "tab-empty");
  expect(log).toHaveLength(0); await expect(page.locator("#dDocs").getByRole("button")).toHaveCount(0); // gestartet wird nur in der Übersicht
});
test("Links ohne Ordner", async ({ page }) => {
  await boot(page, { st: null, app: { docs: [{ label: "Portfolio", url: "https://example.com/p", note: "Link" }] } }); await openDocs(page);
  await expect(page.getByRole("tab", { name: "Documents 1" })).toBeVisible(); await expect(page.locator("#dDocs").getByRole("link", { name: "Open" })).toHaveAttribute("href", "https://example.com/p"); await shot(page, "tab-links");
});

test("Zwei Stellen bei einer Firma teilen den Ordner, die Dateien bleiben getrennt", async ({ page }) => {
  const w = world(), x = F("zweiterbrief", "Muster_Beta GmbH_Cover letter_2026-12-24", GDOC, "ordnerbeta01", at(1)); w.files.push(x);
  await boot(page, { w }); await page.evaluate((s) => { window.S.starts.set("a1", s); }, start(w, { appId: "a1", letter: ref(x), cv: null, pdf: null }));
  await openDocs(page); await expect(page.locator("#dDocs .fxrow")).toHaveCount(3);
});

test("Explorer: Baum, Suche, Vorschau, Stelle öffnen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); const { errors } = await boot(page, { app: { phase: "anschreiben" } }); await shot(page, "home-1440"); await page.locator("#filesBtn").click();
  await expect(D(page).locator(".dh .note")).toHaveText("3 folders · 6 files"); await expect(page.locator(".fxscroll .fxt")).toHaveText(["My documents", "Acme AG", "Beta GmbH"]); await expect(page.locator(".fxscroll .chip")).toHaveText(["Cover letter"]); await tidy(page); await shot(page, "explorer-root");
  await page.locator(".fxscroll .fxgo").nth(2).click(); await expect(page.locator(".fxhead h3")).toHaveText("Beta GmbH"); await expect(page.locator(".fxscroll .fxt")).toHaveText(["Cover letter", "CV", "Cover letter draft"]); await expect(page.locator(".fxn.on")).toHaveText("Beta GmbH"); await shot(page, "explorer-folder");
  await page.locator(".fxtree").getByRole("button", { name: "CV", exact: true }).click(); await painted(page); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 2"); await expect(D(page).getByRole("button", { name: "Download" })).toBeVisible(); await tidy(page); await shot(page, "explorer-file");
  const s = page.getByRole("searchbox"); await s.pressSequentially("cv"); await expect(page.locator(".fxhead h3")).toHaveText("Results"); await expect(page.locator(".fxscroll .fxrow")).toHaveCount(3); await expect(s).toBeFocused(); await shot(page, "explorer-search");
  await s.fill("xyz"); await expect(page.locator(".fxempty")).toContainText("No files found"); await shot(page, "explorer-none"); await B(page, "Clear search").click(); await expect(s).toHaveValue(""); await painted(page);
  await B(page, "Close Beta GmbH").click(); await expect(page.locator(".fxtree").getByRole("button", { name: "CV", exact: true })).toHaveCount(0);
  await page.locator(".fxtree").getByRole("button", { name: "Beta GmbH", exact: true }).click(); await B(page, "Open application").click(); await expect(page.locator("#dT")).toHaveText("Beta GmbH");
  await page.locator("#dX").click(); await expect(D(page)).toBeHidden(); expect(errors).toEqual([]);
});

test("Explorer: leer, Fehler und nicht verbunden", async ({ page }) => {
  const w = world(); w.root = null; w.folders = []; w.files = []; const fail = {}; await boot(page, { w, fail, st: null }); await page.locator("#filesBtn").click(); await expect(D(page)).toContainText("No documents yet"); await shot(page, "explorer-empty"); await page.keyboard.press("Escape"); await expect(D(page)).toBeHidden();
  fail.list_files = { error: "not_connected", status: 412 }; await page.evaluate(() => { const n = Date.now; Date.now = () => n() + 60000; }); await page.locator("#filesBtn").click(); await expect(D(page)).toContainText("Create a folder for each application you already sent"); await expect(D(page).getByRole("button", { name: "Connect Google" })).toHaveCount(0); await page.keyboard.press("Escape"); await expect(D(page)).toBeHidden();
  // erst mit einer begonnenen Bewerbung fehlt hier etwas
  await page.evaluate(() => window.S.starts.set("a2", { v: 2, status: "folder", folder: { id: "ordnerbeta01", name: "Beta GmbH", url: "https://drive.google.com/x" }, letter: null })); await page.evaluate(() => { const n = Date.now; Date.now = () => n() + 60000; }); await page.locator("#filesBtn").click(); await expect(D(page)).toContainText("Google is not connected"); await tidy(page); await shot(page, "explorer-off");
});

test("Schon verschickt: Ordner im Tab anlegen, Datei hinzufügen und ansehen", async ({ page }) => {
  const w = world(); w.files = []; const { log, sets, patches, errors } = await boot(page, { w, st: null, app: { phase: "interviews" } }); await openDocs(page); await expect(page.locator("#dDocs")).toContainText("Create a folder and add the cover letter"); await shot(page, "sent-tab-none");
  await page.locator("#dDocs").getByRole("button", { name: "Create folder" }).click(); await expect(page.locator("#toast")).toHaveText("Folder created"); await expect(page.locator("#dDocs")).toContainText("This folder is empty"); await expect(page.getByRole("tab", { name: "Documents 0" })).toBeVisible(); await tidy(page); await shot(page, "sent-tab-empty");
  expect(log.some((x) => x.server === "Google Docs")).toBe(false); expect(sets.at(-1).data).toMatchObject({ v: 2, status: "folder", folder: { name: "Beta GmbH", id: expect.stringMatching(/^own-/) }, letter: null }); expect(patches).toEqual([]);
  const c = page.waitForEvent("filechooser"); await page.locator("#dDocs").getByRole("button", { name: "Add file" }).click(); await (await c).setFiles({ name: "Anschreiben Beta.pdf", mimeType: PDF, buffer: Buffer.from(pdf1, "base64") });
  await page.locator("#dDocs .fxgo").first().click(); await painted(page); await expect(page.locator(".fxhd h2")).toHaveText("Cover letter"); await B(page, "More actions").click(); await expect(D(page).locator(".pmenu button")).toHaveText(["Replace file", "Remove from folder"]); await shot(page, "sent-viewer");
  await B(page, "Remove from folder").click(); await expect(page.locator("#toast")).toContainText("removed"); await expect(page.locator("#dDocs")).toContainText("This folder is empty"); await page.locator("#toast button.btn").click(); await expect(page.locator("#dDocs .fxrow")).toHaveCount(1); expect(errors).toEqual([]);
});

test("Schon verschickt: mit Links, ohne Google, zurück in Cover letter", async ({ page }) => {
  await boot(page, { st: null, app: { phase: "beworben", docs: [{ label: "Portfolio", url: "https://example.com/p" }] } }); await openDocs(page); await shot(page, "sent-tab-links");
  await page.locator("#dDocs").getByRole("button", { name: "Create folder" }).click(); await expect(page.locator("#dDocs")).toContainText("This folder is empty"); await shot(page, "sent-tab-links2");
  // Nur der Ordner ist da: "Start application" muss weiter möglich sein
  await page.evaluate(() => { window.S.starts.set("a2", { v: 2, status: "folder", folder: { id: "ordnerbeta01", name: "Beta GmbH", url: "https://drive.google.com/x" }, letter: null }); window.S.apps.get("a2").phase = "anschreiben"; }); await page.getByRole("tab", { name: "Overview" }).click(); await page.evaluate(async () => (await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/detail.js")))).openDetail("a2"));
  await expect(page.locator("#stP").getByRole("button", { name: "Start application" })).toBeVisible();
});

for (const [width, height] of [[1440, 900], [820, 900], [390, 844], [360, 740]]) test("Explorer legt fehlende Ordner auf einmal an, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height }); const { log, errors } = await boot(page, { w: Object.assign(world(), { folders: world().folders.filter((d) => d.name !== "Acme AG") }), app: { phase: "anschreiben" } }); await (width < 700 ? tab(page, "files") : page.locator("#filesBtn").click()); await expect(page.locator(".fxnote")).toContainText("2 running applications have no folder yet"); await tidy(page); await shot(page, "missing-" + width);
  await page.getByRole("button", { name: "Create 2 folders" }).click(); await expect(page.locator("#toast")).toHaveText("2 folders created"); await expect(page.locator(".fxnote")).toHaveCount(0); await expect(page.locator(".fxscroll .fxt")).toHaveText(["My documents", "Acme AG", "Beta GmbH", "Gamma SE"]); await expect(page.locator(".fxscroll .chip")).toHaveText(["Applied", "Cover letter", "Interviews"]); await tidy(page); await shot(page, "made-" + width);
  expect(log.some((x) => x.tool === "make_folders")).toBe(false);
  await page.locator(".fxscroll .fxgo").nth(3).click(); await expect(page.locator(".fxempty")).toContainText("Open the application and add the files you sent"); await shot(page, "made-empty-" + width); expect(errors).toEqual([]);
});

test("Explorer ohne Ordner: Knopf im leeren Zustand", async ({ page }) => {
  const w = world(); w.root = null; w.folders = []; w.files = []; await boot(page, { w, st: null, app: { phase: "anschreiben" } }); await page.locator("#filesBtn").click(); await expect(D(page)).toContainText("Create a folder for each application you already sent"); await shot(page, "missing-empty");
  await page.getByRole("button", { name: "Create 2 folders" }).click(); await expect(page.locator(".fxscroll .fxt")).toHaveText(["Acme AG", "Gamma SE"]);
});

for (const width of [360, 390]) test("Handy " + width + ": Ordner, PDF und Explorer", async ({ page }) => {
  await page.setViewportSize({ width, height: 844 }); const w = world(); w.letter.modified = at(1); const { errors } = await boot(page, { w }); await shot(page, "phone-home-" + width);
  expect(await page.locator(".acts0").evaluate((e, _, mid = (c) => { const r = c.getBoundingClientRect(); return (r.top + r.bottom) / 2; }) => [...e.children].filter((c) => c.offsetWidth).every((c, i, l) => c.getBoundingClientRect().right <= innerWidth && Math.abs(mid(c) - mid(l[0])) <= 1))).toBe(true);
  await openDocs(page); await expect(page.locator("#dDocs .fxrow")).toHaveCount(3); await tidy(page); await shot(page, "phone-tab-" + width);
  await page.locator("#dDocs .fxgo").first().click(); await painted(page); await expect(D(page).getByRole("tab")).toHaveText(["Cover letter", "CV", "Draft"]); await tidy(page); await shot(page, "phone-viewer-" + width);
  expect(await page.locator(".fxpage").first().evaluate((e) => e.offsetWidth)).toBe(width - 32);
  await D(page).getByRole("tab", { name: "CV" }).click(); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 2"); await B(page, "Next page").click(); await expect(page.locator(".fxcnt")).toHaveText("Page 2 of 2");
  await D(page).getByRole("tab", { name: "Draft" }).click(); await painted(page); await tidy(page); await shot(page, "phone-draft-" + width);
  await page.setViewportSize({ width: 1200, height: 844 }); await expect(page.locator(".fxside")).toBeVisible(); await page.setViewportSize({ width, height: 844 }); await expect(D(page).getByRole("tab")).toHaveCount(3);
  await expect(B(page, "Close")).toBeHidden(); await B(page, "Beta GmbH").click(); await B(page, "Close").click(); await tab(page, "files"); await expect(page.getByRole("searchbox")).toBeVisible(); await tidy(page); await shot(page, "phone-files-" + width);
  await page.locator(".fxscroll .fxgo").nth(2).click(); await expect(B(page, "Open application")).toBeVisible(); await tidy(page); await shot(page, "phone-folder-" + width);
  await page.locator(".fxscroll .fxgo").nth(1).click(); await painted(page); await tidy(page); await shot(page, "phone-file-" + width);
  await B(page, "Beta GmbH").click(); await B(page, "Files").click(); await page.getByRole("searchbox").fill("acme"); await expect(page.locator(".fxscroll .fxrow")).toHaveCount(1); expect(errors).toEqual([]);
});

for (const [width, height] of [[720, 1000], [820, 1180], [1024, 640], [1920, 1080]]) test(`Fenster ${width} x ${height}: nichts ragt heraus`, async ({ page }) => {
  await page.setViewportSize({ width, height }); const w = world(); w.letter.modified = at(1); w.folders[0].name = "Beta Gesellschaft für angewandte Unternehmensberatung mbH"; const { errors } = await boot(page, { w, app: { company: w.folders[0].name } });
  await openDocs(page); await tidy(page); await page.locator("#dDocs .fxgo").first().click(); await painted(page); await tidy(page); await shot(page, `size-viewer-${width}`);
  await B(page, "Close").click(); await page.locator("#filesBtn").click(); await page.locator(".fxscroll .fxgo").nth(2).click(); await expect(B(page, "Open application")).toBeVisible(); await tidy(page); await shot(page, `size-files-${width}`);
  expect(await page.locator(".fxbody").evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight)).toBe(true); expect(errors).toEqual([]);
});
