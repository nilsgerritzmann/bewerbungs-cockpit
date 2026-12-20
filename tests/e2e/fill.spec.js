import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

// Sichert die Funktion „Neue Stelle per Link befüllen“ (fillPending, jobStructured, jobFetch) ab.
const TODAY = new Date().toISOString().slice(0, 10);
const PENDING = {
  "apps/p1": { company: "example.com", tab: "example.com", position: "Being filled in", location: "", link: "https://example.com/job/1", category: "Trainee", prio: "B", phase: "merkliste", pending: true, next: "", lastMove: TODAY, createdAt: TODAY, events: [], rounds: [], docs: [] },
  "meta/profile": { name: "Test Nutzer", done: true },
};

test("Befüllen: schneller Weg ohne KI trägt Firma, Stelle, Ort, Kategorie und Anzeige ein", async ({ page }) => {
  const { patches, calls } = await mockBackend(page, {
    docs: PENDING,
    google: async ({ server, tool, input }) => {
      if (server === "Parallel Search" && tool === "web_fetch" && input.raw === "only") {
        return { results: [{ job: {
          title: "Werkstudent Data Analyst (m/w/d)", company: "Acme AG", location: "Berlin", intro: "Wir suchen Verstärkung.",
          sections: [{ head: "Aufgaben", items: ["Daten auswerten"] }, { head: "Kontakt", items: ["Max Mustermann"] }],
        } }] };
      }
      return undefined;
    },
  });
  await page.goto("/");
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch, { timeout: 10_000 }).toBeTruthy();
  const { path, patch } = patches.find((p) => p.patch.pending === false);
  expect(path).toBe("apps/p1");
  expect(patch).toMatchObject({ pending: false, company: "Acme", tab: "Acme", position: "Werkstudent Data Analyst (m/w/d)", location: "Berlin", category: "Werkstudent", contact: "Max Mustermann" });
  expect(patch.job.sections).toHaveLength(2);
  expect(patch.job.src).toBe("https://example.com/job/1");
  await expect(page.locator("#toast")).toContainText("Filled in: Acme");
  expect(calls.some((c) => c.includes("/functions/v1/gemini"))).toBe(false); // schneller Weg braucht keine KI
});

test("Befüllen: nicht lesbare Seite endet kontrolliert mit Hinweis statt Absturz", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { patches } = await mockBackend(page, { docs: PENDING, google: async () => ({ results: [] }) });
  await page.goto("/");
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch, { timeout: 10_000 }).toBeTruthy();
  expect(patches.find((p) => p.patch.pending === false).patch.position).toMatch(/^Not found: page could not be read/); // nennt jetzt den Grund (main ab 1.3.19)
  await expect(page.locator("#toast")).toContainText("Could not fill in: page could not be read");
  expect(errors).toEqual([]);
});
