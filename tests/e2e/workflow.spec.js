import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// Workflow „Applied“ (main ab 1.3.21, Funktion renderStart): aus der Merkliste per Knopf nach „Applied“ verschieben.
test("Detail: Mark as applied im Menü verschiebt eine gemerkte Stelle nach Applied", async ({ page }) => {
  const { patches } = await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test Nutzer", done: true } } });
  await page.goto("/");
  await page.locator('[data-col="merkliste"] .card').click();
  const btn = page.locator("#dMenu").getByRole("button", { name: "Mark as applied" });
  await page.locator("#dMore").click();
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
  await expect(p.getByRole("button", { name: "Move to Interviews" })).toBeHidden();
  await p.getByRole("button", { name: "Move this job" }).click();
  await expect(p.getByRole("button", { name: "Move to Interviews" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Rejected" })).toBeVisible();
});

// Nils 20.12.: in Interviews ohne Runde stand "Prepare the interview", aber es gab keinen Knopf.
test("Detail: Interviews ohne Runde zeigt Prepare, legt Interview 1 an und öffnet das Formular", async ({ page }) => {
  const docs = { ...APPS, "meta/profile": { name: "Test Nutzer", done: true } };
  docs["apps/a3"] = { ...docs["apps/a3"], next: "Prepare the interview" };
  const { patches } = await mockBackend(page, { docs });
  await page.goto("/");
  await page.locator('[data-col="interviews"] .card').first().click();
  const btn = page.locator("#dNx").getByRole("button", { name: "Prepare" });
  await expect(btn).toBeVisible();
  await btn.click();
  await expect.poll(() => patches.find((p) => p.path === "apps/a3")?.patch).toMatchObject({ rounds: [{ name: "Interview 1", state: "next" }] });
  await expect(page.getByRole("heading", { name: /Prepare interview 1/i })).toBeVisible();
});
