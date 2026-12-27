// Karten in andere Phasen ziehen: Maus am Rechner, gedrückt halten und ziehen auf iPad und Handy.
import { test, expect } from "@playwright/test";
import { mockBackend, tab } from "./helpers.js";

const day = new Date().toISOString().slice(0, 10);
const PHASES = ["merkliste", "anschreiben", "beworben", "test", "interviews", "angebot"];
const NAMES = { merkliste: "Saved", anschreiben: "Cover letter", beworben: "Applied", test: "Test", interviews: "Interviews", angebot: "Offer", absage: "Rejected" };
const one = (phase, extra = {}) => ({ company: "Zieh AG", position: "Analyst", phase, prio: "B", location: "Berlin", country: "Germany", next: "Old step", lastMove: "2026-01-05", rounds: [], ...extra });
const profile = { "meta/profile": { name: "Test Nutzer", done: true } };
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const col = (page, k) => page.locator(`.colm[data-col="${k}"]`);
const mid = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
// Nach jedem Speichern lädt die App neu und zeichnet das Board nochmal. Erst ziehen, wenn es ruhig steht.
const settle = (page) => page.evaluate(() => new Promise((done) => {
  const end = () => { seen.disconnect(); done(); };
  let t = setTimeout(end, 500);
  const seen = new MutationObserver(() => { clearTimeout(t); t = setTimeout(end, 500); });
  seen.observe(document.getElementById("board"), { childList: true, subtree: true });
}));
const mouseDrag = async (page, from, to, { drop = true } = {}) => {
  await settle(page);
  const a = await mid(from);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  if (to === "rejected") { await page.mouse.move(a.x + 10, a.y + 10); to = page.locator(".dropno"); } // das Ziel erscheint erst beim Ziehen
  const b = await mid(to);
  await page.mouse.move(b.x, b.y, { steps: 8 });
  if (drop) await page.mouse.up();
};
const clean = async (page) => {
  await expect(page.locator(".dragghost, .dropbar, .dropno, .dragsrc, .dropon")).toHaveCount(0);
  await expect(page.locator("html.dragon")).toHaveCount(0);
};

test.describe("Maus", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  for (const from of PHASES) {
    test(`von ${from} in jede andere Phase`, async ({ page }) => {
      const { patches } = await mockBackend(page, { docs: { ...profile, "apps/z": one(from) } });
      await page.goto("/");
      await expect(col(page, from).locator(".card")).toContainText("Zieh AG");
      for (const to of [...PHASES, "absage"].filter((k) => k !== from)) {
        patches.length = 0;
        await mouseDrag(page, col(page, from).locator(".card[data-open]"), to === "absage" ? "rejected" : col(page, to));
        await expect(page.locator("#toast")).toContainText(`Moved to ${NAMES[to]}`);
        if (to !== "absage") await expect(col(page, to).locator(".card")).toContainText("Zieh AG");
        await expect(col(page, from).locator(".empty")).toBeVisible();
        await clean(page);
        expect(patches[0].patch).toMatchObject({ phase: to, lastMove: day });
        expect(!!patches[0].patch.appliedAt).toBe(to === "beworben");
        await expect(page.locator("#scrim.on")).toHaveCount(0);
        await page.locator("#toast button.btn").click();
        await expect(col(page, from).locator(".card")).toContainText("Zieh AG");
        await expect.poll(() => patches[1]?.patch).toMatchObject({ phase: from, next: "Old step", lastMove: "2026-01-05", events: [] });
      }
    });
  }

  const many = { ...profile, "apps/x1": one("beworben", { company: "Einzel AG", prio: "A", appliedAt: "2026-01-02" }) };
  for (let i = 1; i <= 7; i++) many[`apps/s${i}`] = one("merkliste", { company: `Firma ${i}`, lastMove: day });

  test("Reiter ziehen, abbrechen, zurücklegen, Klick öffnet weiterhin", async ({ page }) => {
    const { patches } = await mockBackend(page, { docs: many });
    await page.goto("/");
    const card = col(page, "merkliste").locator(".card[data-open]");
    await expect(card).toContainText("Firma 1");
    await mouseDrag(page, card, col(page, "beworben"), { drop: false });
    await expect(col(page, "beworben")).toHaveClass(/dropon/);
    await shot(page, "drag-desktop");
    await page.keyboard.press("Escape"); // Esc bricht ab
    await clean(page);
    await page.mouse.up();
    await mouseDrag(page, card, col(page, "merkliste")); // in derselben Phase losgelassen
    await clean(page);
    await mouseDrag(page, card, page.locator(".top .bw")); // außerhalb losgelassen
    await clean(page);
    expect(patches.filter((p) => p.path.startsWith("apps/"))).toHaveLength(0);
    await expect(page.locator("#scrim.on")).toHaveCount(0);

    await mouseDrag(page, col(page, "merkliste").locator(".tab", { hasText: "Firma 3" }), col(page, "beworben"));
    await expect(col(page, "beworben").locator(".card")).toContainText("Firma 3"); // liegt oben, obwohl Einzel AG Priorität A hat
    await expect(card).toContainText("Firma 1");
    await clean(page);
    await shot(page, "drag-desktop-danach");
    await card.click();
    await expect(page.locator("#drawer")).toContainText("Firma 1");
  });

  test("Board zeichnet zwischen Drücken und Ziehen neu: der Zug beginnt trotzdem", async ({ page }) => {
    const { patches } = await mockBackend(page, { docs: many });
    await page.goto("/");
    const card = col(page, "beworben").locator(".card");
    await expect(card).toContainText("Einzel AG");
    await settle(page);
    const a = await mid(card);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.evaluate(() => { const b = document.getElementById("board"); b.innerHTML = b.innerHTML; });
    const b = await mid(col(page, "test"));
    await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
    await expect.poll(() => patches[0]?.patch.phase).toBe("test");
  });

  test("Zurück nach Applied behält das Bewerbungsdatum", async ({ page }) => {
    const { patches } = await mockBackend(page, { docs: { ...profile, "apps/z": one("test", { appliedAt: "2026-01-02" }) } });
    await page.goto("/");
    await mouseDrag(page, col(page, "test").locator(".card"), col(page, "beworben"));
    await expect.poll(() => patches[0]?.patch.phase).toBe("beworben");
    expect(patches[0].patch.appliedAt).toBeUndefined();
  });

  test("Speichern scheitert: Karte geht zurück", async ({ page }) => {
    await mockBackend(page, { docs: many });
    await page.route("**/rpc/doc_update", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"x"}' }));
    await page.goto("/");
    await mouseDrag(page, col(page, "beworben").locator(".card"), col(page, "angebot"));
    await expect(page.locator("#toast")).toContainText("Could not save");
    await expect(col(page, "beworben").locator(".card")).toContainText("Einzel AG");
    await expect(col(page, "angebot").locator(".empty")).toBeVisible();
  });
});

const touch = async (page, context) => {
  const cdp = await context.newCDPSession(page);
  const send = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [p] : [] });
  return {
    async start(loc) { this.p = await mid(loc); await send("touchStart", this.p); },
    async pick(loc) { this.p = await mid(loc); await send("touchStart", this.p); await page.waitForTimeout(450); },
    async to(b) { const a = this.p; for (let i = 1; i <= 12; i++) await send("touchMove", { x: a.x + ((b.x - a.x) * i) / 12, y: a.y + ((b.y - a.y) * i) / 12 }); this.p = b; },
    end: () => send("touchEnd"),
  };
};
const seven = { ...profile };
for (let i = 1; i <= 7; i++) seven[`apps/s${i}`] = one("merkliste", { company: `Firma ${i}`, lastMove: day });

for (const [name, viewport] of Object.entries({ hoch: { width: 820, height: 1180 }, quer: { width: 1180, height: 820 }, "quer groß": { width: 1366, height: 1024 } })) {
  test.describe(`iPad ${name}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });
    test("halten und ziehen, am Rand scrollt das Board mit", async ({ page, context }) => {
      const { patches } = await mockBackend(page, { docs: seven });
      await page.goto("/");
      const card = col(page, "merkliste").locator(".card[data-open]");
      await expect(card).toContainText("Firma 1");
      await card.scrollIntoViewIfNeeded();
      const t = await touch(page, context);
      await t.pick(card); // nur halten und loslassen: nichts passiert
      await expect(page.locator(".dragghost")).toHaveCount(1);
      await t.end();
      await clean(page);
      await expect(page.locator("#scrim.on")).toHaveCount(0);

      await t.pick(card);
      await t.to(await mid(col(page, "beworben")));
      await expect(col(page, "beworben")).toHaveClass(/dropon/);
      await shot(page, `drag-ipad-${viewport.width}`);
      await t.end();
      await expect(col(page, "beworben").locator(".card")).toContainText("Firma 1");
      await clean(page);

      await t.pick(card);
      if (viewport.width <= 1100) {
        const y = t.p.y;
        await t.to({ x: viewport.width - 24, y });
        await expect.poll(() => page.locator("#board").evaluate((b) => b.scrollWidth - b.clientWidth - b.scrollLeft)).toBeLessThan(2);
      }
      await t.to(await mid(col(page, "angebot")));
      await t.end();
      await expect(col(page, "angebot").locator(".card")).toContainText("Firma 2");
      await clean(page);
      expect(patches.map((p) => p.patch.phase)).toEqual(["beworben", "angebot"]);
      await expect(page.locator("#scrim.on")).toHaveCount(0);
    });
  });
}

test.describe("Handy", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("halten zeigt die Phasen, Wischen scrollt, Tippen öffnet", async ({ page, context }) => {
    const { patches } = await mockBackend(page, { docs: seven });
    await page.goto("/"); await tab(page, "pipeline");
    const row = page.locator('#board .mrow:has-text("Firma 1")');
    await expect(row).toBeVisible();
    const t = await touch(page, context);
    for (const k of ["anschreiben", "beworben", "test", "interviews", "angebot", "absage"]) {
      await row.scrollIntoViewIfNeeded();
      await t.pick(row);
      const target = page.locator(`.dropt[data-drop="${k}"]`);
      await t.to(await mid(target));
      await expect(target).toHaveClass(/dropon/);
      if (k === "test") await shot(page, "drag-handy");
      await t.end();
      await expect(page.locator("#toast")).toContainText(`Moved to ${NAMES[k]}`);
      await clean(page);
      if (k === "absage") { await expect(row).toHaveCount(0); await page.locator("[data-mtab=absage]").tap(); }
      else if (k === "anschreiben") { await expect(row).toHaveCount(0); await page.locator("[data-mtab=active]").tap(); }
      await expect(page.locator(`#board [data-phase="${k}"]`)).toContainText("Firma 1");
    }
    expect(patches.map((p) => p.patch.phase)).toEqual(["anschreiben", "beworben", "test", "interviews", "angebot", "absage"]);
    await page.addStyleTag({ content: "body{min-height:2400px}" });
    const y0 = await page.evaluate(() => scrollY);
    await t.start(row);
    await t.to({ x: t.p.x, y: t.p.y - 200 });
    await t.end();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y0 + 50);
    await clean(page);
    await row.tap();
    await expect(page.locator("#scrim.on")).toHaveCount(1);
  });
});
