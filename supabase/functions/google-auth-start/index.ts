// Liefert dem angemeldeten Nutzer die Google-Anmelde-Adresse für die gewählten Dienste.
// Body: { returnTo: "https://…/", parts: ["calendar", "gmail", "drafts", "docs"], add?: true }  add nimmt einen Dienst dazu, die verbundenen bleiben.
// Nach der Rückkehr von Google: { finish: { code, state } } speichert die Verbindung, nur für das Konto, das sie gestartet hat.
import { cors, json, userIdFrom } from "../_shared/crypto.ts";
import { allowedReturn, dropTokens, loadTokens, redirectUri, saveTokens, signState, tokenRequest, verifyState } from "../_shared/google.ts";
import { narrows, wanted } from "../_shared/scopes.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  if (!clientId || !Deno.env.get("GOOGLE_CLIENT_SECRET")) return json({ error: "google_not_configured", message: "Google ist auf dem Server noch nicht eingerichtet." }, 501);

  const { returnTo, parts, add, finish: done } = await req.json().catch(() => ({}));
  if (done) return finish(uid, done);
  if (typeof returnTo !== "string" || !allowedReturn(returnTo)) return json({ error: "bad_return" }, 400);

  const old = await loadTokens(uid);
  const scopes = wanted(parts, add === true, old?.scope);
  if (!scopes.length) return json({ error: "bad_parts" }, 400);
  // Fällt ein Recht weg, vorher widerrufen. Sonst stünde es im Google-Konto des Nutzers weiter als erlaubt.
  if (add !== true && old && narrows(old.scope, scopes)) await dropTokens(uid, old);

  const state = await signState({ uid, returnTo });
  const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: scopes.join(" "),
    access_type: "offline",       // Refresh-Token
    prompt: "consent",            // erzwingt einen Refresh-Token auch bei erneuter Verbindung
    include_granted_scopes: "false", // das neue Token kann nur, was hier angefragt ist, keine früheren Rechte
    state,
  });
  return json({ url });
});

async function finish(uid: string, x: { code?: unknown; state?: unknown }): Promise<Response> {
  const st = await verifyState(String(x?.state ?? "")).catch(() => null);
  if (!st || st.uid !== uid || typeof x.code !== "string") return json({ error: "bad_state", message: "Please start the Google connection again" }, 400);
  const { ok, j } = await tokenRequest({ grant_type: "authorization_code", code: x.code, redirect_uri: redirectUri() });
  if (!ok) { console.error("token exchange failed", j.error, j.error_description); return json({ error: "token_error", message: "Google: " + (j.error_description ?? j.error ?? "token exchange failed") }, 502); }
  // Ohne neuen Refresh-Token den alten behalten (kommt vor, wenn Google ihn nicht erneut ausstellt).
  const old = await loadTokens(uid).catch(() => null);
  const refresh = j.refresh_token ?? old?.refresh_token;
  if (!refresh) return json({ error: "token_error", message: "Google did not send a refresh token" }, 502);
  await saveTokens(uid, { refresh_token: refresh, access_token: j.access_token, expires_at: Date.now() + (j.expires_in ?? 3600) * 1000, scope: j.scope ?? old?.scope ?? "" });
  return json({ ok: true });
}
