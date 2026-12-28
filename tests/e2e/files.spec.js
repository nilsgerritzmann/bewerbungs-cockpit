import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { APPS, mockBackend } from "./helpers.js";

// index.html lädt alle Module vorab (Block "preload", schreibt scripts/release.sh).
// Fehlt dort eine Datei, kommt sie erst spät, steht eine zu viel darin, lädt sie umsonst.
test("Vorab geladen wird genau, was die App braucht", () => {
  const html = fs.readFileSync("web/index.html", "utf8"), used = new Set();
  const read = (url) => {
    if (used.has(url)) return;
    used.add(url);
    const file = url.split("?")[0], js = fs.readFileSync("web/" + file, "utf8");
    for (const m of file.startsWith("vendor/") ? [] : js.matchAll(/^\s*(?:import|export)\s[^;"']*?from\s*["'](\.[^"']+)["']/gm)) read(path.posix.join(path.posix.dirname(file), m[1]));
  };
  for (const m of html.matchAll(/<script type="module" src="([^"]+)"/g)) read(m[1]);
  expect([...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]).sort()).toEqual([...used].sort());
});

test("Beim Start geht nichts an fremde Server, und die Dokumente kommen in einer Abfrage", async ({ page }) => {
  const seen = [];
  page.on("request", (r) => seen.push(r.url()));
  await mockBackend(page, { docs: { "meta/profile": { name: "Test", done: true }, ...APPS } });
  await page.goto("/");
  await expect(page.locator("#board .card").first()).toBeVisible();
  await page.waitForTimeout(500);
  const own = new URL(page.url()).origin;
  expect(seen.filter((u) => !u.startsWith(own) && !/^(data|blob):|\.supabase\.co\//.test(u))).toEqual([]);
  expect(seen.filter((u) => /documents\?.*[?&]or=/.test(u) && !u.includes("events")).length).toBe(1);
});
