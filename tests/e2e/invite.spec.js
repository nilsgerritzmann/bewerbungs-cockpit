// Einladungscode: Gesperrte Konten geben ihn einmal ein, über die Settings oder beim ersten KI-Aufruf.
import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

const DOCS = { ...APPS, "meta/profile": { name: "Test User", done: true } };
const setup = async (page, { locked = true } = {}) => {
  const sent = [];
  await mockBackend(page, { docs: DOCS, locked });
  await page.route("**/functions/v1/gemini", (r) => {
    const b = r.request().postDataJSON(); if (b.status) return r.fallback();
    sent.push(b);
    const [status, body] = b.redeem === undefined ? [403, { error: "ai_locked", message: "AI is locked. Enter your invite code in the settings under Account" }]
      : b.redeem === "richtig" ? [200, { ok: true }] : [400, { error: "bad_code", message: "This code is not right" }];
    return r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("/");
  return sent;
};
const box = (page) => page.getByRole("dialog", { name: "Unlock AI" });
const unlock = (page) => page.getByRole("button", { name: "Unlock AI" });

test("Settings: falscher Code wird gemeldet, der richtige schaltet frei", async ({ page }) => {
  const sent = await setup(page);
  await page.click("#setupBtn"); await unlock(page).filter({ visible: true }).first().click();
  await box(page).getByLabel("Invite code").fill("falsch"); await box(page).getByRole("button", { name: "Unlock" }).click();
  await expect(box(page)).toContainText("This code is not right");
  await box(page).getByLabel("Invite code").fill("richtig"); await box(page).getByRole("button", { name: "Unlock" }).click();
  await expect(box(page)).toContainText("AI is unlocked");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/offen.png` });
  await box(page).getByRole("button", { name: "Done" }).click(); await expect(box(page)).toHaveCount(0);
  await expect(page.locator("#stDrawer").getByText("Unlock AI")).toBeHidden();
  expect(sent.map((s) => s.redeem)).toEqual(["falsch", "richtig"]);
});

test("Erster KI-Aufruf öffnet das Fenster von selbst", async ({ page }) => {
  await setup(page);
  await page.locator("#fab").click(); await page.locator("#as textarea").first().fill("Hallo"); await page.locator("#asS").click();
  await expect(box(page)).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/fenster.png` });
  await box(page).getByRole("button", { name: "Later" }).click();
  await expect(page.locator("#asM")).toContainText("AI is locked");
});

test("Freie Konten sehen davon nichts", async ({ page }) => {
  await setup(page, { locked: false });
  await page.click("#setupBtn"); await expect(page.locator("#stDrawer")).toContainText("Export my data");
  await expect(page.locator("#stDrawer").getByText("Unlock AI")).toBeHidden();
});

test("Einladungslink: der Code verschwindet aus der Adresse und wird nach der Anmeldung eingelöst", async ({ page }) => {
  const sent = await setup(page);
  await page.goto("/?invite=richtig");
  await expect(page.getByText("AI is unlocked")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  await page.reload(); await expect(page.locator(".card").first()).toBeVisible();
  expect(sent.filter((s) => s.redeem !== undefined)).toEqual([{ redeem: "richtig" }]);
});

test("Einladungslink ohne Konto: Seite öffnet bei der Registrierung, der Code geht mit ans Konto", async ({ page }) => {
  await mockBackend(page, { signedIn: false }); let body;
  await page.route("**/auth/v1/signup**", (r) => { body = r.request().postDataJSON(); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "u", email: "a@example.com" }) }); });
  await page.goto("/?invite=anna-1234");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Email").fill("a@example.com"); await page.getByLabel("Password", { exact: true }).fill("test-passwort-1"); await page.getByRole("button", { name: "Create account" }).click();
  await expect.poll(() => body?.data).toEqual({ invite: "anna-1234" });
});

test("Einladungslink bei angemeldetem freien Konto: ein neues Konto im selben Browser bekommt den Code trotzdem", async ({ page }) => {
  const sent = [];
  await mockBackend(page, { docs: DOCS });
  await page.route("**/functions/v1/gemini", (r) => { const b = r.request().postDataJSON(); if (b.redeem === undefined) return r.fallback(); sent.push(b.redeem); return r.fulfill({ contentType: "application/json", body: JSON.stringify(sent.length === 1 ? { ok: true, already: true } : { ok: true }) }); });
  await page.addInitScript(() => { // zweites Laden: ein anderes Konto
    if (!sessionStorage.getItem("other")) return;
    const k = Object.keys(localStorage).find((x) => x.endsWith("-auth-token")), s = JSON.parse(localStorage.getItem(k)); s.user.id = "other-user"; localStorage.setItem(k, JSON.stringify(s));
  });
  await page.goto("/?invite=richtig");
  await expect.poll(() => sent.length).toBe(1);
  await page.evaluate(() => sessionStorage.setItem("other", "1")); await page.reload();
  await expect(page.getByText("AI is unlocked")).toBeVisible();
  expect(sent).toEqual(["richtig", "richtig"]);
});
