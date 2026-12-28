import { test, expect } from "@playwright/test";
import { mockBackend, APPS, tab } from "./helpers.js";

// Der Weg neuer Nutzer: Einrichtung mit übersprungenen Schritten, leere Startseite, Hinweise ohne Google und ohne KI, Nachfassen nach einer Woche.
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const PROFILE = { "meta/profile": { name: "Lena Beispiel", done: true } };
const noGoogle = () => ({ __error: { error: "not_connected", status: 412 } });
async function open(page, { docs = {}, width = 1440, ai = 412, code = "no_gemini_key", feedback = {} } = {}) {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const be = await mockBackend(page, { docs, google: noGoogle, feedback });
  await page.route("**/functions/v1/gemini", (r) => r.fulfill({ status: ai, json: { error: code } }));
  await page.goto("/");
  return { errors, feedback, ...be };
}
const shot = (page, n) => (process.env.SHOT ? page.screenshot({ path: `${process.env.SHOT}/${n}.png` }) : null);

for (const width of [1440, 390]) test(`Einrichtung übersprungen: kein Google, danach hilft die leere Startseite weiter (${width})`, async ({ page }) => {
  const { errors } = await open(page, { width }); const btn = (n) => page.getByRole("button", { name: n, exact: true });
  await btn("Set it up in 2 minutes").click(); await page.getByLabel("Name").fill("Lena Beispiel"); await btn("Continue").click(); await btn("Skip for now").click(); await btn("Skip for now").click();
  await expect(page.getByRole("heading", { name: "You are all set, Lena" })).toBeVisible(); await expect(page.getByText("Gmail")).toHaveCount(0); await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0); await shot(page, "fertig-" + width);
  await btn("Get started").click(); await expect(page.locator(".ob")).toHaveCount(0); await expect(page.locator("#stDrawer")).toHaveCount(0); await (width < 700 ? tab(page, "radar") : page.locator("#radarBtn").click()); await expect(page.locator("#stDrawer")).toContainText("What do you want to do"); await page.keyboard.press("Escape");
  await expect(page.locator("#board .blank")).toContainText("Looks empty here"); await shot(page, "leer-" + width);
  if (width < 700) await tab(page, "today");
  await expect(page.locator(".pSugg")).toBeHidden(); await expect(page.locator(".wrap")).not.toContainText(/Google|Gmail/); await shot(page, "leer-heute-" + width);
  if (width < 700) await tab(page, "pipeline");
  // die Frage nach der Einführung steht unten links, am Handy verdeckt sie kein offenes Fenster
  const card = page.locator(".pgm", { hasText: "New here?" }); await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Add your first job" }).click(); await expect(page.getByRole("heading", { name: "Save a new job" })).toBeVisible();
  if (width < 700) { await expect(card).toBeHidden(); await shot(page, "neue-stelle-" + width); await page.keyboard.press("Escape"); await expect(card).toBeVisible(); }
  expect(errors).toEqual([]);
});

test("Ohne KI-Schlüssel: der Assistent erklärt es auf Englisch und die Nachricht kann trotzdem zu Nils", async ({ page }) => {
  const { feedback, errors } = await open(page, { docs: { ...PROFILE, ...APPS } });
  await page.locator("#fab").click(); await page.fill("#asI", "Kann ich Jobs importieren?"); await page.click("#asS");
  await expect(page.locator("#asM")).toContainText("AI is not available right now"); await expect(page.locator(".fbx textarea")).toHaveValue("Kann ich Jobs importieren?"); await shot(page, "assistent");
  await page.getByRole("button", { name: "Send to Nils" }).click(); await expect(page.locator(".fbx")).toContainText("Sent to Nils");
  expect(feedback.sent[0].text).toBe("Kann ich Jobs importieren?"); expect(errors).toEqual([]);
});

test("Unerwarteter Fehler: Meldung an Nils mit Fehlercode, beim Tageslimit nicht", async ({ page }) => {
  await open(page, { docs: { ...PROFILE, ...APPS }, ai: 400, code: "kaputt" });
  await page.locator("#fab").click(); await page.fill("#asI", "Hallo"); await page.click("#asS");
  await expect(page.locator(".fbx textarea")).toHaveValue("Hallo\n\nError gemini_400");
  await page.unroute("**/functions/v1/gemini"); await page.route("**/functions/v1/gemini", (r) => r.fulfill({ status: 429, json: {} }));
  await page.fill("#asI", "Nochmal"); await page.click("#asS"); await expect(page.locator("#asM")).toContainText("Too many requests"); await expect(page.locator(".fbx")).toHaveCount(1);
});

test("Ohne KI-Schlüssel: eine nicht lesbare Stelle sagt, was zu tun ist", async ({ page }) => {
  const { patches } = await open(page, { docs: { ...PROFILE, "apps/p1": { company: "example.com", tab: "example.com", position: "Being filled in", link: "https://example.com/job/1", phase: "merkliste", prio: "B", pending: true, lastMove: ago(0), events: [], rounds: [], docs: [] } } });
  await expect.poll(() => patches.find((p) => p.path === "apps/p1" && p.patch.position)?.patch.position).toBe("Position not found, AI is not available right now");
});

for (const width of [1440, 390]) test(`Nachfassen: nach 7 ruhigen Tagen, eigener nächster Schritt bleibt, I followed up setzt zurück (${width})`, async ({ page }) => {
  const app = (o) => ({ company: "Acme AG", position: "Analyst", phase: "beworben", prio: "B", next: "Waiting for a reply", events: [], rounds: [], docs: [], ...o });
  const { patches, errors } = await open(page, { width, docs: { ...PROFILE,
    "apps/alt": app({ prio: "A", appliedAt: ago(7), lastMove: ago(7) }), "apps/neu": app({ company: "Beta GmbH", appliedAt: ago(6), lastMove: ago(6) }), "apps/eigen": app({ company: "Gamma SE", prio: "C", next: "Call Anna", appliedAt: ago(9), lastMove: ago(9) }) } });
  if (width < 700) await tab(page, "pipeline");
  await expect(page.locator('[data-open="alt"]')).toContainText("Follow up?"); await shot(page, "nachfassen-" + width);
  if (width < 700) { await expect(page.locator('[data-open="neu"]')).not.toContainText("Follow up?"); await expect(page.locator('[data-open="eigen"]')).toContainText("Call Anna"); }
  await page.locator('[data-open="alt"]').click(); await expect(page.locator("#stP")).toContainText("No reply for 7 days"); await expect(page.locator("#stMore")).toBeVisible({ visible: width > 700 }); await expect(page.locator("#dNx")).toBeHidden(); await page.waitForTimeout(400); await shot(page, "nachfassen-stelle-" + width);
  await page.getByRole("button", { name: "I followed up" }).click();
  await expect.poll(() => patches.find((p) => p.path === "apps/alt")?.patch).toMatchObject({ lastMove: ago(0) });
  const p = patches.find((x) => x.path === "apps/alt").patch; expect(p.phase).toBeUndefined(); expect(p.events.at(-1).title).toMatch(/Followed up/);
  expect(errors).toEqual([]);
});
