import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

// Wünsche aus dem Assistenten an Nils und die zwei Antworten, die ohne Gemini auskommen.
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const DOCS = {
  ...APPS, "meta/profile": { name: "Test Nutzer", done: true },
  "apps/s1": { company: "Still AG", position: "Analyst", phase: "beworben", prio: "B", lastMove: day(-10), next: "Follow up", nextDue: day(2) },
};
const WISH = { functionCall: { name: "wunsch_melden", args: { text: "Jobs aus Excel importieren" } } };

async function open(page, { replies = [], feedback = {}, width } = {}) {
  if (width) await page.setViewportSize({ width, height: 844 });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const bodies = [];
  const be = await mockBackend(page, { docs: DOCS, feedback, gemini: async (b) => { bodies.push(b.body); const r = replies[bodies.length - 1]; return r === undefined ? "Fertig." : r; } });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last", String(Date.now())));
  await page.goto("/");
  await expect(page.locator("body")).toContainText("Gamma SE");
  return { errors, bodies, ...be };
}
const ask = async (page, t) => { await page.click("#fab"); await page.fill("#asI", t); await page.click("#asS"); };

for (const width of [1280, 390]) test(`Wunsch: ein Gemini-Aufruf, erst der Knopf schickt den geprüften Text (${width})`, async ({ page }) => {
  const feedback = {};
  const { errors, bodies, sets } = await open(page, { width, feedback, replies: [{ parts: [{ text: "Das geht noch nicht." }, WISH] }] });
  await ask(page, "Kann ich Jobs aus Excel importieren?");
  const box = page.locator(".fbx"); await expect(box).toBeVisible();
  await expect(page.locator("#asM")).toContainText("Das geht noch nicht."); await expect(box).toContainText("your email address");
  expect(bodies).toHaveLength(1); expect(feedback.sent).toBeUndefined();
  expect(JSON.stringify(bodies[0].contents)).toContain("Was die App kann");
  await page.waitForTimeout(400); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/wunsch-${width}.png` });
  await box.locator("textarea").fill("Bitte Excel-Import"); await box.getByRole("button", { name: "Send to Nils" }).click();
  await expect(box).toContainText("Sent to Nils"); await expect(box.locator("button")).toHaveCount(0);
  expect(feedback.sent).toHaveLength(1); expect(feedback.sent[0].text).toBe("Bitte Excel-Import");
  expect(Object.keys(feedback.sent[0]).sort()).toEqual(["text", "version"]);
  await expect.poll(() => sets.filter((s) => s.path === "meta/chat").at(-1)?.data.msgs.at(-1).fb).toEqual({ text: "Bitte Excel-Import", sent: true });
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/gesendet-${width}.png` });
  expect(errors).toEqual([]);
});

test("Wunsch ohne Antworttext von Gemini bekommt einen festen Satz", async ({ page }) => {
  await open(page, { replies: [{ parts: [WISH] }] }); await ask(page, "Excel?");
  await expect(page.locator("#asM")).toContainText("That is not in the app yet."); await expect(page.locator(".fbx")).toBeVisible();
});

test("Wunsch: Fehler beim Senden lässt den Text stehen", async ({ page }) => {
  const feedback = { fail: "42501" }; await open(page, { feedback, replies: [{ parts: [{ text: "Nein." }, WISH] }] }); await ask(page, "Excel?");
  await page.getByRole("button", { name: "Send to Nils" }).click();
  await expect(page.locator(".fbx")).toContainText("Try again tomorrow"); await expect(page.locator(".fbx textarea")).toHaveValue("Jobs aus Excel importieren");
});

test("Ohne Tabelle fehlt das Werkzeug, der Assistent läuft trotzdem", async ({ page }) => {
  const { bodies } = await open(page, { feedback: null }); await ask(page, "Hallo");
  await expect(page.locator("#asM")).toContainText("Fertig.");
  expect(bodies[0].tools[0].functionDeclarations.map((d) => d.name)).not.toContain("wunsch_melden");
});

test("Zwei Vorschläge antworten ohne Gemini", async ({ page }) => {
  const { errors, bodies } = await open(page); await page.click("#fab");
  await page.getByRole("button", { name: "Which applications are stuck?" }).click();
  await expect(page.locator("#asM .ma").last()).toContainText("Still AG · Applied · 10 days"); await expect(page.locator("#asM .ma").last()).not.toContainText("Acme");
  await page.getByRole("button", { name: "What is coming up this week?" }).click();
  await expect(page.locator("#asM .ma").last()).toContainText("Still AG · Follow up");
  expect(bodies).toHaveLength(0); expect(errors).toEqual([]);
});

test("Der Assistent hört nach vier Aufrufen auf", async ({ page }) => {
  const read = { parts: [{ functionCall: { name: "bewerbung_lesen", args: { id: "a1" } } }] };
  const { bodies } = await open(page, { replies: [read, read, read, "Das habe ich gefunden."] }); await ask(page, "Was gibt es Neues?");
  await expect(page.locator("#asM")).toContainText("Das habe ich gefunden.");
  expect(bodies).toHaveLength(4); expect(bodies[2].toolConfig).toBeUndefined(); expect(bodies[3].toolConfig.functionCallingConfig.mode).toBe("NONE");
});

const ROWS = () => [
  { id: 1, email: "a@test.invalid", text: "Jobs aus Excel importieren, am besten mit allen Spalten auf einmal", version: "1.4.0", done: false, created_at: "2026-12-24T09:00:00Z" },
  { id: 2, email: "b@test.invalid", text: "<b>Dark mode</b>", version: "1.4.0", done: true, created_at: "2026-12-23T09:00:00Z" },
];
for (const width of [1280, 390]) test(`Liste der Wünsche nur für den Betreiber (${width})`, async ({ page }) => {
  const feedback = { admin: true, rows: ROWS() }; const { errors } = await open(page, { width, feedback });
  await page.click("#setupBtn"); await page.locator("#stDrawer").getByRole("tab", { name: "About" }).click();
  const sec = page.locator("#stDrawer .psec").filter({ hasText: "User wishes" }); await expect(sec).toContainText("1 open");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/about-${width}.png` });
  await sec.getByRole("button", { name: "Open" }).click();
  const rows = page.locator(".fbrow"); await expect(rows).toHaveCount(2); await expect(rows.nth(1)).toContainText("<b>Dark mode</b>");
  await expect(rows.nth(0).getByRole("link", { name: "Reply" })).toHaveAttribute("href", /^mailto:a%40test\.invalid\?subject=/);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/liste-${width}.png` });
  await rows.nth(0).getByRole("button", { name: "Mark done" }).click(); await expect(rows.nth(0).getByRole("button", { name: "Reopen" })).toBeVisible();
  expect(feedback.rows[0].done).toBe(true);
  await page.locator("#stDrawer .rback").click(); await expect(sec).toContainText("0 open");
  expect(errors).toEqual([]);
});

test("Andere Konten sehen die Liste nicht", async ({ page }) => {
  await open(page, { feedback: { rows: ROWS() } }); await page.click("#setupBtn"); await page.locator("#stDrawer").getByRole("tab", { name: "About" }).click();
  await expect(page.locator("#stDrawer")).toContainText("Latest code"); await page.waitForTimeout(300); await expect(page.locator("#stDrawer")).not.toContainText("User wishes");
});
