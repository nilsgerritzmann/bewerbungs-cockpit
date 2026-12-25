import { test, expect } from "@playwright/test";
import { mockBackend } from "./helpers.js";

// Die App bringt den Schlüssel selbst mit, in den Settings gibt es dazu nichts einzustellen.
test("Settings have no AI tab", async ({ page }) => {
  await mockBackend(page, { docs: { "meta/profile": { name: "Test", done: true } } });
  await page.goto("/");
  await page.locator("#setupBtn").click();
  await expect(page.locator("#stDrawer .stnav button")).toHaveText(["Profile", "Job search", "Google", "Account"]);
  await expect(page.locator("#stDrawer")).not.toContainText(/Gemini key|AI key|AI is included/i);
  for (const t of ["Job search", "Google", "Account"]) { await page.locator("#stDrawer").getByRole("tab", { name: t }).click(); await expect(page.locator("#stDrawer .ptp:visible")).toHaveCount(1); }
});

// Für die Verbrauchsmessung sagt jeder Aufruf, wofür er ist und zu welcher Stelle er gehört.
test("an AI call for a job names the kind and the job", async ({ page }) => {
  const seen = [];
  const job = { title: "Trainee", company: "Acme AG", location: "Berlin", intro: "Wir suchen dich für unser Team.", sections: [{ head: "Aufgaben", items: ["Du unterstützt das Controlling"] }] };
  const p1 = { company: "Acme", position: "Being filled in", link: "https://example.com/job/1", phase: "merkliste", prio: "B", pending: true, events: [] };
  await mockBackend(page, {
    docs: { "meta/profile": { name: "Test", done: true }, "apps/p1": p1 },
    google: async ({ tool, input }) => (tool === "web_fetch" && input.raw === "only" ? { results: [{ job, via: "direct" }] } : undefined),
    gemini: async (b) => { seen.push(b.use); return "{}"; },
  });
  await page.goto("/");
  await expect.poll(() => seen[0], { timeout: 10_000 }).toEqual({ kind: "job", job: "p1", run: expect.any(String) });
});
