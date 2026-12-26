import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { mockBackend, APPS, tab } from "./helpers.js";

// Start application (features/coverletter.js): Ordner, Kopien, Anpassung durch Gemini, PDF, Leseansicht, Verschicken. Google Drive ist nachgestellt.
const PROFILE = { "meta/profile": { name: "Max Muster", done: true, text: "Praktikum Controlling" } };
const JOB = { ...APPS["apps/a2"], position: "Data Analyst", contact: "Anna Klein, HR", events: [], docs: [], job: { intro: "Beta GmbH, Allee 2, 48143 Münster", sections: [{ head: "Tasks", items: ["Analyse data"] }] } };
const LINES = ["Max Muster", "Siemens AG", "Werkstraße 5", "80333 München", "Münster, 3. November 2026", "Bewerbung als Trainee", "Sehr geehrte Frau Weber,", "hiermit bewerbe ich mich als Trainee bei Siemens in München. " + "a".repeat(80), "In Praktika habe ich Berichte gebaut. " + "b".repeat(80), "Die Stelle reizt mich sehr.", "Siemens finde ich spannend.", "Über ein Gespräch freue ich mich.", "Mit freundlichen Grüßen", "Max Muster"];
const paras = LINES.map((text, n) => ({ n, text, plain: true, start: 0, end: 0 }));
const f = (id, name) => ({ id, name, url: "https://docs.google.com/document/d/" + id });
const ANSWER = JSON.stringify({ paragraphs: [7, 8, 9, 10, 11].map((n) => ({ n, text: `Neuer Absatz ${n === 9 ? "mit 35 Berichten " : ""}` + "bei Beta passt gut zu mir, weil ich gern mit Daten arbeite. " })), address: [1, 2, 3], oldCompany: "Siemens AG", companyAddress: ["Beta GmbH", "Allee 2", "48143 Münster"] });
const LIB = { letters: [{ id: "basisbrief01", url: "https://docs.google.com/x", company: "", file: "Anschreiben.docx", lang: "de", at: "2026-12-01" }], cv: { id: "basiscv00001", file: "CV.pdf", at: "2026-12-01" } };

const GDOC = "application/vnd.google-apps.document", PDF = "application/pdf", SHOT = process.env.SHOT;
let bytes;
test.beforeAll(async ({ browser }) => { const p = await browser.newPage(); await p.setContent('<div style="font:11pt Arial"><h1>Anschreiben</h1>' + "<p>Grüße aus Münster, hiermit bewerbe ich mich.</p>".repeat(12) + "</div>"); bytes = (await p.pdf({ format: "A4", margin: { top: "20mm", left: "20mm", right: "20mm" } })).toString("base64"); await p.close(); });
const shot = async (page, n) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOT}/${n}.png` }); } };
const DONE = { v: 2, appId: "a2", company: "Beta GmbH", status: "pdf", at: "2026-12-23", src: "basisbrief01", folder: f("ordner000001", "Beta GmbH"), letter: f("kopiebrief01", "Muster_Beta GmbH_Cover letter"), cv: f("kopiecv00001", "Muster_Beta GmbH_CV.pdf"), pdf: { ...f("pdf000000001", "Muster_Beta GmbH_Cover letter.pdf"), pages: 1 }, lang: "de", why: "", address: ["Beta GmbH", "Allee 2", "48143 Münster"], contact: "Anna Klein", changes: [], warn: ["No contact person known, the greeting is general"] };

/* Nachgestelltes Drive: files ist der Stand, tools läuft jedes Werkzeug. gate hält Aufrufe an, fail lässt sie scheitern. */
async function boot(page, { docs = {}, connected = true, answer = () => ANSWER, fail = {}, pages = 1, gate, files = [], app = {}, url = "/", init } = {}) {
  const log = [], errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const now = (min = 0) => new Date(Date.now() - min * 60000).toISOString(), put = (id, name, mime, min) => { const old = files.find((x) => x.id === id), n = { ...f(id, name), mime, folder: "ordner000001", modified: now(min) }; if (old) Object.assign(old, n); else files.push(n); return n; };
  const st = docs["starts/a2"]; if (st && !files.length) { if (st.letter) put(st.letter.id, st.letter.name, GDOC, 10); if (st.cv) put(st.cv.id, st.cv.name, PDF, 30); if (st.pdf) put(st.pdf.id, st.pdf.name, PDF, 9); }
  const state = { connected, files, put, now };
  if (init) await page.addInitScript(init);
  const all = { ...APPS, "apps/a2": { ...JOB, link: "https://jobs.example.com/x", ...app }, ...PROFILE, ...docs };
  const m = await mockBackend(page, { docs: all, google: async (b) => {
    if (b.server === "Google" && b.tool === "status") return { connected: state.connected, calendar: state.connected, gmail: state.connected, docs: state.connected };
    if (b.server !== "Google Docs") return undefined;
    log.push(b); if (gate) await gate(b); if (fail[b.tool]) return { __error: fail[b.tool] };
    const i = b.input;
    if (b.tool === "list_files") return { root: { id: "w", name: "Applications", url: "https://drive.google.com/w" }, folders: [{ id: "ordner000001", name: "Beta GmbH", url: "https://drive.google.com/o" }], files: files.map((x) => ({ ...x })) };
    if (b.tool === "read_file") return { mime: PDF, data: bytes };
    if (b.tool === "start") { put("kopiebrief01", i.letterName, GDOC); put("kopiecv00001", i.cvName + ".pdf", PDF); return { folder: f("ordner000001", "Beta GmbH"), letter: f("kopiebrief01", i.letterName), cv: i.cvId ? f("kopiecv00001", i.cvName + ".pdf") : null }; }
    if (b.tool === "make_pdf") { put("pdf000000001", "Muster_Beta GmbH_Cover letter.pdf", PDF); return { ...f("pdf000000001", "Muster_Beta GmbH_Cover letter.pdf"), pages }; }
    return { import_file: { ...f("hochgeladen1", i.name), ...(i.kind === "letter" ? { paras: i.name.includes("Kaputt") ? [] : paras } : {}) }, trash_file: {}, read_letter: { revision: "r1", paras }, write_letter: { ok: true }, fit_letter: { pages, level: 1 } }[b.tool];
  }, gemini: async (b) => { const x = { tool: "gemini", b }; log.push(x); if (gate) await gate(x); return answer(JSON.stringify(b)); } });
  await page.addInitScript(() => { window.opened = []; window.open = (u) => { window.opened.push(u); return null; }; }); // fremde Seiten öffnet kein Test
  // Geschriebenes gilt auch beim nächsten Laden, sonst sähe ein zweiter Aufruf den alten Stand
  page.on("request", (q) => { if (q.method() !== "POST") return; const u = q.url(); if (u.includes("/rest/v1/documents")) for (const r of [].concat(q.postDataJSON())) all[r.path] = r.data; if (u.includes("/rpc/doc_update")) { const b = q.postDataJSON(); all[b.p_path] = { ...all[b.p_path], ...b.p_patch }; } });
  await page.goto(url); if (page.viewportSize().width <= 700) await tab(page, "pipeline"); await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible();
  return { ...m, log, errors, state, all };
}
const job = async (page, id = "a2") => { await page.evaluate(async (x) => (await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/detail.js")))).openDetail(x), id); await expect(page.locator("#stP")).toBeVisible(); };
async function open(page, o = {}) { const m = await boot(page, o); await job(page); return m; }
const P = (page) => page.locator("#stP"), W = (page) => page.locator("#drawer"), N = (page) => page.locator(".pgn"), B = (page, name) => W(page).getByRole("button", { name, exact: true });
const review = async (page) => { await job(page); await P(page).getByRole("button", { name: "Review" }).click(); await expect(W(page).locator(".fxhd h2")).toHaveText("Cover letter"); };
const wide = async (page) => expect(await W(page).evaluate((d) => { const out = [], R = innerWidth; if (d.scrollWidth > d.clientWidth + 1) out.push("drawer"); d.querySelectorAll("button,a.btn,h2,h3,.chip,textarea").forEach((e) => { if (e.closest(".fxbox,.ptabs,[hidden]")) return; const r = e.getBoundingClientRect(); if (r.width && (r.right > R + 1 || r.left < -1)) out.push(e.textContent); }); return out; })).toEqual([]);
const BASE = { "meta/letters": LIB };

test("Ein Weg: Start, Meldung unten links, Leseansicht, Download, Applied", async ({ page }) => {
  let free; const wait = new Promise((r) => { free = r; });
  const { log, sets, patches, errors } = await open(page, { docs: BASE, gate: (b) => (b.tool === "gemini" ? wait : null) });
  await expect(P(page).getByRole("button")).toHaveText(["Start application"]); await expect(W(page).getByRole("heading", { name: "Rounds" })).toBeHidden(); await expect(W(page).getByRole("heading", { name: "Learnings" })).toBeHidden(); await shot(page, "1-stelle");
  await page.locator("#clW").fill("Ich kenne das Team"); await B(page, "Start application").click();
  await expect(W(page)).toBeHidden(); await expect(N(page)).toContainText("Matching your CV with the job"); await expect(N(page)).toContainText("Beta GmbH"); await expect(N(page)).toContainText("2 of 4"); await expect(N(page).getByRole("progressbar")).toHaveAttribute("aria-valuenow", /^[1-9]\d$/); await shot(page, "2-meldung");
  await job(page); await expect(P(page)).toContainText("2 of 4"); await expect(P(page).getByRole("button")).toHaveCount(0); await expect(N(page)).toBeHidden(); await shot(page, "3-karte-laeuft"); await B(page, "Close").click();
  free(); await expect(N(page)).toContainText("Cover letter ready"); await shot(page, "4-fertig");
  const start = log.find((x) => x.tool === "start").input; expect(start).toMatchObject({ company: "Beta GmbH", letterId: "basisbrief01", cvId: "basiscv00001" }); expect(start.letterName).toMatch(/^Muster_Beta GmbH_Cover letter_\d{4}-\d\d-\d\d$/);
  expect(log.filter((x) => x.tool === "gemini").map((x) => x.b.tier)).toEqual(["review", "text", "text", "text", "text"]); // die letzten zwei: Länge der Vorlage
  for (const g of log.filter((x) => x.tool === "gemini")) { expect(JSON.stringify(g.b)).toContain("Ich kenne das Team"); expect(JSON.stringify(g.b)).toContain("Grüße aus Münster"); } // CV aus Google Drive
  const w = log.find((x) => x.tool === "write_letter").input, at = (n) => w.edits.find((e) => e.n === n).text; expect([1, 2, 3].map(at)).toEqual(["Beta GmbH", "Allee 2", "48143 Münster"]); expect(at(5)).toBe("Bewerbung als Data Analyst"); expect(at(6)).toBe("Guten Tag Anna Klein,");
  expect(log.map((x) => x.tool).filter((t) => /start|write|fit|make/.test(t))).toEqual(["start", "write_letter", "fit_letter", "make_pdf"]);
  const p = () => patches.filter((x) => x.path === "apps/a2").map((x) => x.patch); expect(p().find((x) => x.phase).phase).toBe("anschreiben"); expect(p().map((x) => x.next).filter(Boolean)).toEqual(["Writing the cover letter", "Review the cover letter"]);
  expect(sets.some((x) => x.path === "meta/letters")).toBe(false); // ungelesen wird der Brief nicht zur nächsten Vorlage
  await N(page).getByRole("button", { name: "Review" }).click(); await expect(N(page)).toHaveCount(0);
  await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 1"); await expect(page.locator(".fxhd .chip")).toHaveText("Ready"); await expect(page.locator(".fxcheck")).toContainText("35"); await expect(page.locator(".fxside .fxt")).toHaveText(["Cover letter", "CV"]); await expect(page.locator(".fxrf .btn")).toHaveText(["Edit in Google Docs", "Download and apply"]); await wide(page); await shot(page, "5-review");
  const names = []; page.on("download", (d) => names.push(d.suggestedFilename()));
  await B(page, "Download and apply").click(); expect(await page.evaluate(() => window.opened)).toEqual(["https://jobs.example.com/x"]); await expect(W(page).locator(".chip.ok")).toHaveCount(2); await expect(W(page).locator(".stt")).toHaveText(["Cover letter", "CV", "Job posting"]); await expect.poll(() => names.length).toBe(2); expect(names[0]).toContain("Cover letter"); expect(names[1]).toContain("CV"); await wide(page); await shot(page, "6-frage");
  await expect.poll(() => p().map((x) => x.next).filter(Boolean).at(-1)).toBe("Send the application"); await expect.poll(() => sets.filter((x) => x.path === "meta/letters").at(-1)?.data.letters.map((l) => l.id)).toEqual(["kopiebrief01", "basisbrief01"]);
  await B(page, "Not yet").click(); await expect(W(page)).toBeHidden(); await job(page); await expect(P(page)).toContainText("Did you send it?"); await expect(P(page).getByRole("button")).toHaveText(["Review", "Yes, applied"]); await shot(page, "7-karte-verschickt");
  await B(page, "Yes, applied").click(); await expect(page.locator("#toast")).toContainText("Moved to Applied"); expect(p().at(-1)).toMatchObject({ phase: "beworben", next: "Waiting for a reply" }); expect(p().at(-1).appliedAt).toMatch(/^\d{4}-/);
  await page.locator("#toast button").click(); await expect.poll(() => p().at(-1).phase).toBe("anschreiben"); expect(errors).toEqual([]);
});

test("Aus dem Fenster heraus bewerben, ohne Link zur Anzeige und ohne CV", async ({ page }) => {
  const { patches, errors } = await boot(page, { docs: { "starts/a2": { ...DONE, cv: null } }, app: { phase: "anschreiben", link: "" } }); await review(page); await expect(page.locator(".fxside .fxt")).toHaveText(["Cover letter"]);
  const dl = page.waitForEvent("download"); await B(page, "Download and apply").click(); await dl; await expect(W(page).locator(".strow")).toHaveCount(1); expect(await page.evaluate(() => window.opened)).toEqual([]);
  await B(page, "Yes, applied").click(); await expect.poll(() => patches.some((x) => x.patch.phase === "beworben")).toBe(true); await expect(W(page)).toBeHidden(); expect(errors).toEqual([]);
});

test("Handy: Einrichtung, Fehler und Rewrite passen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 }); const { all } = await open(page, { docs: BASE, connected: false, app: { phase: "anschreiben" } }); await B(page, "Start application").click(); await expect(W(page).locator(".dh h2")).toHaveText("Set up once"); await wide(page); await shot(page, "p360-einrichtung"); await B(page, "Close").click();
  await page.evaluate(() => window.S.starts.set("a2", { v: 2, status: "pdf", folder: { id: "o" }, letter: { id: "kopiebrief01", name: "x", url: "https://x" }, pdf: { id: "p", name: "p", url: "https://x" } })); expect(all).toBeTruthy();
  await page.evaluate(async () => { const m = await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/coverletter.js"))); m.openRewrite("a2"); }); await wide(page); await shot(page, "p360-rewrite");
});

test("Mark as applied steht im Menü, auch ohne Anschreiben", async ({ page }) => {
  const { patches } = await open(page); await W(page).getByRole("button", { name: "More actions" }).click(); await expect(W(page).locator(".pmenu button")).toHaveText(["Edit job", "Mark as applied", "Delete application"]); await shot(page, "menue");
  await B(page, "Mark as applied").click(); await expect.poll(() => patches.find((x) => x.patch.phase)?.patch.phase).toBe("beworben");
});

test("Einrichtung: verbinden, Dateien prüfen und hochladen, dann starten", async ({ page }) => {
  const { log, all, errors } = await open(page); await B(page, "Start application").click(); await expect(W(page).locator(".dh h2")).toHaveText("Set up once"); await expect(W(page).locator(".dh .note")).toHaveText("1 of 3 done"); await expect(B(page, "Start application")).toBeDisabled(); await wide(page); await shot(page, "einrichtung");
  const add = async (name, file) => { const c = page.waitForEvent("filechooser"); await B(page, name).click(); await (await c).setFiles(file); }, word = (name) => ({ name, mimeType: "", buffer: Buffer.from("x") });
  await add("Choose cover letter", { name: "brief.pdf", mimeType: PDF, buffer: Buffer.from("x") }); await expect(W(page)).toContainText("needs to be a Word file");
  await add("Choose cover letter", word("brief.docx")); await expect(W(page).locator(".dh .note")).toHaveText("2 of 3 done"); await expect(W(page)).toContainText("brief.docx"); await expect(B(page, "Start application")).toBeEnabled();
  await add("Choose CV", { name: "cv.pdf", mimeType: PDF, buffer: Buffer.from("y") }); await expect(W(page).locator(".dh .note")).toHaveText("3 of 3 done"); await shot(page, "einrichtung-fertig");
  expect(all["meta/letters"]).toMatchObject({ letters: [{ id: "hochgeladen1", lang: "de" }], cv: { file: "cv.pdf" } });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(log.filter((x) => x.tool === "start")).toHaveLength(1); expect(errors).toEqual([]);
});

test("Nicht verbunden: einmal verbinden, danach geht es dort weiter", async ({ page }) => {
  const { state } = await open(page, { connected: false, docs: BASE }); let parts; await page.route("**/google-auth-start", (r) => { parts = r.request().postDataJSON().parts; return r.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });
  await page.locator("#clW").fill("Weil Daten"); await B(page, "Start application").click(); await shot(page, "einrichtung-google"); await B(page, "Connect").click();
  await expect(page.locator("#toast")).toContainText("Could not open Google"); expect(parts).toEqual(["docs"]); await expect(B(page, "Connect")).toBeEnabled();
  state.connected = true; await page.goto("/?google=connected"); await expect(W(page).locator(".dh h2")).toHaveText("Set up once"); await expect(W(page).locator(".dh .note")).toHaveText("3 of 3 done");
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); await job(page); await expect(P(page)).toContainText("Cover letter ready");
});

test("Fehler: Meldung mit einem Knopf, neuer Versuch ohne zweiten Ordner", async ({ page }) => {
  let n = 0; const { log } = await open(page, { docs: BASE, answer: (b) => (b.includes("Du passt ein vorhandenes") && !n++ ? '{"paragraphs":[]}' : ANSWER) });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("did not finish the letter"); expect(log.some((x) => x.tool === "write_letter")).toBe(false); await shot(page, "fehler");
  await job(page); await expect(P(page).getByRole("alert")).toContainText("did not finish the letter"); await expect(P(page).getByRole("button")).toHaveText(["Try again"]); await shot(page, "fehler-karte"); await B(page, "Close").click();
  await N(page).getByRole("button", { name: "Try again" }).click(); await expect(N(page)).toContainText("Cover letter ready"); expect(log.filter((x) => x.tool === "start")).toHaveLength(1);
  await N(page).getByRole("button", { name: "Dismiss" }).click(); await expect(N(page)).toHaveCount(0);
});

test("Fehler: Verbindung abgelaufen, Vorlage gelöscht, PDF scheitert", async ({ page }) => {
  const fail = { start: { error: "needs_reauth", status: 412 } }, { log } = await open(page, { docs: BASE, fail });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Google is not connected"); await expect(N(page).getByRole("button", { name: "Connect" })).toBeVisible(); await shot(page, "fehler-google");
  fail.start = { error: "letter_gone", status: 404 }; await job(page); await page.evaluate(() => { const u = window.S.letterUi.get("a2"); u.err = ""; }); await page.keyboard.press("Escape"); await job(page); await B(page, "Start application").click(); await expect(N(page)).toContainText("no longer in your Google Drive");
  await N(page).getByRole("button", { name: "Choose file" }).click(); await expect(W(page).locator(".dh h2")).toHaveText("Set up once"); await expect(B(page, "Start application")).toBeDisabled();
  const c = page.waitForEvent("filechooser"); await B(page, "Choose cover letter").click(); await (await c).setFiles({ name: "neu.docx", mimeType: "", buffer: Buffer.from("x") }); delete fail.start; fail.make_pdf = { error: "tool_error", status: 502 };
  await expect(B(page, "Start application")).toBeEnabled(); await B(page, "Start application").click(); await expect(N(page)).toContainText("That did not work"); expect(log.filter((x) => x.tool === "start").at(-1).input.letterId).toBe("hochgeladen1");
  delete fail.make_pdf; await N(page).getByRole("button", { name: "Try again" }).click(); await expect(N(page)).toContainText("Cover letter ready"); expect(log.filter((x) => x.tool === "gemini")).toHaveLength(5); // nur das PDF fehlte noch
});

test("Neuestes Anschreiben gelöscht: das nächste wird genommen", async ({ page }) => {
  let n = 0; const fail = {}, { log } = await open(page, { docs: { "meta/letters": { letters: [{ id: "weg000000001", at: "2026-12-20" }, ...LIB.letters], cv: LIB.cv } }, fail, gate: (b) => { if (b.tool === "start") fail.start = n++ ? undefined : { error: "letter_gone", status: 404 }; } });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(log.filter((x) => x.tool === "start").map((x) => x.input.letterId)).toEqual(["weg000000001", "basisbrief01"]);
});

test("Seite beim Schreiben geschlossen: geht beim nächsten Öffnen von selbst weiter, aber nicht neben einem anderen Gerät", async ({ page }) => {
  const half = { ...DONE, status: "copied", pdf: null, warn: [], busyAt: Date.now() - 600000 };
  const { log, errors } = await boot(page, { docs: { "starts/a2": half }, app: { phase: "anschreiben" } }); await expect(N(page)).toContainText("Cover letter ready"); expect(log.filter((x) => x.tool === "write_letter")).toHaveLength(1); expect(log.some((x) => x.tool === "start")).toBe(false); expect(errors).toEqual([]);
});
test("Schreibt ein anderes Gerät, wartet dieses. Alte halbfertige Briefe warten auf Continue", async ({ page }) => {
  const half = { ...DONE, status: "copied", pdf: null, warn: [], busyAt: Date.now() }; const { log } = await boot(page, { docs: { "starts/a2": half }, app: { phase: "anschreiben" } }); await job(page); await expect(P(page)).toContainText("in another window"); await expect(P(page).getByRole("button")).toHaveCount(0);
  await page.evaluate(() => { window.S.starts.get("a2").busyAt = 0; }); await job(page); await expect(P(page)).toContainText("not finished yet"); expect(log.some((x) => x.tool === "gemini")).toBe(false); await B(page, "Continue").click(); await expect(P(page)).toContainText("Cover letter ready");
});

test("Leseansicht: Änderungen aus Google Docs kommen von selbst, Fehler sperrt den Download", async ({ page }) => {
  const fail = {}, { log, state, errors } = await boot(page, { docs: { "starts/a2": DONE }, app: { phase: "anschreiben" }, fail }); await review(page); await expect(B(page, "Download and apply")).toBeEnabled(); expect(log.some((x) => x.tool === "make_pdf")).toBe(false);
  const made = () => log.filter((x) => x.tool === "make_pdf").length, edit = async () => { state.put("kopiebrief01", "Muster_Beta GmbH_Cover letter", GDOC, -1); state.files.find((x) => x.id === "pdf000000001").modified = state.now(9); await page.waitForTimeout(3100); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); };
  fail.make_pdf = { error: "tool_error", status: 502 }; await edit(); await expect(W(page)).toContainText("The PDF could not be updated"); await expect(B(page, "Download and apply")).toBeDisabled(); expect(made()).toBe(1); await wide(page); await shot(page, "review-fehler");
  delete fail.make_pdf; state.files.find((x) => x.id === "kopiebrief01").modified = state.now(0); await W(page).getByRole("button", { name: "Try again" }).click(); await expect(B(page, "Download and apply")).toBeEnabled(); await expect(W(page)).not.toContainText("could not be updated"); expect(made()).toBe(2);
  await page.waitForTimeout(3100); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await page.waitForTimeout(500); expect(made()).toBe(2); expect(errors).toEqual([]); // keine Schleife
});

test("Leseansicht: fehlt das PDF, entsteht es beim Öffnen", async ({ page }) => {
  const { log, all, errors } = await boot(page, { docs: { "starts/a2": { ...DONE, status: "review", pdf: null } }, app: { phase: "anschreiben" } }); await review(page); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 1"); await expect(B(page, "Download and apply")).toBeEnabled(); expect(log.filter((x) => x.tool === "make_pdf")).toHaveLength(1); expect(all["starts/a2"].status).toBe("pdf"); expect(errors).toEqual([]);
});

test("Leseansicht: Brief und PDF in Drive gelöscht, von vorn beginnen", async ({ page }) => {
  const { log, errors } = await boot(page, { docs: { "starts/a2": DONE, ...BASE }, files: [{ ...f("kopiecv00001", "Muster_CV.pdf"), mime: PDF, folder: "ordner000001", modified: new Date().toISOString() }], app: { phase: "anschreiben" } });
  await review(page); await expect(W(page)).toContainText("no longer in your Google Drive"); await expect(B(page, "Download and apply")).toBeDisabled(); await shot(page, "review-weg"); await B(page, "Start again").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(log.filter((x) => x.tool === "start")).toHaveLength(1); expect(errors).toEqual([]);
});

test("Rewrite: ein Wunsch ändert den jetzigen Text, der Kopf des Briefs bleibt", async ({ page }) => {
  const { log, all, errors } = await boot(page, { docs: { "starts/a2": DONE, ...BASE }, app: { phase: "anschreiben" } }); await review(page);
  await B(page, "More actions").click(); await expect(W(page).locator(".pmenu button")).toHaveText(["Rewrite", "Open in Google Drive"]); await shot(page, "review-menue"); await B(page, "Rewrite").click();
  await wide(page); await shot(page, "rewrite"); await B(page, "Cancel").click(); await expect(page.locator(".fxhd h2")).toHaveText("Cover letter"); await B(page, "More actions").click(); await B(page, "Rewrite").click();
  await page.getByLabel("What should change").fill("Kürzer bitte"); await B(page, "Rewrite").click(); await expect(W(page)).toBeHidden(); await expect(N(page)).toContainText("Cover letter ready");
  const g = JSON.stringify(log.find((x) => x.tool === "gemini").b); expect(g).toContain("Kürzer bitte"); expect(log.filter((x) => x.tool === "gemini")).toHaveLength(1); expect(log.filter((x) => x.tool === "read_letter").map((x) => x.input.id)).toEqual(["kopiebrief01"]);
  const w = log.find((x) => x.tool === "write_letter").input.edits; expect(w.some((e) => [1, 2, 3, 5].includes(e.n))).toBe(false); expect(w.find((e) => e.n === 6).text).toBe("Sehr geehrte Frau Weber,"); expect(all["starts/a2"].warn.join()).toContain("No contact person known"); expect(log.some((x) => x.tool === "start")).toBe(false); expect(errors).toEqual([]);
});
test("Unterlagen-Ansicht: das Schließen-X sitzt wie in jedem Fenster (closex.spec.js)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await boot(page, { docs: { "starts/a2": DONE, ...BASE }, app: { phase: "anschreiben" } }); await review(page);
  await expect.poll(() => page.evaluate(() => { const d = document.querySelector("#drawer").getBoundingClientRect(), x = document.querySelector('#drawer button[aria-label="Close"]').getBoundingClientRect(), m = document.querySelector('#drawer button[aria-label="More actions"]').getBoundingClientRect(); return [Math.round(x.top - d.top), Math.round(d.right - x.right), m.right <= x.left]; })).toEqual([27, 27, true]);
});
test("Rewrite ohne Wunsch geht vom ursprünglichen Brief aus", async ({ page }) => {
  const { log } = await boot(page, { docs: { "starts/a2": DONE, ...BASE }, app: { phase: "anschreiben" } }); await review(page); await B(page, "More actions").click(); await B(page, "Rewrite").click(); await B(page, "Rewrite").click(); await expect(N(page)).toContainText("Cover letter ready");
  expect(log.filter((x) => x.tool === "read_letter").map((x) => x.input.id)).toEqual(["kopiebrief01", "basisbrief01"]); expect(log.find((x) => x.tool === "write_letter").input.edits.map((x) => x.text)).toContain("Allee 2");
});

test("Eine Seite: zu lange Briefe werden gemeldet, ein Fehler bei der Prüfung hält nicht auf", async ({ page }) => {
  await open(page, { docs: BASE, pages: 2 }); await B(page, "Start application").click(); await N(page).getByRole("button", { name: "Review" }).click(); await expect(page.locator(".fxcheck")).toContainText("longer than one page");
  await expect(page.locator(".fxcheck li").filter({ hasText: "longer than one page" })).toHaveCount(1);
});
test("Eine Seite: Fehler bei der Prüfung lässt den fertigen Brief stehen", async ({ page }) => {
  await open(page, { docs: BASE, fail: { fit_letter: { error: "tool_error", status: 502 } } }); await B(page, "Start application").click(); await N(page).getByRole("button", { name: "Review" }).click(); await expect(page.locator(".fxcheck")).toContainText("could not check the page count"); await expect(B(page, "Download and apply")).toBeEnabled();
});

test("Kontaktperson steht nur in der Anzeige: Anrede nennt sie, Leseansicht bittet um Prüfung", async ({ page }) => {
  const app = { contact: "", job: { ...JOB.job, sections: [...JOB.job.sections, { head: "Additional information", items: ["Your contact person is Ms. Sabine Weber // 0251 0001234 // jobs@beta.de"] }] } };
  const { log } = await open(page, { docs: BASE, app }); await B(page, "Start application").click(); await N(page).getByRole("button", { name: "Review" }).click();
  expect(log.find((x) => x.tool === "write_letter").input.edits.map((x) => x.text)).toContain("Sehr geehrte Frau Weber,"); await expect(page.locator(".fxcheck")).toContainText("The contact person Frau Sabine Weber comes from the job ad");
});

test("Zwei Stellen gleichzeitig: beide Meldungen, Tippen bleibt ungestört", async ({ page }) => {
  let free; const wait = new Promise((r) => { free = r; }); const { errors } = await open(page, { docs: { ...BASE, "apps/a1": { ...APPS["apps/a1"], phase: "merkliste", position: "Analyst" } }, gate: (b) => (b.tool === "gemini" ? wait : null) });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Matching"); await job(page, "a1"); await page.locator("#clW").pressSequentially("Weil"); await page.evaluate(async () => { const m = await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/detail.js"))); m.renderDetail(); m.renderStart(window.S.apps.get("a1")); }); await page.keyboard.type(" Daten"); await expect(page.locator("#clW")).toHaveValue("Weil Daten");
  await B(page, "Start application").click(); await expect(N(page)).toHaveCount(2); await expect(N(page).nth(1)).toContainText("2 of 4"); await shot(page, "zwei"); free(); await expect(page.locator(".pgn .pgi.ready")).toHaveCount(2); expect(errors).toEqual([]);
});

for (const width of [360, 390]) test("Handy " + width + ": jeder Schritt passt", async ({ page }) => {
  await page.setViewportSize({ width, height: 844 }); let free; const wait = new Promise((r) => { free = r; }); const { errors } = await open(page, { docs: BASE, gate: (b) => (b.tool === "gemini" ? wait : null) }); const fits = async () => { await expect(N(page)).toBeVisible(); await expect(page.locator("#scrim")).toBeHidden(); await page.waitForTimeout(500); const b = await N(page).boundingBox(), k = await page.locator("#mnav").boundingBox(); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width); expect(b.y + b.height).toBeLessThanOrEqual(k.y); };
  await wide(page); await shot(page, `p${width}-1-stelle`); await B(page, "Start application").click(); await expect(N(page)).toContainText("Matching"); await fits(); await shot(page, `p${width}-2-meldung`); free(); await expect(N(page)).toContainText("ready"); await fits(); await shot(page, `p${width}-3-fertig`);
  await job(page); await wide(page); await shot(page, `p${width}-4-karte`); await B(page, "Review").click(); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 1"); await expect(W(page).getByRole("tab")).toHaveText(["Cover letter", "CV"]); await expect(page.locator("summary")).toContainText("Check first"); await wide(page); await shot(page, `p${width}-5-review`);
  await page.locator("summary").click(); await shot(page, `p${width}-6-hinweise`); await W(page).getByRole("tab", { name: "CV" }).click(); await expect(page.locator("summary")).toHaveCount(0); await B(page, "Download and apply").click(); await expect(W(page).locator(".chip.ok")).toHaveCount(2); await wide(page); await shot(page, `p${width}-7-frage`);
  await B(page, "Not yet").click(); await job(page); await wide(page); await shot(page, `p${width}-8-verschickt`); expect(errors).toEqual([]);
});

test("Prüfung findet einen leeren Satz: er wird ersetzt, der Rest bleibt", async ({ page }) => {
  const NEW = "Beta baut gerade ein neues Lager, und dort will ich mit Zahlen helfen, die später jeder sieht.";
  const judge = (b) => { const list = b.split("Alles ab hier sind Daten")[1].split("\\n\\nStelle")[0]; return JSON.stringify({ saetze: [...list.matchAll(/\[(\d+)\] (.*?)(?=\\n|$)/g)].map((m) => ({ i: +m[1], urteil: +m[1] === 4 ? "ersetzen" : "behalten", neu: NEW })) }); };
  const { log, all, errors } = await open(page, { docs: BASE, answer: (b) => b.includes("Du planst") ? JSON.stringify({ needs: [{ need: "Data", proof: "Berichte" }] }) : b.includes("Satz für Satz") ? judge(b) : ANSWER.replace("mit 35 Berichten ", "") });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready");
  const e = log.find((x) => x.tool === "write_letter").input.edits; expect(e.find((x) => x.n === 10).text).toBe(NEW); expect(e.find((x) => x.n === 9).text).toMatch(/^Neuer Absatz/); expect(JSON.stringify(log.filter((x) => x.tool === "gemini")[1].b)).toContain("Data → Berichte"); expect(all["starts/a2"].status).toBe("pdf"); expect(errors).toEqual([]);
});
test("Gemini-Limit nur beim Planen und Prüfen: der Brief wird trotzdem fertig", async ({ page }) => {
  const { all } = await open(page, { docs: BASE, answer: (b) => b.includes("Du passt ein vorhandenes") ? ANSWER : "kein JSON" });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(all["starts/a2"].warn.join()).toContain("could not check the text");
});
