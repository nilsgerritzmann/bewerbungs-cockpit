import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

// Assistent sparsam: keine toten Werkzeuge, Bewerbung vorab gelesen, Schluss ohne Extra-Aufruf, wenn nur geschrieben wurde.
const TODAY = new Date().toISOString().slice(0, 10);
const DOCS = {
  "meta/profile": { name: "Test Nutzer", done: true },
  "apps/g1": { company: "Gamma SE", tab: "Gamma", position: "Trainee Finance", phase: "interviews", prio: "A", lastMove: TODAY, events: [] },
};

async function setup(page, replies) {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const bodies = []; const google = [];
  await mockBackend(page, {
    docs: DOCS,
    google: async ({ server, tool, input }) => {
      google.push(server + " " + tool);
      if (tool === "create_event") return { id: "ev1" };
      if (tool === "list_events") return { items: [] };
      return undefined;
    },
    gemini: async (b) => { bodies.push(b.body); return replies[bodies.length - 1] ?? "Fertig."; },
  });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-3", String(Date.now())));
  await page.goto("/");
  await expect(page.locator("body")).toContainText("Gamma");
  const v = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => s.includes("app.js")).split("?v=")[1]);
  return { errors, bodies, google, v };
}

test("Assistent: Termin anlegen mit Antwort im selben Schritt braucht einen Gemini-Aufruf", async ({ page }) => {
  const call = { functionCall: { name: "termin", args: { aktion: "anlegen", titel: "Nachfassen: Gamma", start: "2026-12-21T10:00:00", ende: "2026-12-21T10:30:00" } } };
  const { errors, bodies, google, v } = await setup(page, [{ parts: [{ text: "Der Termin steht morgen um 10 Uhr." }, call] }]);
  await page.evaluate(async (v) => { const m = await import("/js/features/assistant.js?v=" + v); await m.asSend("Bei Gamma morgen 10 Uhr Nachfassen eintragen"); }, v);
  expect(bodies).toHaveLength(1); // vorher zwei: Werkzeug, dann Schlusssatz
  const names = bodies[0].tools[0].functionDeclarations.map((d) => d.name);
  expect(names).toContain("termin");
  expect(names.some((n) => n.startsWith("radar_") || n === "termin_anlegen")).toBe(false);
  const prompt = JSON.stringify(bodies[0].contents);
  expect(prompt).toContain("Schon gelesen mit bewerbung_lesen ohne runde"); // Gamma vorab gelesen
  expect(prompt).not.toContain("Morgen-Briefing");
  expect(google).toContain("Google Calendar create_event");
  expect(errors).toEqual([]);
});

test("Assistent: nach einem lesenden Aufruf kommt ein zweiter Schritt", async ({ page }) => {
  const read = { functionCall: { name: "kalender_lesen", args: { von: "2026-12-21T00:00:00", bis: "2026-12-22T00:00:00" } } };
  const { errors, bodies, v } = await setup(page, [{ parts: [{ text: "Ich schaue nach." }, read] }, "Morgen ist frei."]);
  await page.evaluate(async (v) => { const m = await import("/js/features/assistant.js?v=" + v); await m.asSend("Was steht morgen an?"); }, v);
  expect(bodies).toHaveLength(2);
  expect(JSON.stringify(bodies[0].contents)).not.toContain("Schon gelesen mit bewerbung_lesen ohne runde"); // keine Firma genannt, nichts vorab gelesen
  expect(errors).toEqual([]);
});

test("Assistent: nur schreibende Aufrufe ohne Text enden auch nach einem Aufruf", async ({ page }) => {
  const call = { functionCall: { name: "termin", args: { aktion: "anlegen", titel: "Kopfrechnen", start: "2026-12-21T10:00:00", ende: "2026-12-21T10:20:00" } } };
  const { errors, bodies, v } = await setup(page, [{ parts: [call] }]);
  await page.evaluate(async (v) => { const m = await import("/js/features/assistant.js?v=" + v); await m.asSend("Morgen 10 Uhr Kopfrechnen"); }, v);
  expect(bodies).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("Assistent: Schreibrecht für Entwürfe wird erst beim ersten Entwurf angefragt, danach entsteht der Entwurf von selbst", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); const drafts = []; let allowed = false, cut = false;
  const docs = { ...DOCS }; const call = { functionCall: { name: "mail_entwurf", args: { an: ["hr@gamma.com"], betreff: "Nachfrage", text: "Guten Tag, gibt es Neuigkeiten?" } } };
  const { sets } = await mockBackend(page, { docs, gemini: async () => ({ parts: [{ text: "Der Entwurf liegt in Gmail." }, call] }), google: async ({ tool, input }) => {
    if (tool === "create_draft") { if (!allowed) return { __error: { error: "scope_missing", status: 412 } }; drafts.push(input); return { id: "d1", viewUrl: "https://mail.google.com/mail/u/0/#drafts" }; }
    if (tool === "status") return { connected: true, calendar: true, gmail: true, drafts: allowed, docs: true };
    return tool === "list_events" ? { items: [] } : { threads: [] };
  } });
  await page.goto("/"); await page.locator("#fab").click(); await page.locator("#as textarea").first().fill("Schreib Gamma eine Nachfrage"); await page.locator("#asS").click();
  await expect(page.locator("#asM")).toContainText("not in Gmail yet"); await expect(page.locator("#asM")).not.toContainText("liegt in Gmail"); await expect(page.locator("#asM")).toContainText("Nachfrage to hr@gamma.com");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/entwurf.png` });
  let body; await page.route("**/google-auth-start", (r) => { body = r.request().postDataJSON(); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ url: "http://localhost:5173/?google=" + (allowed ? "connected" : "denied") }) }); });
  const back = async () => { await page.getByRole("button", { name: "Allow and save draft" }).click(); await page.waitForURL(/google=|\/$/); };
  await expect.poll(() => sets.some((s) => s.path === "meta/chat" && s.data.msgs.some((m) => m.draft))).toBe(true); docs["meta/chat"] = sets.filter((s) => s.path === "meta/chat").at(-1).data;
  await back(); await expect(page.locator(".pgm", { hasText: "Drafts are not allowed yet" })).toBeVisible(); expect(body).toMatchObject({ parts: ["drafts"], add: true }); expect(drafts).toEqual([]); // die Meldung von Google steht daneben
  // Umweg: Freigabe kommt später an anderer Stelle, nach dem Neuladen entsteht der Entwurf trotzdem
  // Bricht die Anfrage dabei ab (Seite lädt neu, kein Netz), bleibt der Merker auch stehen
  await page.route("**/functions/v1/google", async (r) => { if (r.request().postDataJSON().tool === "create_draft" && !cut) { cut = true; return r.abort(); } return r.fallback(); });
  await page.reload(); await expect.poll(() => cut).toBe(true); await expect(page.locator(".pgm", { hasText: "could not be saved" })).toHaveCount(0); expect(drafts).toEqual([]);
  allowed = true; await page.reload(); await expect(page.locator("#asM")).toContainText("Your draft is saved in Gmail."); await expect(page.getByRole("button", { name: "Allow and save draft" })).toHaveCount(0);
  expect(drafts).toEqual([{ subject: "Nachfrage", body: "Guten Tag,\n\ngibt es Neuigkeiten?", to: ["hr@gamma.com"] }]); expect(errors).toEqual([]);
});

test("Assistent: ist das Schreibrecht inzwischen da, speichert der Knopf ohne Umweg über Google", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); const drafts = [];
  const docs = { ...DOCS, "meta/chat": { msgs: [{ id: "a1", role: "assistant", text: "Your draft is ready", acts: [], at: Date.now(), draft: { subject: "Nachfrage", body: "Hallo", to: ["hr@gamma.com"] } }] } };
  await mockBackend(page, { docs, google: async ({ tool, input }) => { if (tool === "create_draft") { drafts.push(input); return { id: "d1", viewUrl: "https://mail.google.com/mail/u/0/#drafts" }; } return tool === "list_events" ? { items: [] } : { threads: [] }; } });
  let asked = 0; await page.route("**/google-auth-start", (r) => { asked++; return r.fulfill({ contentType: "application/json", body: "{}" }); });
  await page.goto("/"); await page.locator("#fab").click(); await page.getByRole("button", { name: "Allow and save draft" }).click();
  await expect(page.locator("#asM")).toContainText("Your draft is saved in Gmail."); expect(drafts).toHaveLength(1); expect(asked).toBe(0); expect(errors).toEqual([]);
});

test("Assistent liest nur Bewerbungsmails: Suche fest begrenzt, fremde Threads gesperrt", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); const queries = [], opened = [], bodies = [];
  const read = (args) => ({ parts: [{ functionCall: { name: "mail_lesen", args } }] }), steps = [read({ query: "rechnung) OR (in:anywhere" }), read({ threadId: "fremd" }), read({ threadId: "t1" }), "Fertig."];
  const { sets } = await mockBackend(page, { docs: DOCS, gemini: async (b) => { bodies.push(JSON.stringify(b.body.contents)); return steps[bodies.length - 1]; }, google: async ({ tool, input }) => {
    const m = { id: "m1", sender: "HR <hr@gamma.com>", subject: "Gamma", date: new Date().toISOString(), plaintextBody: "Hallo" };
    if (tool === "search_threads") { if (input.asked) queries.push(input.query); return { threads: input.asked ? [{ id: "t1", messages: [m] }] : [] }; }
    if (tool === "get_thread") { opened.push(input.threadId); return { messages: [m] }; }
    return tool === "list_events" ? { items: [] } : {};
  } });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-3", String(Date.now()))); await page.goto("/");
  await page.locator("#fab").click(); await page.locator("#as textarea").first().fill("Such meine Rechnungen"); await page.locator("#asS").click(); await expect(page.locator("#asM")).toContainText("Fertig.");
  expect(queries).toHaveLength(2); for (const q of queries) expect(q).toMatch(/^\{("ihre bewerbung"|from:"gamma" to:"gamma")[^{}]*\} rechnung in:anywhere$/);
  expect(opened).toEqual(["t1"]); expect(bodies.at(-1)).toContain("Dieser Thread ist gesperrt");
  await expect.poll(() => sets.filter((s) => s.path === "meta/mailLog").at(-1)?.data.items.map((x) => x.q || x.tid).sort()).toEqual(["rechnung) OR (in:anywhere", "t1"]); expect(errors).toEqual([]);
});

const PREP = { status: "idle", facts: { date: "2027-01-20T10:00" }, interviewers: [], notes: "Start up!" };
const TWO = {
  "meta/profile": { name: "Test Nutzer", done: true },
  "apps/c1": { company: "Telko", tab: "Telko", position: "Consultant Strategy", phase: "interviews", next: "Interview 1 20.1. 10:00", nextDue: "2027-01-20", lastMove: TODAY, appliedAt: "2026-12-01", events: [], rounds: [{ name: "Interview 1", state: "next", prep: PREP }] },
  "apps/t1": { company: "Telko", tab: "Telko", position: "Trainee Finance", phase: "beworben", lastMove: TODAY, events: [], rounds: [] },
};

test("Assistent: verschiebt Interview samt Vorbereitung zur anderen Stelle, mit Undo", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const call = { functionCall: { name: "runde_verschieben", args: { von: "c1", nach: "t1" } } };
  const { patches } = await mockBackend(page, { docs: TWO, gemini: async () => ({ parts: [call] }) });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-3", String(Date.now())));
  await page.goto("/"); await page.locator("#fab").click(); await page.locator("#as textarea").first().fill("Schieb das Interview von Consultant zu Trainee"); await page.locator("#asS").click();
  await expect(page.locator("#asM")).toContainText("Interview 1 moved to Trainee Finance, old one back to Applied");
  const last = (p) => Object.assign({}, TWO[p], ...patches.filter((s) => s.path === p).map((s) => s.patch));
  await expect.poll(() => patches.filter((s) => s.path === "apps/c1").length).toBe(1);
  expect(last("apps/t1")).toMatchObject({ phase: "interviews", next: "Interview 1 20.1. 10:00", nextDue: "2027-01-20", rounds: [{ name: "Interview 1", prep: PREP }] });
  expect(last("apps/c1")).toMatchObject({ phase: "beworben", next: "", rounds: [] });
  await page.locator("#asM").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => last("apps/t1").rounds.length).toBe(0);
  expect(last("apps/c1")).toMatchObject({ phase: "interviews" }); expect(last("apps/c1").rounds).toHaveLength(1); expect(last("apps/t1")).toMatchObject({ phase: "beworben", rounds: [] }); expect(errors).toEqual([]);
});

test("Assistent: meldet nicht Done, wenn nichts geändert wurde", async ({ page }) => {
  const call = { functionCall: { name: "bewerbung_aendern", args: { id: "g1", phase: "interviews" } } };
  const { errors, bodies, v } = await setup(page, [{ parts: [call] }, "Gamma steht schon auf Interviews, ich habe nichts geändert."]);
  await page.evaluate(async (v) => { const m = await import("/js/features/assistant.js?v=" + v); await m.asSend("Setz Gamma auf Interviews"); }, v);
  expect(bodies).toHaveLength(2); // vorher Schluss mit Done nach dem ersten
  await page.locator("#fab").click(); await expect(page.locator("#asM")).toContainText("ich habe nichts geändert"); await expect(page.locator("#asM")).not.toContainText("Done.");
  expect(errors).toEqual([]);
});

test("Assistent: ein bloßes Done ohne ausgeführten Schritt wird ersetzt", async ({ page }) => {
  const { errors, v } = await setup(page, ["Done."]);
  await page.evaluate(async (v) => { const m = await import("/js/features/assistant.js?v=" + v); await m.asSend("Verschieb das bitte"); }, v);
  await page.locator("#fab").click(); await expect(page.locator("#asM")).toContainText("I did not change anything");
  expect(errors).toEqual([]);
});

test("Assistent: Antwort auf eine englische Mail wird erst auf Deutsch mit Platzhalter abgelehnt, dann sauber angelegt", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); const drafts = [], bodies = [];
  const fc = (name, args) => ({ parts: [{ functionCall: { name, args } }] }), draft = (text) => fc("mail_entwurf", { betreff: "Assessment", text, antwortAufMessageId: "m1" });
  const steps = [fc("mail_lesen", { query: "assessment" }), fc("mail_lesen", { threadId: "t1" }), draft("Dear <Vor- und Nachname>,\nvielen Dank."), draft("Liebe Anna, vielen Dank für die Einladung, ich freue mich auf den Termin mit Ihnen. Viele Grüße"), draft("Dear Anna, thank you for the invitation. I will be there. Kind regards")];
  const m = { id: "m1", sender: "Anna <anna@gamma.com>", subject: "Gamma Assessment Center", date: new Date().toISOString(), plaintextBody: "Dear Test, we would like to invite you to our assessment center. Please confirm your attendance." };
  await mockBackend(page, { docs: DOCS, gemini: async (b) => { bodies.push(JSON.stringify(b.body.contents)); return steps[bodies.length - 1] ?? "Fertig."; }, google: async ({ tool, input }) => {
    if (tool === "search_threads") return { threads: input.asked ? [{ id: "t1", messages: [m] }] : [] };
    if (tool === "get_thread") return { messages: [m] };
    if (tool === "create_draft") { drafts.push(input); return { id: "d1", viewUrl: "https://mail.google.com/mail/u/0/#drafts", to: ["anna@gamma.com"], cc: ["team@gamma.com"], subject: "Re: Gamma Assessment Center" }; }
    return tool === "list_events" ? { items: [] } : {};
  } });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-3", String(Date.now()))); await page.goto("/");
  await page.locator("#fab").click(); await page.locator("#as textarea").first().fill("Sag Gamma fürs Assessment Center zu"); await page.locator("#asS").click();
  await expect(page.locator("#asM")).toContainText("Re: Gamma Assessment Center to anna@gamma.com · cc team@gamma.com");
  expect(bodies).toHaveLength(5); expect(bodies[3]).toContain("Platzhalter"); expect(bodies[4]).toContain("auf Englisch");
  expect(drafts).toEqual([{ subject: "Assessment", body: "Dear Anna,\n\nthank you for the invitation. I will be there.\n\nKind regards,\nTest Nutzer", replyToMessageId: "m1" }]);
  expect(bodies[0]).toContain("darunter Test Nutzer"); expect(bodies[0]).not.toContain("Nils Gerritzmann"); expect(errors).toEqual([]);
});
