import { test, expect } from "@playwright/test";
import { mockBackend, tab } from "./helpers.js";

// Land der Stelle: Anzeige, Eingabe von Hand, Befüllen per Link und Nachtragen bei alten Stellen.
const TODAY = new Date().toISOString().slice(0, 10);
const job = (company, location, x = {}) => ({ company, tab: company, position: "Analyst", location, link: "https://example.com/" + company, category: "Trainee", prio: "B", phase: "merkliste", next: "", lastMove: TODAY, createdAt: TODAY, events: [], rounds: [], docs: [], job: { title: "Analyst", location, intro: "Hello.", sections: [{ head: "Tasks", items: ["Analyse data"] }], at: "2026-12-01T10:00:00Z" }, ...x });
const PROFILE = { "meta/profile": { name: "Test Nutzer", done: true } };
const start = async (page, docs, opt = {}) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const m = await mockBackend(page, { docs: { ...docs, ...PROFILE }, ...opt });
  await page.goto("/");
  if (page.viewportSize().width <= 700) await tab(page, "pipeline"); await expect(page.locator("#board .card, #board .mrow, #board .empty").first()).toBeVisible();
  return { ...m, errors };
};
const isLand = (b) => b.body.contents[0].parts[0].text.startsWith("Bestimme für jede Stelle das Land");

test("Alte Stellen: bekannte Orte ohne KI, der Rest in einem gebündelten Aufruf, Vorhandenes bleibt", async ({ page }) => {
  const prompts = [];
  const { patches, errors } = await start(page, {
    "apps/a": job("Alpha", "Berlin"), "apps/b": job("Beta", "Erkrath", { phase: "beworben" }), "apps/c": job("Gamma", "Wels", { phase: "absage" }),
    "apps/d": job("Delta", "Erkrath", { country: "Austria" }), "apps/e": job("Epsilon", "Berlin", { country: "" }), "apps/f": job("Phi", "Nowhere"),
  }, { gemini: async (b) => { if (!isLand(b)) return undefined; const t = b.body.contents[0].parts[0].text; prompts.push(t);
    const L = JSON.parse(t.slice(t.indexOf("[{"))); return JSON.stringify(Object.fromEntries(L.map((x) => [x.nr, { Erkrath: "Germany", Wels: "Österreich" }[x.ort] || ""]))); } });
  const land = () => Object.fromEntries(patches.filter((p) => "country" in p.patch).map((p) => [p.path, p.patch.country]));
  await expect.poll(land).toEqual({ "apps/a": "Germany", "apps/b": "Germany", "apps/c": "Austria", "apps/f": "" });
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).not.toContain("Alpha");
  patches.filter((p) => "country" in p.patch).forEach((p) => expect(Object.keys(p.patch)).toEqual(["country"])); // nur das Land, sonst nichts
  expect(errors).toEqual([]);
});

test("Ohne Gemini-Antwort bleibt das Land offen und wird nicht leer gespeichert", async ({ page }) => {
  const { patches, errors } = await start(page, { "apps/a": job("Alpha", "Erkrath"), "apps/b": job("Beta", "Berlin") });
  await expect.poll(() => patches.filter((p) => "country" in p.patch).length).toBe(1);
  await page.waitForTimeout(2000);
  expect(patches.filter((p) => "country" in p.patch)).toEqual([{ path: "apps/b", patch: { country: "Germany" } }]);
  expect(errors).toEqual([]);
});

for (const [name, size] of [["Desktop", { width: 1440, height: 900 }], ["Handy", { width: 390, height: 844 }]])
  test(`Land steht auf der Karte und in den Details (${name})`, async ({ page }) => {
    await page.setViewportSize(size);
    await start(page, { "apps/a": job("Alpha", "Weissenhorn, DE, 89264", { country: "Germany" }) });
    await expect(page.locator('[data-open="a"]')).toContainText("Weissenhorn, Germany");
    await page.locator('[data-open="a"]').click();
    await expect(page.locator("#dSub")).toHaveText("Analyst · Weissenhorn, Germany · Trainee");
    await expect(page.locator("#dJob")).toContainText("Weissenhorn, Germany");
  });

test("Formular: das Land folgt dem Ort, Eingetipptes bleibt und wird vereinheitlicht", async ({ page }) => {
  const { patches, sets, errors } = await start(page, { "apps/a": job("Alpha", "Berlin", { country: "Germany" }) });
  await page.locator("#newBtn").click(); await page.getByRole("button", { name: "Enter manually" }).click();
  await page.locator("#mC").fill("Neu"); await page.locator("#mP").fill("Analyst");
  await page.locator("#mO").fill("Vienna"); await expect(page.locator("#mN")).toHaveValue("Austria");
  await page.locator("#mO").fill("Erkrath"); await expect(page.locator("#mN")).toHaveValue("");
  await page.locator("#mN").fill("Deutschland"); await page.locator("#mO").fill("Zurich"); await expect(page.locator("#mN")).toHaveValue("Deutschland");
  await page.getByRole("button", { name: "Save to list" }).click();
  await expect.poll(() => sets.find((x) => x.path.startsWith("apps/neu-"))?.data).toMatchObject({ location: "Zurich", country: "Germany" });
  const edit = async () => { await page.locator("#dMore").click(); await page.getByRole("button", { name: "Edit job" }).click(); };
  await page.locator('[data-open="a"]').click(); await edit();
  await expect(page.locator("#mN")).toHaveValue("Germany");
  await page.locator("#mN").fill(""); await page.getByRole("button", { name: "Save", exact: true }).click(); // bewusst geleert bleibt leer
  await expect(page.locator("#dSub")).toHaveText("Analyst · Berlin · Trainee");
  await edit(); await page.locator("#mO").fill("Erkrath"); await page.getByRole("button", { name: "Save", exact: true }).click(); // neuer Ort, Land wird nachgetragen
  await expect.poll(() => patches.filter((p) => "country" in p.patch).map((p) => p.patch.country)).toEqual(["", null]);
  expect(errors).toEqual([]);
});

test("Befüllen per Link: Land aus den Daten der Anzeige, ohne KI", async ({ page }) => {
  const { patches, calls } = await start(page, { "apps/p": job("example.com", "", { pending: true, job: null, link: "https://example.com/job/1" }) }, {
    google: async ({ tool, input }) => (tool === "web_fetch" && input.raw === "only" ? { results: [{ job: { title: "Trainee", company: "Acme AG", location: "Linz an der Donau", country: "AT", intro: "We are looking for support.", sections: [{ head: "Tasks", items: ["Analyse data for the team"] }] } }] } : undefined) });
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch).toMatchObject({ location: "Linz an der Donau", country: "Austria" });
  expect(calls.some((c) => c.includes("/functions/v1/gemini"))).toBe(false);
});

test("Offenes Menü einer Stelle bleibt offen, wenn neue Daten das Fenster neu zeichnen", async ({ page }) => {
  await start(page, { "apps/a": job("Alpha", "Berlin", { country: "Germany" }) });
  await page.locator('[data-open="a"]').click();
  await page.locator("#dMore").click();
  const v = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => s.includes("app.js")).split("?v=")[1]);
  await page.evaluate(async (v) => (await import("/js/features/detail.js?v=" + v)).renderDetail(), v);
  await expect(page.getByRole("button", { name: "Edit job" })).toBeVisible();
});
