import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fakeSession, mockBackend, APPS } from "./helpers.js";

// Serves the same files a second time under /test/, like scripts/build-site.sh does on GitHub Pages
const underTest = (page) => page.route("**/test/**", async (route) => {
  const p = new URL(route.request().url()).pathname.replace(/^\/test\//, "") || "index.html";
  const type = { js: "text/javascript", css: "text/css", html: "text/html", svg: "image/svg+xml", png: "image/png" }[p.split(".").pop()] || "application/octet-stream";
  return route.fulfill({ contentType: type, body: await readFile("web/" + p) }).catch(() => route.abort());
});
const testSession = (page) => page.addInitScript((s) => localStorage.setItem("test-auth", JSON.stringify(s)), fakeSession());

test("live app has no test mark and uses the live functions", async ({ page }) => {
  const { calls } = await mockBackend(page, { docs: APPS });
  await page.goto("/");
  await expect(page.getByText("Acme AG").first()).toBeVisible();
  await expect(page.locator("#testMark")).toHaveCount(0);
  await expect.poll(() => calls.some((c) => c.includes("/functions/v1/"))).toBe(true);
  expect(calls.filter((c) => c.endsWith("-test"))).toEqual([]);
});

test("a live sign-in does not sign in the test version", async ({ page }) => {
  await mockBackend(page, { docs: APPS });
  await underTest(page);
  await page.goto("/test/");
  await expect(page.locator("#loginPage")).toBeVisible();
  await expect(page.locator("#testMark")).toBeVisible();
});

test("test version is marked and only calls the -test functions", async ({ page }) => {
  const { calls } = await mockBackend(page, { docs: APPS, signedIn: false });
  await underTest(page); await testSession(page);
  await page.goto("/test/");
  await expect(page.getByText("Acme AG").first()).toBeVisible();
  await expect(page.locator("#testMark")).toHaveText("Test version");
  await expect.poll(() => calls.some((c) => c.includes("/functions/v1/"))).toBe(true);
  expect(calls.filter((c) => c.includes("/functions/v1/") && !c.endsWith("-test"))).toEqual([]);
});
