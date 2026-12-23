import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// Start application (features/coverletter.js): Ordner, Kopien, Anpassung durch Gemini, PDF. Google Drive ist nachgestellt.
const PROFILE = { "meta/profile": { name: "Max Muster", done: true, text: "Praktikum Controlling" } };
const JOB = { ...APPS["apps/a2"], position: "Data Analyst", contact: "Anna Klein, HR", events: [], docs: [], job: { intro: "Beta GmbH, Allee 2, 48143 Münster", sections: [{ head: "Tasks", items: ["Analyse data"] }] } };
const LINES = ["Max Muster", "Siemens AG", "Werkstraße 5", "80333 München", "Münster, 3. November 2026", "Bewerbung als Trainee", "Sehr geehrte Frau Weber,", "hiermit bewerbe ich mich als Trainee bei Siemens in München. " + "a".repeat(80), "In Praktika habe ich Berichte gebaut. " + "b".repeat(80), "Die Stelle reizt mich sehr.", "Siemens finde ich spannend.", "Über ein Gespräch freue ich mich.", "Mit freundlichen Grüßen", "Max Muster"];
const paras = LINES.map((text, n) => ({ n, text, plain: true, start: 0, end: 0 }));
const f = (id, name) => ({ id, name, url: "https://docs.google.com/document/d/" + id });
const ANSWER = JSON.stringify({ paragraphs: [7, 8, 9, 10, 11].map((n) => ({ n, text: `Neuer Absatz ${n === 9 ? "mit 35 Berichten " : ""}` + "bei Beta passt gut zu mir, weil ich gern mit Daten arbeite. " })), address: [1, 2, 3], oldCompany: "Siemens AG", companyAddress: ["Beta GmbH", "Allee 2", "48143 Münster"] });
const LIB = { letters: [{ id: "basisbrief01", url: "https://docs.google.com/x", company: "", file: "Anschreiben.docx", lang: "de", at: "2026-12-01" }], cv: { id: "basiscv00001", file: "CV.pdf", at: "2026-12-01" } };

async function open(page, { docs = {}, connected = true, answer = () => ANSWER, fail = {}, id = "a2", pages = 1, drive } = {}) {
  const log = [], errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const m = await mockBackend(page, { docs: { ...APPS, "apps/a2": JOB, ...PROFILE, ...docs },
    google: (b) => {
      if (b.server === "Google" && b.tool === "status") return { connected, calendar: connected, gmail: connected, docs: connected };
      if (b.server !== "Google Docs") return undefined;
      if (b.tool === "list_files") return drive && drive(); // ohne drive antwortet Google Drive nicht
      log.push(b); if (fail[b.tool]) return { __error: fail[b.tool] };
      return { import_file: { ...f("hochgeladen1", b.input.name), ...(b.input.kind === "letter" ? { paras: b.input.name.includes("Kaputt") ? [] : paras } : {}) }, trash_file: {}, start: { folder: f("ordner000001", "Beta GmbH"), letter: f("kopiebrief01", "Muster_Beta GmbH_Cover letter"), cv: f("kopiecv00001", "Muster_Beta GmbH_CV.pdf") },
        read_letter: { revision: "r1", paras }, write_letter: { ok: true }, fit_letter: { pages, level: 1 }, make_pdf: { ...f("pdf000000001", "Muster_Beta GmbH_Cover letter.pdf"), pages } }[b.tool];
    }, gemini: (b) => { log.push({ tool: "gemini", b }); return answer(); } });
  await page.goto("/");
  await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible();
  await page.evaluate(async (x) => (await import(performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.includes("/features/detail.js")))).openDetail(x), id);
  await expect(page.locator("#stP")).toBeVisible();
  return { ...m, log, errors };
}
const P = (page) => page.locator("#stP"), B = (page, name) => P(page).getByRole("button", { name, exact: true });
const more = async (page, name) => { await B(page, "More actions").click(); await B(page, name).click(); };

test("Ganzer Ablauf: Formular, Ordner, ein KI-Aufruf, Review, PDF", async ({ page }) => {
  const { log, sets, patches, errors } = await open(page, { docs: { "meta/letters": LIB } });
  await expect(B(page, "Applied")).toBeVisible();
  await B(page, "Start application").click();
  await page.locator("#clW").fill("Ich kenne das Team");
  await expect(page.locator("#clK")).toHaveValue("Anna Klein, HR");
  await B(page, "Create cover letter").click();
  await expect(P(page)).toContainText("Read it and edit it in Google Docs");
  const start = log.find((x) => x.tool === "start").input;
  expect(start).toMatchObject({ company: "Beta GmbH", letterId: "basisbrief01", cvId: "basiscv00001" });
  expect(start.letterName).toMatch(/^Muster_Beta GmbH_Cover letter_\d{4}-\d\d-\d\d$/); expect(start.cvName).toMatch(/^Muster_Beta GmbH_CV_/);
  expect(log.filter((x) => x.tool === "gemini")).toHaveLength(1);
  expect(JSON.stringify(log.find((x) => x.tool === "gemini").b)).toContain("Ich kenne das Team");
  const w = log.find((x) => x.tool === "write_letter").input, at = (n) => w.edits.find((e) => e.n === n).text;
  expect([1, 2, 3].map(at)).toEqual(["Beta GmbH", "Allee 2", "48143 Münster"]); // aus der Anzeige
  expect(at(5)).toBe("Bewerbung als Data Analyst"); expect(at(6)).toBe("Guten Tag Anna Klein,"); expect(w.edits.some((e) => e.n === 0)).toBe(false);
  await expect(P(page).locator(".clwarn")).toContainText("35");
  const p = patches.filter((x) => x.path === "apps/a2").map((x) => x.patch);
  expect(p.some((x) => x.phase === "anschreiben")).toBe(true); const dl = p.filter((x) => x.docs).map((x) => x.docs.map((d) => d.label));
  expect(dl[0]).toEqual(["CV", "Folder"]); expect(dl[1]).toEqual(["Cover letter", "CV", "Folder"]); // der Link zum Brief kommt erst nach dem Umschreiben
  await P(page).locator("summary").click(); await expect(P(page).locator(".clrow").first()).toBeVisible();
  await B(page, "Create PDF").click();
  await expect(P(page).getByRole("button", { name: "Open PDF" })).toBeVisible();
  expect(sets.filter((x) => x.path === "meta/letters").at(-1).data.letters.map((l) => l.id)).toEqual(["kopiebrief01", "basisbrief01"]); // das neueste ist die nächste Grundlage
  await more(page, "Update PDF"); await expect.poll(() => log.filter((x) => x.tool === "make_pdf").at(-1).input.pdfId).toBe("pdf000000001");
  expect(errors).toEqual([]);
});

test("Nicht verbunden: alles auf einmal verbinden", async ({ page }) => {
  await open(page, { connected: false });
  let parts; await page.route("**/google-auth-start", (r) => { parts = r.request().postDataJSON().parts; return r.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });
  await B(page, "Start application").click(); await B(page, "Connect Google").click();
  await expect(P(page).getByRole("alert")).toContainText("Could not open Google"); expect(parts).toEqual(["calendar", "gmail", "docs"]);
  await B(page, "Cancel").click(); await expect(B(page, "Start application")).toBeVisible();
});

test("Erstes Mal: Dateien prüfen und hochladen", async ({ page }) => {
  const { sets, log } = await open(page);
  await B(page, "Start application").click(); await B(page, "Upload").click();
  await expect(P(page).getByRole("alert")).toContainText("Choose your cover letter");
  await page.locator("#clL").setInputFiles({ name: "brief.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") }); await B(page, "Upload").click();
  await expect(P(page).getByRole("alert")).toContainText("Word file");
  await page.locator("#clL").setInputFiles({ name: "brief.docx", mimeType: "", buffer: Buffer.from("x") }); await page.locator("#clC").setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("y") });
  await B(page, "Upload").click(); await expect(B(page, "Create cover letter")).toBeVisible();
  expect(sets.filter((x) => x.path === "meta/letters").at(-1).data).toMatchObject({ letters: [{ id: "hochgeladen1", lang: "de" }], cv: { file: "cv.pdf" } });
  expect(log.filter((x) => x.tool === "import_file").map((x) => x.input.kind)).toEqual(["letter", "cv"]);
});

test("KI antwortet unvollständig: Dokument bleibt unverändert, neuer Versuch ohne zweiten Ordner", async ({ page }) => {
  let n = 0; const { log } = await open(page, { docs: { "meta/letters": LIB }, answer: () => (n++ ? ANSWER : '{"paragraphs":[]}') });
  await B(page, "Start application").click(); await B(page, "Create cover letter").click();
  await expect(P(page).getByRole("alert")).toContainText("Nothing was changed"); expect(log.some((x) => x.tool === "write_letter")).toBe(false);
  await B(page, "Write cover letter").click(); await expect(B(page, "Create PDF")).toBeVisible(); expect(log.filter((x) => x.tool === "start")).toHaveLength(1);
});

test("Datei in Drive gelöscht und Verbindung abgelaufen zeigen den Grund", async ({ page }) => {
  const fail = { start: { error: "letter_gone", status: 404 } }; await open(page, { docs: { "meta/letters": LIB }, fail });
  await B(page, "Start application").click(); await B(page, "Create cover letter").click(); await expect(P(page).getByRole("alert")).toContainText("no longer in your Google Drive");
  fail.start = { error: "needs_reauth", status: 412 }; await B(page, "Create cover letter").click(); await expect(B(page, "Connect Google")).toBeVisible();
});

test("Applied bleibt in jedem Zustand möglich", async ({ page }) => {
  const s = { v: 2, status: "pdf", folder: f("ordner000001", "x"), letter: f("kopiebrief01", "x"), pdf: f("pdf000000001", "x"), changes: [], warn: [] };
  const { patches } = await open(page, { docs: { "starts/a2": s } }); await B(page, "Applied").click();
  await expect.poll(() => patches.some((x) => x.patch.phase === "beworben")).toBe(true);
});

test("Seite beim Schreiben geschlossen: die Anpassung läuft beim Öffnen von selbst weiter", async ({ page }) => {
  const start = { v: 2, appId: "a2", company: "Beta", status: "copied", at: "2026-12-23", folder: f("ordner00001", "Beta"), letter: f("brief000001", "Brief"), cv: null, lang: "de", why: "", address: [], contact: "", changes: [], warn: [], pdf: null };
  const { log, errors } = await open(page, { docs: { "starts/a2": start } });
  await expect(B(page, "Create PDF")).toBeVisible();
  expect(log.filter((x) => x.tool === "write_letter")).toHaveLength(1); expect(errors).toEqual([]);
});

test("Rewrite: Angaben nachtragen, Brief ohne neuen Ordner neu schreiben", async ({ page }) => {
  const s = { v: 2, status: "pdf", folder: f("ordner000001", "x"), letter: f("kopiebrief01", "x"), cv: null, pdf: f("pdf000000001", "x"), why: "", contact: "", address: [], changes: [], warn: [] };
  const { log, errors } = await open(page, { docs: { "starts/a2": s } });
  for (const width of [1512, 390]) { await page.setViewportSize({ width, height: 800 }); expect(await P(page).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true); if (process.env.SHOT) await P(page).screenshot({ path: `${process.env.SHOT}/pdf-${width}.png` }); }
  await more(page, "Rewrite"); await page.locator("#clW").fill("Weil Daten"); await page.locator("#clA").fill("Beta GmbH\nWeg 1\n48143 Münster");
  if (process.env.SHOT) await P(page).screenshot({ path: `${process.env.SHOT}/redo-390.png` });
  await B(page, "Rewrite").click(); await expect(B(page, "Create PDF")).toBeVisible();
  const w = log.find((x) => x.tool === "write_letter").input.edits.map((x) => x.text).join("|"); expect(w).toContain("Weg 1");
  expect(JSON.stringify(log.find((x) => x.tool === "gemini").b)).toContain("Weil Daten"); expect(log.some((x) => x.tool === "start")).toBe(false); expect(errors).toEqual([]);
});

test("Eine Seite: wird nach dem Schreiben geprüft, zu lange Briefe werden gemeldet", async ({ page }) => {
  const { log, errors } = await open(page, { docs: { "meta/letters": LIB }, pages: 2 });
  await B(page, "Start application").click(); await B(page, "Create cover letter").click();
  await expect(P(page).locator(".clwarn")).toContainText("longer than one page");
  expect(log.map((x) => x.tool).indexOf("fit_letter")).toBeGreaterThan(log.map((x) => x.tool).indexOf("write_letter"));
  await B(page, "Create PDF").click(); await expect(P(page)).toContainText("shorten it in Google Docs and update the PDF"); expect(errors).toEqual([]);
});
test("Eine Seite: Fehler bei der Prüfung lässt den fertigen Brief stehen", async ({ page }) => {
  await open(page, { docs: { "meta/letters": LIB }, fail: { fit_letter: { error: "tool_error", status: 502 } } });
  await B(page, "Start application").click(); await B(page, "Create cover letter").click();
  await expect(P(page).locator(".clwarn")).toContainText("could not check the page count"); await expect(B(page, "Create PDF")).toBeVisible();
});

test("Höchstens drei Knöpfe: Update PDF erscheint erst nach einer Änderung in Google Docs", async ({ page }) => {
  const s = { v: 2, status: "pdf", folder: f("ordner000001", "x"), letter: f("kopiebrief01", "x"), cv: null, pdf: { ...f("pdf000000001", "x"), pages: 1 }, changes: [{ label: "Paragraph 1", before: "a", after: "b" }], warn: [] };
  let letter = "2026-12-23T10:00:00Z", pdf = "2026-12-23T10:00:10Z"; const F = (id, mime, modified) => ({ ...f(id, id), mime, modified, folder: "ordner000001" });
  const drive = () => ({ root: null, folders: [{ id: "ordner000001", name: "Beta" }], files: [F("kopiebrief01", "application/vnd.google-apps.document", letter), F("pdf000000001", "application/pdf", pdf)] });
  const { log, errors } = await open(page, { docs: { "starts/a2": s }, drive });
  const names = () => P(page).locator(".clbar .btn").allTextContents(), shot = async (n) => { if (process.env.SHOT) for (const width of [1512, 390]) { await page.setViewportSize({ width, height: 800 }); await P(page).screenshot({ path: `${process.env.SHOT}/${n}-${width}.png` }); } };
  await expect.poll(names).toEqual(["Open PDF", "Edit", "Applied"]); await shot("aktuell");
  await B(page, "More actions").click(); await expect(P(page).locator(".pmenu button")).toHaveText(["Rewrite"]); await P(page).locator("h2").first().click();
  letter = "2026-12-23T10:05:00Z"; await page.waitForTimeout(3200); await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(names).toEqual(["Update PDF", "Edit", "Applied"]); await expect(P(page)).toContainText("You edited the letter after creating the PDF"); await shot("veraltet");
  await B(page, "More actions").click(); await expect(P(page).locator(".pmenu button")).toHaveText(["Open PDF", "Rewrite"]); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/menue.png` });
  await P(page).locator("h2").first().click(); pdf = "2026-12-23T10:06:00Z"; await B(page, "Update PDF").click();
  await expect.poll(names).toEqual(["Open PDF", "Edit", "Applied"]); expect(log.filter((x) => x.tool === "make_pdf")).toHaveLength(1); expect(errors).toEqual([]);
});
test("Zwischen Entwurf und PDF bleiben es drei Knöpfe", async ({ page }) => {
  const s = { v: 2, status: "review", folder: f("ordner000001", "x"), letter: f("kopiebrief01", "x"), cv: null, pdf: null, changes: [], warn: ["No contact person known, the greeting is general"] };
  await open(page, { docs: { "starts/a2": s } }); expect(await P(page).locator(".clbar .btn").allTextContents()).toEqual(["Edit", "Create PDF", "Applied"]);
  if (process.env.SHOT) await P(page).screenshot({ path: `${process.env.SHOT}/entwurf.png` });
});

test("Kontaktperson steht nur in der Anzeige: Anrede nennt sie, Review bittet um Prüfung", async ({ page }) => {
  const start = { v: 2, appId: "a2", company: "Beta", status: "copied", at: "2026-12-23", folder: f("ordner00001", "Beta"), letter: f("brief000001", "Brief"), cv: null, lang: "de", why: "", address: [], contact: "", changes: [], warn: [], pdf: null };
  const app = { ...JOB, contact: "", job: { ...JOB.job, sections: [...JOB.job.sections, { head: "Additional information", items: ["Your contact person is Ms. Sabine Weber // 0251 0001234 // jobs@beta.de"] }] } };
  const { log, errors } = await open(page, { docs: { "apps/a2": app, "starts/a2": start } });
  await expect(B(page, "Create PDF")).toBeVisible();
  const w = log.find((x) => x.tool === "write_letter").input.edits.map((x) => x.text); expect(w).toContain("Sehr geehrte Frau Weber,");
  await expect(P(page)).toContainText("The contact person Frau Sabine Weber comes from the job ad"); expect(errors).toEqual([]);
});
