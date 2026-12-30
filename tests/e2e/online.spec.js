import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

// Online-Check: entscheidet ohne KI aus Status, Ablaufdatum, Hinweistexten und Weiterleitung.
const TODAY = new Date().toISOString().slice(0, 10);
const app = (company, link) => ({ company, tab: company, position: "Analyst", phase: "merkliste", prio: "B", link, lastMove: TODAY, events: [], rounds: [] });
const DOCS = {
  "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } },
  "apps/b1": app("Weg AG", "https://example.com/jobs/1001"),
  "apps/b2": app("Alt GmbH", "https://example.com/jobs/1002"),
  "apps/b3": app("Offen SE", "https://example.com/jobs/1003"),
  "apps/b4": app("Umleitung AG", "https://example.com/jobs/1004"),
  "apps/b5": app("Besetzt AG", "https://example.com/jobs/1005"),
};
const LONG = "Wir suchen Verstärkung im Controlling. ".repeat(20);
const CHECKS = {
  "https://example.com/jobs/1001": { status: 404 },
  "https://example.com/jobs/1002": { status: 200, valid_through: "2020-01-31", text: LONG },
  "https://example.com/jobs/1003": { status: 200, valid_through: "2099-01-01", text: LONG },
  "https://example.com/jobs/1004": { status: 200, redirected: true, final_url: "https://example.com/jobs", text: LONG },
  "https://example.com/jobs/1005": { status: 200, text: LONG + " Die Stelle ist besetzt." },
};

test("Online-Check: erkennt entfernte Anzeigen ohne Gemini", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  let ai = 0; const modes = [];
  const { patches } = await mockBackend(page, {
    docs: DOCS,
    google: async ({ server, tool, input }) => {
      if (server === "Parallel Search" && tool === "web_fetch") { modes.push(input.raw); return { checks: input.urls.map((u) => ({ url: u, ...CHECKS[u] })) }; }
      if (tool === "list_events") return { items: [] };
      return undefined;
    },
    gemini: async () => { ai++; return "{}"; },
  });
  await page.addInitScript(() => localStorage.setItem("cockpit-mail-last-3", String(Date.now())));
  await page.goto("/");
  await page.locator("#radarBtn").click();
  await page.locator("#rChk").click();
  await expect(page.locator("#toast")).toContainText("4 gone", { timeout: 10_000 });
  const off = patches.filter((p) => p.patch.postingOffline).map((p) => p.path).sort();
  expect(off).toEqual(["apps/b1", "apps/b2", "apps/b4", "apps/b5"]);
  expect(modes).toEqual(["check"]);
  expect(ai).toBe(0);
  expect(errors).toEqual([]);
});
