import { test, expect } from "@playwright/test";
import { mockBackend, tab } from "./helpers.js";

// Job radar: beim Öffnen füllt der Server neue Stellen nach, danach wird gewischt.
const day = new Date().toISOString().slice(0, 10);
const job = (n, o = {}) => ({ stelle: `Trainee Controlling ${n} (m/w/d)`, firma: `Muster ${n} GmbH`, ort: "Hamburg, Munich and 1 more", score: 90 - n, status: "Neu", kategorie: "Traineeprogramm", link: "https://example.com/jobs/" + n, einschaetzung: "+ Your controlling internship matches the first rotation − Asks for French, which your CV does not mention", gefundenAm: day, quelle: "Career site", ...o });
const shot = (page, n) => (process.env.SHOT ? page.screenshot({ path: `${process.env.SHOT}/${n}.png` }) : null);
async function open(page, { width = 1440, docs = {}, radar }) {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
  const be = await mockBackend(page, { docs: { "meta/profile": { name: "Test Nutzer", done: true }, ...docs }, radar });
  await page.goto("/"); await (width < 700 ? tab(page, "radar") : page.locator("#radarBtn").click());
  return { errors, ...be };
}

for (const width of [1440, 390]) test(`Neue Stellen kommen beim Öffnen und lassen sich wischen (${width})`, async ({ page }) => {
  let go, calls = 0; const wait = new Promise((r) => (go = r));
  const { errors, sets, patches } = await open(page, { width, radar: async (docs) => {
    if (++calls > 1) return { state: "ok", added: 0 };
    await wait; for (const n of [1, 2]) docs["radar/job-" + n] = job(n); return { state: "ok", added: 2 };
  } });
  await expect(page.getByText("Looking for jobs")).toBeVisible(); await shot(page, "suche-" + width);
  go();
  if (width > 700) { await expect(page.locator(".rrow")).toHaveCount(2); await shot(page, "liste-" + width); await page.locator("[data-rrev]").click(); } // am Handy kommen gleich die Karten
  await expect(page.locator("#rCard")).toContainText("Your controlling internship matches the first rotation"); await expect(page.locator("#rCard .rlab.o")).toHaveText("Watch out"); await shot(page, "karte-" + width);
  await page.locator('[data-ract="save"]').click();
  await expect(page.locator("#rCard")).toContainText("Muster 2"); await page.locator('[data-ract="hide"]').click();
  await expect(page.getByText("New jobs come in about twice a week")).toBeVisible(); await shot(page, "fertig-" + width);
  expect(sets.find((s) => s.path === "apps/radar-job1").data.phase).toBe("merkliste");
  expect(patches.find((p) => p.path === "radar/job-2").patch.status).toBe("Nicht relevant");
  expect(calls).toBe(2); expect(errors).toEqual([]);
});

test("Ohne Angaben im Profil führt der Knopf dorthin", async ({ page }) => {
  await open(page, { radar: async () => ({ state: "profile", added: 0 }) });
  await expect(page.getByText("Tell us what you look for")).toBeVisible(); await shot(page, "profil");
  await page.getByRole("button", { name: "Open job search" }).click();
  await expect(page.getByText("What do you want to do")).toBeVisible();
});

test("Nicht eingerichtet und Fehler: vorhandene Einträge bleiben, leere Liste sagt es", async ({ page }) => {
  await open(page, { docs: { "radar/x1": job(1) }, radar: async () => ({ error: "shared_off", status: 503 }) });
  await expect(page.locator(".rrow")).toHaveCount(1); await expect(page.getByText("Looking for new jobs")).toHaveCount(0);
});
test("Fehler lässt sich wiederholen", async ({ page }) => {
  let n = 0;
  await open(page, { radar: async () => (n++ ? { error: "shared_off", status: 503 } : { error: "tool_error", status: 500 }) });
  await shot(page, "fehler"); await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("The search for new jobs is not switched on yet")).toBeVisible(); await shot(page, "aus");
});
