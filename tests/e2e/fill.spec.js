import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

// Sichert die Funktion „Neue Stelle per Link befüllen“ (fillPending, jobStructured, jobFetch) ab.
const TODAY = new Date().toISOString().slice(0, 10);
const PENDING = {
  "apps/p1": { company: "example.com", tab: "example.com", position: "Being filled in", location: "", link: "https://example.com/job/1", category: "Trainee", prio: "B", phase: "merkliste", pending: true, next: "", lastMove: TODAY, createdAt: TODAY, events: [], rounds: [], docs: [] },
  "meta/profile": { name: "Test Nutzer", done: true },
};

test("Befüllen: englische Anzeige trägt ohne KI Firma, Stelle, Ort, Kategorie und Anzeige ein", async ({ page }) => {
  const { patches, calls } = await mockBackend(page, {
    docs: PENDING,
    google: async ({ server, tool, input }) => {
      if (server === "Parallel Search" && tool === "web_fetch" && input.raw === "only") {
        return { results: [{ job: {
          title: "Werkstudent Data Analyst (m/w/d)", company: "Acme AG", location: "Berlin", intro: "We are looking for support.",
          sections: [{ head: "Your tasks", items: ["Analyse data for the team"] }, { head: "Contact", items: ["Max Mustermann"] }],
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
  await expect(page.locator("#toast")).toContainText("Filled in Acme");
  expect(calls.some((c) => c.includes("/functions/v1/gemini"))).toBe(false); // schneller Weg braucht keine KI
});

test("Befüllen: nicht lesbare Seite endet kontrolliert mit Hinweis statt Absturz", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { patches } = await mockBackend(page, { docs: PENDING, google: async () => ({ results: [] }) });
  await page.goto("/");
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch, { timeout: 10_000 }).toBeTruthy();
  expect(patches.find((p) => p.patch.pending === false).patch.position).toBe("Position not found, the page could not be read"); // der technische Grund steht nur in der Konsole
  await expect(page.locator("#toast")).toContainText("Could not fill in the job, the page could not be read");
  expect(errors).toEqual([]);
});

// Seite ohne strukturierte Daten: ein einziger Gemini-Aufruf liefert Felder und gegliederte Anzeige (vorher zwei Aufrufe).
const PAGE = "Nordson sucht für das Finance Leadership Development Program (Trainee) in Erkrath engagierte Absolventen. ".repeat(6);
const ALL = JSON.stringify({ company: "Nordson", position: "Finance Leadership Development Program Trainee", location: "Erkrath", category: "Sonstige", contact: "",
  intro: "Start your career at Nordson.", sections: [{ head: "Responsibilities", items: ["Rotations in controlling"] }, { head: "Contact", items: ["Anna Weber, HR"] }] });

test("Befüllen: Seite ohne Struktur braucht genau einen Gemini-Aufruf für Felder und Anzeige", async ({ page }) => {
  const prompts = [];
  const { patches } = await mockBackend(page, {
    docs: PENDING,
    google: async ({ server, tool, input }) => (server === "Parallel Search" && tool === "web_fetch" && input.raw === "only" ? { results: [{ url: input.urls[0], full_content: PAGE, excerpts: [PAGE] }] } : undefined),
    gemini: async (b) => { prompts.push(b.body.contents[0].parts[0].text); return ALL; },
  });
  await page.goto("/");
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch, { timeout: 10_000 }).toBeTruthy();
  const { patch } = patches.find((p) => p.patch.pending === false);
  expect(patch).toMatchObject({ company: "Nordson", position: "Finance Leadership Development Program Trainee", location: "Erkrath", category: "Trainee", contact: "Anna Weber, HR" });
  expect(patch.job.sections).toHaveLength(2);
  expect(patch.job).toMatchObject({ en: true }); // Original war Deutsch, die KI liefert Englisch
  await page.waitForTimeout(3000); // kein zweiter Aufruf durch das automatische Nachladen der Anzeige
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain(PAGE.slice(0, 60));
});

test("Befüllen: nicht direkt lesbare Seite liest Gemini selbst und antwortet gleich im JSON-Format", async ({ page }) => {
  const objectives = []; let ai = 0;
  const { patches } = await mockBackend(page, {
    docs: PENDING,
    google: async ({ server, tool, input }) => {
      if (server === "Parallel Search" && tool === "web_fetch" && input.raw === "only") return undefined; // direkt lesen scheitert
      if (server === "Parallel Search" && tool === "web_fetch") { objectives.push(input.objective); return { results: [{ url: input.urls[0], full_content: "```json\n" + ALL + "\n```" }] }; }
      return undefined;
    },
    gemini: async () => { ai++; return "{}"; },
  });
  await page.goto("/");
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch, { timeout: 10_000 }).toBeTruthy();
  expect(patches.find((p) => p.patch.pending === false).patch).toMatchObject({ company: "Nordson", category: "Trainee", job: { sections: [{ head: "Responsibilities" }, { head: "Contact" }] } });
  expect(objectives).toHaveLength(1);
  expect(objectives[0]).toContain('"sections"');
  await page.waitForTimeout(2000);
  expect(ai).toBe(0); // der einzige KI-Schritt lief in der Funktion google
});

test("Befüllen: ergibt der direkte Text keine Anzeige, wird die Seite einmal im Browser geladen", async ({ page }) => {
  const raws = [], prompts = [];
  const SHELL = "Cookies akzeptieren Anmelden Jobs suchen ".repeat(20);
  const { patches } = await mockBackend(page, {
    docs: PENDING,
    google: async ({ server, tool, input }) => {
      if (server !== "Parallel Search" || tool !== "web_fetch") return undefined;
      raws.push(input.raw);
      const render = input.raw === "render", t = render ? PAGE : SHELL;
      return { results: [{ url: input.urls[0], full_content: t, excerpts: [t], via: render ? "render" : "direct" }] };
    },
    gemini: async (b) => { const p = b.body.contents[0].parts[0].text; prompts.push(p); return p.includes(PAGE.slice(0, 60)) ? ALL : '{"missing":true}'; },
  });
  await page.goto("/");
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch, { timeout: 10_000 }).toBeTruthy();
  expect(patches.find((p) => p.patch.pending === false).patch).toMatchObject({ company: "Nordson", job: { sections: [{ head: "Responsibilities" }, { head: "Contact" }] } });
  expect(raws).toEqual(["only", "render"]);
  expect(prompts).toHaveLength(2);
});

test("Befüllen: schon im Browser geladene Seite wird nicht noch einmal geladen", async ({ page }) => {
  const raws = [];
  const { patches } = await mockBackend(page, {
    docs: PENDING,
    google: async ({ server, tool, input }) => {
      if (server !== "Parallel Search" || tool !== "web_fetch") return undefined;
      raws.push(input.raw);
      return { results: [{ url: input.urls[0], full_content: PAGE, excerpts: [PAGE], via: "render" }] };
    },
    gemini: async () => '{"missing":true}',
  });
  await page.goto("/");
  await expect.poll(() => patches.find((p) => p.patch.pending === false)?.patch, { timeout: 10_000 }).toBeTruthy();
  expect(patches.find((p) => p.patch.pending === false).patch.position).toBe("Position not found, the page shows no job ad");
  expect(raws).toEqual(["only"]);
});
