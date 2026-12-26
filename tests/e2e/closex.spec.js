// Das Schließen-X sitzt in jedem Fenster an derselben Stelle und ist gleich groß: gleich weit vom oberen und rechten Rand,
// nichts liegt darunter. Die Regel dazu steht an einer Stelle, am Ende von web/css/ds.css. Neue Fenster hier eintragen.
import { test, expect } from "@playwright/test";
import { mockBackend, APPS } from "./helpers.js";

const day = new Date().toISOString().slice(0, 10);
const round = { name: "Fachgespräch", state: "open", prep: { facts: { date: day }, status: "open", topics: [] } };
const docs = {
  ...APPS,
  "apps/a3": { ...APPS["apps/a3"], company: "Gamma SE mit einem ziemlich langen Firmennamen", rounds: [round] },
  "apps/r1": { company: "Nein AG", position: "Analyst", phase: "absage", lastMove: "2026-01-05", rounds: [] },
  "meta/profile": { name: "Test Nutzer", done: true, search: { pick: { areas: ["fin"] } } },
};
for (let i = 0; i < 6; i++) docs[`radar/n${i}`] = { stelle: `Analyst ${i}`, firma: `Radar ${i}`, score: 80, status: "Neu", gefundenAm: day };

// Module genau so laden wie die App (mit ?v=), sonst entsteht eine zweite Instanz
const call = (page, file, fn, ...args) => page.evaluate(async ([file, fn, args]) => {
  const url = performance.getEntriesByType("resource").map((r) => r.name).find((n) => n.split("?")[0].endsWith(file));
  (await import(url))[fn](...args);
}, [file, fn, args]);

const WINDOWS = {
  "Job": (p) => call(p, "features/detail.js", "openDetail", "a1"),
  "Job Unterlagen": async (p) => { await call(p, "features/detail.js", "openDetail", "a1"); await p.locator("#drawer [data-dt=docs]").click(); },
  "Files": (p) => call(p, "features/files.js", "openFiles"),
  "Job radar": (p) => call(p, "features/radar.js", "openRadar"),
  "Job radar Durchsicht": async (p) => { await call(p, "features/radar.js", "openRadar"); await call(p, "features/radar.js", "radarReview"); },
  "Stories": (p) => call(p, "features/stories.js", "openStories"),
  "Story neu": (p) => call(p, "features/stories.js", "openStories", null, "new"),
  "Mental math": (p) => call(p, "features/math.js", "openMath"),
  "Rejections": (p) => call(p, "features/board.js", "openArchive"),
  "Save a new job": (p) => call(p, "features/board.js", "openNew"),
  "Stelle von Hand": (p) => call(p, "features/manual.js", "openManual"),
  "Settings Account": (p) => call(p, "js/settings.js", "openSettings", "account"),
  "Settings Job search": (p) => call(p, "js/settings.js", "openSettings", "jobs"),
  "Settings Extras": (p) => call(p, "js/settings.js", "openSettings", "google"),
  "Settings Unterseite": async (p) => { await call(p, "js/settings.js", "openSettings", "account"); await p.locator("#stDrawer button", { hasText: "Delete data or account" }).click(); },
  "Interview Vorbereitung": (p) => call(p, "features/prep.js", "openPrep", "a3", 0),
  "Interview Briefing": (p) => call(p, "features/prep.js", "openBriefing", "a3", 0),
  "Kleines Fenster": (p) => call(p, "core/ui.js", "dialog", "Rewrite the cover letter with a much longer title", "Gamma SE"),
};

const measure = (page) => page.evaluate(() => {
  const d = document.querySelector("#stDrawer") || document.querySelector("#drawer"), all = [...d.querySelectorAll('button[aria-label="Close"]')].filter((b) => b.offsetWidth);
  if (all.length !== 1) return { count: all.length };
  const x = all[0], b = x.getBoundingClientRect(), r = d.getBoundingClientRect(), bad = [];
  // alles andere Anklickbare und jeder Text im Fenster bleibt neben dem X
  for (const e of d.querySelectorAll("button, a, input, select, h2, .note, nav span")) {
    if (e === x || !e.offsetWidth || getComputedStyle(e).visibility === "hidden") continue;
    const range = document.createRange(); range.selectNodeContents(e);
    for (const q of e.matches("h2, .note, span") ? range.getClientRects() : [e.getBoundingClientRect()])
      if (q.left < b.right - 0.5 && q.right > b.left + 0.5 && q.top < b.bottom - 0.5 && q.bottom > b.top + 0.5) bad.push((e.id || e.tagName) + " " + e.textContent.slice(0, 30));
  }
  if (!document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('button[aria-label="Close"]')) bad.push("X verdeckt");
  return { top: Math.round(b.top - r.top), right: Math.round(r.right - b.right), w: Math.round(b.width), h: Math.round(b.height), bad };
});

for (const [width, height, inset] of [[1440, 900, 27], [800, 900, 27], [390, 844, 19]]) {
  test(`Schließen-X an derselben Stelle bei ${width}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await mockBackend(page, { docs });
    await page.goto("/");
    await expect(page.locator("#board [data-open]").first()).toBeAttached();
    const got = {}, want = {};
    // am Handy sind die großen Fenster Seiten mit Zurück-Pfeil, ein X haben dort nur die kleinen
    const names = width > 700 ? Object.keys(WINDOWS) : ["Save a new job", "Stelle von Hand", "Kleines Fenster"];
    for (const name of names) {
      await WINDOWS[name](page);
      await expect(page.locator(`${name.startsWith("Settings") ? "#stDrawer" : "#drawer"} button[aria-label="Close"]`).first(), name).toBeVisible();
      await page.waitForTimeout(150);
      got[name] = await measure(page);
      want[name] = { top: inset, right: inset, w: 40, h: 40, bad: [] };
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/x-${width}-${name.replace(/ /g, "-")}.png` });
      if (name.startsWith("Settings")) await call(page, "js/settings.js", "closeSettings");
      else await call(page, "core/ui.js", "closeDetail");
      await expect(page.locator("#scrim.on, #stScrim")).toHaveCount(0);
    }
    expect(got).toEqual(want);
    expect(errors).toEqual([]);
  });
}
