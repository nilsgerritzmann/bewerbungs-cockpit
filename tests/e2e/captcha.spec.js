// Captcha (Cloudflare Turnstile): ohne Schlüssel unsichtbar, mit Schlüssel geht jede Anmeldung mit frischem Nachweis hinaus.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { mockBackend } from "./helpers.js";

const CONFIG = fs.readFileSync(new URL("../../web/config.js", import.meta.url), "utf8");
// jeder render und reset liefert den nächsten Nachweis, wie das echte Feld nach und nach
const FAKE = "let n=0,cb;const next=()=>setTimeout(()=>cb('proof-'+(++n)),50);window.turnstile={render:(el,o)=>{cb=o.callback;next();return 'w'},reset:next};";
const setup = async (page, { key = true, script = FAKE } = {}) => {
  const sent = [], loaded = [];
  await mockBackend(page, { signedIn: false });
  if (key) await page.route("**/config.js*", (r) => r.fulfill({ contentType: "text/javascript", body: CONFIG.replace('CAPTCHA_SITE_KEY = ""', 'CAPTCHA_SITE_KEY = "test-key"') }));
  await page.route("https://challenges.cloudflare.com/**", (r) => { loaded.push(r.request().url()); return script ? r.fulfill({ contentType: "text/javascript", body: script }) : r.abort(); });
  await page.route("**/auth/v1/token**", (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 400, contentType: "application/json", body: '{"error":"invalid_grant","error_description":"Invalid login credentials","msg":"Invalid login credentials"}' }); });
  await page.route("**/auth/v1/recover**", (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ contentType: "application/json", body: "{}" }); });
  await page.goto("/");
  return { sent, loaded };
};
const signIn = async (page) => { await page.getByLabel("Email").fill("a@example.com"); await page.getByLabel("Password", { exact: true }).fill("test-passwort-1"); await page.getByRole("button", { name: "Sign in", exact: true }).click(); };

test("Captcha: ohne Schlüssel wird nichts geladen und nichts mitgeschickt", async ({ page }) => {
  const { sent, loaded } = await setup(page, { key: false });
  await signIn(page); await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].gotrue_meta_security?.captcha_token).toBeUndefined(); expect(loaded).toEqual([]);
});

test("Captcha: Anmeldung und Passwort-Link tragen je einen frischen Nachweis", async ({ page }) => {
  const { sent } = await setup(page);
  await signIn(page); await expect(page.getByText("Email or password is wrong")).toBeVisible();
  await signIn(page); await expect.poll(() => sent.length).toBe(2);
  await page.getByRole("button", { name: "Forgot password?" }).click(); await page.getByRole("button", { name: "Send link" }).click();
  await expect.poll(() => sent.length).toBe(3);
  const tokens = sent.map((s) => s.gotrue_meta_security.captcha_token);
  expect(new Set(tokens).size).toBe(3); for (const t of tokens) expect(t).toMatch(/^proof-\d+$/);
});

test("Captcha: lädt das Feld nicht, steht da, was zu tun ist, und nichts wird gesendet", async ({ page }) => {
  const { sent } = await setup(page, { script: null });
  await signIn(page); await expect(page.getByText("The security check did not load.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled(); expect(sent).toEqual([]);
});
