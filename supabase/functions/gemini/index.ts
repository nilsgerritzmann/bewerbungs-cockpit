// Proxy zu Gemini. Der Browser schickt nur sein Login-Token, der Key des Nutzers bleibt serverseitig.
// Body: { model?: string, body: <generateContent-Anfrage> }
import { cors, json, userIdFrom, getSecret } from "../_shared/crypto.ts";

const ALLOWED = new Set(["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);

  const { model = "gemini-2.5-flash", body } = await req.json().catch(() => ({}));
  if (!ALLOWED.has(model) || typeof body !== "object" || !body) return json({ error: "bad_request" }, 400);

  const apiKey = await getSecret(uid, "gemini_key");
  if (!apiKey) return json({ error: "no_gemini_key" }, 412);

  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
  });
  // Antwort und Status unverändert durchreichen, damit der Browser 429 (Limit) selbst behandeln kann.
  return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
});
