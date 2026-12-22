import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// Stelle von Hand anlegen oder ausfüllen (features/manual.js), wenn die Erkennung per Link nicht funktioniert.
const TODAY = new Date().toISOString().slice(0, 10);
const PROFILE = { "meta/profile": { name: "Test Nutzer", done: true } };
const FAILED = { company: "example.com", tab: "example.com", position: "Not found: page could not be read", location: "", link: "https://example.com/job/1", category: "Trainee", prio: "B", phase: "merkliste", pending: false, next: "", lastMove: TODAY, createdAt: TODAY, events: [], rounds: [], docs: [] };
const AD = "Join our team in Berlin.\n\nYour tasks\n• Analyse data\n• Build reports\n\nRequirements:\nDegree in business\nGood English\n\nWe offer\n- 30 days off";
const open = async (page, docs, opt = {}) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const m = await mockBackend(page, { docs: { ...docs, ...PROFILE }, ...opt });
  await page.goto("/");
  await expect(page.locator("#board .card, #board .mrow, #board .empty").first()).toBeVisible();
  return { ...m, errors };
};

test("Neue Stelle von Hand: Felder und gegliederte Anzeige werden ohne KI gespeichert", async ({ page }) => {
  const { sets, calls, errors } = await open(page, APPS);
  await page.locator("#newBtn").click();
  await page.locator("#nL").fill("https://example.com/kaputt");
  await page.getByRole("button", { name: "Enter manually" }).click();
  await expect(page.locator("#mL")).toHaveValue("https://example.com/kaputt"); // der getippte Link geht nicht verloren
  await page.locator("#mC").fill("Acme");
  await page.locator("#mP").fill("Working student data");
  await expect(page.locator("#mK")).toHaveValue("Werkstudent"); // Kategorie folgt dem Titel
  await page.locator("#mO").fill("Berlin");
  await page.locator("#mA").fill("Anna Weber, HR");
  await page.locator("#mD").fill(AD);
  await page.getByRole("button", { name: "Save to list" }).click();
  await expect(page.locator("#toast")).toContainText("Saved to list");
  const s = sets.find((x) => x.path.startsWith("apps/neu-"));
  expect(s.data).toMatchObject({ company: "Acme", tab: "Acme", position: "Working student data", location: "Berlin", category: "Werkstudent", contact: "Anna Weber, HR", link: "https://example.com/kaputt", phase: "merkliste", pending: false });
  expect(s.data.job).toMatchObject({ manual: true, intro: "Join our team in Berlin.", sections: [
    { head: "Your tasks", items: ["Analyse data", "Build reports"] }, { head: "Requirements", items: ["Degree in business", "Good English"] }, { head: "We offer", items: ["30 days off"] }] });
  expect(calls.some((c) => c.includes("/functions/v1/gemini"))).toBe(false);
  await expect(page.locator("#scrim")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Neue Stelle von Hand: Pflichtfelder und Link werden geprüft, nur Firma und Stelle reichen", async ({ page }) => {
  const { sets } = await open(page, APPS);
  await page.locator("#newBtn").click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  const save = page.getByRole("button", { name: "Save to list" });
  await save.click(); await expect(page.locator("#mE")).toHaveText("Enter the company"); await expect(page.locator("#mC")).toBeFocused();
  await page.locator("#mC").fill("Acme"); await expect(page.locator("#mE")).toBeEmpty();
  await save.click(); await expect(page.locator("#mE")).toHaveText("Enter the position");
  await page.locator("#mP").fill("Controller");
  for (const bad of ["javascript:alert(1)", "kein link"]) { await page.locator("#mL").fill(bad); await save.click(); await expect(page.locator("#mE")).toHaveText("That is not a valid link"); }
  expect(sets.filter((x) => x.path.startsWith("apps/"))).toEqual([]);
  await page.locator("#mL").fill("");
  await save.click();
  await expect.poll(() => sets.find((x) => x.path.startsWith("apps/neu-"))?.data).toMatchObject({ company: "Acme", position: "Controller", category: "Sonstige", link: "", pending: false });
});

test("Gescheiterter Link: die Stelle bietet das Ausfüllen von Hand an und ist danach vollständig", async ({ page }) => {
  const { patches, errors } = await open(page, { "apps/p1": FAILED }, { google: async () => ({ results: [] }) });
  await page.locator('[data-open="p1"]').click();
  await page.getByRole("button", { name: "Fill in manually" }).click();
  await expect(page.locator("#mC")).toHaveValue(""); await expect(page.locator("#mP")).toHaveValue(""); // Platzhalter nicht übernehmen
  await expect(page.locator("#mL")).toHaveValue(FAILED.link);
  await page.locator("#mC").fill("Nordson"); await page.locator("#mP").fill("Finance trainee"); await page.locator("#mD").fill(AD);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("#dT")).toHaveText("Nordson");
  await expect(page.locator("#dFail")).toBeHidden();
  expect(patches.find((p) => p.patch.company)).toMatchObject({ path: "apps/p1", patch: { company: "Nordson", position: "Finance trainee", category: "Trainee", pending: false, job: { manual: true } } });
  await page.getByRole("button", { name: "Show description" }).click();
  await expect(page.locator("#dJob")).toContainText("Analyse data");
  await expect(page.locator("#dJob")).toContainText("Added by you");
  expect(errors).toEqual([]);
});

test("Bearbeiten: unveränderte Anzeige bleibt unangetastet, Abbrechen führt zurück", async ({ page }) => {
  const job = { title: "Analyst", location: "Berlin", intro: "Hello.", sections: [{ head: "Tasks", items: ["Analyse data"] }], src: "https://example.com/1", at: "2026-12-01T10:00:00Z" };
  const { patches } = await open(page, { "apps/p1": { ...FAILED, company: "Acme", position: "Analyst", job } });
  const edit = async () => { await page.locator("#dMore").click(); await page.getByRole("button", { name: "Edit job" }).click(); };
  await page.locator('[data-open="p1"]').click();
  await edit(); await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("#dT")).toHaveText("Acme");
  await edit(); await expect(page.locator("#mD")).toHaveValue("Hello.\n\nTasks\n- Analyse data");
  await page.locator("#mO").fill("Hamburg");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("#dSub")).toContainText("Hamburg");
  const p = patches.find((x) => x.patch.location === "Hamburg").patch;
  expect(p).not.toHaveProperty("job");
});

test("Anzeigentext: ohne Überschriften, einzelne Punkte und Rundlauf", async ({ page }) => {
  await open(page, APPS);
  const r = await page.evaluate(async () => {
    const v = document.querySelector('script[src*="js/app.js"]').getAttribute("src").split("?")[1];
    const { parseJobText, jobText } = await import("/js/features/manual.js?" + v);
    const rt = (t) => { const a = parseJobText(t); return [a, parseJobText(jobText(a))]; };
    return { eins: rt("Only one line"), lose: rt("Intro line\n•\nFirst point\n•\nSecond point"), de: rt("Über uns\nWir sind Acme.\nDeine Aufgaben\nDaten auswerten\nBerichte bauen\nDas bringst du mit\nStudium"), leer: parseJobText(" \n ") };
  });
  for (const k of ["eins", "lose", "de"]) expect(r[k][1]).toEqual(r[k][0]);
  expect(r.eins[0]).toEqual({ intro: "", sections: [{ head: "Description", items: ["Only one line"] }] });
  expect(r.de[0].sections.map((s) => s.head)).toEqual(["Über uns", "Deine Aufgaben", "Das bringst du mit"]);
  expect(r.lose[0].sections.flatMap((s) => s.items)).toEqual(["First point", "Second point"]);
  expect(r.leer.sections).toEqual([]);
});

test("Eingefügter deutscher Text wird nach dem Speichern übersetzt und bleibt bearbeitbar", async ({ page }) => {
  let ai = 0;
  const { patches } = await open(page, { "apps/p1": FAILED }, { google: async () => ({ results: [] }), gemini: async (b) => {
    ai++; const t = b.body.contents[0].parts[0].text; const src = JSON.parse(t.slice(t.lastIndexOf("\n{") + 1));
    return JSON.stringify({ ...Object.fromEntries(Object.keys(src).filter((k) => src[k]).map((k) => [k, "The task for you " + k])), lang: "de" }); } });
  await page.locator('[data-open="p1"]').click();
  await page.getByRole("button", { name: "Fill in manually" }).click();
  await page.locator("#mC").fill("Acme"); await page.locator("#mP").fill("Controller");
  await page.locator("#mD").fill("Deine Aufgaben\n- Du unterstützt das Controlling\n- Du erstellst Berichte für die Leitung");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const own = () => patches.filter((p) => p.patch.job?.manual); // das Öffnen versucht vorher noch einmal den Link
  await expect.poll(() => own().length).toBe(2);
  const [a, b] = own().map((p) => p.patch.job);
  expect(a).toMatchObject({ toEn: true, manual: true, sections: [{ head: "Deine Aufgaben" }] });
  expect(b).toMatchObject({ en: true, manual: true, sections: [{ items: [/The task/, /The task/].map((r) => expect.stringMatching(r)) }] });
  expect(ai).toBe(1);
  await page.getByRole("button", { name: "Show description" }).click();
  await expect(page.locator("#dJob")).toContainText("translated to English");
  await expect(page.getByRole("button", { name: "Edit description" })).toBeVisible();
});
