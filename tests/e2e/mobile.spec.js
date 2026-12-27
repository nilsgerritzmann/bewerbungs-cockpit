// Handy-Ansicht (features/mobile.js, css/mobile.css): untere Leiste, Today, Pipeline, Practice, Fenster und Blätter.
import { test, expect } from "@playwright/test";
import { mockBackend, tab } from "./helpers.js";

const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const at = (h) => { const d = new Date(); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const job = (company, phase, o = {}) => ({ company, position: "Analyst", phase, prio: "B", location: "Berlin", country: "Germany", next: "", lastMove: iso(-2), rounds: [], events: [], docs: [], ...o });
const story = (i) => ({ id: "s" + i, titel: "Story " + i, tags: i === 6 ? ["Conflict"] : [], status: "ready" });
const DOCS = { "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } },
  "apps/iv": job("Nord AG", "interviews", { rounds: [{ name: "Interview 1", state: "next", prep: { facts: { date: iso(2) + "T10:00" } } }] }),
  "apps/ap": job("Muster GmbH", "beworben", { next: "Waiting for a reply", lastMove: iso(-9) }), "apps/own": job("Hafen SE", "beworben", { next: "Call Anna" }),
  "apps/sv": job("Zeta KG", "merkliste"), "apps/no": job("Kappa AG", "absage", { learnings: "Ask about the team" }),
  "meta/stories": { items: [1, 2, 3, 4, 5, 6].map(story) } };
for (let i = 0; i < 3; i++) DOCS["radar/j" + i] = { stelle: "Trainee " + i, firma: "Radar " + i, score: 90 - i, status: "Neu", kategorie: "Traineeprogramm" };
const EVENTS = [{ id: "a", summary: "Prepare interview", start: { dateTime: at(9) }, end: { dateTime: at(10) } }, { id: "b", summary: "Gym", start: { dateTime: at(18) }, end: { dateTime: at(19) } }, { id: "c", summary: "Holiday", start: { date: iso(0) }, end: { date: iso(1) } }];
async function open(page, { width = 390, docs = DOCS, height = 844 } = {}) {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); await page.setViewportSize({ width, height });
  const be = await mockBackend(page, { docs, radar: async () => ({ state: "ok", added: 0 }), google: ({ tool }) => (tool === "status" ? { connected: true, calendar: true, gmail: true } : tool === "list_events" ? { events: EVENTS } : tool === "search_threads" ? { threads: [] } : {}) });
  await page.goto("/"); await expect(page.locator("#mnav")).toBeVisible();
  return { errors, ...be };
}
const wide = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

for (const width of [320, 360, 390, 700]) test(`Fünf Punkte unten, jede Seite passt (${width})`, async ({ page }) => {
  const { errors } = await open(page, { width });
  await page.addStyleTag({ content: '*{font-family:Arial,"Liberation Sans",sans-serif!important}' });
  await expect(page.locator("#mnav button > span:not(.bdg)")).toHaveText(["Today", "Pipeline", "Radar", "Practice", "Files"]);
  expect(await page.locator("#mnav button > span:not(.bdg)").evaluateAll((l) => l.every((x) => x.scrollWidth <= x.parentElement.clientWidth))).toBe(true);
  await expect(page.locator("#mRadarN")).toHaveText("3");
  for (const [p, title] of [["today", "Today"], ["pipeline", "Pipeline"], ["practice", "Practice"]]) {
    await tab(page, p); await expect(page.locator("h1")).toHaveText(title); await expect(page.locator(`#mnav [aria-current]`)).toHaveText(title);
    expect(await page.locator(".acts0 > :visible").count()).toBeLessThanOrEqual(2); await wide(page);
  }
  for (const p of ["radar", "files"]) { await tab(page, p); await expect(page.locator("#mnav [aria-current]")).toHaveAttribute("data-nav", p); await expect(page.locator("#drawer").getByRole("button", { name: "Close" })).toBeHidden(); await wide(page); }
  await tab(page, "today"); await expect(page.locator("#scrim")).toBeHidden(); expect(errors).toEqual([]);
});

test("Today: Termine, Woche, Vorschläge aus Gmail, kein Needs you", async ({ page }) => {
  const { errors } = await open(page);
  await expect(page.locator(".mev")).toHaveCount(3); await expect(page.locator(".mev").first()).toContainText("All day"); await expect(page.locator(".mfree")).toHaveText("Free until 18:00");
  await expect(page.locator(".pSugg h2")).toHaveText("Suggestions from Gmail"); await expect(page.locator("body")).not.toContainText("Needs you");
  await page.locator(".mev").nth(1).click(); await expect(page.locator("#evPop")).toContainText("Prepare interview"); await page.locator("#evPop").getByRole("button", { name: "Close" }).click(); await expect(page.locator("#evPop")).toHaveCount(0);
  await page.getByRole("button", { name: "Next week" }).click(); await expect(page.locator(".mdays [aria-pressed]")).toHaveCount(1); await page.getByRole("button", { name: "Back to today" }).click(); await expect(page.locator(".mdays .now[aria-pressed]")).toHaveCount(1);
  await page.locator("#setupBtn").click(); await expect(page.locator("#stDrawer")).toBeVisible(); await expect(page.locator("#mnav")).toBeHidden(); expect((await page.locator("#stDrawer").boundingBox()).width).toBe(390);
  await page.locator("#stDrawer").getByRole("button", { name: "Close" }).click(); await expect(page.locator("#mnav")).toBeVisible(); expect(errors).toEqual([]);
});

test("Pipeline: Gruppen, Hinweise rechts, Reiter und Suche", async ({ page }) => {
  const { errors } = await open(page); await tab(page, "pipeline");
  await expect(page.locator("#board .mlab h2")).toHaveText(["Interviews", "Applied"]); await expect(page.locator(".mtabs [role=tab]")).toHaveText(["Active 3", "Saved 1", "Rejected 1"]);
  await expect(page.locator('[data-open="iv"]')).toContainText("in 2 days"); await expect(page.locator('[data-open="ap"]')).toContainText("Follow up?"); await expect(page.locator('[data-open="own"]')).toContainText("Call Anna");
  await page.locator("[data-mtab=absage]").click(); await expect(page.locator("#board .mrow")).toHaveCount(1); await expect(page.locator("#board .mrow")).toContainText("Ask about the team");
  await page.getByRole("button", { name: "Search jobs" }).click(); await page.locator("#mQ").pressSequentially("zeta"); await expect(page.locator("#mQ")).toBeFocused(); await expect(page.locator("#mQ")).toHaveValue("zeta"); await expect(page.locator("#board .mrow")).toHaveCount(1); await expect(page.locator("#board .mrow")).toContainText("Zeta KG");
  await page.locator("#mQ").fill("xyz"); await expect(page.locator("#board")).toContainText("Nothing found");
  await page.reload(); await tab(page, "pipeline"); await expect(page.locator(".mtabs [aria-selected=true]")).toContainText("Active"); expect(errors).toEqual([]);
});

test("Stelle: ganzer Bildschirm, Phase verschieben, zurück", async ({ page }) => {
  const { errors, patches } = await open(page); await tab(page, "pipeline"); await page.locator('[data-open="iv"]').click();
  const b = await page.locator("#drawer").boundingBox(); expect([b.x, b.y, b.width, b.height]).toEqual([0, 0, 390, 844]); await expect(page.locator("#mnav")).toBeHidden(); await expect(page.locator(".mprog .d")).toHaveCount(5);
  await page.locator(".mphb").click(); const sheet = page.getByRole("dialog", { name: "Move to" }); await expect(sheet.locator("[aria-current]")).toHaveText("Interviews");
  await page.keyboard.press("Escape"); await expect(sheet).toHaveCount(0); await expect(page.locator("#dT")).toBeVisible(); // Escape schließt nur das Blatt
  await page.locator(".mphb").click(); await sheet.getByRole("button", { name: "Offer" }).click(); await expect(page.locator("#toast")).toContainText("Moved to Offer"); await expect(page.locator(".mphb")).toHaveText("Offer");
  expect(patches.at(-1).patch.phase).toBe("angebot");
  await page.locator("#dX").click(); await expect(page.locator("#mnav")).toBeVisible(); await expect(page.locator('[data-phase="angebot"]')).toContainText("Nord AG"); expect(errors).toEqual([]);
});

test("Radar: Karten zuerst, Seltenes im Menü, Verschobenes kommt wieder", async ({ page }) => {
  const { errors } = await open(page); await tab(page, "radar"); const card = page.locator("#rCard"), menu = async (n) => { await page.getByRole("button", { name: "More actions" }).click(); await page.getByRole("dialog", { name: "Radar" }).getByRole("button", { name: n }).click(); };
  await expect(page.locator("[data-ract]")).toHaveText(["Hide", "Save"]); await expect(card).toContainText("Trainee 0");
  await menu("Decide later"); await expect(card).toContainText("Trainee 1"); await page.locator("[data-ract=hide]").click(); await expect(card).toContainText("Trainee 2"); await page.locator("[data-ract=save]").click(); await expect(card).toContainText("Trainee 0");
  await menu("Show as list"); await expect(page.locator(".rrow")).not.toHaveCount(0); await page.locator("[data-rrev]").click(); await expect(card).toContainText("Trainee 0"); await page.locator("[data-ract=hide]").click(); await expect(page.locator("#drawer")).toContainText("All reviewed");
  await menu("Archive"); await expect(page.locator("#drawer h2")).toHaveText("Archive"); await page.getByRole("button", { name: "Job radar", exact: true }).click(); expect(errors).toEqual([]);
});

test("Practice: Start, Suche, Story öffnen und anlegen", async ({ page }) => {
  const { errors } = await open(page); await tab(page, "practice"); const rows = page.locator("#pracP .mrow:not(.madd)"); await expect(rows).toHaveCount(6);
  await page.getByRole("searchbox", { name: "Search stories" }).fill("conflict"); await expect(rows).toHaveText([/Story 6/]); await rows.first().click(); await expect(page.locator(".stdv")).toContainText("Story 6"); await expect(page.locator(".stcol")).toBeHidden(); await page.locator("#drawer .dh").getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Add a story" }).click(); await expect(page.locator("#drawer .std input").first()).toBeVisible(); await page.locator("#drawer .dh").getByRole("button", { name: "Close" }).click(); await expect(page.locator("#mnav")).toBeVisible();
  await page.locator(".mmath .btn").click(); await expect(page.getByRole("heading", { name: "Mental math" })).toBeVisible(); await expect(page.locator("#mnav")).toBeHidden(); await page.locator("#mX").click(); await expect(page.locator("#mnav")).toBeVisible(); expect(errors).toEqual([]);
});

test("Mental math: eigenes Tastenfeld, keine Handytastatur", async ({ page }) => {
  const { errors } = await open(page); await tab(page, "practice"); await page.locator(".mmath .btn").click();
  const ans = page.locator("#g-ans"), btn = page.locator("#g-check"), key = (k) => page.locator(`.kp [data-k="${k}"]`).click();
  await expect(ans).toHaveAttribute("inputmode", "none"); await expect(btn).toHaveText("Check"); await expect(btn).toBeInViewport();
  for (const k of ["9", "9", "9", "9", "9", "del", ".", ".", "5"]) await key(k); await expect(ans).toHaveValue("9,999.5");
  await btn.click(); await expect(page.locator("#g-pen")).toContainText("you wrote 9,999.5"); await expect(page.locator(".kp [data-k='1']")).toBeHidden(); await expect(btn).toHaveText("Next");
  await btn.click(); await expect(btn).toHaveText("Check"); await expect(ans).toHaveValue(""); await expect(page.locator(".kp [data-k='1']")).toBeVisible(); expect(errors).toEqual([]);
});

test("Tour wechselt die Seiten und endet beim Plus", async ({ page }) => {
  const { errors } = await open(page); await page.locator("#setupBtn").click(); await page.locator("#stDrawer").getByRole("button", { name: "Intro tour" }).click();
  const next = page.locator(".trc .pri"), seen = []; await expect(next).toBeVisible();
  for (let i = 0; i < 4; i++) { seen.push(await page.locator("h1").textContent()); await page.waitForTimeout(500); const h = await page.locator(".trh").boundingBox(), c = await page.locator(".trc").boundingBox(); expect(h.width).toBeGreaterThan(20); if (h.height < 400) expect(h.y >= c.y + c.height || h.y + h.height <= c.y).toBe(true); await next.click(); }
  expect(seen).toEqual(["Pipeline", "Today", "Today", "Pipeline"]); await expect(page.getByRole("heading", { name: "Save a new job" })).toBeVisible(); expect(errors).toEqual([]);
});

test("Am Rechner bleibt alles vom Handy unsichtbar", async ({ page }) => {
  await open(page, { width: 390 }); await tab(page, "practice"); await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("#mnav, #mDay, #pracP, #mAs")).toHaveCount(4); for (const s of ["#mnav", "#mDay", "#pracP", "#mAs"]) await expect(page.locator(s)).toBeHidden();
  await expect(page.locator("h1")).toHaveText("Pipeline"); await expect(page.locator("#board .card").first()).toBeVisible(); await expect(page.locator("#lane .blk").first()).toBeVisible(); await expect(page.locator("#radarBtn")).toBeVisible(); await expect(page.locator("#fab")).toBeVisible();
});

test("Settings: Startliste, jede Seite einzeln, Pfeil führt zurück", async ({ page }) => {
  const { errors } = await open(page); await page.locator("#setupBtn").click(); const d = page.locator("#stDrawer"), title = d.locator("h2:visible"), row = (name) => d.getByRole("button", { name }).filter({ visible: true });
  await expect(title).toHaveText(/Settings$/); await expect(d.getByRole("tab")).toHaveCount(0); await expect(d.locator(".stroot .strow")).toHaveCount(5);
  // Name leeren: Meldung ist zu sehen, danach speichern und der neue Name steht in der Liste
  await d.locator(".stme").click(); await expect(d.getByRole("button", { name: "Close" })).toBeHidden();
  await d.getByLabel("Name").fill(""); await row("Save").click(); await expect(d.getByText("Enter your name first")).toBeVisible();
  await d.getByLabel("Name").fill("Kim Muster"); await row("Save").click(); await expect(d.getByText("Saved", { exact: true })).toBeVisible();
  await row("Back to settings").click(); await expect(d.locator(".stme")).toContainText("Kim Muster"); await expect(d.locator(".stface")).toHaveText("KM");
  await d.locator(".stme").click(); await expect(d.locator(".stpage")).toHaveText("Account"); await expect(row("Intro tour")).toHaveCount(0); await expect(row("Sign out")).toBeVisible();
  await row("Delete data or account").click(); await expect(title).toHaveText("Delete data or account"); await row("Settings").click(); await expect(row("Sign out")).toBeVisible();
  await row("Back to settings").click(); await expect(d.locator(".stroot")).toBeVisible(); await row("Close").click(); await expect(d).toHaveCount(0); expect(errors).toEqual([]);
});

test("Start application aus Saved: die Liste folgt der Stelle nach Active", async ({ page }) => {
  const { errors } = await open(page, { docs: { "meta/profile": { name: "Test Nutzer", done: true, text: "Praktikum Controlling" }, "apps/sv": job("Zeta KG", "merkliste") } });
  await tab(page, "pipeline"); const chosen = page.locator('#board [role="tab"][aria-selected="true"]'); await expect(chosen).toContainText("Saved");
  await page.locator('[data-open="sv"]').click(); await page.getByRole("button", { name: "Start application" }).click();
  await expect(chosen).toContainText("Active"); await expect(page.locator('#board [data-open="sv"]')).toBeVisible(); expect(errors).toEqual([]);
});
