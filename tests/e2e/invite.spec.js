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
