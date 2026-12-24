// Liefert dem angemeldeten Nutzer die Google-Anmelde-Adresse für die gewählten Dienste.
// Body: { returnTo: "https://…/", parts: ["calendar", "gmail", "drafts", "docs"], add?: true }  add nimmt einen Dienst dazu, die verbundenen bleiben.
import { cors, json, userIdFrom } from "../_shared/crypto.ts";
import { allowedReturn, dropTokens, loadTokens, redirectUri, signState } from "../_shared/google.ts";
import { narrows, wanted } from "../_shared/scopes.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  if (!clientId || !Deno.env.get("GOOGLE_CLIENT_SECRET")) return json({ error: "google_not_configured", message: "Google ist auf dem Server noch nicht eingerichtet." }, 501);

  const { returnTo, parts, add } = await req.json().catch(() => ({}));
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
