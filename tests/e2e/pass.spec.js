// Pass: eine Kaufseite in den Settings, gesperrte Knöpfe führen dorthin, der Kauf startet nichts von selbst.
import { test, expect } from "@playwright/test";
import { APPS, fakePass, mockBackend } from "./helpers.js";

const DOCS = { ...APPS, "meta/profile": { name: "Test User", text: "CV text", done: true } };
const shot = (page, n) => (process.env.SHOT ? page.waitForTimeout(350).then(() => page.screenshot({ path: `${process.env.SHOT}/${n}.png` })) : null);
const SIZES = { desk: [1440, 900], phone: [390, 844] };
async function open(page, size, state, opts = {}) {
  const [width, height] = SIZES[size]; await page.setViewportSize({ width, height });
  const p = fakePass(typeof state === "function" ? state(fakePass().at) : state), errors = [], ai = []; page.on("pageerror", (e) => errors.push(e.message));
  await mockBackend(page, { docs: DOCS, pass: p.answer, gemini: (b) => { ai.push(b); return "{}"; }, ...opts });
  const ready = page.waitForResponse("**/functions/v1/pass"); await page.goto("/"); await ready; await expect(page.locator(".card").first()).toBeVisible({ visible: size === "desk" });
  return { ...p, errors, ai };
}
const st = (page) => page.locator("#stDrawer");
const start = (page) => page.locator("#drawer").getByRole("button", { name: "Start application" });
const job = async (page, id = "a2") => { await page.evaluate(async (x) => { const v = document.querySelector("script[src*='app.js']").src.split("?")[1]; (await import("/js/features/detail.js?" + v)).openDetail(x); }, id); await expect(start(page)).toBeEnabled(); };
const go = (page) => st(page).getByRole("button", { name: "Continue to payment" });
const pay = (page) => page.getByRole("dialog", { name: "Test payment" });
const won = (page) => page.getByRole("dialog", { name: "Your pass is active" });
const live = (at, x = {}) => ({ until: at(90), total: 30, used: 3, bought: [{ kind: "test", cents: 2999, at: at(-1) }], jobs: [], ...x });

for (const size of ["desk", "phone"]) test(`Von der Stelle zum Pass und zurück, gestartet wird nichts (${size})`, async ({ page }) => {
  const m = await open(page, size); await job(page);
  await expect(page.locator("#drawer")).toContainText("Needs a pass"); await shot(page, size + "-1-stelle"); await start(page).click();
  await expect(st(page)).toContainText("You need a pass to start an application"); await expect(st(page)).toContainText("30 cover letters"); await expect(st(page)).toContainText("€29.99");
  await expect(st(page).getByRole("checkbox")).not.toBeChecked(); await shot(page, size + "-2-pass");
  await go(page).click(); await expect(st(page).locator(".pwc")).toContainText("Tick this box"); await expect(pay(page)).toHaveCount(0); await shot(page, size + "-3-haken-fehlt");
  await st(page).getByRole("checkbox").check(); await expect(st(page).locator(".pwc")).toContainText("Start my pass now");
  await go(page).click(); await shot(page, size + "-4-zahlung"); await pay(page).getByRole("button", { name: "Cancel" }).click(); await expect(st(page).getByRole("checkbox")).toBeChecked(); await expect(go(page)).toBeEnabled(); expect(m.sent).toEqual([]);
  await go(page).click(); await page.keyboard.press("Escape"); await expect(pay(page)).toHaveCount(0); await expect(st(page)).toBeVisible();
  await go(page).click(); await pay(page).getByRole("button", { name: "Pay" }).click();
  await expect(st(page)).toHaveCount(0); await expect(won(page)).toContainText(/30 applications until \d/); await page.waitForTimeout(1100); await shot(page, size + "-4b-karten"); await won(page).getByRole("button", { name: "Continue" }).click(); await expect(won(page)).toHaveCount(0); await expect(page.locator(".lk")).toHaveCount(0); await expect(page.locator("#planB")).toHaveText("Pass"); await expect(start(page)).toBeVisible(); await expect(page.locator("#drawer")).not.toContainText("Needs a pass"); await shot(page, size + "-5-zurueck");
  expect(m.sent).toEqual([{ buy: true, consent: true }]); expect(m.ai).toEqual([]); expect(m.errors).toEqual([]);
});

for (const size of ["desk", "phone"]) test(`Laufender Pass: Rest, zweiter Pass, Widerruf (${size})`, async ({ page }) => {
  const m = await open(page, size, (at) => live(at)); await page.click("#setupBtn");
  if (size === "phone") { await shot(page, "phone-6-liste"); await expect(st(page).locator(".stroot")).toContainText("PassActive"); await st(page).locator(".stroot").getByText("Pass", { exact: true }).click(); } else await st(page).getByRole("tab", { name: "Pass" }).click();
  await expect(st(page).locator(".cbig")).toHaveText("27applications left"); await expect(st(page)).toContainText("€29.99"); await shot(page, size + "-7-aktiv");
  await st(page).getByRole("button", { name: "Add", exact: true }).click(); await expect(st(page)).toContainText("A new pass adds 30 applications and 3 months"); await st(page).getByRole("checkbox").check(); await go(page).click(); await pay(page).getByRole("button", { name: "Pay" }).click(); await won(page).getByRole("button", { name: "Continue" }).click(); await expect(won(page)).toHaveCount(0);
  await expect(st(page).locator(".cbig")).toHaveText("57applications left");
  await st(page).getByRole("button", { name: "Withdraw" }).click(); await expect(st(page)).toContainText("You get €56.98 back"); await shot(page, size + "-8-widerruf"); await st(page).getByRole("button", { name: "Confirm withdrawal" }).click();
  await expect(go(page)).toBeVisible(); await expect(st(page)).toContainText("Always free are"); await shot(page, size + "-9-frei"); expect(m.errors).toEqual([]);
});

test("Rest erst ab 5, aufgebraucht sperrt nur neue Bewerbungen", async ({ page }) => {
  const m = await open(page, "desk", (at) => live(at, { used: 24 })); await job(page); await expect(page.locator("#drawer")).not.toContainText("left in your pass");
  const set = async (x) => { Object.assign(m.s, x); await page.evaluate(async () => { const v = document.querySelector("script[src*='app.js']").src.split("?")[1]; await (await import("/js/google.js?" + v)).loadPass(); }); };
  await set({ used: 27 }); await expect(page.locator("#drawer")).toContainText("3 left in your pass"); await shot(page, "desk-10-rest");
  await set({ used: 30, jobs: ["a2"] }); await expect(page.locator("#drawer")).not.toContainText("Needs a pass");
  await set({ jobs: [] }); await expect(page.locator("#drawer")).toContainText("Needs a pass"); await start(page).click(); await expect(st(page)).toContainText("You used all 30 applications"); await shot(page, "desk-11-aufgebraucht");
});

test("Abgelaufen: die Seite sagt es", async ({ page }) => {
  await open(page, "desk", (at) => ({ ended: at(-2) })); await page.click("#setupBtn"); await st(page).getByRole("tab", { name: "Pass" }).click(); await expect(st(page)).toContainText("Your pass ended on"); await shot(page, "desk-12-abgelaufen");
});

for (const size of ["desk", "phone"]) test(`Assistent und Interview-Vorbereitung führen zur selben Seite (${size})`, async ({ page }) => {
  const m = await open(page, size, {}, { docs: { ...DOCS, "apps/a3": { ...APPS["apps/a3"], rounds: [{ name: "First round", date: "", prep: {} }] } } });
  await page.evaluate(async () => { const v = document.querySelector("script[src*='app.js']").src.split("?")[1]; (await import("/js/features/assistant.js?" + v)).asToggle(true); }); await expect(page.locator("#asP")).toBeVisible(); await expect(page.locator("#asF")).toBeHidden(); await shot(page, size + "-13-assistent");
  await page.locator("#asP").getByRole("button").click(); await expect(st(page)).toContainText("You need a pass to use the assistant"); await st(page).getByRole("button", { name: size === "desk" ? "Close" : "Back", exact: true }).click(); await expect(st(page)).toHaveCount(0);
  await page.evaluate(async () => { const v = document.querySelector("script[src*='app.js']").src.split("?")[1]; (await import("/js/features/prep.js?" + v)).openPrep("a3", 0); });
  await expect(page.locator("#drawer")).toContainText("Needs a pass"); await page.getByRole("button", { name: "Start deep research" }).click(); await expect(st(page)).toContainText("You need a pass to prepare for interviews"); expect(m.ai).toEqual([]); expect(m.errors).toEqual([]);
});

for (const size of ["desk", "phone"]) test(`Kauf über das Schild oben: grau bis zum Schluss, dann zurück und alles frei (${size})`, async ({ page }) => {
  const m = await open(page, size); if (size === "phone") await page.click('#mnav [data-nav="pipeline"]'); const plan = page.locator("#planB"); await expect(plan).toHaveText("Free"); await plan.click();
  await st(page).getByRole("checkbox").check(); await go(page).click(); await pay(page).getByRole("button", { name: "Pay" }).click(); await expect(won(page)).toBeVisible(); await expect(st(page)).toHaveCount(0);
  await expect(plan).toHaveText("Free"); await won(page).getByRole("button", { name: "Continue" }).click(); await expect(plan).toHaveText("Pass"); await expect(page.locator(".pwsheen")).toHaveCount(0); expect(m.errors).toEqual([]);
});

test("Der Server lehnt ab: die Stelle nennt den Grund und führt zur Seite", async ({ page }) => {
  const m = await open(page, "desk", (at) => live(at)); await page.route("**/functions/v1/gemini", (r) => (r.request().postDataJSON().status ? r.fallback() : r.fulfill({ status: 402, json: { error: "no_pass", message: "You need a pass for this" } })));
  await page.route("**/functions/v1/google", (r) => r.fulfill({ status: 503, json: { error: "x" } })); m.s.until = null; await job(page); await start(page).click();
  await job(page, "a2").catch(() => {}); await expect(page.locator("#drawer")).toContainText("You need a pass for this"); await page.getByRole("button", { name: "See the pass", exact: true }).click(); await expect(st(page)).toContainText("You need a pass to start an application");
});

test("Ohne Bezahlschranke bleibt alles wie bisher", async ({ page }) => {
  await open(page, "desk", { on: false }); await job(page); await expect(page.locator("#drawer")).not.toContainText("pass"); await page.keyboard.press("Escape");
  await page.click("#setupBtn"); await expect(st(page).getByRole("tab")).toHaveText(["Account", "Job search", "Extras"]); await page.keyboard.press("Escape"); await page.locator("#fab").click(); await expect(page.locator("#asF")).toBeVisible(); await expect(page.locator("#asP")).toBeHidden();
});

for (const size of ["desk", "phone"]) test(`Einrichtung: Wahl zwischen Free und Pass (${size})`, async ({ page }) => {
  const [width, height] = SIZES[size], p = fakePass(), errors = []; page.on("pageerror", (e) => errors.push(e.message)); await page.setViewportSize({ width, height });
  const m = await mockBackend(page, { docs: {}, pass: p.answer, radar: () => ({ state: "ok", total: 0, jobs: [] }) }); await page.goto("/");
  const b = (name) => page.locator(".ob").getByRole("button", { name, exact: true }), saved = () => m.sets.filter((x) => x.path === "meta/profile").at(-1).data, plan = (n) => page.locator(".plo", { has: page.getByText(n, { exact: true }) });
  await b("Set it up in 2 minutes").click(); await page.getByLabel("Name").fill("Lena Beispiel"); await expect(page.locator(".obbar")).toContainText("1 of 5"); await b("Continue").click(); await b("Finance").click(); await b("Continue").click(); await b("Continue").click(); await b("Skip for now").click();
  await expect(page.getByRole("heading", { name: "How do you want to start" })).toBeVisible(); await expect(page.locator(".obbar")).toContainText("5 of 5"); await expect(b("Continue")).toBeDisabled(); await expect(page.locator('.plo[aria-checked="true"]')).toHaveCount(0); expect(saved().done).toBe(false); await shot(page, size + "-20-wahl");
  await plan("Free").click(); await shot(page, size + "-21-free"); await b("Continue free").click(); await expect(page.getByRole("heading", { name: /search, Lena|all set/ })).toBeVisible(); expect(saved().done).toBe(true); await b("Back").click();
  await plan("3-month pass").click(); await b("Continue to payment").click(); await expect(page.locator(".ob .pwc")).toContainText("Tick this box"); await shot(page, size + "-22-pass");
  await page.locator(".ob .pwc input").check(); await b("Continue to payment").click(); await pay(page).getByRole("button", { name: "Cancel" }).click(); await expect(plan("3-month pass")).toHaveAttribute("aria-checked", "true"); await expect(page.locator(".ob .pwc input")).toBeChecked();
  expect(await page.evaluate(() => { const f = document.querySelector(".obfoot").getBoundingClientRect(); return f.bottom <= innerHeight && document.querySelector(".obbody").scrollWidth <= document.querySelector(".obbody").clientWidth + 1; })).toBe(true);
  await b("Continue to payment").click(); await pay(page).getByRole("button", { name: "Pay" }).click(); await won(page).getByRole("button", { name: "Continue" }).click(); await expect(won(page)).toHaveCount(0); await expect(page.locator(".ob")).toContainText("Your pass is active until"); await shot(page, size + "-23-ende"); expect(p.sent).toHaveLength(1); expect(errors).toEqual([]);
});

test("Preis steht beim Registrieren nur in der Testversion", async ({ page }) => {
  await mockBackend(page, { signedIn: false }); await page.goto("/"); await page.getByRole("button", { name: "Create an account" }).click(); await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible(); await expect(page.locator(".pwlgn")).toBeHidden();
  await page.evaluate(() => { document.querySelector(".pwlgn").hidden = false; }); await expect(page.locator(".pwlgn")).toHaveText("Free to use. Cover letters need a pass, €29.99 for 3 months"); await shot(page, "desk-30-registrieren");
});
