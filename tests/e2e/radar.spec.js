import { test, expect } from "@playwright/test";
import { mockBackend, tab } from "./helpers.js";

// Job radar: beim Öffnen füllt der Server neue Stellen nach, danach wird gewischt.
const day = new Date().toISOString().slice(0, 10);
const job = (n, o = {}) => ({ stelle: `Trainee Controlling ${n} (m/w/d)`, firma: `Muster ${n} GmbH`, ort: "Hamburg, Munich and 1 more", score: 90 - n, status: "Neu", kategorie: "Traineeprogramm", link: "https://example.com/jobs/" + n, einschaetzung: "+ Your controlling internship matches the first rotation − Asks for French, which your CV does not mention", gefundenAm: day, quelle: "Career site", ...o });
const shot = (page, n) => (process.env.SHOT ? page.screenshot({ path: `${process.env.SHOT}/${n}.png` }) : null);
async function open(page, { width = 1440, docs = {}, radar }) {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
  const be = await mockBackend(page, { docs: { "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } }, ...docs }, radar });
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

const ask = (page) => page.getByRole("dialog", { name: "Job radar" }), act = (page, a, v) => ask(page).locator(`[data-a="${a}"]${v ? `[data-v="${v}"]` : ""}`);
for (const width of [1440, 390]) test(`Vor dem ersten Start kommen die Fragen, vorher wird nichts gesucht (${width})`, async ({ page }) => {
  let calls = 0;
  const { errors, sets } = await open(page, { width, docs: { "meta/profile": { name: "Test Nutzer", text: "CV", done: true }, "radar/x1": job(1) }, radar: async (docs) => { calls++; docs["radar/job-2"] = job(2); return { state: "ok", added: 1 }; } });
  await expect(ask(page).getByText("Answer these questions first")).toBeVisible(); await expect(page.locator(width > 700 ? "#radarN" : "#mRadarN")).toBeHidden(); await expect(ask(page).getByRole("tab")).toHaveCount(0); await shot(page, "fragen-" + width);
  await act(page, "next").click(); await expect(ask(page).getByText("Pick at least one area")).toBeVisible(); await expect(ask(page).getByText("What do you want to do")).toBeVisible(); await shot(page, "fragen-leer-" + width);
  // Schließen startet nichts, beim nächsten Öffnen kommen die Fragen wieder
  await ask(page).getByRole("button", { name: width > 700 ? "Close" : "Back", exact: true }).first().click(); await expect(ask(page)).toHaveCount(0); expect(calls).toBe(0);
  await (width < 700 ? tab(page, "radar") : page.locator("#radarBtn").click());
  await act(page, "area", "fin").click(); for (let i = 0; i < 3; i++) await act(page, "next").click();
  await expect(ask(page).getByText("Did we get you right")).toBeVisible(); await shot(page, "fragen-ende-" + width); expect(calls).toBe(0);
  await act(page, "save").click(); await expect(ask(page)).toHaveCount(0);
  if (width > 700) await expect(page.locator(".rrow")).toHaveCount(2); else await expect(page.locator("#rCard")).toBeVisible(); // am Handy liegt die erste Karte schon da
  await expect.poll(() => calls).toBe(1);
  const p = sets.filter((x) => x.path === "meta/profile").at(-1).data; expect(p.search.pick.areas).toEqual(["fin"]); expect(p.text).toBe("CV");
  // Danach geht das Radar direkt auf
  if (width > 700) { await page.locator("#rX").click(); await page.locator("#radarBtn").click(); await expect(page.locator(".rrow")).toHaveCount(2); }
  expect(errors).toEqual([]);
});
test("Alte Freitexte allein reichen nicht, sie sind aber schon übernommen", async ({ page }) => {
  let calls = 0;
  await open(page, { docs: { "meta/profile": { name: "Test Nutzer", done: true, search: { roles: "Controlling", locations: "Hamburg" } } }, radar: async () => { calls++; return { state: "ok", added: 0 }; } });
  await expect(ask(page).getByText("We carried over what you wrote before")).toBeVisible(); expect(calls).toBe(0); await shot(page, "fragen-alt");
  await page.getByRole("button", { name: "Start job radar" }).click(); await expect(page.locator("#drawer").getByText("All reviewed")).toBeVisible(); expect(calls).toBe(1);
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
