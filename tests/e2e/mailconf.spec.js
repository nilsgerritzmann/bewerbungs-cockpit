// Eingangsbestätigung nach einer Bewerbung: eindeutige Mails setzen die Stelle auf Applied, unklare werden nur vorgeschlagen.
import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const T = new Date(), Y = new Date(Date.now() - 864e5), today = iso(T), yesterday = iso(Y);
const job = (company, position, phase = "merkliste", x = {}) => ({ company, position, phase, prio: "B", location: "Berlin", next: "Old step", lastMove: "2026-01-05", rounds: [], events: [{ date: "2026-01-05", title: "Added" }], ...x });
const base = { "meta/profile": { name: "Test Nutzer", done: true }, "meta/mailSeen": { ids: {} } };
const mail = (from, subject, text) => ({ from, subject, text });
const ACME = mail("Acme AG <no-reply@acme.de>", "Ihre Bewerbung bei Acme", "Wir haben Ihre Bewerbung auf die Stelle \"Data Analyst (m/w/d)\" erhalten.\n\nWir melden uns bei Ihnen.");
const VAGUE = mail("Acme AG <no-reply@acme.de>", "Ihre Bewerbung bei Acme", "Wir haben Ihre Bewerbung erhalten.");
const col = (page, k) => page.locator(`.colm[data-col="${k}"]`);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

/** full: auch die ganze Prüfung ist fällig, sonst läuft nur die Suche nach Bestätigungen */
async function open(page, { apps, mails, docs = {}, full = false, ai = async () => { throw new Error("no ai"); }, error }) {
  const errors = [], prompts = []; page.on("pageerror", (e) => errors.push(e.message));
  if (!full) await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-2", String(Date.now())));
  const google = async ({ tool, input }) => {
    if (tool === "status") return { connected: true, calendar: true, gmail: true, drafts: false, docs: true };
    if (tool === "search_threads") {
      if (error) return { __error: { error, status: 400 } };
      if (/in:sent/.test(input.query) && !/-in:sent/.test(input.query)) return { threads: [] };
      return { threads: Object.entries(mails).map(([id, m]) => ({ id: "t" + id, messages: [{ id, sender: m.from, subject: m.subject, snippet: m.text.slice(0, 60), date: Y.toISOString(), labelIds: ["CATEGORY_UPDATES"] }] })) };
    }
    if (tool === "get_thread") { const id = input.threadId.slice(1), m = mails[id]; return { messages: [{ id, sender: m.from, subject: m.subject, date: Y.toISOString(), plaintextBody: m.text }] }; }
    return { items: [] };
  };
  const r = await mockBackend(page, { docs: { ...base, ...apps, ...docs }, google, gemini: async (b) => { prompts.push(b.body.contents[0].parts[0].text); return ai(b); } });
  await page.goto("/");
  return { ...r, errors, prompts, appPatches: () => r.patches.filter((p) => p.path.startsWith("apps/")) };
}

test.use({ viewport: { width: 1440, height: 900 } });

for (const from of ["merkliste", "anschreiben"]) test(`eindeutige Mail verschiebt von ${from} nach Applied, Undo im Gmail-Feld stellt alles her`, async ({ page }) => {
  const r = await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst", from) }, mails: { c1: ACME } });
  await expect(col(page, "beworben").locator(".card")).toContainText("Acme AG");
  await expect(page.locator("#toast")).toContainText("Acme AG moved to Applied");
  expect(r.appPatches()[0].patch).toMatchObject({ phase: "beworben", appliedAt: yesterday, lastMove: today, next: "Waiting for a reply" });
  await expect(page.locator("#sugg")).toContainText("Moved to Applied · Acme AG");
  await expect(page.locator("#sugg")).toContainText("Data Analyst · Ihre Bewerbung bei Acme");
  await expect.poll(() => r.sets.some((s) => s.path === "meta/mailSeen" && s.data.ids.c1)).toBe(true);
  expect(r.appPatches()[0].patch.events.some((e) => e.reply)).toBe(false); // eine automatische Bestätigung ist keine Antwort
  await shot(page, "auto-" + from);
  await page.locator("#sugg [data-sok]").click();
  await expect(page.locator("#toast")).toContainText("Undone");
  await expect(col(page, from).locator(".card")).toContainText("Acme AG");
  expect(r.appPatches()[1].patch).toMatchObject({ phase: from, next: "Old step", lastMove: "2026-01-05", appliedAt: "", events: [{ title: "Added" }] });
  await expect(page.locator("#sugg")).toContainText("Nothing new");
  expect(r.prompts).toEqual([]); expect(r.errors).toEqual([]);
});

test("Undo direkt in der Meldung", async ({ page }) => {
  const r = await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst") }, mails: { c1: ACME } });
  await page.locator("#toast button.btn").click();
  await expect(col(page, "merkliste").locator(".card")).toContainText("Acme AG");
  await expect(page.locator("#sugg")).toContainText("Nothing new");
  expect(r.errors).toEqual([]);
});

test("Schließen lässt die Stelle auf Applied, Öffnen zeigt die Mail ohne KI", async ({ page }) => {
  const r = await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst") }, mails: { c1: ACME } });
  await page.locator("#sugg [data-sgid]").click({ position: { x: 60, y: 10 } });
  await expect(page.locator("#drawer")).toContainText("The job moved from Saved to Applied");
  await expect(page.locator("#drawer .btn.pri")).toHaveText("Undo");
  await shot(page, "drawer");
  await page.locator("#drawer").getByRole("button", { name: "Dismiss" }).click();
  await expect(page.locator("#sugg")).toContainText("Nothing new");
  await expect(col(page, "beworben").locator(".card")).toContainText("Acme AG");
  expect(r.appPatches()).toHaveLength(1);
  expect(r.prompts).toEqual([]); expect(r.errors).toEqual([]);
});

test("unklare Mail fragt nur, der Knopf verschiebt mit dem Datum der Mail", async ({ page }) => {
  const r = await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst"), "apps/b": job("Acme AG", "Trainee Finance") }, mails: { c1: VAGUE } });
  await expect(page.locator("#sugg")).toContainText("Applied? · Acme AG");
  await expect(page.locator("#sugg [data-sok]")).toHaveText("Move to Applied");
  expect(r.appPatches()).toEqual([]);
  await shot(page, "frage");
  await page.locator("#sugg [data-sok]").click();
  await expect(page.locator("#toast")).toContainText("Moved to Applied");
  expect(r.appPatches()[0].patch).toMatchObject({ phase: "beworben", appliedAt: yesterday });
  await expect(page.locator("#sugg")).toContainText("Nothing new");
  expect(r.prompts).toEqual([]); expect(r.errors).toEqual([]);
});

test("schon auf Applied: nur ein Eintrag im Verlauf", async ({ page }) => {
  const r = await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst", "beworben", { appliedAt: yesterday }) }, mails: { c1: ACME } });
  await expect.poll(() => r.appPatches().length).toBe(1);
  expect(Object.keys(r.appPatches()[0].patch)).toEqual(["events"]);
  await expect(page.locator("#sugg")).toContainText("Nothing new");
  expect(r.errors).toEqual([]);
});

test("Stelle fehlt noch: die Mail bleibt offen und kostet keine KI", async ({ page }) => {
  const r = await open(page, { full: true, apps: { "apps/x": job("Beta GmbH", "Analyst") }, mails: { c1: ACME } });
  await expect(page.locator("#status")).toContainText("nothing new");
  expect(r.sets.some((s) => s.path === "meta/mailSeen")).toBe(false);
  expect(r.prompts).toEqual([]); expect(r.appPatches()).toEqual([]);
});

test("bereits verarbeitete Mail verschiebt nach dem Rückgängigmachen nicht noch einmal", async ({ page }) => {
  const r = await open(page, { full: true, apps: { "apps/a": job("Acme AG", "Data Analyst") }, mails: { c1: ACME }, docs: { "meta/mailSeen": { ids: { c1: today } } } });
  await expect(page.locator("#status")).toContainText("nothing new");
  expect(r.appPatches()).toEqual([]);
});

test("ganze Prüfung: die KI liest nur den Rest, ihre Bestätigung wird zum Vorschlag", async ({ page }) => {
  const mails = { c1: ACME, c2: mail("Beta GmbH <hr@beta.de>", "Ihre Unterlagen", "Danke, alles ist da. Wir schauen es uns an."), c3: mail("Gamma SE <hr@gamma.com>", "Ihre Bewerbung", "Vielen Dank für Ihre Bewerbung. Leider müssen wir Ihnen absagen.") };
  const r = await open(page, { full: true, mails, apps: { "apps/a": job("Acme AG", "Data Analyst"), "apps/b": job("Beta GmbH", "Controller"), "apps/c": job("Gamma SE", "Trainee", "beworben", { appliedAt: "2026-01-04" }) },
    ai: async () => JSON.stringify({ mails: [{ nr: 1, art: "bestaetigung", feedback: "", termin: null, summary: "• Unterlagen sind da" }, { nr: 2, art: "absage", feedback: "", termin: null, summary: "• Absage" }] }) });
  await expect.poll(() => r.sets.filter((s) => s.path.startsWith("suggestions/")).length).toBe(3);
  const sg = Object.fromEntries(r.sets.map((s) => [s.path, s.data]));
  expect(r.prompts).toHaveLength(1); expect(r.prompts[0]).not.toContain("Acme");
  expect(sg["suggestions/mail-c1"]).toMatchObject({ conf: "done", action: "Undo" });
  expect(sg["suggestions/mail-c2"]).toMatchObject({ conf: "ask", action: "Move to Applied", sum: "• Unterlagen sind da" });
  expect(sg["suggestions/mail-c3"]).toMatchObject({ title: "Rejection?", patch: { phase: "absage" } });
  await expect(page.locator("#status")).toContainText("1 moved to Applied · 2 new suggestions");
  expect(r.errors).toEqual([]);
});

test("erledigte Einträge verschwinden, wenn die Stelle weiter ist", async ({ page }) => {
  const s = { company: "Acme AG", appId: "a", title: "Moved to Applied", action: "Undo", at: today, undo: { phase: "merkliste" }, patch: {}, conf: "done" };
  await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst", "interviews") }, mails: {}, docs: { "suggestions/mail-z": s } });
  await expect(page.locator("#sugg")).toContainText("Nothing new");
});

test("Gmail nicht verbunden: die häufige Suche meldet keinen Fehler", async ({ page }) => {
  const r = await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst") }, mails: {}, error: "not_connected" });
  await expect(col(page, "merkliste").locator(".card")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator("#status")).not.toContainText(/Google|Mails could not|Reconnect/);
  expect(r.errors).toEqual([]);
});

const BOSCH = mail("Bosch Group <notification@smartrecruiters.com>", "Der erste Schritt ist gemacht: Ihre Bewerbung als Junior Managers Program", "So geht&rsquo;s jetzt weiter: Wir werden Ihre Unterlagen sorgf&auml;ltig pr&uuml;fen und uns melden. Bitte leiten Sie diese E-Mail nicht weiter.");
test("falsch gemeldete Absage wird nachträglich als Bestätigung eingeordnet", async ({ page }) => {
  const old = { company: "Bosch", appId: "a", title: "Rejection?", action: "Move to Rejected", at: today, threadId: "tc9", msgId: "c9", aiRead: true, detail: "So geht&#39;s", patch: { phase: "absage", next: "" } };
  const r = await open(page, { apps: { "apps/a": job("Bosch", "Junior Managers Program", "beworben") }, mails: { c9: BOSCH }, docs: { "suggestions/mail-c9": old, "meta/mailSeen": { ids: { c9: today } } } });
  await expect(page.locator("#sugg")).toContainText("Nothing new");
  await expect.poll(() => r.appPatches().length).toBe(1);
  expect(r.appPatches()[0].patch.phase).toBeUndefined();
  expect(r.errors).toEqual([]);
});

test("Absage am Rechner zurücknehmen", async ({ page }) => {
  const r = await open(page, { apps: { "apps/a": job("Acme AG", "Data Analyst", "absage") }, mails: {} });
  await page.locator("#filesBtn").click();
  await page.locator("#drawer").getByRole("button", { name: "Rejections" }).click();
  await page.locator("#drawer").getByText("Acme AG").first().click();
  await page.locator("#dMore").click();
  await page.locator("#dBack").click();
  await expect(col(page, "merkliste").locator(".card")).toContainText("Acme AG");
  expect(r.errors).toEqual([]);
});
