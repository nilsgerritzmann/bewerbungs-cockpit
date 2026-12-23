// Der Server hat die Sitzung beendet, der Browser hält das Token noch für gültig.
import { test, expect } from "@playwright/test";
import { mockBackend, fakeSession, APPS } from "./helpers.js";

const open = async (page, refresh) => {
  let renewed = false; const n = { refresh: 0 };
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test", done: true } }, google: () => (renewed ? { events: [] } : { __error: { error: "not_signed_in", status: 401 } }) });
  await page.route("**/auth/v1/token**", (r) => { n.refresh++; const [status, body] = refresh(); renewed = status === 200; return r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(body) }); });
  // Die Seite legt beim Neuladen sonst wieder eine Testsitzung an
  await page.addInitScript(() => { if (sessionStorage.getItem("seen")) for (const k of Object.keys(localStorage)) if (/auth-token/.test(k)) localStorage.removeItem(k); sessionStorage.setItem("seen", "1"); });
  await page.goto("/"); return n;
};
test("Beendete Sitzung führt zur Anmeldung statt zu stillen Fehlern", async ({ page }) => {
  await open(page, () => [400, { error_code: "refresh_token_not_found", code: 400, msg: "Invalid Refresh Token" }]);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});
test("Lässt sich die Sitzung erneuern, geht es ohne Anmeldung weiter", async ({ page }) => {
  const n = await open(page, () => [200, fakeSession()]);
  await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible(); await expect.poll(() => n.refresh).toBeGreaterThan(0);
  await page.waitForTimeout(800); await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible();
});
test("Lehnt Supabase das frische Token kurz ab, lädt die App von selbst nach", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test", done: true } } }); let n = 0;
  await page.route("**/rest/v1/documents**", (r) => (r.request().url().includes("apps") && n++ < 2 ? r.fulfill({ status: 401, contentType: "application/json", body: '{"message":"JWT"}' }) : r.fallback()));
  await page.goto("/"); await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible(); expect(n).toBeGreaterThan(2);
});
test("Sign out meldet nur dieses Gerät ab", async ({ page }) => {
  await mockBackend(page, { docs: { ...APPS, "meta/profile": { name: "Test", done: true } } }); let url = "";
  await page.route("**/auth/v1/logout**", (r) => { url = r.request().url(); return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: "" }); });
  await page.goto("/"); await expect(page.locator("#board .card, #board .mrow").first()).toBeVisible();
  await page.evaluate(async () => { const n = performance.getEntriesByType("resource").map((r) => r.name).find((x) => x.includes("/js/db.js")); (await import(n)).auth.signOut(); }); // not awaited, signing out reloads the page
  await expect.poll(() => url && new URL(url).searchParams.get("scope")).toBe("local");
});
