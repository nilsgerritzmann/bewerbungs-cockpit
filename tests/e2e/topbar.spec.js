// Obere Leiste am Rechner: Practice-Menü, Rejections im Fenster Files, alles in einer Zeile. Am Handy steht nur der Titel mit höchstens zwei Symbolen oben (mobile.spec.js).
import { test, expect } from "@playwright/test";
import { mockBackend, APPS, tab } from "./helpers.js";

const day = new Date().toISOString().slice(0, 10);
const no = (company, extra = {}) => ({ company, position: "Analyst", phase: "absage", prio: "B", lastMove: "2026-01-05", rounds: [], ...extra });
const docs = { ...APPS, "apps/r1": no("Nein AG", { learnings: "Ask about the team" }), "apps/r2": no("Absage SE"), "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } }, "meta/kopfrechnen": { week: { [day]: true } } };
for (let i = 0; i < 15; i++) docs[`radar/n${i}`] = { stelle: `Analyst ${i}`, firma: `Radar ${i}`, score: 80, status: "Neu", gefundenAm: day };
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const open = async (page, d = docs) => { const errors = []; page.on("pageerror", (e) => errors.push(e.message)); await mockBackend(page, { docs: d }); await page.goto("/"); if (page.viewportSize().width <= 700) await tab(page, "pipeline"); await expect(page.locator("#board [data-open]").first()).toBeVisible(); return errors; };

for (const [width, height] of [[320, 640], [360, 740], [390, 844], [430, 932], [700, 900], [800, 900], [820, 1180], [1180, 820], [1300, 800], [1301, 800], [1440, 900], [1920, 1080]]) {
  test(`eine Zeile ohne Überlauf bei ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page);
    // Die App nimmt die Systemschrift (SF, Segoe, Roboto). Linux-Runner fallen auf eine deutlich breitere zurück, deshalb hier eine mit Arial-Maßen.
    await page.addStyleTag({ content: '.top, .top * { font-family: Arial, "Liberation Sans", sans-serif !important }' });
    const inside = () => page.evaluate(() => {
      const t = document.querySelector(".top").getBoundingClientRect();
      const items = [...document.querySelectorAll(".top h1, .bw, #planB, .acts0 > .btn, #pracBtn")].filter((e) => e.offsetWidth > 1).map((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = e.matches("h1") ? r.getBoundingClientRect() : e.getBoundingClientRect(); return { id: e.id || e.tagName, l: b.left, r: b.right, m: (b.top + b.bottom) / 2 }; }).sort((a, b) => a.l - b.l);
      const bad = [];
      items.forEach((x, i) => { if (x.l < t.left || x.r > t.right) bad.push(`${x.id} außerhalb`); if (Math.abs(x.m - (innerWidth > 700 ? (t.top + t.bottom) / 2 : items[0].m)) > 3) bad.push(`${x.id} nicht mittig`); if (i && x.l < items[i - 1].r - 0.5) bad.push(`${items[i - 1].id} überdeckt ${x.id}`); });
      if (document.documentElement.scrollWidth > innerWidth) bad.push("Seite zu breit");
      return bad;
    });
    expect(await inside()).toEqual([]);
    if (width <= 700) { expect(await page.locator(".acts0 > :visible").count()).toBe(2); expect(errors).toEqual([]); return; }
    await page.locator("#pracBtn").click();
    const m = await page.locator("#pracMenu").boundingBox();
    expect(m.x).toBeGreaterThanOrEqual(8);
    expect(m.x + m.width).toBeLessThanOrEqual(width - 8);
    await expect(page.locator("#mathOk")).toBeVisible();
    await shot(page, `leiste-${width}`);
    expect(errors).toEqual([]);
  });
}

test("Practice-Menü mit Tastatur und Klick daneben", async ({ page }) => {
  await open(page);
  const menu = page.locator("#pracMenu"), btn = page.locator("#pracBtn");
  await expect(btn).toHaveAttribute("aria-label", "Practice, mental math done today");
  await btn.focus(); await page.keyboard.press("Enter");
  await expect(page.locator("#storyBtn")).toBeFocused();
  await page.keyboard.press("ArrowDown"); await expect(page.locator("#mathBtn")).toBeFocused();
  await page.keyboard.press("ArrowDown"); await expect(page.locator("#storyBtn")).toBeFocused();
  await page.keyboard.press("Escape"); await expect(menu).toBeHidden(); await expect(btn).toBeFocused();
  await btn.click(); await page.locator(".bw").click(); await expect(menu).toBeHidden();
  await btn.click(); await btn.click(); await expect(menu).toBeHidden();
  await btn.click(); await page.locator("#mathBtn").click();
  await expect(menu).toBeHidden(); await expect(page.locator("#scrim.on")).toHaveCount(1);
});

test("Rejections am Rechner: im Fenster Files, ohne Absagen kein Knopf, nichts in der Leiste", async ({ page }) => {
  const rej = page.locator("#drawer").getByRole("button", { name: "Rejections" });
  await open(page);
  await expect(page.locator(".top")).not.toContainText("rejected");
  await page.locator("#filesBtn").click(); await rej.click();
  await expect(page.locator("#drawer")).toContainText("Nein AG");
  await page.unrouteAll();
  await open(page, { ...APPS, "meta/profile": docs["meta/profile"] });
  await page.locator("#filesBtn").click(); await expect(page.locator("#drawer h2")).toHaveText("Files"); await expect(rej).toHaveCount(0);
});

test("Schild Test steht am Rechner und am Handy oben", async ({ page }) => {
  await open(page); await expect(page.locator("#planB")).toHaveText("Test"); await expect(page.locator("#planB")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 }); await expect(page.locator("#planB")).toBeVisible();
});
