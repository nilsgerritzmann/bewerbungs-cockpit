import { test, expect } from "@playwright/test";
import { fakeSession, mockBackend, tab } from "./helpers.js";

// Einrichtung neuer Nutzer (js/onboard.js): sechs Seiten, Antworten landen in meta/profile, danach fragt das Job radar nicht noch einmal
const saved = (m) => m.sets.filter((x) => x.path === "meta/profile").at(-1)?.data;
const b = (page, name) => page.locator(".ob").getByRole("button", { name, exact: true });
const shot = (page, n) => (process.env.SHOT ? page.waitForTimeout(600).then(() => page.screenshot({ path: `${process.env.SHOT}/${n}.png` })) : null);
async function open(page, { width = 1440, height, ...opts } = {}) {
  await page.setViewportSize({ width, height: height ?? (width < 700 ? 844 : 900) }); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const m = await mockBackend(page, { docs: {}, radar: () => ({ state: "ok", total: 0, jobs: [] }), ...opts }); await page.goto("/");
  await expect(page.getByRole("heading", { name: "From job ad to job offer" })).toBeVisible(); return { ...m, errors };
}
const toFields = async (page) => { await b(page, "Set it up in 2 minutes").click(); await page.getByLabel("Name").fill("Lena Beispiel"); await b(page, "Continue").click(); await expect(page.getByRole("heading", { name: "What do you want to do" })).toBeVisible(); };

const REASON = "Ich will Abläufe verbessern. Im Schülercafé ist mir aufgefallen, dass mir das liegt.";
const reason = async (page) => { await expect(page.getByRole("heading", { name: "What do you want from your job" })).toBeVisible(); await expect(b(page, "Continue")).toBeDisabled(); await page.getByLabel("What you want from your job").fill(REASON); await expect(b(page, "Skip for now")).toBeHidden(); };

for (const width of [1440, 390]) test(`Ganzer Weg: echte Zahlen, Stadt außerhalb der Liste, danach Startseite, Radar ohne neue Fragen (${width})`, async ({ page }) => {
  const m = await open(page, { width }), pill = page.locator(".obpill"), head = page.locator(".obcap b"); await shot(page, "1-hallo-" + width);
  await toFields(page); expect(saved(m)).toMatchObject({ name: "Lena Beispiel", done: false });
  await expect(page.locator('.ob [aria-pressed="true"]')).toHaveCount(0); await expect(pill).toHaveText("Pick an area to see jobs"); await expect(b(page, "Continue")).toBeDisabled();
  await b(page, "Engineering").click(); await expect(pill).toHaveText("2 jobs fit"); await expect(b(page, "Engineering")).toBeFocused(); await expect(b(page, "Skip for now")).toHaveCount(0);
  await b(page, "Consulting").click(); await expect(pill).toHaveText("4 jobs fit"); await expect(page.locator(".objc h3")).toHaveText("Junior Consultant");
  await b(page, "Direct entry").click(); await expect(pill).toHaveText("3 jobs fit"); await b(page, "Direct entry").click(); await shot(page, "3-bereiche-" + width);
  await b(page, "Continue").click(); await expect(head).toHaveText("All of Germany"); await b(page, "Munich").click(); await b(page, "Hamburg").click(); await shot(page, "4-orte-" + width);
  const q = page.getByLabel("Search any city or state"); await q.fill("kuenzels"); await expect(page.locator("#obHits button")).toHaveText(["KünzelsauBaden-Württemberg"]); await shot(page, "4-suche-" + width); await q.press("Enter");
  await expect(b(page, "Künzelsau")).toHaveAttribute("aria-pressed", "true"); await expect(q).toBeFocused(); await expect(q).toHaveValue(""); await expect(q).toHaveCSS("outline-width", "0px"); await expect(page.locator(".ob h2")).toHaveCSS("font-weight", "500"); await expect(page.locator(".obmap text")).toHaveText(["Hamburg", "Künzelsau", "Munich"]);
  await q.fill("Atlantis"); await expect(page.getByText("We do not know this place")).toBeVisible(); await q.fill("hess"); await page.locator("#obHits button", { hasText: "State" }).click(); await expect(b(page, "Hesse")).toBeVisible(); expect(await page.locator('.obmap circle[fill="#C8F25C"][r="2.3"]').count()).toBeGreaterThan(20);
  await b(page, "Hesse").click(); await expect(b(page, "Hesse")).toHaveCount(0);
  const km = page.getByLabel("Distance around each city"); await expect(km).toHaveValue("30"); await km.press("ArrowRight"); await expect(km).toHaveValue("40"); await expect(page.locator("#obKo")).toHaveText("40 km"); await shot(page, "4-fertig-" + width);
  const n = await head.textContent(); expect(n).toMatch(/^\d+ jobs? fits?$/);
  await b(page, "Continue").click(); await shot(page, "4b-grund-leer-" + width); await reason(page); await expect(page.locator(".obwhy")).toContainText("Schülercafé"); await shot(page, "4b-grund-" + width);
  await b(page, "Continue").click(); await expect(page.getByRole("heading", { name: n + " your search, Lena" })).toBeVisible(); await shot(page, "5-ende-" + width);
  const p = saved(m); expect(p.done).toBe(true); expect(p.goal).toBe(REASON); expect(p.search.pick).toMatchObject({ areas: ["eng", "cons"], entry: [], places: [{ n: "Munich", km: 40 }, { n: "Hamburg", km: 40 }, { n: "Künzelsau", km: 40 }] }); expect(p.search.roles).toBe("Engineering, Consulting"); expect(p.search.locations).toContain("Künzelsau and 40 km around");
  await b(page, "Get started").click(); await expect(page.locator(".ob")).toHaveCount(0); await expect(page.locator("#drawer")).not.toContainText("No matching jobs"); await (width < 700 ? tab(page, "radar") : page.locator("#radarBtn").click()); await expect(page.locator("#stDrawer")).toHaveCount(0); await expect(page.locator("#drawer")).toContainText("No matching jobs right now");
  await page.reload(); await expect(page.locator("#board")).toBeVisible(); await page.waitForTimeout(600); await expect(page.locator(".ob")).toHaveCount(0); expect(m.errors).toEqual([]);
});

test("Ohne Stellen und Orte vom Server bleibt alles bedienbar", async ({ page }) => {
  await page.route("**/data/places.txt*", (r) => r.fulfill({ status: 503 })); const m = await open(page, { pool: null }); await toFields(page);
  await b(page, "Finance").click(); await expect(page.locator(".obpill")).toHaveCount(0); await b(page, "Continue").click(); await b(page, "Berlin").click(); await expect(page.locator(".obcap b")).toHaveText("Your places");
  await b(page, "Continue").click(); await b(page, "Skip for now").click(); await expect(page.getByRole("heading", { name: "You are all set, Lena" })).toBeVisible(); await expect(b(page, "Get started")).toBeVisible(); expect(saved(m).search.pick.places).toEqual([{ n: "Berlin", km: 30 }]); expect(m.errors).toEqual([]);
});

test("Übersprungen: keine Suche gespeichert, das Job radar fragt später, nur ein Weg weiter", async ({ page }) => {
  const m = await open(page); await toFields(page); await b(page, "Trainee programme").click(); await b(page, "Skip for now").click(); await reason(page); await b(page, "Continue").click(); await expect(page.getByRole("heading", { name: "You are all set, Lena" })).toBeVisible(); expect(saved(m)).toMatchObject({ done: true, goal: REASON }); expect(saved(m).search).toBeUndefined();
  await b(page, "Back").click(); await expect(page.getByLabel("What you want from your job")).toHaveValue(REASON); await b(page, "Back").click(); await expect(page.getByRole("heading", { name: "What do you want to do" })).toBeVisible(); await b(page, "Skip for now").click(); await b(page, "Continue").click();
  await expect(page.locator(".obhero button")).toHaveCount(1); await expect(page.locator(".ob button:visible")).toHaveText(["Back", "Get started"]); await shot(page, "5-uebersprungen"); await b(page, "Get started").click();
  await expect(page.locator(".pgm")).toContainText("New here?"); await page.getByRole("button", { name: "Show me" }).click(); await expect(page.locator(".tour")).toContainText("Step 1 of 4"); await expect(page.locator(".pgm")).toHaveCount(0); await page.keyboard.press("Escape"); await expect(page.locator(".ob")).toHaveCount(0); await expect(page.locator("#stDrawer")).toHaveCount(0); await page.locator("#radarBtn").click(); await expect(page.locator("#stDrawer")).toContainText("What do you want to do"); expect(m.errors).toEqual([]);
});

test("Speichern scheitert: Hinweis, Angaben bleiben, neuer Versuch", async ({ page }) => {
  await open(page); let fail = true; await page.route("**/rest/v1/documents*", (r) => (fail && r.request().method() === "POST" ? r.fulfill({ status: 500, json: { message: "x" } }) : r.fallback()));
  await b(page, "Set it up in 2 minutes").click(); await page.getByLabel("Name").fill("Lena <b>x"); await b(page, "Continue").click(); await expect(page.getByText("Could not save, try again")).toBeVisible(); await expect(page.getByLabel("Name")).toHaveValue("Lena <b>x");
  fail = false; await b(page, "Continue").click(); await expect(page.getByRole("heading", { name: "What do you want to do" })).toBeVisible();
});

test("Datei hineinziehen, Abmelden auf der ersten Seite, Seite dahinter ist gesperrt", async ({ page }) => {
  await open(page); await expect(b(page, "Sign out")).toBeVisible(); expect(await page.evaluate(() => document.getElementById("newBtn").closest("[inert]") !== null)).toBe(true);
  await b(page, "Set it up in 2 minutes").click(); const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["x"], "cv.txt")); return d; });
  await page.locator(".obdrop").dispatchEvent("drop", { dataTransfer: dt }); await expect(page.locator("#obBox")).toContainText("Please use a Word (docx) or PDF file");
});

for (const [width, height] of [[360, 640], [375, 667], [390, 844], [768, 1024], [1024, 700], [1280, 720], [1440, 900], [1920, 1080]]) test(`Nichts läuft über (${width} x ${height})`, async ({ page }) => {
  await open(page, { width, height });
  const check = async (n) => {
    await page.waitForTimeout(550); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/g-${width}-${n}.png` });
    expect(await page.evaluate(() => { const o = document.querySelector(".ob"), out = [];
      for (const e of o.querySelectorAll(".obb,.obtile,.obchip,.oblnk,h1,h2,.obsw,.obkm,.obfind")) { const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth + 0.5 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") out.push(e.textContent.slice(0, 30)); }
      for (const e of o.querySelectorAll(".obbody,.obhero")) if (e.scrollWidth > e.clientWidth + 1) out.push(e.className); const pic = o.querySelector(".obst"), v = o.querySelector(".obv").getBoundingClientRect(); if (pic) for (const e of pic.querySelectorAll(".obout,.objc.b0,.obcap b")) { const r = e.getBoundingClientRect(); if (r.width && (r.left < v.left || r.right > v.right)) out.push("Bild " + e.className); }
      const f = o.querySelector(".obfoot"); if (f && f.getBoundingClientRect().bottom > innerHeight) out.push("foot"); return out; }), n).toEqual([]);
  };
  await check("hallo"); await b(page, "Set it up in 2 minutes").click(); await check("cv"); await page.getByLabel("Name").fill("Lena Beispiel"); await b(page, "Continue").click(); await b(page, "Finance").click(); await check("bereiche");
  await b(page, "Continue").click(); await b(page, "Cologne").click(); await b(page, "Düsseldorf").click(); await check("orte"); await b(page, "Continue").click(); await check("grund"); await reason(page); await check("grund-text"); await b(page, "Continue").click(); await check("ende");
});

// Zwischen Anmeldung und Einrichtung darf das Cockpit nie zu sehen sein, auch wenn das Profil langsam kommt
const watch = (page) => page.addInitScript(() => { const look = () => { const n = document.getElementById("newBtn"); if (n && !document.querySelector(".ob, #loginPage") && getComputedStyle(n).visibility === "visible" && n.getClientRects().length) window.peeked = true; requestAnimationFrame(look); }; requestAnimationFrame(look); });
const slowProfile = (page) => page.route("**/rest/v1/documents*", async (r) => { await new Promise((ok) => setTimeout(ok, 900)); await r.fallback(); });

for (const width of [1440, 390]) test(`Nach dem Anmelden direkt die Einrichtung (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 }); await watch(page); await mockBackend(page, { docs: {}, signedIn: false }); await slowProfile(page);
  await page.route("**/auth/v1/token*", (r) => r.fulfill({ json: fakeSession() }));
  await page.goto("/"); await page.getByLabel("Email").fill("test@example.com"); await page.getByLabel("Password", { exact: true }).fill("geheim123"); await page.locator(".lgbtn").click();
  await page.waitForTimeout(400); await expect(page.locator("#loginPage")).toBeVisible(); await expect(page.locator(".lgbtn")).toBeDisabled(); await shot(page, "0-wartet-" + width);
  await expect(page.getByRole("heading", { name: "From job ad to job offer" })).toBeFocused(); await expect(page.locator("#loginPage")).toHaveCount(0); expect(await page.evaluate(() => window.peeked)).toBeUndefined();
});

test("Schon angemeldet: neue Nutzer sehen kein Cockpit, fertige sehen es beim nächsten Mal sofort", async ({ page }) => {
  await watch(page); await mockBackend(page, { docs: {} }); await slowProfile(page);
  await page.goto("/"); await expect(page.locator(".ob")).toBeVisible(); expect(await page.evaluate(() => window.peeked)).toBeUndefined();
  await page.unrouteAll({ behavior: "ignoreErrors" }); await mockBackend(page, { docs: { "meta/profile": { name: "Lena", done: true } } });
  await page.reload(); await expect(page.locator("#newBtn")).toBeVisible(); await expect(page.locator("html")).not.toHaveClass(/starting/);
  await slowProfile(page); await page.reload(); await expect(page.locator("#newBtn")).toBeVisible({ timeout: 700 });
});
