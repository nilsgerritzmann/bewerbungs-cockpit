import { test, expect } from "@playwright/test";
import { mockBackend, fakeSession, APPS } from "./helpers.js";

// Adminseite (admin.html) mit nachgebauter Anmeldung in zwei Schritten, dazu das Zählen von Nutzung und Fehlern in der App.
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const session = (aal) => { const s = fakeSession(); return { ...s, access_token: [b64({ alg: "HS256", typ: "JWT" }), b64({ sub: s.user.id, aal, exp: s.expires_at, amr: [{ method: "password", timestamp: 1 }] }), "c2ln"].join("."), user: { ...s.user, email: "admin@test.invalid" } }; };
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const DATA = {
  trend: Array.from({ length: 30 }, (_, i) => ({ day: ago(29 - i), accounts: 2 + Math.floor(i / 2.9), active: [0, 1, 3, 2, 5, 4, 0][i % 7], usd: [0, 0.02, 0.11, 0.05, 0.2, 0.08, 0][i % 7] })),
  days: [{ day: ago(100), usd: 0.05, runs: 3, errors: 1 }, { day: ago(1), usd: 0.5, runs: 20, errors: 0 }, { day: ago(0), usd: 0.4, runs: 17, errors: 3 }],
  overview: { users: 12, new7: 3, active7: 7, started: 9, used_ai: 6, applied: 4, jobs: 48, sent: 21, month_usd: 1.2345, month_central_usd: 1.2, errors7: 4, wishes: 1 },
  users: [
    { id: "00000000-0000-0000-0000-0000000000aa", email: "a@test.invalid", created_at: "2026-12-20T09:00:00Z", last_at: "2026-12-24T09:00:00Z", jobs: 8, sent: 5, usd: 0.8, blocked: false },
    { id: "00000000-0000-0000-0000-0000000000bb", email: "eine.sehr.lange.adresse.mit.vielen.teilen@test.invalid", created_at: "2026-12-21T09:00:00Z", last_at: null, jobs: 0, sent: 0, usd: 0.12, blocked: true }],
  usage: [{ kind: "letter", runs: 10, calls: 40, jobs: 8, users: 3, input: 400000, output: 50000, usd: 0.9 }, { kind: "mail", runs: 30, calls: 30, jobs: 0, users: 5, input: 90000, output: 6000, usd: 0.05 }],
  total: { runs: 40, calls: 70, jobs: 8, input: 490000, output: 56000, usd: 0.95, job_usd: 0.9 },
  features: [{ name: "Files", n: 14, users: 4 }],
  errors: [{ name: "App", detail: "<b>x</b> is not defined · app.js:12", n: 3, users: 2, last_at: "2026-12-24T09:00:00Z", version: "1.4.0" }],
};
const WISHES = () => [
  { id: 1, email: "a@test.invalid", text: "Jobs aus Excel importieren", version: "1.4.0", done: false, created_at: "2026-12-24T09:00:00Z" },
  { id: 2, email: "b@test.invalid", text: "<b>Dark mode</b>", version: "1.4.0", done: true, created_at: "2026-12-23T09:00:00Z" }];

async function setup(page, { aal = null, isAdmin = true, mark = false, factors = [], fail = false, data = DATA, central = true } = {}) {
  const st = { calls: [], rpc: [], actions: [], wishes: WISHES(), errors: [] };
  page.on("pageerror", (e) => st.errors.push(e.message));
  await mockBackend(page, { signedIn: false });
  if (aal) await page.addInitScript((s) => localStorage.setItem("admin-auth", JSON.stringify(s)), { ...session(aal), user: { ...session(aal).user, app_metadata: { admin: mark } } });
  await page.route("**/*.supabase.co/**", async (route) => {
    const q = route.request(), u = new URL(q.url()), p = u.pathname, m = q.method(); st.calls.push(m + " " + p);
    const json = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (p === "/auth/v1/token") return q.postDataJSON().password === "richtig" ? json(session("aal1")) : json({ error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
    if (p === "/auth/v1/user") return json({ ...session("aal1").user, factors });
    if (p === "/auth/v1/factors") return json({ id: "f-new", type: "totp", friendly_name: "Admin", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h5v5H0z"/></svg>', secret: "GEHEIM234", uri: "otpauth://x" } });
    if (m === "DELETE" && p.startsWith("/auth/v1/factors/")) return json({ id: p.split("/").pop() });
    if (p.endsWith("/challenge")) return json({ id: "c1", type: "totp", expires_at: 9999999999 });
    if (p.endsWith("/verify")) return q.postDataJSON().code === "123456" ? json(session("aal2")) : json({ error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" }, 422);
    if (p === "/auth/v1/logout") return route.fulfill({ status: 204, body: "" });
    if (p === "/rest/v1/rpc/is_admin_account") return json(isAdmin && !st.normal);
    if (p === "/rest/v1/rpc/admin_data") { st.rpc.push(q.postDataJSON()); return st.fail ?? fail ? json({ code: "XX000", message: "kaputt" }, 500) : json(data); }
    if (p === "/functions/v1/admin") { const b = q.postDataJSON(); st.actions.push(b); return b.action === "radar" ? json({ tiers: [["Strong match", 9, 3], ["Good match", 0, 0], ["Worth a look", 1, 7]] }) : b.action === "passes" ? json({ ready: !!st.passes, passes: st.passes ?? [] }) : b.action.startsWith("pass_") ? (st.passes = b.action === "pass_add" ? [...st.passes, { user: b.user, kind: "tester", until: "2027-03-27T12:00:00Z" }] : st.passes.filter((x) => x.user !== b.user || x.kind !== "tester"), json({ ok: true })) : b.action === "limits" ? json({ user: 10, total: 50, central }) : st.block ? json({ error: "failed" }, 500) : json({ ok: true }); }
    if (p === "/rest/v1/feedback" && m === "PATCH") { st.wishes.find((x) => "eq." + x.id === u.searchParams.get("id")).done = q.postDataJSON().done; return route.fulfill({ status: 204, body: "" }); }
    if (p === "/rest/v1/feedback") return json(st.wishes);
    return json({ error: "mocked_off" }, 503);
  });
  await page.goto("/admin.html");
  return st;
}
const tab = (page, name) => page.getByRole("tab", { name }).click();
const shot = async (page, name) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/admin-${name}.png`, fullPage: true }); };

test("Erste Anmeldung: Passwort, QR-Code einrichten, Dashboard", async ({ page }) => {
  const st = await setup(page, { factors: [{ id: "f-old", status: "unverified", factor_type: "totp" }] });
  await page.getByLabel("Email").fill("admin@test.invalid"); await page.getByLabel("Password").fill("falsch");
  await page.getByRole("button", { name: "Sign in" }).click(); await expect(page.locator(".lgmsg")).toHaveText("Email or password is wrong");
  await shot(page, "anmelden");
  await page.getByLabel("Password").fill("richtig"); await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".adqr")).toBeVisible(); await expect(page.locator(".adsec")).toContainText("GEHEIM234");
  expect(await page.locator(".adqr").evaluate((i) => i.decode().then(() => i.naturalWidth > 0))).toBe(true);
  expect(st.calls).toContain("DELETE /auth/v1/factors/f-old"); expect(st.rpc).toEqual([]);
  await shot(page, "einrichten");
  await page.getByLabel("Six digit code").fill("000000"); await page.getByRole("button", { name: "Finish setup" }).click(); await expect(page.locator(".lgmsg")).toHaveText("This code is wrong or expired");
  await page.getByLabel("Six digit code").fill("123 456"); await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page.locator(".adtile")).toHaveCount(6); expect(st.errors).toEqual([]);
});

test("Spätere Anmeldung fragt nur den Code ab, vorher kommen keine Zahlen", async ({ page }) => {
  const st = await setup(page, { aal: "aal1", factors: [{ id: "f1", status: "verified", factor_type: "totp" }] });
  await expect(page.getByLabel("Six digit code")).toBeVisible(); await expect(page.locator(".adqr")).toHaveCount(0); expect(st.rpc).toEqual([]);
  await shot(page, "code");
  await page.getByLabel("Six digit code").fill("123456"); await page.getByRole("button", { name: "Continue" }).click(); await expect(page.locator(".adtile")).toHaveCount(6);
});

const APP_KEY = "sb-ntunbjyfpvtfbyzttvog-auth-token", read = (page, k) => page.evaluate((x) => JSON.parse(localStorage.getItem(x))?.user?.email ?? null, k);
test("Normales Konto landet von der Adminseite angemeldet in der App", async ({ page }) => {
  const st = await setup(page); await expect(page.getByRole("link", { name: "Go to the app" })).toBeVisible();
  st.normal = true; await page.getByLabel("Email").fill("admin@test.invalid"); await page.getByLabel("Password").fill("richtig"); await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/); await expect(page.locator("html")).not.toHaveClass(/signed-out/); await expect(page.locator("#loginPage")).toHaveCount(0);
  expect(await read(page, APP_KEY)).toBe("admin@test.invalid"); expect(await read(page, "admin-auth")).toBe(null);
  expect(st.calls.some((c) => c.includes("factors"))).toBe(false); expect(st.rpc).toEqual([]);
});
test("Konto mit Vermerk, aber ohne Eintrag, pendelt nicht zwischen App und Adminseite", async ({ page }) => {
  await setup(page, { aal: "aal1", isAdmin: false, mark: true }); await expect(page.locator(".lgtitle")).toHaveText("No access");
  await page.getByRole("button", { name: "Use another account" }).click(); await expect(page.locator(".lgtitle")).toHaveText("Admin sign in");
});
test("Aus dem zweiten Schritt führt ein Weg zurück zur Anmeldung der App", async ({ page }) => {
  await setup(page, { aal: "aal1", mark: true, factors: [{ id: "f1", status: "verified", factor_type: "totp" }] }); await shot(page, "zurueck");
  await page.getByRole("link", { name: "Go to the app" }).click(); await expect(page).toHaveURL(/\/$/); await expect(page.locator(".lgtitle")).toHaveText("Welcome back");
});

for (const width of [1280, 390]) test(`Alle Bereiche (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 }); const st = await setup(page, { aal: "aal2" });
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator(".adtile").nth(4)).toContainText("$1.20 of the $50.00 limit used"); await expect(page.locator(".adtile").nth(2)).toContainText("75%"); await fits(); await shot(page, "overview-" + width);
  await tab(page, "Usage"); const letter = page.locator("tr", { hasText: "Cover letter" });
  await expect(letter).toContainText("1.3 per job"); await expect(letter).toContainText("40,000 per run"); await expect(letter).toContainText("$0.09 per run"); await expect(page.locator("tr.sum")).toContainText("490,000"); await fits(); await shot(page, "usage-" + width);
  expect(st.rpc.at(-1).p_from).toMatch(/-01T00:00:00/);
  await page.getByLabel("Period").selectOption(""); await expect.poll(() => st.rpc.at(-1).p_from).toBe(null);
  await tab(page, "Users"); await fits(); await shot(page, "users-" + width);
  await page.getByRole("button", { name: "a@test.invalid" }).click(); await expect(page.getByLabel("User")).toHaveValue(DATA.users[0].id); expect(st.rpc.at(-1).p_user).toBe(DATA.users[0].id);
  await tab(page, "Errors"); await expect(page.locator(".adtab")).toContainText("<b>x</b> is not defined"); await fits(); await shot(page, "errors-" + width);
  await tab(page, "Wishes"); await expect(page.locator(".fbrow")).toHaveCount(2); await expect(page.locator(".fbrow").nth(1)).toContainText("<b>Dark mode</b>");
  await expect(page.locator(".fbrow").nth(0).getByRole("link", { name: "Reply" })).toHaveAttribute("href", /^mailto:a%40test\.invalid\?subject=/); await fits(); await shot(page, "wishes-" + width);
  await page.locator(".fbrow").nth(0).getByRole("button", { name: "Mark done" }).click(); await expect(page.locator(".fbrow").nth(0).getByRole("button", { name: "Reopen" })).toBeVisible(); expect(st.wishes[0].done).toBe(true);
  expect(st.errors).toEqual([]);
});

test("Sperren braucht zwei Klicks, Entsperren einen, Fehler werden gemeldet", async ({ page }) => {
  const st = await setup(page, { aal: "aal2" }); await tab(page, "Users"); const a = page.locator("tbody tr").nth(0), b = page.locator("tbody tr").nth(1), acts = () => st.actions.filter((x) => !["limits", "radar", "passes"].includes(x.action));
  await a.getByRole("button", { name: "Block" }).click(); expect(acts()).toEqual([]); await shot(page, "sperren");
  await a.getByRole("button", { name: "Really block" }).click(); await expect(a.getByRole("button", { name: "Unblock" })).toBeVisible(); await expect(a).toContainText("Blocked"); expect(acts()).toEqual([{ action: "block", user: DATA.users[0].id }]);
  st.block = true; await b.getByRole("button", { name: "Unblock" }).click(); await expect(page.locator("#admin")).toContainText("Could not change"); await expect(b.getByRole("button", { name: "Unblock" })).toBeEnabled();
});

test("Leere Auswertung und Ladefehler", async ({ page }) => {
  const zero = { trend: DATA.trend.map((d) => ({ ...d, accounts: 0, active: 0, usd: 0 })), days: [], overview: { ...DATA.overview, users: 0, started: 0, used_ai: 0, applied: 0 }, users: [], usage: [], features: [], errors: [], total: { runs: 0, calls: 0, jobs: 0, input: 0, output: 0, usd: 0, job_usd: 0 } };
  const st = await setup(page, { aal: "aal2", data: zero, central: false }); await expect(page.locator(".adtile").nth(4)).toContainText("no limit active");
  await tab(page, "Usage"); await expect(page.locator("#admin")).toContainText("No AI use in this period."); await expect(page.locator("#admin")).not.toContainText("NaN"); await shot(page, "leer");
  await tab(page, "Users"); await expect(page.locator("#admin")).toContainText("No accounts yet."); await tab(page, "Errors"); await expect(page.locator("#admin")).toContainText("No errors in this period.");
  st.fail = true; await page.getByLabel("Period").selectOption("7"); await expect(page.locator("#admin")).toContainText("could not be loaded"); st.fail = false; await page.getByRole("button", { name: "Try again" }).click(); await expect(page.locator("#admin")).toContainText("No errors in this period.");
});

test("Diagramme zeigen die Werte bei Maus und Tastatur, lange Zeiträume je Woche", async ({ page }) => {
  const st = await setup(page, { aal: "aal2" }), fig = (t) => page.locator(".chcard", { hasText: t });
  await expect(page.locator(".chcard")).toHaveCount(4); expect(await page.evaluate(() => document.documentElement.scrollHeight - document.querySelector("#admin").getBoundingClientRect().bottom - scrollY)).toBeLessThan(2); await expect(fig("From sign up")).toContainText("33%");
  const plot = fig("Active users per day").locator(".chplot"), box = await plot.boundingBox();
  await page.mouse.move(box.x + box.width - 3, box.y + 60); await expect(plot.locator(".chtip")).toContainText(String(DATA.trend[29].active));
  await page.mouse.move(0, 0); await expect(plot.locator(".chtip")).toBeHidden();
  const line = fig("Total, last 30 days").locator(".chplot"); await line.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowLeft"); await expect(line.locator(".chtip")).toContainText(String(DATA.trend[28].accounts)); await shot(page, "tooltip");
  await expect(fig("AI cost per day").locator("table tr")).toHaveCount(31);
  await tab(page, "Usage"); await expect(page.locator(".chcard")).toHaveCount(4); await expect(fig("Cost by workflow")).toContainText("95%");
  await page.getByLabel("Period").selectOption(""); await expect(fig("Cost per week")).toBeVisible(); await expect(fig("Cost per week").locator("table tr")).toHaveCount(16);
  const sum = await fig("Runs per week").locator("table td:nth-child(2)").allTextContents(); expect(sum.reduce((a, b) => a + Number(b), 0)).toBe(40); await shot(page, "woche");
  await page.getByLabel("Period").selectOption("7"); await expect(fig("Runs per day").locator("table tr")).toHaveCount(9);
  expect(st.errors).toEqual([]);
});

// ---------- Zählen in der App ----------
async function app(page, opts = {}) {
  const events = [], uses = [];
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test Nutzer", done: true } }, feedback: {}, ...opts, gemini: opts.gemini && (async (b) => { uses.push(b.use); return opts.gemini(uses.length); }) });
  await page.route("**/rest/v1/rpc/log_event", (r) => { events.push(r.request().postDataJSON()); return r.fulfill({ status: opts.noTable ? 404 : 204, contentType: "application/json", body: opts.noTable ? '{"code":"PGRST202","message":"x"}' : "" }); });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last", String(Date.now())));
  await page.goto("/"); await expect(page.locator("body")).toContainText("Gamma SE");
  return { events, uses, names: (k) => events.filter((e) => e.p_kind === k).map((e) => e.p_name) };
}
test("Die App zählt Funktionen und Fehler ohne Inhalte", async ({ page }) => {
  const { events, names } = await app(page);
  await expect.poll(() => names("use")).toContain("App opened");
  await page.click("#filesBtn"); await expect.poll(() => names("use")).toContain("Files");
  await page.evaluate(() => { setTimeout(() => { throw new Error('Firma "Geheim AG" von max@geheim.invalid fehlt'); }, 0); });
  await expect.poll(() => events.filter((e) => e.p_kind === "error" && e.p_name === "App").length).toBe(1);
  expect(JSON.stringify(events)).not.toMatch(/geheim/i); expect(events[0].p_version).toMatch(/^\d/);
});
test("Aufrufe einer Assistenten-Frage teilen sich einen Lauf, die nächste bekommt einen neuen", async ({ page }) => {
  const read = { parts: [{ functionCall: { name: "bewerbung_lesen", args: { id: "a1" } } }] };
  const { uses } = await app(page, { gemini: (n) => (n === 1 ? read : "Fertig.") });
  await page.click("#fab"); await page.fill("#asI", "Was ist mit Acme?"); await page.click("#asS"); await expect(page.locator("#asM")).toContainText("Fertig.");
  await page.fill("#asI", "Und Beta?"); await page.click("#asS"); await expect.poll(() => uses.length).toBe(3);
  expect(uses.every((u) => u.kind === "assistant" && /^\w{6,}$/.test(u.run))).toBe(true); expect(uses[0].run).toBe(uses[1].run); expect(uses[2].run).not.toBe(uses[0].run);
});
test("Ein gescheiterter KI-Aufruf wird einmal mit Code gezählt", async ({ page }) => {
  const { events, names } = await app(page); await page.click("#fab"); await page.fill("#asI", "Hallo"); await page.click("#asS");
  await expect.poll(() => names("error").filter((n) => n === "AI · assistant").length).toBe(1);
  expect(events.find((e) => e.p_name === "AI · assistant").p_detail).toBe("gemini_503");
});
test("Ohne Tabelle hört die App nach dem ersten Versuch auf zu zählen", async ({ page }) => {
  const { events } = await app(page, { noTable: true }); await expect.poll(() => events.length).toBeGreaterThan(0); await page.waitForTimeout(500); const n = events.length;
  await page.click("#filesBtn"); await page.waitForTimeout(300); expect(events.length).toBe(n);
});
test("Das Adminkonto landet aus der App heraus auf der Adminseite", async ({ page }) => {
  await mockBackend(page, { signedIn: false }); const s = session("aal1"); s.user.app_metadata = { admin: true };
  await page.addInitScript((x) => { if (!localStorage.getItem("admin-auth")) localStorage.setItem("sb-ntunbjyfpvtfbyzttvog-auth-token", JSON.stringify(x)); }, s);
  await page.goto("/"); await expect(page).toHaveURL(/admin\.html$/); expect(await page.evaluate(() => localStorage.getItem("sb-ntunbjyfpvtfbyzttvog-auth-token"))).toBe(null);
});

test("Pass für Tester vergeben und zurücknehmen, ein bezahlter bleibt", async ({ page }) => {
  const st = await setup(page, { aal: "aal2" }); await tab(page, "Users"); await expect(page.getByRole("columnheader", { name: "Pass" })).toHaveCount(0); // Tabelle fehlt noch
  const B = DATA.users[1].id; st.passes = [{ user: B, kind: "pass", until: "2027-02-01T12:00:00Z" }]; await page.reload(); await tab(page, "Users");
  const a = page.locator("tbody tr").nth(0), b = page.locator("tbody tr").nth(1); await expect(b).toContainText("until 1 Feb 2027"); await expect(b.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await a.getByRole("button", { name: "Give pass" }).click(); await expect(a).toContainText("until 27 Mar 2027"); await shot(page, "pass"); await a.getByRole("button", { name: "Remove" }).click(); await expect(a.getByRole("button", { name: "Give pass" })).toBeVisible();
  expect(st.actions.filter((x) => x.action.startsWith("pass_"))).toEqual([{ action: "pass_add", user: DATA.users[0].id }, { action: "pass_end", user: DATA.users[0].id }]);
});
