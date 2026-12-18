// Liefert dem angemeldeten Nutzer die Google-Anmelde-Adresse (Gmail und Kalender).
// Body: { returnTo: "https://…/" }
import { cors, json, userIdFrom } from "../_shared/crypto.ts";
import { SCOPES, allowedReturn, redirectUri, signState } from "../_shared/google.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  if (!clientId || !Deno.env.get("GOOGLE_CLIENT_SECRET")) return json({ error: "google_not_configured", message: "Google ist auf dem Server noch nicht eingerichtet." }, 501);

  const { returnTo } = await req.json().catch(() => ({}));
  if (typeof returnTo !== "string" || !allowedReturn(returnTo)) return json({ error: "bad_return" }, 400);

  const state = await signState({ uid, returnTo });
  const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",       // Refresh-Token
    prompt: "consent",            // erzwingt einen Refresh-Token auch bei erneuter Verbindung
    include_granted_scopes: "true",
    state,
  });
  return json({ url });
});
