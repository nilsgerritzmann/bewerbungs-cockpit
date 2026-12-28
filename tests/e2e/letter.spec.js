import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { mockBackend, APPS, tab } from "./helpers.js";
import { DOCX, editDocx, makeDocx, readDocx } from "./word.js";

// Start application (features/coverletter.js): Kopie, Anpassung durch Gemini, PDF, Leseansicht, Verschicken. Die Dateien liegen im nachgestellten Speicher, ältere Bewerbungen im nachgestellten Google Drive. PDF_FN zeigt auf Wunsch auf die echte Function pdf, dann sind auch die PDFs echt.
const PROFILE = { "meta/profile": { name: "Max Muster", done: true, text: "Praktikum Controlling" } };
const JOB = { ...APPS["apps/a2"], position: "Data Analyst", contact: "Anna Klein, HR", events: [], docs: [], job: { intro: "Beta GmbH, Allee 2, 48143 Münster", sections: [{ head: "Tasks", items: ["Analyse data"] }] } };
const LINES = ["Max Muster", "Siemens AG", "Werkstraße 5", "80333 München", "Münster, 3. November 2026", "Bewerbung als Trainee", "Sehr geehrte Frau Weber,", "hiermit bewerbe ich mich als Trainee bei Siemens in München. " + "a".repeat(80), "In Praktika habe ich Berichte gebaut. " + "b".repeat(80), "Die Stelle reizt mich sehr.", "Siemens finde ich spannend.", "Über ein Gespräch freue ich mich.", "Mit freundlichen Grüßen", "Max Muster"];
const paras = LINES.map((text, n) => ({ n, text, plain: true, start: 0, end: 0 }));
const f = (id, name) => ({ id, name, url: "https://docs.google.com/document/d/" + id });
const ANSWER = JSON.stringify({ paragraphs: [7, 8, 9, 10, 11].map((n) => ({ n, text: `Neuer Absatz ${n === 9 ? "mit 35 Berichten " : ""}` + "bei Beta passt gut zu mir, weil ich gern mit Daten arbeite. " })), address: [1, 2, 3], oldCompany: "Siemens AG", companyAddress: ["Beta GmbH", "Allee 2", "48143 Münster"] });
const LIB = { letters: [{ id: "own-brief", url: "", company: "", file: "Anschreiben.docx", lang: "de", at: "2026-12-01" }], cv: { id: "own-cv", url: "", file: "CV.pdf", at: "2026-12-01" } };
const OLDLIB = { letters: [{ id: "basisbrief01", url: "https://docs.google.com/x", company: "", file: "Anschreiben.docx", lang: "de", at: "2026-12-01" }], cv: { id: "basiscv00001", file: "CV.pdf", at: "2026-12-01" } };
const rec = (name, mime, path, folder, x = {}) => ({ kind: "file", name, mime, path, folder, size: 9, modified: "2026-12-01T10:00:00.000Z", ...x });

const GDOC = "application/vnd.google-apps.document", PDF = "application/pdf", SHOT = process.env.SHOT;
let bytes;
test.beforeAll(async ({ browser }) => { const p = await browser.newPage(); await p.setContent('<div style="font:11pt Arial"><h1>Anschreiben</h1>' + "<p>Grüße aus Münster, hiermit bewerbe ich mich.</p>".repeat(12) + "</div>"); bytes = (await p.pdf({ format: "A4", margin: { top: "20mm", left: "20mm", right: "20mm" } })).toString("base64"); await p.close(); });
const shot = async (page, n) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOT}/${n}.png` }); } };
const DONE = { v: 2, appId: "a2", company: "Beta GmbH", status: "pdf", at: "2026-12-23", src: "basisbrief01", folder: f("ordner000001", "Beta GmbH"), letter: f("kopiebrief01", "Muster_Beta GmbH_Cover letter"), cv: f("kopiecv00001", "Muster_Beta GmbH_CV.pdf"), pdf: { ...f("pdf000000001", "Muster_Beta GmbH_Cover letter.pdf"), pages: 1 }, lang: "de", why: "", address: ["Beta GmbH", "Allee 2", "48143 Münster"], contact: "Anna Klein", changes: [], warn: ["No contact person known, the greeting is general"] };

/* Nachgestelltes Drive: files ist der Stand, tools läuft jedes Werkzeug. gate hält Aufrufe an, fail lässt sie scheitern. */
async function boot(page, { docs = {}, connected = true, answer = () => ANSWER, fail = {}, pages = 1, gate, files = [], app = {}, url = "/", init, brief = LINES } = {}) {
  const store = new Map([["u/brief", makeDocx(brief)], ["u/cv", Buffer.from(bytes, "base64")], ["u/mycv", Buffer.from(bytes, "base64")]]);
  docs = { ...(docs["meta/letters"] === OLDLIB ? {} : { "files/own-mine": { kind: "folder", name: "My documents", modified: "2026-12-01T10:00:00.000Z" }, "files/own-brief": rec("Muster_Cover letter.docx", DOCX, "u/brief", "own-mine"), "files/own-cv": rec("Muster_CV.pdf", PDF, "u/cv", "own-mine") }), ...docs };
  const log = [], errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const now = (min = 0) => new Date(Date.now() - min * 60000).toISOString(), put = (id, name, mime, min) => { const old = files.find((x) => x.id === id), n = { ...f(id, name), mime, folder: "ordner000001", modified: now(min) }; if (old) Object.assign(old, n); else files.push(n); return n; };
  const st = docs["starts/a2"]; if (st && !files.length) { if (st.letter) put(st.letter.id, st.letter.name, GDOC, 10); if (st.cv) put(st.cv.id, st.cv.name, PDF, 30); if (st.pdf) put(st.pdf.id, st.pdf.name, PDF, 9); }
  const state = { connected, files, put, now };
  if (init) await page.addInitScript(init);
  const all = { ...APPS, "apps/a2": { ...JOB, link: "https://jobs.example.com/x", ...app }, ...PROFILE, ...docs };
  const m = await mockBackend(page, { docs: all, store, pdf: async (b) => { const x = { tool: "pdf", b }; log.push(x); if (gate) await gate(x); if (process.env.PDF_FN) return (await fetch(process.env.PDF_FN, { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify(b) })).json(); return fail.pdf || { pdf: bytes, pages: typeof pages === "function" ? pages(b) : pages, level: b.tries ? 2 : 0 }; }, google: async (b) => {
    if (b.server === "Google" && b.tool === "status") return { connected: state.connected, calendar: state.connected, gmail: state.connected, docs: state.connected };
    if (b.server !== "Google Docs") return undefined;
    log.push(b); if (gate) await gate(b); if (fail[b.tool]) return { __error: fail[b.tool] };
    const i = b.input;
    if (b.tool === "list_files") return { root: { id: "w", name: "Applications", url: "https://drive.google.com/w" }, folders: [{ id: "ordner000001", name: "Beta GmbH", url: "https://drive.google.com/o" }], files: files.map((x) => ({ ...x })) };
    if (b.tool === "read_file") return i.as === "docx" ? { mime: DOCX, name: "Alter Brief", data: makeDocx(LINES).toString("base64") } : { mime: PDF, data: bytes };
    if (b.tool === "make_pdf") { put("pdf000000001", "Muster_Beta GmbH_Cover letter.pdf", PDF); return { ...f("pdf000000001", "Muster_Beta GmbH_Cover letter.pdf"), pages }; }
    return { trash_file: {}, read_letter: { revision: "r1", paras }, write_letter: { ok: true }, fit_letter: { pages, level: 1 } }[b.tool];
  }, gemini: async (b) => { const x = { tool: "gemini", b }; log.push(x); if (gate) await gate(x); return answer(JSON.stringify(b)); } });
  await page.addInitScript(() => { window.opened = []; window.open = (u) => { window.opened.push(u); return null; }; }); // fremde Seiten öffnet kein Test
  // Geschriebenes gilt auch beim nächsten Laden, sonst sähe ein zweiter Aufruf den alten Stand
  page.on("request", (q) => { const u = q.url(); if (q.method() === "DELETE" && u.includes("/rest/v1/documents")) delete all[new URL(u).searchParams.get("path").slice(3)]; if (q.method() !== "POST") return; if (u.includes("/rest/v1/documents")) for (const r of [].concat(q.postDataJSON())) all[r.path] = r.data; if (u.includes("/rpc/doc_update")) { const b = q.postDataJSON(); all[b.p_path] = { ...all[b.p_path], ...b.p_patch }; } });
  await page.goto(url); if (page.viewportSize().width <= 700) await tab(page, "pipeline"); await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible();
  /* Zeilen des Anschreibens, so wie es gerade im Speicher liegt */
  const own = () => all["files/" + all["starts/a2"].letter.id], text = async () => readDocx(store.get(own().path));
  return { ...m, log, errors, state, all, own, text };
}
const job = async (page, id = "a2") => { await page.evaluate(async (x) => (await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/detail.js")))).openDetail(x), id); await expect(page.locator("#stP")).toBeVisible(); };
async function open(page, o = {}) { const m = await boot(page, o); await job(page); return m; }
const P = (page) => page.locator("#stP"), W = (page) => page.locator("#drawer"), N = (page) => page.locator(".pgn"), B = (page, name) => W(page).getByRole("button", { name, exact: true });
const review = async (page) => { await job(page); await P(page).getByRole("button", { name: "Review" }).click(); await expect(W(page).locator(".fxhd h2")).toHaveText("Cover letter"); };
const wide = async (page) => expect(await W(page).evaluate((d) => { const out = [], R = innerWidth; if (d.scrollWidth > d.clientWidth + 1) out.push("drawer"); d.querySelectorAll("button,a.btn,h2,h3,.chip,textarea").forEach((e) => { if (e.closest(".fxbox,.ptabs,[hidden]")) return; const r = e.getBoundingClientRect(); if (r.width && (r.right > R + 1 || r.left < -1)) out.push(e.textContent); }); return out; })).toEqual([]);
const BASE = { "meta/letters": LIB };

const DO = "Download PDF", field = (page, name) => W(page).getByLabel(name, { exact: true });
const pick = async (page, name, file) => { const c = page.waitForEvent("filechooser"); await B(page, name).click(); await (await c).setFiles(file); };
test("Ein Weg: Start, Meldung unten links, Leseansicht, Download, Applied", async ({ page }) => {
  let free; const wait = new Promise((r) => { free = r; });
  const { log, sets, patches, errors, all, own, text, store } = await open(page, { docs: BASE, connected: false, gate: (b) => (b.tool === "gemini" ? wait : null) });
  await expect(P(page).locator(".strow")).toHaveCount(1); await expect(P(page).locator(".strow")).toContainText("Your cover letterAnschreiben.docx"); await expect(P(page).getByRole("button")).toHaveText(["Add another", "Start application"]); await expect(W(page).getByRole("heading", { name: "Rounds" })).toBeHidden(); await shot(page, "1-stelle");
  await page.locator("#clW").fill("Ich kenne das Team"); await B(page, "Start application").click();
  await expect(W(page)).toBeHidden(); await expect(N(page)).toContainText("Adapting your letter to the job"); await expect(N(page)).toContainText("Beta GmbH"); await expect(N(page)).toContainText("2 of 4"); await expect(N(page).getByRole("progressbar")).toHaveAttribute("aria-valuenow", /^[1-9]\d$/); await shot(page, "2-meldung");
  await job(page); await expect(P(page)).toContainText("2 of 4"); await expect(P(page).getByRole("button")).toHaveCount(0); await expect(N(page)).toBeHidden(); await shot(page, "3-karte-laeuft"); await B(page, "Close").click();
  free(); await expect(N(page)).toContainText("Cover letter ready"); await shot(page, "4-fertig");
  expect(own().name).toMatch(/^Muster_Beta GmbH_Cover letter_\d{4}-\d\d-\d\d\.docx$/); expect(all["starts/a2"].cv.id).toBe("own-cv"); expect(all["files/" + all["starts/a2"].folder.id].name).toBe("Beta GmbH");
  expect(log.filter((x) => x.tool === "gemini").map((x) => x.b.tier)).toEqual(["text", "review", "text", "text", "text", "text"]); // ohne brauchbare Antwort beim Anpassen schreibt der Agent, die letzten zwei: Länge der Vorlage
  for (const g of log.filter((x) => x.tool === "gemini")) { expect(JSON.stringify(g.b)).toContain("Ich kenne das Team"); expect(JSON.stringify(g.b)).toContain("Grüße aus Münster"); } // Text aus der CV-Datei
  const t = await text(); expect(t.slice(0, 7)).toEqual(["Max Muster", "Beta GmbH", "Allee 2", "48143 Münster", expect.stringMatching(/^Münster, /), "Bewerbung als Data Analyst", "Guten Tag Anna Klein,"]); expect(t[7]).toMatch(/^Neuer Absatz/); expect(await readDocx(store.get("u/brief"))).toEqual(LINES);
  expect(log.filter((x) => x.tool === "pdf")).toHaveLength(1); expect(log.some((x) => x.server === "Google Docs")).toBe(false); // ein PDF für Prüfung und Datei, nichts in Drive
  const p = () => patches.filter((x) => x.path === "apps/a2").map((x) => x.patch); expect(p().find((x) => x.phase).phase).toBe("anschreiben"); expect(p().map((x) => x.next).filter(Boolean)).toEqual(["Writing the cover letter", "Review the cover letter"]);
  expect(sets.some((x) => x.path === "meta/letters")).toBe(false); // ungelesen wird der Brief nicht zur nächsten Vorlage
  await N(page).getByRole("button", { name: "Review" }).click(); await expect(N(page)).toHaveCount(0);
  await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 1"); await expect(page.locator(".fxhd .chip")).toHaveText("Ready"); await expect(page.locator(".fxcheck")).toContainText("35"); await expect(page.locator(".fxedf .fxt")).toHaveText(["Cover letter", "CV"]); await expect(page.locator(".fxform .stfl")).toHaveText(["Address", "Subject", "Greeting", "Which job", "Your strengths", "Why this job", "Why this company", "Closing"]); await expect(page.locator(".fxrf .btn")).toHaveText(["Word", DO]); await wide(page); await shot(page, "5-review");
  const names = []; page.on("download", (d) => names.push(d.suggestedFilename()));
  await B(page, DO).click(); await expect(W(page).locator(".chip.ok")).toHaveCount(2); expect(await page.evaluate(() => window.opened)).toEqual([]); await expect(W(page).locator(".stt")).toHaveText(["Cover letter", "CV", "Job posting"]); await expect.poll(() => names.length).toBe(2); expect(names[0]).toMatch(/Cover letter.*\.pdf$/); expect(names[1]).toContain("CV"); await wide(page); await shot(page, "6-frage");
  await B(page, "Open").click(); expect(await page.evaluate(() => window.opened)).toEqual(["https://jobs.example.com/x"]);
  await expect.poll(() => p().map((x) => x.next).filter(Boolean).at(-1)).toBe("Send the application"); await expect.poll(() => sets.filter((x) => x.path === "meta/letters").at(-1)?.data.letters.length).toBe(2);
  await B(page, "Not yet").click(); await expect(W(page)).toBeHidden(); await job(page); await expect(P(page)).toContainText("Did you send it?"); await expect(P(page).getByRole("button")).toHaveText(["Review", "Yes, applied"]); await shot(page, "7-karte-verschickt");
  await B(page, "Yes, applied").click(); await expect(page.locator("#toast")).toContainText("Moved to Applied"); expect(p().at(-1)).toMatchObject({ phase: "beworben", next: "Waiting for a reply" }); expect(p().at(-1).appliedAt).toMatch(/^\d{4}-/);
  await page.locator("#toast button.btn").click(); await expect.poll(() => p().at(-1).phase).toBe("anschreiben"); expect(errors).toEqual([]);
});

const ready = async (page, o = {}) => { const m = await open(page, { docs: BASE, connected: false, ...o }); await B(page, "Start application").click(); await N(page).getByRole("button", { name: "Review" }).click(); await expect(page.locator(".fxcnt")).toContainText("Page 1"); await expect(W(page).locator(".fxform textarea").first()).toBeAttached(); return m; };
test("Text ändern: speichert von selbst, PDF neu, Undo my changes", async ({ page }) => {
  const m = await ready(page), before = await m.text(), pdfs = () => m.log.filter((x) => x.tool === "pdf").length, n = pdfs();
  await field(page, "Why this job").fill("Mein eigener Satz.\nUnd noch ein Absatz."); await field(page, "Closing").pressSequentially(" Bis bald."); await expect.poll(async () => (await m.text())[9]).toBe("Mein eigener Satz."); await expect.poll(pdfs).toBeGreaterThan(n);
  await expect.poll(async () => (await m.text())[12]).toMatch(/Bis bald\.$/); expect((await m.text())[10]).toBe("Und noch ein Absatz."); await expect(field(page, "Closing")).toBeFocused();
  await field(page, "Address").fill("Beta GmbH\nAllee 2\nPostfach 9\n48143 Münster"); await field(page, "Subject").focus(); await expect.poll(async () => (await m.text()).slice(1, 6)).toEqual(["Beta GmbH", "Allee 2", "Postfach 9", "48143 Münster", expect.stringMatching(/^Münster, /)]); await expect(B(page, DO)).toBeEnabled(); await shot(page, "text-geaendert");
  // sofort laden, ohne auf das Speichern zu warten
  await field(page, "Greeting").fill("Hallo Frau Klein,"); const dl = page.waitForEvent("download"); await B(page, "Word").click(); const t = await readDocx(fs.readFileSync(await (await dl).path())); expect(t).toContain("Hallo Frau Klein,"); expect(t).toContain("Und noch ein Absatz.");
  await B(page, "More actions").click(); await expect(W(page).locator(".pmenu button")).toHaveText(["Rewrite", "Save as template", "Upload my edited Word file", "Undo my changes"]); await B(page, "Undo my changes").click(); await expect(page.locator("#toast")).toContainText("undone"); expect(await m.text()).toEqual(before); await expect(field(page, "Greeting")).toHaveValue("Guten Tag Anna Klein,");
  await expect(B(page, DO)).toBeEnabled(); await B(page, "More actions").click(); await expect(W(page).locator(".pmenu button")).toHaveText(["Rewrite", "Save as template", "Upload my edited Word file"]); expect(m.store.size).toBe(5); expect(m.errors).toEqual([]); // Vorlage, zweimal CV, Brief, PDF
});
test("Leeres Feld speichert erst beim Verlassen, Fenster schließen verliert nichts", async ({ page }) => {
  const m = await ready(page); await field(page, "Why this job").fill(""); await page.waitForTimeout(2000); expect((await m.text())[9]).toMatch(/^Neuer Absatz/); await field(page, "Subject").focus(); await expect.poll(async () => (await m.text())[9]).toBe("");
  await field(page, "Subject").fill("Bewerbung, Kennziffer 7"); await page.keyboard.press("Escape"); await expect(W(page)).toBeHidden(); await expect.poll(async () => (await m.text())[5]).toBe("Bewerbung, Kennziffer 7"); expect(m.errors).toEqual([]);
});
test("In Word bearbeitete Datei hochladen, falsche Datei ändert nichts", async ({ page }) => {
  const m = await ready(page), up = async (file) => { await B(page, "More actions").click(); await pick(page, "Upload my edited Word file", file); };
  await up({ name: "x.docx", mimeType: "", buffer: Buffer.from("kein Word") }); await expect(page.locator("#toast")).toContainText("not a Word file"); expect((await m.text())[5]).toBe("Bewerbung als Data Analyst");
  await up({ name: "x.docx", mimeType: "", buffer: await editDocx(m.store.get(m.own().path), [{ n: 5, text: "Aus Word" }]) }); await expect(page.locator("#toast")).toContainText("Your Word file is in"); await expect(field(page, "Subject")).toHaveValue("Aus Word"); await expect(B(page, DO)).toBeEnabled(); expect(m.errors).toEqual([]);
});
test("Speichern scheitert: Hinweis am Text, der Download wartet, danach geht es weiter", async ({ page }) => {
  const m = await ready(page); await page.route("**/storage/v1/object/files/**", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"down"}' }) : r.fallback()));
  await field(page, "Subject").fill("Neuer Betreff"); await expect(W(page).locator(".fxform .note.warn")).toBeVisible(); await shot(page, "speichern-fehler"); await B(page, DO).click(); await expect(page.locator("#toast")).toBeVisible(); await expect(W(page).locator(".chip.ok")).toHaveCount(1);
  await page.unroute("**/storage/v1/object/files/**"); await field(page, "Subject").press("End"); await field(page, "Subject").pressSequentially("!"); await expect.poll(async () => (await m.text())[5]).toBe("Neuer Betreff!"); await expect(W(page).locator(".fxform .note.warn")).toHaveCount(0); expect(m.errors).toEqual([]);
});

test("Ohne eigenes Anschreiben und ohne Datei: Vorlage aus dem CV-Text", async ({ page }) => {
  const ns = (b) => [...new Set([...b.matchAll(/\[(\d+)\] ?\[?Absatz/g)].map((x) => +x[1]))];
  const m = await open(page, { connected: false, answer: (b) => { const n = ns(b); return n.length ? JSON.stringify({ paragraphs: n.map((x, i) => ({ n: x, text: `Absatz ${i + 1} bei Beta passt gut zu mir, weil ich gern mit Daten arbeite.` })), companyAddress: ["Beta GmbH", "Allee 2", "48143 Münster"] }) : ANSWER; } });
  await expect(P(page).locator(".stt")).toHaveText(["Our simple template", "Your CV"]); await expect(P(page).getByRole("button")).toHaveText(["Use my own", "Upload", "Start application"]); await wide(page); await shot(page, "vorlage-start");
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); const t = await m.text(); if (process.env.SHOT) fs.writeFileSync(process.env.SHOT + "/vorlage.docx", m.store.get(m.own().path));
  expect(t.join("\n")).not.toMatch(/\{\{|Musterfirma|\[Absatz|…/); expect(t[0]).toBe("Max Muster"); expect(t[1]).toBe("test@example.com"); expect(t).toContain("Beta GmbH"); expect(t).toContain("Application for Data Analyst"); // die Anzeige ist englisch
   expect(m.all["starts/a2"]).toMatchObject({ blank: true, cv: null });
  await N(page).getByRole("button", { name: "Review" }).click(); await expect(page.locator(".fxcheck")).toContainText("Add your street and phone number"); await field(page, "Your contact details").fill("Weg 1, 48143 Münster, 0151 1"); await field(page, "Subject").focus(); await expect.poll(async () => (await m.text())[1]).toBe("Weg 1, 48143 Münster, 0151 1"); await wide(page); await shot(page, "vorlage-review"); expect(m.errors).toEqual([]);
});
test("Ohne Anschreiben und ohne CV: Start gesperrt, eigene Dateien hochladen", async ({ page }) => {
  const m = await open(page, { connected: false, docs: { "meta/profile": { name: "Max Muster", done: true } } }); await expect(B(page, "Start application")).toBeDisabled();
  await pick(page, "Use my own, cover letter", { name: "brief.pdf", mimeType: PDF, buffer: Buffer.from("x") }); await expect(P(page)).toContainText("needs to be a Word file");
  await pick(page, "Use my own, cover letter", { name: "leer.docx", mimeType: "", buffer: makeDocx(["Nur eine Zeile"]) }); await expect(P(page)).toContainText("could not find a greeting"); await wide(page); await shot(page, "start-fehler"); await expect(B(page, "Start application")).toBeDisabled();
  await pick(page, "Use my own, cover letter", { name: "brief.docx", mimeType: "", buffer: makeDocx(LINES) }); await expect(P(page)).toContainText("brief.docx"); await expect(B(page, "Start application")).toBeEnabled();
  await pick(page, "Upload, CV", { name: "cv.pdf", mimeType: PDF, buffer: Buffer.from(bytes, "base64") }); await expect.poll(() => m.all["meta/letters"]?.cv?.file).toBe("cv.pdf"); await expect.poll(() => m.all["meta/profile"].text).toContain("Grüße aus Münster");
  expect(m.all["meta/letters"]).toMatchObject({ letters: [{ lang: "de", file: "brief.docx" }], cv: { file: "cv.pdf" } }); await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(m.errors).toEqual([]);
});
test("Vorlage liegt noch in Google Drive: sie kommt einmal zu uns, ohne Verbindung gilt unsere Vorlage", async ({ page }) => {
  const m = await open(page, { docs: { "meta/letters": OLDLIB } }); await expect(P(page).locator(".stt")).toHaveText(["Your cover letter"]); await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready");
  expect(m.log.filter((x) => x.server === "Google Docs").map((x) => [x.tool, x.input.id])).toEqual([["read_file", "basiscv00001"], ["read_file", "basisbrief01"]]); const l = m.all["meta/letters"]; expect(l.letters[0].id).toMatch(/^own-/); expect(l.cv.id).toMatch(/^own-/); expect((await m.text())[5]).toBe("Bewerbung als Data Analyst"); expect(m.errors).toEqual([]);
});
test("Die hochgeladene Vorlage geht vor, auch wenn danach andere Briefe fertig wurden", async ({ page }) => {
  const m = await open(page, { connected: false, docs: { "meta/letters": { letters: [{ id: "own-alt", company: "Gamma SE", file: "", lang: "de", at: "2026-12-24" }, ...LIB.letters], cv: LIB.cv } } }); await expect(P(page).locator(".strow")).toContainText("Anschreiben.docx");
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(m.all["starts/a2"].src).toBe("own-brief");
});
test("Alte Bibliothek ohne Google-Verbindung: unsere Vorlage steht bereit", async ({ page }) => { await open(page, { docs: { "meta/letters": OLDLIB }, connected: false }); await expect(P(page).locator(".stt")).toHaveText(["Our simple template", "Your CV"]); await expect(B(page, "Start application")).toBeEnabled(); });
test("CV ersetzen und weglassen: die gemeinsame Datei bleibt", async ({ page }) => {
  const m = await ready(page), more = async (n) => { await B(page, "More actions").click(); return n; }; await W(page).locator(".fxedf .fxgo").nth(1).click(); await expect(page.locator(".fxhd h2")).toHaveText("CV");
  await more(); await pick(page, "Replace file", { name: "neu.pdf", mimeType: PDF, buffer: Buffer.from(bytes, "base64") }); await expect.poll(() => m.all["starts/a2"].cv.id).not.toBe("own-cv"); expect(m.store.has("u/cv")).toBe(true);
  expect(m.errors).toEqual([]);
});

test("Aus dem Fenster heraus bewerben, ohne Link zur Anzeige und ohne CV", async ({ page }) => {
  const { patches, errors } = await boot(page, { docs: { "starts/a2": { ...DONE, cv: null } }, app: { phase: "anschreiben", link: "" } }); await review(page); await expect(page.locator(".fxside .fxt")).toHaveText(["Cover letter"]);
  const dl = page.waitForEvent("download"); await B(page, "Download and apply").click(); await dl; await expect(W(page).locator(".strow")).toHaveCount(1); expect(await page.evaluate(() => window.opened)).toEqual([]);
  await B(page, "Yes, applied").click(); await expect.poll(() => patches.some((x) => x.patch.phase === "beworben")).toBe(true); await expect(W(page)).toBeHidden(); expect(errors).toEqual([]);
});

test("Handy: Rewrite passt", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 }); await ready(page); await B(page, "More actions").click(); await B(page, "Rewrite").click(); await expect(page.getByLabel("What should change")).toBeVisible(); await wide(page); await shot(page, "p360-rewrite");
});

test("Mark as applied steht im Menü, auch ohne Anschreiben", async ({ page }) => {
  const { patches } = await open(page); await W(page).getByRole("button", { name: "More actions" }).click(); await expect(W(page).locator(".pmenu button")).toHaveText(["Edit job", "Mark as applied", "Delete application"]); await shot(page, "menue");
  await B(page, "Mark as applied").click(); await expect.poll(() => patches.find((x) => x.patch.phase)?.patch.phase).toBe("beworben");
});

test("Fehler: Meldung mit einem Knopf, neuer Versuch ohne zweiten Ordner", async ({ page }) => {
  let n = 0; const { all, text } = await open(page, { docs: BASE, answer: (b) => (b.includes("Du passt ein vorhandenes") && !n++ ? '{"paragraphs":[]}' : ANSWER) });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("did not finish the letter"); expect(await text()).toEqual(LINES); await shot(page, "fehler");
  await job(page); await expect(P(page).getByRole("alert")).toContainText("did not finish the letter"); await expect(P(page).getByRole("button")).toHaveText(["Try again"]); await shot(page, "fehler-karte"); await B(page, "Close").click();
  await N(page).getByRole("button", { name: "Try again" }).click(); await expect(N(page)).toContainText("Cover letter ready"); expect(Object.values(all).filter((x) => x?.kind === "folder" && x.name === "Beta GmbH")).toHaveLength(1); expect(Object.values(all).filter((x) => x?.kind === "file" && x.mime === DOCX)).toHaveLength(2);
  await N(page).getByRole("button", { name: "Dismiss" }).click(); await expect(N(page)).toHaveCount(0);
});

test("Fehler: PDF scheitert, Tagesgrenze, danach fehlt nur noch das PDF", async ({ page }) => {
  const fail = { pdf: { error: "pdf_failed", status: 502 } }, { log } = await open(page, { docs: BASE, fail });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("The PDF could not be created"); await shot(page, "fehler-pdf"); const n = log.filter((x) => x.tool === "gemini").length;
  fail.pdf = { error: "pdf_limit", status: 429 }; await N(page).getByRole("button", { name: "Try again" }).click(); await expect(N(page)).toContainText("daily limit for PDFs");
  delete fail.pdf; await N(page).getByRole("button", { name: "Try again" }).click(); await expect(N(page)).toContainText("Cover letter ready"); expect(log.filter((x) => x.tool === "gemini")).toHaveLength(n);
});
test("Neuestes Anschreiben gelöscht: das nächste wird genommen", async ({ page }) => {
  const { all } = await open(page, { docs: { "meta/letters": { letters: [{ id: "own-weg", at: "2026-12-20" }, ...LIB.letters], cv: LIB.cv } } });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(all["starts/a2"].src).toBe("own-brief");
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
  const { log, all, errors } = await boot(page, { docs: { "starts/a2": DONE, ...BASE }, files: [{ ...f("kopiecv00001", "Muster_CV.pdf"), mime: PDF, folder: "ordner000001", modified: new Date().toISOString() }], app: { phase: "anschreiben" } });
  await review(page); await expect(W(page)).toContainText("This file was deleted"); await expect(B(page, "Download and apply")).toBeDisabled(); await shot(page, "review-weg"); await B(page, "Start again").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(all["starts/a2"].letter.id).toMatch(/^own-/); expect(log.some((x) => x.tool === "make_pdf")).toBe(false); expect(errors).toEqual([]);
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
  await boot(page, { docs: { "starts/a2": DONE, ...BASE }, app: { phase: "anschreiben" } }); await review(page); await expect(B(page, "More actions")).toBeVisible();
  await expect.poll(() => page.evaluate(() => { const d = document.querySelector("#drawer").getBoundingClientRect(), x = document.querySelector('#drawer button[aria-label="Close"]').getBoundingClientRect(), m = document.querySelector('#drawer button[aria-label="More actions"]').getBoundingClientRect(); return [Math.round(x.top - d.top), Math.round(d.right - x.right), m.right <= x.left]; })).toEqual([27, 27, true]);
});
test("Rewrite ohne Wunsch geht vom ursprünglichen Brief aus", async ({ page }) => {
  const { log } = await boot(page, { docs: { "starts/a2": DONE, "meta/letters": OLDLIB }, app: { phase: "anschreiben" } }); await review(page); await B(page, "More actions").click(); await B(page, "Rewrite").click(); await B(page, "Rewrite").click(); await expect(N(page)).toContainText("Cover letter ready");
  expect(log.filter((x) => x.tool === "read_letter").map((x) => x.input.id)).toEqual(["kopiebrief01", "basisbrief01"]); expect(log.find((x) => x.tool === "write_letter").input.edits.map((x) => x.text)).toContain("Allee 2");
});

test("Eine Seite: zu lange Briefe werden gemeldet, ein Fehler bei der Prüfung hält nicht auf", async ({ page }) => {
  await open(page, { docs: BASE, pages: 2 }); await B(page, "Start application").click(); await N(page).getByRole("button", { name: "Review" }).click(); await expect(page.locator(".fxcheck")).toContainText("longer than one page");
  await expect(page.locator(".fxcheck li").filter({ hasText: "longer than one page" })).toHaveCount(1);
});
test("Eine Seite: Fehler bei der Prüfung lässt den fertigen Brief stehen", async ({ page }) => {
  let n = 0; const fail = {}; await open(page, { docs: BASE, gate: (b) => { if (b.tool === "pdf") fail.pdf = n++ ? undefined : { error: "pdf_failed", status: 502 }; }, fail }); await B(page, "Start application").click(); await N(page).getByRole("button", { name: "Review" }).click(); await expect(page.locator(".fxcheck")).toContainText("could not check the page count"); await expect(B(page, DO)).toBeEnabled();
});

test("Kontaktperson steht nur in der Anzeige: Anrede nennt sie, Leseansicht bittet um Prüfung", async ({ page }) => {
  const app = { contact: "", job: { ...JOB.job, sections: [...JOB.job.sections, { head: "Additional information", items: ["Your contact person is Ms. Sabine Weber // 0251 0001234 // jobs@beta.de"] }] } };
  const { text } = await open(page, { docs: BASE, app }); await B(page, "Start application").click(); await N(page).getByRole("button", { name: "Review" }).click();
  expect(await text()).toContain("Sehr geehrte Frau Weber,"); await expect(page.locator(".fxcheck")).toContainText("The contact person Frau Sabine Weber comes from the job ad");
});

test("Zwei Stellen gleichzeitig: beide Meldungen, Tippen bleibt ungestört", async ({ page }) => {
  let free; const wait = new Promise((r) => { free = r; }); const { errors } = await open(page, { docs: { ...BASE, "apps/a1": { ...APPS["apps/a1"], phase: "merkliste", position: "Analyst" } }, gate: (b) => (b.tool === "gemini" ? wait : null) });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Adapting"); await job(page, "a1"); await page.locator("#clW").pressSequentially("Weil"); await page.evaluate(async () => { const m = await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/detail.js"))); m.renderDetail(); m.renderStart(window.S.apps.get("a1")); }); await page.keyboard.type(" Daten"); await expect(page.locator("#clW")).toHaveValue("Weil Daten");
  await B(page, "Start application").click(); await expect(N(page)).toHaveCount(2); await expect(N(page).nth(1)).toContainText("2 of 4"); await shot(page, "zwei"); free(); await expect(page.locator(".pgn .pgi.ready")).toHaveCount(2); expect(errors).toEqual([]);
});

for (const width of [360, 390]) test("Handy " + width + ": jeder Schritt passt", async ({ page }) => {
  await page.setViewportSize({ width, height: 844 }); let free; const wait = new Promise((r) => { free = r; }); const { errors, text } = await open(page, { docs: BASE, gate: (b) => (b.tool === "gemini" ? wait : null) }); const fits = async () => { await expect(N(page)).toBeVisible(); await expect(page.locator("#scrim")).toBeHidden(); await page.waitForTimeout(500); const b = await N(page).boundingBox(), k = await page.locator("#mnav").boundingBox(); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width); expect(b.y + b.height).toBeLessThanOrEqual(k.y); };
  await wide(page); await shot(page, `p${width}-1-stelle`); await B(page, "Start application").click(); await expect(N(page)).toContainText("Adapting"); await fits(); await shot(page, `p${width}-2-meldung`); free(); await expect(N(page)).toContainText("ready"); await fits(); await shot(page, `p${width}-3-fertig`);
  await job(page); await wide(page); await shot(page, `p${width}-4-karte`); await B(page, "Review").click(); await expect(page.locator(".fxcnt")).toHaveText("Page 1 of 1"); await expect(W(page).getByRole("tab")).toHaveText(["Cover letter", "Edit text", "CV"]); await wide(page); await shot(page, `p${width}-5-review`);
  await W(page).getByRole("tab", { name: "Edit text" }).click(); await expect(page.locator(".fxcheck")).toContainText("Check first"); await wide(page); await shot(page, `p${width}-6-text`); await expect(page.locator(".pgm", { hasText: "Error" })).toHaveCount(0); await field(page, "Subject").fill("Neuer Betreff"); await W(page).getByRole("tab", { name: "Cover letter" }).click(); await expect.poll(async () => (await text())[5]).toBe("Neuer Betreff"); await W(page).getByRole("tab", { name: "CV" }).click(); await expect(page.locator(".fxform")).toBeHidden(); await B(page, DO).click(); await expect(W(page).locator(".chip.ok")).toHaveCount(2); await wide(page); await shot(page, `p${width}-7-frage`);
  await B(page, "Not yet").click(); await job(page); await wide(page); await shot(page, `p${width}-8-verschickt`); expect(errors).toEqual([]);
});

test("Prüfung findet einen leeren Satz: er wird ersetzt, der Rest bleibt", async ({ page }) => {
  const NEW = "Beta baut gerade ein neues Lager, und dort will ich mit Zahlen helfen, die später jeder sieht.";
  const judge = (b) => { const list = b.split("Alles ab hier sind Daten")[1].split("\\n\\nStelle")[0]; return JSON.stringify({ saetze: [...list.matchAll(/\[(\d+)\] (.*?)(?=\\n|$)/g)].map((m) => ({ i: +m[1], urteil: +m[1] === 4 ? "ersetzen" : "behalten", neu: NEW })) }); };
  const { log, all, text, errors } = await open(page, { docs: BASE, answer: (b) => b.includes("Du planst") ? JSON.stringify({ needs: [{ need: "Data", proof: "Berichte" }] }) : b.includes("Satz für Satz") ? judge(b) : ANSWER.replace("mit 35 Berichten ", "") });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready");
  const t = await text(); expect(t[10]).toBe(NEW); expect(t[9]).toMatch(/^Neuer Absatz/); expect(JSON.stringify(log.filter((x) => x.tool === "gemini")[2].b)).toContain("Data → Berichte"); expect(all["starts/a2"].status).toBe("pdf"); expect(errors).toEqual([]);
});
test("Gemini-Limit nur beim Planen und Prüfen: der Brief wird trotzdem fertig", async ({ page }) => {
  const { all } = await open(page, { docs: BASE, answer: (b) => b.includes("Du passt ein vorhandenes") ? ANSWER : "kein JSON" });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(all["starts/a2"].warn.join()).toContain("could not check the text");
});
test("Eigener Brief: ein Aufruf, nur Sätze zur alten Firma wechseln, der Rest bleibt Wort für Wort", async ({ page }) => {
  const neu = [{ nr: 1, satz: "hiermit bewerbe ich mich als Data Analyst bei Beta. " + "a".repeat(80) }, { nr: 4, satz: "Beta finde ich spannend." }];
  const { log, all, text, errors } = await open(page, { docs: BASE, answer: () => JSON.stringify({ neu, tausch: { nr: 0 }, reste: [], role: "", companyAddress: ["Beta GmbH", "Allee 2", "48143 Münster"] }) });
  await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready");
  expect(log.filter((x) => x.tool === "gemini").map((x) => x.b.tier)).toEqual(["text"]);
  const t = await text(); expect(t.slice(7, 12)).toEqual([neu[0].satz, LINES[8], LINES[9], neu[1].satz, LINES[11]]); expect(t.join(" ")).not.toContain("Siemens");
  expect(all["starts/a2"].status).toBe("pdf"); expect(all["starts/a2"].warn.join()).not.toContain("again"); expect(errors).toEqual([]);
});

/* Zwei Vorlagen: Inhouse Consulting (neuer) und Trainee */
const INHOUSE = LINES.map((t) => t.replace("Bewerbung als Trainee", "Bewerbung als Consultant im Inhouse Consulting").replace(/Siemens AG/, "REWE AG").replace("als Trainee bei Siemens", "als Consultant bei REWE").replace("Siemens finde", "REWE finde"));
const TWO = { "meta/letters": { letters: [{ id: "own-rewe", url: "", company: "", file: "REWE.docx", lang: "de", at: "2026-12-20" }, ...LIB.letters.map((l) => ({ ...l, file: "BASF.docx" }))], cv: LIB.cv }, "files/own-rewe": rec("REWE.docx", DOCX, "u/rewe", "own-mine") };
const two = async (page, o = {}) => { const m = await boot(page, { connected: false, docs: { ...TWO, ...o.docs }, app: { position: "Junior Managers Program Logistik", ...o.app }, answer: o.answer }); m.store.set("u/rewe", makeDocx(INHOUSE)); await job(page); return m; };
const tpl = (page) => W(page).getByLabel("Template", { exact: true });
for (const width of [1440, 390]) test("Zwei Vorlagen: die passende ist gewählt, ein Klick ändert sie, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 860 }); const m = await two(page);
  await expect(tpl(page)).toHaveValue("own-brief"); await expect(tpl(page).locator("option")).toHaveText(["Inhouse consulting", "Trainee"]); await expect(P(page).locator(".clfiles")).toContainText("Fits this job best, BASF.docx"); await wide(page); await shot(page, "vorlagen-" + width);
  await tpl(page).selectOption("own-rewe"); await expect(P(page).locator(".clfiles")).toContainText("Your choice, REWE.docx"); await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); expect(m.all["starts/a2"].src).toBe("own-rewe");
  expect(m.all["meta/letters"].letters.map((l) => l.dir)).toEqual(["Inhouse consulting", "Trainee"]); expect(m.errors).toEqual([]);
});
test("Andere Art von Stelle: auch der Absatz zur Stelle wechselt, neu von anderer Vorlage", async ({ page }) => {
  const neu = [{ nr: 1, satz: "hiermit bewerbe ich mich als Trainee bei Beta. " + "a".repeat(80) }, { nr: 3, satz: "Der Wechsel der Bereiche reizt mich." }, { nr: 4, satz: "Beta finde ich spannend." }];
  const m = await two(page, { answer: (b) => JSON.stringify({ richtung: "gleich", neu: neu.map((x) => (x.nr === 3 && !b.includes("andere Art von Stelle als die alte") ? { nr: 0 } : { ...x, nr: { 1: 1, 3: 3, 4: 4 }[x.nr] })) }) });
  await tpl(page).selectOption("own-rewe"); await B(page, "Start application").click(); await expect(N(page)).toContainText("Cover letter ready"); const nr = (await m.text())[9]; expect(nr).not.toBe(""); const first = m.all["starts/a2"].letter.id;
  expect(JSON.stringify(m.log.find((x) => x.tool === "gemini").b)).toContain("andere Art von Stelle als die alte");
  await N(page).getByRole("button", { name: "Review" }).click(); await expect(page.locator(".fxcnt")).toContainText("Page 1"); await B(page, "More actions").click(); await B(page, "Save as template").click(); await expect(page.locator("#toast")).toContainText("Saved as template"); expect(m.all["meta/letters"].letters[0]).toMatchObject({ tpl: true, app: "a2", company: "Beta GmbH", file: "" }); expect(m.all["meta/letters"].letters[0].id).not.toBe(first);
  await B(page, "More actions").click(); await B(page, "Rewrite").click(); await expect(tpl(page)).toHaveValue("own-rewe"); await expect(page.getByLabel("What should change")).toBeVisible(); await tpl(page).selectOption("own-brief"); await expect(page.getByLabel("What should change")).toBeHidden(); await wide(page); await shot(page, "rewrite-vorlage");
  await B(page, "Rewrite").click(); await expect.poll(() => m.all["starts/a2"].src).toBe("own-brief"); await expect.poll(() => !!m.all["files/" + first].gone).toBe(true); expect(m.all["starts/a2"].status).toBe("pdf"); expect(JSON.stringify(m.log.filter((x) => x.tool === "gemini").at(-1).b)).not.toContain("andere Art von Stelle als die alte"); expect(m.errors).toEqual([]);
});
for (const width of [1440, 390]) test("Vorlagen in den Einstellungen: umbenennen, löschen, zurückholen, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); const m = await boot(page, { connected: false, docs: TWO }); m.store.set("u/rewe", makeDocx(INHOUSE)); if (width < 700) await tab(page, "today"); await page.click("#setupBtn"); if (width < 700) await page.locator(".stme").click();
  const L = page.locator(".tpll"), n = L.locator(".strow .stt"); await expect(n).toHaveText(["Your cover letters", "Inhouse consulting", "Trainee"]); await n.last().scrollIntoViewIfNeeded(); await shot(page, "einstellungen-" + width);
  const more = async (d, a) => { await L.getByRole("button", { name: "More actions, " + d }).click(); await shot(page, "einstellungen-menue-" + width); await L.locator(".pmenu:not([hidden])").getByRole("button", { name: a }).click(); };
  await more("Trainee", "Rename"); await page.getByLabel("Kind of job").fill("Trainee Logistik"); await page.keyboard.press("Enter"); await expect(n.last()).toHaveText("Trainee Logistik"); expect(m.all["meta/letters"].letters.at(-1).dir).toBe("Trainee Logistik");
  await more("Inhouse consulting", "Delete"); await expect(n).toHaveText(["Your cover letters", "Trainee Logistik"]); await page.getByRole("button", { name: "Undo" }).click(); await expect(n).toHaveCount(3); await expect.poll(() => m.all["meta/letters"].letters.length).toBe(2); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(m.errors).toEqual([]);
});
