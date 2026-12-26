import { test, expect } from "@playwright/test";
import { APPS, mockBackend, POOL } from "./helpers.js";

const profile = (search) => ({ ...APPS, "meta/profile": { name: "Test User", city: "Berlin", text: "CV", done: true, ...(search ? { search } : {}) } });
async function open(page, opts) {
  const m = await mockBackend(page, opts); await page.goto("/");
  await page.locator("#setupBtn").click(); await page.locator('#stDrawer [role=tab]', { hasText: "Job search" }).click();
  return m;
}
const act = (page, a, v) => page.locator(`#stDrawer [data-a="${a}"]${v === undefined ? "" : `[data-v="${v}"]`}`);
const saved = (m) => m.sets.filter((x) => x.path === "meta/profile").at(-1)?.data;

test("Neu: vier Schritte, Zahl der Stellen folgt, Auswahl wird gespeichert", async ({ page }) => {
  const m = await open(page, { docs: profile() }), n = page.locator("#stDrawer .jsn");
  await expect(n).toHaveText("8 jobs fit");
  await act(page, "area", "cons").click(); await expect(n).toHaveText("3 jobs fit"); await expect(act(page, "area", "cons")).toBeFocused();
  await page.locator("#jsQ").fill("Maschinenbau"); await page.locator("#jsQ").press("Enter"); await expect(n).toHaveText("4 jobs fit");
  await act(page, "next").click(); await page.locator("#jsQ").fill("münchen"); await page.locator("#jsS button").first().click(); await expect(n).toHaveText("3 jobs fit");
  const km = page.getByLabel("Distance around each city"); await expect(km).toHaveValue("30"); await expect(page.getByText("Also includes Garching bei München")).toBeVisible();
  await km.press("Home"); await expect(n).toHaveText("2 jobs fit"); await expect(page.locator("#jsKo")).toHaveText("City only"); await km.press("ArrowRight"); await km.press("ArrowRight"); await expect(km).toHaveValue("20"); await expect(km).toBeFocused(); await expect(n).toHaveText("3 jobs fit");
  await page.locator("#jsQ").fill("hamburg"); await page.locator("#jsS button").first().click(); await expect(page.getByLabel("Remove Hamburg")).toBeVisible(); await expect(km).toHaveCount(1); await expect(km).toHaveValue("20"); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/orte.png" });
  await page.getByLabel("Remove Hamburg").click(); await expect(page.getByLabel("Remove Hamburg")).toHaveCount(0);
  await act(page, "next").click(); await page.locator("#jsW").fill("kein SAP, internationales Team"); await expect(page.getByText("Understood, no IT and SAP consulting")).toBeVisible();
  await act(page, "next").click(); await expect(n).toHaveText("2 jobs fit");
  await act(page, "ask", "4").click(); await page.getByRole("button", { name: "Only this job" }).click(); await expect(n).toHaveText("1 job fits");
  await page.getByRole("button", { name: "Yes, Junior Consultant" }).click(); await act(page, "save").click();
  await expect(page.getByText("Change it any time")).toBeVisible();
  const p = saved(m); assertPick(p.search.pick, { areas: ["cons", "eng"], fields: ["mech"], places: [{ n: "Munich", km: 20 }], no: ["itcons"], skip: ["4"], like: ["Junior Consultant"] });
  expect(p.name).toBe("Test User"); expect(p.text).toBe("CV"); expect(p.search.roles).toContain("Consulting"); expect(p.search.before).toBeUndefined();
});
const assertPick = (pick, want) => { for (const k in want) expect(pick[k], k).toEqual(want[k]); };

test("Alte Angaben werden übernommen und bleiben als Kopie erhalten", async ({ page }) => {
  const old = { roles: "Trainee Controlling", industries: "Food", locations: "Hamburg", mode: "hybrid", start: "from 1 Apr", notes: "no audit" };
  const m = await open(page, { docs: profile(old) });
  await expect(page.getByText("We carried over what you wrote before")).toBeVisible(); expect(saved(m)).toBeUndefined();
  await act(page, "save").click(); await expect(page.getByText("Change it any time")).toBeVisible();
  const s = saved(m).search; assertPick(s.pick, { areas: ["fin"], fields: ["control"], no: ["audit"], places: [{ n: "Hamburg", km: 30 }] });
  expect(s.start).toBe("from 1 Apr"); expect(s.before).toEqual({ roles: old.roles, industries: old.industries, locations: old.locations, mode: old.mode, notes: old.notes }); expect(s.pick.wish).toContain("Food");
});

test("Gespeichert: Übersicht, einzeln ändern, Cancel verwirft", async ({ page }) => {
  const m = await open(page, { docs: profile({ roles: "Finance", before: { roles: "x" }, pick: { areas: ["fin"] } }) });
  await expect(page.locator("#stDrawer .jsn")).toHaveText("3 jobs fit"); await expect(act(page, "next")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit places" }).click(); await act(page, "place").first().click(); await act(page, "cancel").click(); await expect(page.getByText("Anywhere in Germany")).toBeVisible();
  await page.getByRole("button", { name: "Edit not wanted" }).click(); await act(page, "no", "audit").click(); await act(page, "save").click(); await expect(page.locator("#stDrawer .jsn")).toHaveText("Saved");
  assertPick(saved(m).search.pick, { areas: ["fin"], no: ["audit"], places: [] }); expect(saved(m).search.before).toEqual({ roles: "x" });
});

test("Vorschlag aus dem CV, Profil speichern lässt die Jobsuche in Ruhe", async ({ page }) => {
  const m = await open(page, { docs: profile(), pool: { ...POOL, guess: { fields: ["mech"] } } });
  await expect(page.getByText("Based on your CV")).toBeVisible(); await expect(act(page, "area", "eng")).toHaveAttribute("aria-pressed", "true");
  await page.locator('#stDrawer [role=tab]', { hasText: "Profile" }).click(); await page.locator("#stDrawer .stsave .btn").click(); await expect(page.locator("#stDrawer .stmsg")).toHaveText("Saved"); expect(saved(m).search).toBeUndefined();
});

test("Ohne Verbindung: sagt es, ändert nichts, neuer Versuch möglich", async ({ page }) => {
  const m = await open(page, { docs: profile({ roles: "Finance" }), pool: null });
  await expect(page.getByText("Could not load your job search")).toBeVisible(); await expect(page.locator("#stDrawer .jsf")).toBeHidden(); await expect(act(page, "again")).toBeVisible(); expect(saved(m)).toBeUndefined();
});

test("Handy: jede Seite ohne seitliches Scrollen, Knöpfe nebeneinander", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 }); await mockBackend(page, { docs: profile() }); await page.goto("/");
  await page.locator("#stDrawer").count(); await page.evaluate(async () => { const v = document.querySelector('script[src*="boot.js"]').src.split("?")[1]; (await import("/js/settings.js?" + v)).openSettings("jobs"); });
  for (let i = 0; i < 4; i++) {
    await expect(page.locator("#stDrawer .obsteps li.cur")).toHaveCount(1);
    if (i === 1) { for (let k = 0; k < 4; k++) await act(page, "place").first().click(); await expect(page.getByLabel("Distance around each city")).toHaveCount(1); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/orte-handy.png" }); }
    expect(await page.locator("#stDrawer .stpanes").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    if (i === 3) { await expect(page.getByText(/^\S+, \S+, \S+, \S+$/)).toBeVisible(); await expect(page.getByText("30 km around each city, remote jobs too")).toBeVisible(); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + "/check-handy.png" }); }
    if (i) { const a = await act(page, "back").boundingBox(), b = await act(page, i < 3 ? "next" : "save").boundingBox(); expect(Math.abs(a.y - b.y)).toBeLessThan(2); }
    if (i < 3) await act(page, "next").click();
  }
});
