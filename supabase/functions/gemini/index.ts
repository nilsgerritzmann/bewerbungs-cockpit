// Proxy zu Gemini. Der Browser schickt nur sein Login-Token, der Key des Nutzers bleibt serverseitig.
// Body: { model?: string, body: <generateContent-Anfrage> }
import { cors, json, userIdFrom, getSecret, generate } from "../_shared/crypto.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);

  const { body, tier } = await req.json().catch(() => ({}));
  if (typeof body !== "object" || !body) return json({ error: "bad_request" }, 400);

  const apiKey = await getSecret(uid, "gemini_key");
  if (!apiKey) return json({ error: "no_gemini_key" }, 412);

  const r = await generate(apiKey, body, tier);
  // Antwort und Status unverändert durchreichen, damit der Browser 429 (Limit) selbst behandeln kann.
  return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
});
