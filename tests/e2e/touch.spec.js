// Wischen auf dem Board mit echten Touch-Ereignissen in iPad-Größe, hoch und quer.
import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

const day = new Date().toISOString().slice(0, 10);
const docs = { "meta/profile": { name: "Test Nutzer", done: true } };
for (let i = 1; i <= 7; i++) docs[`apps/s${i}`] = { company: `Firma ${i}`, position: "Analyst", phase: "merkliste", prio: "B", location: "Berlin", lastMove: day, rounds: [] };
docs["apps/x1"] = { company: "Einzel AG", position: "Analyst", phase: "beworben", prio: "A", next: "Wait", lastMove: day, rounds: [] };

for (const [name, viewport] of Object.entries({ hoch: { width: 820, height: 1180 }, quer: { width: 1180, height: 820 }, "quer groß": { width: 1366, height: 1024 } })) {
  test.describe(`iPad ${name}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });
    test("Spalte blättern, Seite und Board scrollen, Tippen öffnet", async ({ page, context }) => {
      await mockBackend(page, { docs });
      await page.goto("/");
      const card = page.locator('[data-col="merkliste"] > .card[data-open]');
      await expect(card).toContainText("Firma 1");
      await page.addStyleTag({ content: "body{min-height:2400px}" }); // Platz zum Scrollen der Seite
      const cdp = await context.newCDPSession(page);
      const swipe = async (loc, dx, dy) => {
        await loc.scrollIntoViewIfNeeded();
        const b = await loc.boundingBox();
        const x = b.x + b.width / 2, y = b.y + b.height / 2;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        for (let i = 1; i <= 12; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(400);
      };
      const top = () => page.evaluate(() => window.scrollY);

      const y0 = await top();
      await swipe(card, 0, -60);
      await expect(card).toContainText("Firma 2");
      await swipe(card, 0, -160); // ein langer Wisch blättert mehrere Karten
      await expect(card).toContainText("Firma 5");
      await swipe(card, 0, 60);
      await expect(card).toContainText("Firma 4");
      await swipe(page.locator('[data-col="merkliste"] .tab').first(), 0, -60); // auch auf den Reitern
      await expect(card).toContainText("Firma 5");
      expect(await top()).toBe(y0);
      await expect(page.locator("#drawer .dh")).toHaveCount(0);

      await swipe(card, 0, -160);
      await expect(card).toContainText("Firma 7");
      await swipe(card, 0, -120); // Ende des Stapels
      expect(await top()).toBeGreaterThan(y0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await swipe(page.locator('[data-col="beworben"] > .card'), 0, -120); // nur eine Karte
      expect(await top()).toBeGreaterThan(0);
      await page.evaluate(() => window.scrollTo(0, 0));

      if (viewport.width <= 1100) {
        await swipe(card, -120, 0);
        expect(await page.locator("#board").evaluate((b) => b.scrollLeft)).toBeGreaterThan(50);
        await expect(card).toContainText("Firma 7");
      }
      await card.tap();
      await expect(page.locator("#drawer")).toContainText("Firma 7");
    });
  });
}
