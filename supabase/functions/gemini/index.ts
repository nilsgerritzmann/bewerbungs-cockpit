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

  const t0 = Date.now();
  const r = await generate(apiKey, body, tier, false, Date.now() + 85000);
  const text = await r.text();
  // Diagnose ohne Inhalte: Dauer, Status und Namen der aufgerufenen Werkzeuge
  let calls = "", finish = "", out = 0;
  try { const j = JSON.parse(text); const c = j.candidates?.[0]; calls = (c?.content?.parts ?? []).filter((p: any) => p.functionCall).map((p: any) => p.functionCall.name).join(","); finish = c?.finishReason ?? ""; out = j.usageMetadata?.candidatesTokenCount ?? 0; } catch { /* keine JSON-Antwort */ }
  console.log(`gemini tier=${tier ?? "default"} status=${r.status} ms=${Date.now() - t0} msgs=${(body as any).contents?.length ?? 0} calls=${calls} finish=${finish} outTokens=${out}`);
  // Antwort und Status unverändert durchreichen, damit der Browser 429 (Limit) selbst behandeln kann.
  return new Response(text, { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
});
