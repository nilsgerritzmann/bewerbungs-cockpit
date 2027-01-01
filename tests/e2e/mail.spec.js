import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// Mail-Prüfung: alle neuen Mails eines Laufs gehen in einem einzigen Gemini-Aufruf an die KI, und geprüft wird höchstens alle zwei Stunden.
const NOW = new Date().toISOString();
const DOCS = { ...APPS, "meta/profile": { name: "Test Nutzer", done: true }, "meta/mailSeen": { ids: {} } };
const MAILS = {
  m1: { from: "Acme AG <jobs@acme.de>", subject: "Ihre Bewerbung bei Acme", text: "Leider müssen wir Ihnen absagen. Feedback: Ihre Fallstudie war gut, aber die Zahlen im Business Case fehlten." },
  m2: { from: "Gamma SE <hr@gamma.com>", subject: "Einladung zum Interview", text: "Wir laden Sie am 2027-01-12 um 10:00 per Teams zum Gespräch mit Frau Weber ein." },
  m3: { from: "Newsletter <news@example.com>", subject: "Neuigkeiten", text: "Nichts mit Bewerbungen." },
};
const gmail = (counter) => async ({ server, tool, input }) => {
  if (tool === "status") return { connected: true, calendar: true, gmail: true, drafts: false, docs: true };
  // Zweite Suche nur nach Eingangsbestätigungen, hier ohne Treffer. Sie läuft öfter, kostet aber keine KI.
  if (server === "Gmail" && tool === "search_threads" && /for applying/.test(input.query)) { counter.conf = (counter.conf || 0) + 1; return { threads: [] }; }
  if (server === "Gmail" && tool === "search_threads") { counter.search++; (counter.qs ||= []).push(input.query); return { threads: Object.entries(MAILS).map(([id, m]) => ({ id: "t" + id, messages: [{ id, sender: m.from, subject: m.subject, snippet: m.text.slice(0, 40), date: NOW, labelIds: ["INBOX"] }] })) }; }
  if (server === "Gmail" && tool === "get_thread") { const id = input.threadId.slice(1); const m = MAILS[id]; return { messages: [{ id, sender: m.from, subject: m.subject, date: NOW, plaintextBody: m.text }] }; }
  if (tool === "list_events") return { items: [] };
  return { results: [] };
};
const AI = JSON.stringify({ mails: [
  { nr: 1, art: "absage", feedback: "Die Fallstudie war gut. Im Business Case fehlten die Zahlen.", termin: null, summary: "• Absage von Acme" },
  { nr: 2, art: "einladung", feedback: "", termin: { art: "interview", runde: "Interview 1", datum: "2027-01-12", start: "10:00", ende: "11:00", dauerMin: 0, format: "Teams", sprache: "Deutsch", interviewer: [{ name: "Frau Weber", rolle: "" }], terminOffen: false }, summary: "• Interview am 12.01. um 10 Uhr" },
] });

test("Mail-Prüfung: ein Gemini-Aufruf für alle neuen Mails, Vorschläge mit Feedback, Termin und Kurzfassung", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const counter = { search: 0 }; const prompts = [];
  const { sets } = await mockBackend(page, { docs: DOCS, google: gmail(counter), gemini: async (b) => { prompts.push(b.body.contents[0].parts[0].text); return AI; } });
  await page.goto("/");
  await expect.poll(() => sets.filter((s) => s.path.startsWith("suggestions/")).length, { timeout: 15_000 }).toBe(2);
  const sg = Object.fromEntries(sets.filter((s) => s.path.startsWith("suggestions/")).map((s) => [s.path, s.data]));
  expect(prompts).toHaveLength(1); // vorher ein Aufruf je Mail
  expect(prompts[0]).toContain("Mail 1"); expect(prompts[0]).toContain("Mail 2"); expect(prompts[0]).not.toContain("Newsletter");
  expect(sg["suggestions/mail-m1"]).toMatchObject({ company: "Acme AG", title: "Rejection?", patch: { phase: "absage" }, fb: "Die Fallstudie war gut. Im Business Case fehlten die Zahlen.", sum: "• Absage von Acme" });
  expect(sg["suggestions/mail-m2"]).toMatchObject({ company: "Gamma SE", title: "Interview invitation", action: "Add round", round: { runde: "Interview 1", datum: "2027-01-12", start: "10:00", dauerMin: 60, format: "Teams" } });
  expect(sets.some((s) => s.path === "meta/mailSeen" && s.data.ids.m3)).toBe(true);
  expect(await page.evaluate(() => +localStorage.getItem("cockpit-mail-last-3"))).toBeGreaterThan(0);
  expect(counter.search).toBe(2);
  await expect.poll(() => sets.filter((s) => s.path === 'meta/mailLog').at(-1)?.data.items.map((x) => x.subject).sort()).toEqual(['Einladung zum Interview', 'Ihre Bewerbung bei Acme']); // nur geöffnete Mails, nicht der Newsletter
  expect(JSON.stringify(sets.filter((s) => s.path === 'meta/mailLog'))).not.toContain('Fallstudie'); // nie der Text
  expect(counter.qs[0]).toContain('from:"acme" subject:"acme"'); // nur Mails der eigenen Firmen werden geladen
  expect(counter.qs[1]).toContain('subject:"einladung"');
  expect(errors).toEqual([]);
});

test("Mail-Prüfung: innerhalb von zwei Stunden nach der letzten Prüfung wird nur nach Eingangsbestätigungen gesucht, ohne KI", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-3", String(Date.now() - 30 * 60e3)));
  const counter = { search: 0 }; let ai = 0;
  await mockBackend(page, { docs: DOCS, google: gmail(counter), gemini: async () => { ai++; return AI; } });
  await page.goto("/");
  await expect(page.locator(".blk, #board, body").first()).toBeVisible();
  await page.waitForTimeout(4000);
  expect(counter.search).toBe(0);
  expect(counter.conf).toBe(1);
  expect(ai).toBe(0);
});

test("Mail-Prüfung: ohne KI-Antwort entstehen Vorschläge aus den Suchmustern", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const counter = { search: 0 };
  const { sets } = await mockBackend(page, { docs: DOCS, google: gmail(counter), gemini: async () => undefined });
  await page.goto("/");
  await expect.poll(() => sets.filter((s) => s.path.startsWith("suggestions/")).length, { timeout: 15_000 }).toBe(2);
  const sg = Object.fromEntries(sets.filter((s) => s.path.startsWith("suggestions/")).map((s) => [s.path, s.data]));
  expect(sg["suggestions/mail-m1"]).toMatchObject({ title: "Rejection?", patch: { phase: "absage" } });
  expect(sg["suggestions/mail-m2"]).toMatchObject({ title: "Invitation", action: "Set next step" });
  expect(sg["suggestions/mail-m1"].fb).toBeUndefined();
  expect(errors).toEqual([]);
});

test("Vorschlag öffnen: die gespeicherte Kurzfassung erscheint ohne neuen Gemini-Aufruf", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-3", String(Date.now())));
  const counter = { search: 0 }; let ai = 0;
  const docs = { ...DOCS, "suggestions/mail-m2": { company: "Gamma SE", appId: "a3", title: "Invitation", action: "Set next step", threadId: "tm2", msgId: "m2", aiRead: true, sum: "• Interview am 12.01. um 10 Uhr", detail: "Einladung zum Interview", patch: { next: "Reply to invitation" } } };
  await mockBackend(page, { docs, google: gmail(counter), gemini: async () => { ai++; return "{}"; } });
  await page.goto("/");
  await page.locator("[data-sgid]").first().click();
  await expect(page.locator(".drawer, #drawer").getByText("• Interview am 12.01. um 10 Uhr")).toBeVisible();
  await page.waitForTimeout(1000);
  expect(ai).toBe(0);
});

test("Mail-Prüfung: Einladung eines Dienstleisters wird über die Firma im Text zugeordnet, anderes nicht", async ({ page }) => {
  const mails = {
    a: { from: "recruiting@dienstleister.example", subject: "Invitation to our Assessment Center", text: "Please confirm your participation.\n\nMusterwerk Services SE" },
    b: { from: "Verein <info@verein.de>", subject: "Einladung zum Sommerfest", text: "Gesponsert von Musterwerk." },
  };
  const google = async ({ server, tool, input }) => {
    if (tool === "status") return { connected: true, calendar: true, gmail: true, drafts: false, docs: true };
    if (server === "Gmail" && tool === "search_threads") return { threads: /^in:inbox.*subject:"einladung"/.test(input.query) ? Object.entries(mails).map(([id, m]) => ({ id: "t" + id, messages: [{ id, sender: m.from, subject: m.subject, snippet: "", date: NOW, labelIds: ["INBOX"] }] })) : [] };
    if (server === "Gmail" && tool === "get_thread") { const id = input.threadId.slice(1); const m = mails[id]; return { messages: [{ id, sender: m.from, subject: m.subject, date: NOW, plaintextBody: m.text }] }; }
    if (tool === "list_events") return { items: [] };
    return { results: [] };
  };
  const ai = JSON.stringify({ mails: [{ nr: 1, art: "einladung", feedback: "", termin: null, summary: "• Assessment Center" }, { nr: 2, art: "sonstiges", feedback: "", termin: null, summary: "" }] });
  const docs = { "apps/mw": { company: "Musterwerk AG", position: "Trainee Finance", phase: "beworben" }, "meta/profile": DOCS["meta/profile"], "meta/mailSeen": { ids: {} } };
  const { sets } = await mockBackend(page, { docs, google, gemini: async () => ai });
  await page.goto("/");
  await expect.poll(() => sets.some((s) => s.path === "meta/mailSeen" && s.data.ids.a && s.data.ids.b), { timeout: 15_000 }).toBe(true);
  const sg = sets.filter((s) => s.path.startsWith("suggestions/"));
  expect(sg.map((s) => s.path)).toEqual(["suggestions/mail-a"]);
  expect(sg[0].data).toMatchObject({ company: "Musterwerk AG", title: "Invitation", patch: { next: "Reply to invitation", phase: "interviews" } });
});

test("Mail-Prüfung: Absage mit demselben Betreff wie eine frühere Mail geht nicht verloren, auch wenn sie schon gelesen war", async ({ page }) => {
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
  const mails = {
    r1: { from: "Acme Talent <no-reply@acme.de>", subject: "Ihre Bewerbung bei Acme", text: "Wir bedauern, Sie nicht weiter berücksichtigen zu können." },
    r2: { from: "Acme Talent <no-reply@acme.de>", subject: "Acme Newsletter", text: "Schön, dass Sie dabei sind." },
  };
  const google = async ({ server, tool, input }) => {
    if (tool === "status") return { connected: true, calendar: true, gmail: true, drafts: false, docs: true };
    if (server === "Gmail" && tool === "search_threads") return { threads: /for applying|subject:"einladung"/.test(input.query) ? [] : Object.entries(mails).map(([id, m]) => ({ id: "t" + id, messages: [{ id, sender: m.from, subject: m.subject, snippet: "", date: day(1), labelIds: ["INBOX"] }] })) };
    if (server === "Gmail" && tool === "get_thread") { const id = input.threadId.slice(1); const m = mails[id]; return { messages: [{ id, sender: m.from, subject: m.subject, date: day(1), plaintextBody: m.text }] }; }
    if (tool === "list_events") return { items: [] };
    return { results: [] };
  };
  const ai = JSON.stringify({ mails: [{ nr: 1, art: "absage", feedback: "", termin: null, summary: "• Absage" }] });
  const events = [{ date: day(8).slice(0, 10), title: "Mail · Ihre Bewerbung bei Acme" }];
  const docs = { "apps/acme": { company: "Acme AG", position: "Trainee Finance", phase: "beworben", events }, "meta/profile": DOCS["meta/profile"], "meta/mailSeen": { ids: { r1: day(1).slice(0, 10), r2: day(1).slice(0, 10) } } };
  const { sets } = await mockBackend(page, { docs, google, gemini: async () => ai });
  await page.goto("/");
  await expect.poll(() => sets.some((s) => s.path === "meta/mailSeen" && s.data.v === 2), { timeout: 15_000 }).toBe(true);
  const sg = sets.filter((s) => s.path.startsWith("suggestions/"));
  expect(sg.map((s) => s.path)).toEqual(["suggestions/mail-r1"]);
  expect(sg[0].data).toMatchObject({ company: "Acme AG", title: "Rejection?", patch: { phase: "absage" } });
});

test("Mail-Prüfung: Einladung trägt Termin und Antwortfrist ohne Klick in den Kalender ein", async ({ page }) => {
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const mail = { from: "Acme AG <jobs@acme.de>", subject: "Invitation to our Assessment Center", text: "Please confirm your participation." };
  const created = [];
  const google = async ({ server, tool, input }) => {
    if (tool === "status") return { connected: true, calendar: true, gmail: true, drafts: false, docs: true };
    if (server === "Gmail" && tool === "search_threads") return { threads: /^in:inbox/.test(input.query) ? [{ id: "ta", messages: [{ id: "a", sender: mail.from, subject: mail.subject, snippet: "", date: NOW, labelIds: ["INBOX"] }] }] : [] };
    if (server === "Gmail" && tool === "get_thread") return { messages: [{ id: "a", sender: mail.from, subject: mail.subject, date: NOW, plaintextBody: mail.text }] };
    if (tool === "create_event") { created.push(input); return { id: "ev" + created.length }; }
    if (tool === "list_events") return { items: [{ id: "x", summary: "Bewerbung: Acme", start: { dateTime: day(20) + "T10:00:00" }, end: { dateTime: day(20) + "T11:00:00" } }] };
    return { results: [] };
  };
  const ai = JSON.stringify({ mails: [{ nr: 1, art: "einladung", feedback: "", frist: day(4), termin: { art: "assessment", runde: "", datum: day(20), start: "", ende: "", dauerMin: 0 }, summary: "• Assessment Center" }] });
  const docs = { "apps/acme": { company: "Acme AG", position: "Trainee", phase: "beworben" }, "meta/profile": DOCS["meta/profile"], "meta/mailSeen": { ids: {} } };
  const { sets } = await mockBackend(page, { docs, google, gemini: async () => ai });
  await page.goto("/");
  await expect.poll(() => created.length, { timeout: 15_000 }).toBe(2);
  expect(created).toMatchObject([
    { summary: "Acme AG · Assessment Center", startTime: day(20), endTime: day(21), notificationLevel: "NONE" },
    { summary: "Acme AG · Reply deadline", startTime: day(4), endTime: day(5) },
  ]);
  await expect.poll(() => sets.find((s) => s.path === "suggestions/mail-a")?.data.detail).toContain("In your calendar");
  await expect(page.locator("body")).toContainText("Acme AG added to your calendar");
});
