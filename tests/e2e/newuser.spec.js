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

for (const width of [1440, 390]) test(`Einrichtung: übersprungene Schritte bekommen keinen Haken, danach hilft die leere Startseite weiter (${width})`, async ({ page }) => {
  const { errors } = await open(page, { width });
  const next = (n) => page.getByRole("button", { name: n, exact: true }), done = page.locator(".obsteps li.done");
  await page.locator(".scrim input").first().fill("Lena Beispiel"); await next("Next").click();
  await expect(next("Connect Google")).toHaveClass(/pri/); await expect(next("Skip for now")).not.toHaveClass(/pri/); await shot(page, "google-" + width);
  await next("Skip for now").click(); await expect(page.getByRole("heading", { name: "All set" })).toBeVisible();
  await expect(done).toHaveCount(1); await expect(done).toHaveText("Profile"); await shot(page, "fertig-" + width);
  await next("Not now").click();
  await expect(page.locator("#board .blank")).toContainText("Looks empty here"); await shot(page, "leer-" + width);
  if (width < 700) await tab(page, "today");
  await expect(page.locator("#sugg")).toBeVisible(); await expect(page.locator("#sugg")).toContainText("Connect Google in the settings"); await shot(page, "leer-heute-" + width);
  if (width < 700) await tab(page, "pipeline");
  await page.getByRole("button", { name: "Add your first job" }).click(); await expect(page.getByRole("heading", { name: "Save a new job" })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const width of [1440, 390]) test(`Einrichtung: kein KI-Schritt, Haken an den Dateien (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const file = { id: "brief0000001", file: "Anschreiben.docx", at: "2026-12-20" };
  await mockBackend(page, { docs: { "meta/letters": { letters: [file], cv: null } }, google: ({ tool }) => (tool === "status" ? { connected: true, calendar: true, gmail: true, drafts: true, docs: true } : {}) });
  await page.goto("/");
  const next = (n) => page.getByRole("button", { name: n, exact: true }), steps = page.locator(".obsteps li");
  await expect(steps).toHaveText(["Profile", "Google", "Done"]);
  await page.locator(".scrim input").first().fill("Lena Beispiel"); await next("Next").click();
  await expect(page.getByRole("img", { name: "Added" })).toHaveCount(1); await expect(page.getByRole("button", { name: "Choose CV" })).toBeVisible(); await expect(steps).toHaveCount(3);
  await page.getByRole("button", { name: "Replace cover letter" }).scrollIntoViewIfNeeded(); await shot(page, "dateien-" + width);
  await next("Back").click(); await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible(); await next("Next").click();
  await next("Next").click(); await expect(page.getByRole("heading", { name: "All set" })).toBeVisible();
  await expect(page.locator(".scrim .strow")).toHaveCount(4); await shot(page, "fertig-ki-" + width);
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
  await expect.poll(() => patches.find((p) => p.path === "apps/p1" && p.patch.position)?.patch.position).toBe("Not found: AI is not available right now. Try again later or fill in the job manually");
});

for (const width of [1440, 390]) test(`Nachfassen: nach 7 ruhigen Tagen, eigener nächster Schritt bleibt, I followed up setzt zurück (${width})`, async ({ page }) => {
  const app = (o) => ({ company: "Acme AG", position: "Analyst", phase: "beworben", prio: "B", next: "Waiting for a reply", events: [], rounds: [], docs: [], ...o });
  const { patches, errors } = await open(page, { width, docs: { ...PROFILE,
    "apps/alt": app({ prio: "A", appliedAt: ago(7), lastMove: ago(7) }), "apps/neu": app({ company: "Beta GmbH", appliedAt: ago(6), lastMove: ago(6) }), "apps/eigen": app({ company: "Gamma SE", prio: "C", next: "Call Anna", appliedAt: ago(9), lastMove: ago(9) }) } });
  if (width < 700) await tab(page, "pipeline");
  await expect(page.locator('[data-open="alt"]')).toContainText("Follow up?"); await shot(page, "nachfassen-" + width);
  if (width < 700) { await expect(page.locator('[data-open="neu"]')).not.toContainText("Follow up?"); await expect(page.locator('[data-open="eigen"]')).toContainText("Call Anna"); }
  await page.locator('[data-open="alt"]').click(); await expect(page.locator("#stP")).toContainText("quiet for 7 days"); await page.waitForTimeout(400); await shot(page, "nachfassen-stelle-" + width);
  await page.getByRole("button", { name: "I followed up" }).click();
  await expect.poll(() => patches.find((p) => p.path === "apps/alt")?.patch).toMatchObject({ lastMove: ago(0) });
  const p = patches.find((x) => x.path === "apps/alt").patch; expect(p.phase).toBeUndefined(); expect(p.events.at(-1).title).toMatch(/Followed up/);
  expect(errors).toEqual([]);
});
