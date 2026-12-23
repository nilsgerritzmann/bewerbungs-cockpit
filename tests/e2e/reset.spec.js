import { test, expect } from "@playwright/test";
import { mockBackend, fakeSession, APPS } from "./helpers.js";

// "Passwort vergessen": Link anfordern und nach der Rückkehr aus der Mail ein neues Passwort setzen. Alles gemockt.
const DOCS = { ...APPS, "meta/profile": { name: "Test Nutzer", done: true } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u2", exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
const LINK = `/#access_token=${jwt}&expires_in=3600&refresh_token=r1&token_type=bearer&type=recovery`;
const user = { ...fakeSession().user, id: "u2", email: "reset@example.com" };

async function mockAuth(page, { recover, put, get } = {}) {
  const seen = { recover: [], put: [] };
  await page.route("**/auth/v1/**", (route) => {
    const req = route.request(), url = new URL(req.url());
    const send = ([status, body]) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.endsWith("/recover")) { seen.recover.push({ ...req.postDataJSON(), redirect: url.searchParams.get("redirect_to") }); return send(recover || [200, {}]); }
    if (url.pathname.endsWith("/user") && req.method() === "PUT") { seen.put.push(req.postDataJSON().password); return send(put || [200, user]); }
    if (url.pathname.endsWith("/user")) return send(get || [200, user]);
    if (url.pathname.endsWith("/logout")) return route.fulfill({ status: 204, body: "" });
    return send([400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }]);
  });
  return seen;
}
const page$ = (page) => page.locator("#loginPage");

test("Forgot password schickt den Link an die eingegebene Adresse", async ({ page }) => {
  await mockBackend(page, { signedIn: false });
  const seen = await mockAuth(page);
  await page.goto("/");
  await page.getByLabel("Email").fill("reset@example.com");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("reset@example.com");
  await expect(page.getByLabel("Password", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page$(page)).toContainText("a link is on its way");
  expect(seen.recover).toHaveLength(1);
  expect(seen.recover[0].email).toBe("reset@example.com");
  expect(seen.recover[0].redirect).toBe(new URL("/", page.url()).href);
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
});

test("zu viele Mails: verständliche Meldung, Knopf bleibt nutzbar", async ({ page }) => {
  await mockBackend(page, { signedIn: false });
  await mockAuth(page, { recover: [429, { code: 429, error_code: "over_email_send_rate_limit", msg: "For security purposes" }] });
  await page.goto("/");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.getByLabel("Email").fill("reset@example.com");
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page$(page)).toContainText("Too many emails right now");
  await expect(page.getByRole("button", { name: "Send link" })).toBeEnabled();
});

test("Link aus der Mail: prüft die Eingabe, speichert und meldet an", async ({ page }) => {
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await mockBackend(page, { signedIn: false, docs: DOCS });
  const seen = await mockAuth(page);
  await page.goto(LINK);
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  expect(page.url()).not.toContain("access_token");
  await expect(page.getByLabel("Email")).toHaveValue("reset@example.com");
  const save = page.getByRole("button", { name: "Save password" });
  await page.getByLabel("New password").fill("kurz"); await page.getByLabel("Repeat password").fill("kurz"); await save.click();
  await expect(page$(page)).toContainText("Use at least 8 characters");
  await page.getByLabel("New password").fill("test-passwort-1"); await page.getByLabel("Repeat password").fill("test-passwort-2"); await save.click();
  await expect(page$(page)).toContainText("The passwords do not match");
  expect(seen.put).toEqual([]);
  await page.getByLabel("Repeat password").fill("test-passwort-1"); await save.click();
  await expect(page$(page)).toHaveCount(0);
  await expect(page.locator('[data-col="beworben"] .card')).toContainText("Acme");
  await expect(page.getByText("Your new password is saved")).toBeVisible();
  expect(seen.put).toEqual(["test-passwort-1"]);
  expect(errors).toEqual([]);
});

test("gleiches Passwort wie vorher wird erklärt", async ({ page }) => {
  await mockBackend(page, { signedIn: false });
  await mockAuth(page, { put: [422, { code: 422, error_code: "same_password", msg: "New password should be different" }] });
  await page.goto(LINK);
  await page.getByLabel("New password").fill("test-passwort-1"); await page.getByLabel("Repeat password").fill("test-passwort-1");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page$(page)).toContainText("Choose a password you have not used before");
  await expect(page.getByRole("button", { name: "Save password" })).toBeEnabled();
});

test("ein schon angemeldetes Konto bleibt unberührt, bis gespeichert wird", async ({ page }) => {
  await mockBackend(page, { docs: DOCS });
  await mockAuth(page);
  await page.goto(LINK);
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page$(page)).toBeVisible(); // die alte Sitzung startet die App nicht
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.locator('[data-col="beworben"] .card')).toContainText("Acme"); // altes Konto noch da
});

for (const [name, url, get] of [
  ["abgelaufener Link", "/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid", undefined],
  ["ungültige Sitzung im Link", LINK, [403, { code: 403, error_code: "bad_jwt", msg: "invalid JWT" }]],
]) {
  test(`${name}: Hinweis und neuer Link möglich`, async ({ page }) => {
    await mockBackend(page, { signedIn: false });
    await mockAuth(page, { get });
    await page.goto(url);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page$(page)).toContainText("This link no longer works");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByRole("button", { name: "Send link" })).toBeVisible();
  });
}
