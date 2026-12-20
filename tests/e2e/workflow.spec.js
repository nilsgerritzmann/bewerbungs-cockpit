import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// Workflow „Applied“ (main ab 1.3.21, Funktion renderStart): aus der Merkliste per Knopf nach „Applied“ verschieben.
test("Detail: Knopf „Applied“ verschiebt eine gemerkte Stelle nach Applied", async ({ page }) => {
  const { patches } = await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test Nutzer", done: true } } });
  await page.goto("/");
  await page.locator('[data-col="merkliste"] .card').click();
  const btn = page.locator("#stP").getByRole("button", { name: "Applied", exact: true });
  await expect(btn).toBeVisible();
  await btn.click();
  await expect.poll(() => patches.find((p) => p.path === "apps/a2")?.patch).toMatchObject({ phase: "beworben", next: "Waiting for a reply" });
  expect(patches.find((p) => p.path === "apps/a2").patch.appliedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test("Detail: bei einer beworbenen Stelle erscheinen die Folgeschritte", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test Nutzer", done: true } } });
  await page.goto("/");
  await page.locator('[data-col="beworben"] .card').click();
  const p = page.locator("#stP");
  await expect(p.getByRole("button", { name: "Move to Interviews" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Rejected" })).toBeVisible();
});
