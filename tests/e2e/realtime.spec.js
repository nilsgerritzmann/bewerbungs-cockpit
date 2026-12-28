import { test, expect } from "@playwright/test";
import { APPS, fakeSession, mockBackend } from "./helpers.js";

// Änderungen kommen über einen gemeinsamen Kanal samt Inhalt an. Der Server ist hier nachgebaut (Phoenix-Protokoll von Supabase Realtime).
const UID = fakeSession().user.id;
async function open(page, docs = {}) {
  const joins = [], live = {};
  await page.routeWebSocket(/supabase\.co\/realtime/, (ws) => {
    ws.onMessage((raw) => {
      const m = JSON.parse(raw), [jr, ref, topic, event, payload] = Array.isArray(m) ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
      const send = (ev, p, r = null) => ws.send(JSON.stringify(Array.isArray(m) ? [jr, r, topic, ev, p] : { join_ref: jr, ref: r, topic, event: ev, payload: p }));
      if (event === "phx_join") {
        joins.push(topic);
        const changes = (payload.config?.postgres_changes || []).map((c, i) => ({ id: i + 1, ...c }));
        send("phx_reply", { status: "ok", response: { postgres_changes: changes } }, ref);
        live.push = (type, path, data, user_id = UID) => send("postgres_changes", { ids: [1], data: { schema: "public", table: "documents", type, commit_timestamp: "2026-12-28T01:00:00Z", errors: null,
          columns: [{ name: "user_id", type: "uuid" }, { name: "path", type: "text" }, { name: "data", type: "jsonb" }],
          ...(type === "DELETE" ? { old_record: { user_id, path } } : { record: { user_id, path, ...(data ? { data } : {}) } }) } });
        live.drop = () => ws.close();
      } else if (event !== "access_token") send("phx_reply", { status: "ok", response: {} }, ref);
    });
  });
  const all = { "meta/profile": { name: "Test", done: true }, ...APPS, ...docs };
  await mockBackend(page, { docs: all });
  await page.goto("/");
  await expect(page.locator("#board .card").first()).toBeVisible();
  await expect.poll(() => joins.length).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  // Abfragen des Live-Stands haben or=…, einzelne Dokumente liest die App mit path=eq.…
  const asked = [];
  page.on("request", (r) => { const or = r.url().includes("/rest/v1/documents") && new URL(r.url()).searchParams.get("or"); if (or) asked.push(or); });
  return { joins, live, all, asked, reads: () => asked.length };
}
const col = (page, k) => page.locator(`#board [data-col="${k}"]`);

test("Ein Kanal für alles: Ändern, Anlegen und Löschen auf einem anderen Gerät erscheinen ohne neue Abfrage", async ({ page }) => {
  const { joins, live, reads } = await open(page);
  expect(joins).toHaveLength(1);
  live.push("UPDATE", "apps/a2", { ...APPS["apps/a2"], company: "Beta Neu", phase: "beworben", prio: "A" });
  await expect(col(page, "beworben")).toContainText("Beta Neu");
  await expect(col(page, "merkliste").locator(".cnt")).toHaveText("0");
  live.push("INSERT", "apps/a9", { company: "Omega", phase: "angebot", prio: "B", lastMove: "2026-12-27" });
  await expect(col(page, "angebot")).toContainText("Omega");
  live.push("DELETE", "apps/a9");
  await expect(col(page, "angebot").locator(".cnt")).toHaveText("0");
  expect(reads()).toBe(0);
});

test("Löschungen fremder Konten ändern nichts, tiefere Pfade gehören nicht zur Sammlung", async ({ page }) => {
  const { live, reads } = await open(page);
  live.push("DELETE", "apps/a1", null, "00000000-0000-0000-0000-000000000099");
  live.push("INSERT", "apps/a1/note", { company: "Tief", phase: "angebot" });
  await page.waitForTimeout(400);
  await expect(col(page, "beworben")).toContainText("Acme AG");
  await expect(col(page, "angebot").locator(".cnt")).toHaveText("0");
  expect(reads()).toBe(0);
});

test("Kommt eine Meldung ohne Inhalt, liest die App nur diese Zeile", async ({ page }) => {
  const { live, all, asked } = await open(page);
  all["apps/a1"] = { ...APPS["apps/a1"], company: "Acme groß" };
  live.push("UPDATE", "apps/a1");
  await expect(col(page, "beworben")).toContainText("Acme groß");
  expect(asked).toEqual(['(path.eq."apps/a1")']);
});

test("Bleibt die Meldung zum eigenen Speichern aus, holt die App die Zeile selbst", async ({ page }) => {
  const { asked } = await open(page);
  await page.evaluate(() => window.S.db.doc("apps/a1").update({ company: "Acme selbst" }));
  await page.waitForTimeout(1000);
  expect(asked).toEqual([]);
  await expect(col(page, "beworben")).toContainText("Acme selbst", { timeout: 6000 });
  expect(asked[0]).toBe('(path.eq."apps/a1")'); // danach trägt die App selbst noch Länder nach
});

test("Nach einer Unterbrechung lädt die App alles einmal nach", async ({ page }) => {
  const { live, all, joins, reads } = await open(page);
  all["apps/a3"] = { ...APPS["apps/a3"], company: "Gamma später" };
  live.drop();
  await expect.poll(() => joins.length, { timeout: 15000 }).toBe(2);
  await expect(col(page, "interviews")).toContainText("Gamma später");
  expect(reads()).toBe(1);
});
