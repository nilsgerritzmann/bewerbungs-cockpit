// Proxy zu Gemini. Der Browser schickt nur sein Login-Token, der Key bleibt serverseitig.
// Body: { tier?: string, body: <generateContent-Anfrage> } oder { status: true }
import { cors, json, userIdFrom } from "../_shared/crypto.ts";
import { AiError, askGemini, askKey, centralActive } from "../_shared/ai.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);

  const { body, tier, status, use } = await req.json().catch(() => ({}));
  if (status) return json({ included: await centralActive(uid) });
  if (typeof body !== "object" || !body) return json({ error: "bad_request" }, 400);

  let k;
  try { k = await askKey(uid); }
  catch (e) { if (e instanceof AiError) return json({ error: e.code, message: e.message }, e.status); throw e; }

  const t0 = Date.now();
  const r = await askGemini(uid, k, body, tier, { source: "app", ...use }, Date.now() + 85000);
  const text = await r.text();
  // Diagnose ohne Inhalte: Dauer, Status und Namen der aufgerufenen Werkzeuge
  let calls = "", finish = "", out = 0;
  try { const j = JSON.parse(text); const c = j.candidates?.[0]; calls = (c?.content?.parts ?? []).filter((p: any) => p.functionCall).map((p: any) => p.functionCall.name).join(","); finish = c?.finishReason ?? ""; out = j.usageMetadata?.candidatesTokenCount ?? 0; } catch { /* keine JSON-Antwort */ }
  console.log(`gemini tier=${tier ?? "default"} status=${r.status} ms=${Date.now() - t0} msgs=${(body as any).contents?.length ?? 0} calls=${calls} finish=${finish} outTokens=${out}`);
  // Antwort und Status unverändert durchreichen, damit der Browser 429 (Limit) selbst behandeln kann.
  return new Response(text, { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
});
