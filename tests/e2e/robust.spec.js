import { test, expect } from "@playwright/test";
import { APPS, mockBackend } from "./helpers.js";

// Fehler, die neue Nutzer vor dem Teststart treffen konnten (gefunden am 25.12.2026)
const DONE = { "meta/profile": { name: "Test Person", city: "Berlin", done: true } };
const LINK = { "apps/l1": { company: "acme.example", position: "Not found: AI is not available right now. Try again later", phase: "merkliste", prio: "B", link: "https://acme.example/job", rounds: [], events: [] } };
const DOCS = "**/rest/v1/documents*", RPC = "**/rest/v1/rpc/doc_update";

const login = async (page) => { await mockBackend(page, { signedIn: false }); await page.goto("/"); await page.getByPlaceholder("you@example.com").fill("neu@example.com"); };
const authFails = (page, status, body) => page.route("**/auth/v1/**", (r) => (r.request().method() === "OPTIONS" ? r.fallback() : status ? r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }) : r.abort()));
const msg = (page) => page.locator(".lgmsg");

test("Anmeldung: ohne Verbindung und bei Serverfehlern steht ein verständlicher Satz da", async ({ page }) => {
  await login(page); await page.locator("input[type=password]").first().fill("langgenug1");
  const go = page.getByRole("button", { name: "Sign in", exact: true });
  await authFails(page); await go.click(); await expect(msg(page)).toHaveText("No connection. Try again");
  await authFails(page, 400, { error_code: "email_not_confirmed", msg: "Email not confirmed" }); await go.click();
  await expect(msg(page)).toContainText("Please confirm your email first");
  await authFails(page, 400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }); await go.click();
  await expect(msg(page)).toHaveText("Email or password is wrong");
});

test("Konto anlegen: kurzes Passwort wird vor dem Absenden gemeldet, Mailgrenze verständlich", async ({ page }) => {
  await login(page); await page.getByRole("button", { name: "Create an account" }).click();
  const pw = page.locator("input[type=password]").first(), go = page.getByRole("button", { name: "Create account", exact: true });
  let asked = 0; page.on("request", (r) => { if (r.url().includes("/auth/v1/signup")) asked++; });
  await pw.fill("kurz"); await go.click(); await expect(msg(page)).toHaveText("Use at least 8 characters"); expect(asked).toBe(0);
  await authFails(page, 429, { error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" });
  await pw.fill("langgenug1"); await go.click(); await expect(msg(page)).toHaveText("Too many emails right now. Try again in a few minutes");
  // für eine Adresse mit Konto antwortet Supabase gleich, schickt aber keine Mail
  await authFails(page, 200, { id: "x", email: "neu@example.com", identities: [] }); await go.click();
  await expect(msg(page)).toContainText("sign in if you already have an account");
});

test("Daten nicht erreichbar: kein leeres Board vortäuschen, danach lädt die App von selbst", async ({ page }) => {
  test.setTimeout(40000);
  await mockBackend(page, { docs: { ...DONE, ...APPS } });
  let down = true; await page.route(DOCS, (r) => (down ? r.abort() : r.fallback()));
  await page.goto("/");
  await expect(page.locator("#status")).toContainText("They appear once the connection is back", { timeout: 12000 });
  await expect(page.locator("#board")).toContainText("Not loaded yet"); await expect(page.locator("#board")).not.toContainText("Nothing here yet");
  down = false; await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.locator("#board")).toContainText("Acme AG", { timeout: 5000 }); await expect(page.locator("#status")).not.toContainText("cannot be loaded");
});

test("Ohne Realtime erscheint Gespeichertes trotzdem", async ({ page }) => {
  await mockBackend(page, { docs: { ...DONE, ...APPS } });
  await page.goto("/"); await page.locator('[data-open="a1"]').click();
  await page.getByRole("button", { name: "Move to Interviews" }).click();
  await expect(page.locator("#dPh")).toHaveText("Interviews");
  await page.locator("#rNew").fill("Final round"); await page.locator("#rAdd").click();
  await expect(page.locator("#rList")).toContainText("Final round"); await expect(page.locator("#rNew")).toHaveValue("");
});

test("Speichern scheitert: keine Erfolgsmeldung, Knopf und Text bleiben", async ({ page }) => {
  await mockBackend(page, { docs: { ...DONE, ...APPS } }); await page.route(RPC, (r) => r.abort());
  await page.goto("/"); await page.locator('[data-open="a1"]').click();
  const b = page.getByRole("button", { name: "Move to Interviews" }); await b.click();
  await expect(page.locator("#toast")).toHaveText("Could not save"); await expect(b).toBeEnabled();
  await page.locator("#lnNew").fill("Mehr Zahlen nennen"); await page.locator("#lnAdd").click();
  await expect(page.locator("#lnNew")).toHaveValue("Mehr Zahlen nennen");
});

test("Neue Daten löschen keinen angefangenen Text im Detailfenster", async ({ page }) => {
  const { patches } = await mockBackend(page, { docs: { ...DONE, ...APPS } });
  await page.goto("/"); await page.locator('[data-open="a1"]').click();
  const redraw = () => page.evaluate(() => { document.getElementById("rNew").dataset.old = "1"; dispatchEvent(new Event("online")); });
  await page.locator("#lnNew").fill("Learning halb"); await page.locator("#rNew").fill("Runde halb"); await redraw();
  await expect(page.locator("#rNew[data-old]")).toHaveCount(0);
  await expect(page.locator("#rNew")).toHaveValue("Runde halb"); await expect(page.locator("#rNew")).toBeFocused(); await expect(page.locator("#lnNew")).toHaveValue("Learning halb");
  await page.getByRole("button", { name: "+ Add contact" }).click(); await page.locator("#ctIn").fill("Nils Web"); await redraw();
  await expect(page.locator("#rNew[data-old]")).toHaveCount(0); await expect(page.locator("#ctIn")).toBeFocused();
  expect(patches.filter((p) => p.patch.contact)).toEqual([]);
  await page.keyboard.type("er"); await page.keyboard.press("Enter");
  await expect(page.locator("#dCt")).toContainText("Nils Weber"); expect(patches.at(-1).patch).toEqual({ contact: "Nils Weber" });
});

test("App bleibt über Nacht offen: neuer Tag, neuer Kalenderabruf, richtige Kalenderwoche", async ({ page }) => {
  const asked = [];
  const google = (b) => { if (b.tool === "list_events") { asked.push(b.input.startTime.slice(0, 10)); return { events: [] }; } };
  await page.clock.install({ time: new Date("2027-01-03T23:58:00") });
  await mockBackend(page, { docs: { ...DONE, ...APPS }, google });
  await page.addInitScript(() => { const k = Object.keys(localStorage).find((x) => x.endsWith("-auth-token")), v = JSON.parse(localStorage[k]); v.expires_at = Math.floor(Date.now() / 1000) + 36000; localStorage[k] = JSON.stringify(v); }); // Anmeldung passend zur gestellten Uhr
  await page.goto("/"); await expect(page.locator("#todayH")).toHaveText("Today, Sun 3 Jan"); await expect(page.locator("#kw")).toContainText("Week 53");
  await expect.poll(() => asked[0]).toBe("2026-12-28");
  await page.clock.runFor(180000);
  await expect(page.locator("#todayH")).toHaveText("Today, Mon 4 Jan"); await expect(page.locator("#kw")).toContainText("Week 1 "); await expect.poll(() => asked.at(-1)).toBe("2027-01-04");
});

test("Stelle nicht gelesen: Try again liest sie noch einmal", async ({ page }) => {
  const google = (b) => (b.tool === "web_fetch" ? { results: [{ via: "direct", job: { title: "Data Analyst", company: "Acme", location: "Münster", country: "Germany", sections: [{ head: "Tasks", items: ["Build reports for the team"] }] } }] } : undefined);
  await mockBackend(page, { docs: { ...DONE, ...LINK }, google });
  await page.goto("/"); await page.locator('[data-open="l1"]').click();
  await page.locator("#dFail").getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#dT")).toHaveText("Acme"); await expect(page.locator("#dFail")).toBeHidden(); await expect(page.locator("#dSub")).toContainText("Data Analyst");
});

test("Fremde Texte bleiben unverändert: Nils und Münster in einer Anzeige gehören nicht dem Nutzer", async ({ page }) => {
  const prompts = [];
  const text = "Wir suchen einen Analysten in Münster, Germany. Dein Ansprechpartner ist Nils Weber. ".repeat(6);
  await mockBackend(page, {
    docs: { ...DONE, "apps/l1": { ...LINK["apps/l1"], position: "Being filled in", pending: true } },
    google: (b) => (b.tool === "web_fetch" ? { results: [{ via: "direct", full_content: text }] } : undefined),
    gemini: (b) => { prompts.push(JSON.stringify(b.body)); return JSON.stringify({ company: "Acme", position: "Analyst", location: "Münster", sections: [{ head: "Role", items: ["Analyse data"] }] }); },
  });
  await page.goto("/"); await expect(page.locator("#board")).toContainText("Analyst");
  expect(prompts[0]).toContain("Nils Weber"); expect(prompts[0]).toContain("Münster, Germany");
});

test("Recherche ohne erreichbare KI: verständlicher Hinweis, das alte Briefing bleibt", async ({ page }) => {
  test.setTimeout(60000);
  const round = { name: "Interview 1", state: "next", prep: { status: "briefing", researchedAt: "2026-12-20", briefing: { interview: { questions: [{ text: "Why us?" }] }, process: {}, company: { about: "Alt" }, log: { gaps: [], sources: [] } } } };
  const { patches } = await mockBackend(page, { docs: { ...DONE, "apps/a3": { ...APPS["apps/a3"], position: "Trainee", rounds: [round] } } });
  await page.goto("/"); await page.locator('[data-open="a3"]').click();
  await page.evaluate(async () => { const v = (await import("/js/version.js")).VERSION; (await import("/js/features/research.js?v=" + v)).startResearch("a3", 0); });
  await expect.poll(() => patches.at(-1)?.patch.rounds?.[0].prep.status, { timeout: 45000 }).toBe("idle");
  expect(patches.at(-1).patch.rounds[0].prep.briefing.company.about).toBe("Alt");
  await page.keyboard.press("Escape"); await page.locator("#fab").click();
  await expect(page.locator("#asM")).toContainText("did not finish, AI is not available right now. Start it again from Prepare");
});

test("Gmail-Vorschlag ohne KI: die Mail selbst steht da", async ({ page }) => {
  test.setTimeout(30000);
  const google = (b) => (b.tool === "get_thread" ? { messages: [{ id: "m1", sender: "HR", subject: "Einladung", date: "2026-12-24", plaintextBody: "Wir laden dich zum Gespräch ein" }] } : undefined);
  await mockBackend(page, { docs: { ...DONE, ...APPS, "suggestions/s1": { company: "Acme AG", appId: "a1", title: "Invitation", action: "Set next step", detail: "Mail", threadId: "t1", msgId: "m1", aiRead: true, patch: { next: "Reply" }, at: "2026-12-24" } }, google });
  await page.goto("/"); await page.locator(".sgc .sgd").click();
  await expect(page.locator("#drawer")).toContainText("Wir laden dich zum Gespräch ein", { timeout: 15000 }); await expect(page.locator("#drawer")).not.toContainText("could not be loaded");
});

test("Kalender: ein Tag, der nicht lud, bekommt beim Blättern einen neuen Versuch", async ({ page }) => {
  let n = 0;
  await mockBackend(page, { docs: DONE, google: (b) => (b.tool !== "list_events" || (b.input.pageSize === 100 && n++ === 0) ? undefined : { events: [] }) });
  await page.goto("/"); const note = page.locator("#todayNote");
  for (let i = 0; i < 8; i++) await page.locator("#dNext").click();
  await expect(note).toContainText("could not be loaded");
  await page.locator("#dPrev").click(); await expect(note).toHaveText("Nothing planned."); await page.locator("#dNext").click(); await expect(note).toHaveText("Nothing planned.");
});

// Eigene Termine ohne Google (features/owncal.js, extras.js)
const OFF = (q) => (q.tool === "status" ? { connected: false } : { __error: { error: "not_connected", status: 412 } });
test("Kalender ohne Google: ziehen, neu laden, verschieben, umbenennen, löschen", async ({ page }) => {
  const { sets, patches, calls } = await mockBackend(page, { docs: DONE, google: OFF });
  await page.goto("/"); await expect(page.locator("#todayNote")).toContainText("Nothing planned"); const r = await page.locator("#lane").boundingBox();
  await page.mouse.move(r.x + 60, r.y + 100); await page.mouse.down(); await page.mouse.move(r.x + 60, r.y + 170, { steps: 4 }); await page.mouse.up();
  await page.locator("#evPop input").fill("Call"); await page.keyboard.press("Enter");
  await expect(page.locator("#toast")).toHaveText("Added · Call"); const own = sets.find((x) => x.path.startsWith("events/own-")); expect(own.data.start.dateTime).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:00[+-]\d\d:\d\d$/);
  await page.reload(); const b = page.locator("#lane .blk"); await expect(b).toContainText("Call"); await b.click();
  await page.getByRole("button", { name: "Edit event" }).click(); await page.getByLabel("Title").fill("Call Anna"); await page.keyboard.press("Enter");
  await expect(page.locator("#toast")).toHaveText("Saved"); expect(patches.at(-1).path).toBe(own.path); expect(patches.at(-1).patch.summary).toBe("Call Anna");
  await page.locator("#lane .blk").click(); await page.getByRole("button", { name: "+1 day" }).click(); await expect(page.locator("#lane .blk")).toHaveCount(0);
  await page.locator("#dNext").click(); await expect(page.locator("#lane .blk")).toContainText("Call Anna"); await page.locator("#lane .blk").click();
  await page.getByRole("button", { name: "Delete event" }).click(); await page.getByRole("button", { name: "Really delete" }).click(); await expect(page.locator("#toast")).toHaveText("Deleted");
  expect(calls.some((c) => c.startsWith("DELETE"))).toBe(true); await page.reload(); await page.locator("#dNext").click(); await expect(page.locator("#lane .blk")).toHaveCount(0);
});

for (const width of [1440, 390]) test("Kalender-Menü: New event und Show my Google Calendar, verbunden nur New event, " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); let on = false; const shot = async (n) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${n}-${width}.png` }); };
  const { sets } = await mockBackend(page, { docs: { ...DONE, ...APPS, "meta/extras": { gmail: "no" } }, google: (q) => (on ? (q.tool === "status" ? { connected: true, calendar: true } : { items: [] }) : OFF(q)) });
  await page.goto("/"); const menu = page.getByRole("button", { name: "Calendar options" }).filter({ visible: true }), items = width < 700 ? page.locator(".mscard button") : page.locator("#calMenu button");
  await menu.click(); await expect(items).toHaveText(["New event", "Show my Google Calendar"]); await shot("kalender-menue"); await items.nth(1).click(); await expect(page.getByRole("switch", { name: "Google Calendar" })).toBeVisible(); await page.keyboard.press("Escape"); await expect(page.locator("#stDrawer")).toHaveCount(0);
  await menu.click(); await items.first().click(); const w = page.locator("#drawer"); await w.getByLabel("From").fill("13:00"); await w.getByLabel("To").fill("12:00"); await w.getByRole("button", { name: "Add" }).click(); await expect(w).toContainText("Enter a title");
  await w.getByLabel("Title").fill("Interview Acme"); await w.getByRole("button", { name: "Add" }).click(); await expect(w).toContainText("The end must be after the start"); await shot("termin-neu");
  await w.getByLabel("To").fill("14:00"); await w.getByRole("button", { name: "Add" }).click(); await expect(page.locator("#toast")).toHaveText("Added · Interview Acme"); expect(sets.filter((x) => x.path.startsWith("events/"))).toHaveLength(1);
  await expect(width < 700 ? page.locator("#mDay") : page.locator("#lane")).toContainText("Interview Acme"); await page.waitForTimeout(300); await shot("termin-da");
  on = true; await page.reload(); await expect.poll(() => page.evaluate(() => window.S.google?.calendar)).toBe(true); await expect(width < 700 ? page.locator("#mDay") : page.locator("#lane")).toContainText("Interview Acme"); // bleibt neben Google stehen
  await menu.click(); await expect(items).toHaveText(["New event"]);
});

test("Handy: eine Stelle öffnet oben, auch nach einem gescrollten Formular", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await mockBackend(page, { docs: { ...DONE, ...APPS } });
  await page.goto("/"); await page.locator('[data-nav="pipeline"]').click(); await page.locator("#newBtn").click(); await page.getByText("Enter manually").click();
  await page.fill("#mC", "Neu AG"); await page.fill("#mP", "Analyst"); await page.locator("#mD").scrollIntoViewIfNeeded(); await page.locator("#mF [type=submit]").click();
  await page.locator('[data-mtab="merkliste"]').click(); await expect(page.locator("#board")).toContainText("Neu AG"); await page.locator('[data-open="a2"]').click();
  await expect(page.locator("#dT")).toHaveText("Beta GmbH"); expect(await page.locator("#drawer").evaluate((d) => d.scrollTop)).toBe(0);
});
