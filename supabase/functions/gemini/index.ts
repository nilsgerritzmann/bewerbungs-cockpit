// Proxy zu Gemini. Der Browser schickt nur sein Login-Token, der Key bleibt serverseitig.
// Body: { tier?: string, body: <generateContent-Anfrage> } oder { status: true } oder { redeem: <Einladungscode> }
import { cors, json, userIdFrom } from "../_shared/crypto.ts";
import { AiError, aiLocked, askGemini, askKey, centralActive, inviteCode } from "../_shared/ai.ts";
import { admin } from "../_shared/crypto.ts";
import { overDayLimit } from "../_shared/daylimit.ts";
import { codes, matchCode, usedBy } from "../_shared/invite.ts";
import { cleanBody } from "../_shared/geminibody.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);

  const { body: sent, tier, status, use, redeem } = await req.json().catch(() => ({}));
  if (status) { const [included, locked] = await Promise.all([centralActive(uid), aiLocked(uid)]); return json({ included, locked }); }
  if (redeem !== undefined) {
    // Ohne eingerichtete Codes oder bei freien Konten wird nichts verbraucht
    if (!codes(inviteCode()).length) return json({ ok: false, off: true });
    if (!(await aiLocked(uid))) return json({ ok: true, already: true });
    // wenige Versuche je Tag, damit niemand den Code errät
    if (await overDayLimit(uid, req.headers.get("Authorization") ?? "", "Invite code", 10)) return json({ error: "too_many", message: "Too many tries. Try again tomorrow" }, 429);
    const invite = matchCode(redeem, inviteCode());
    if (!invite) return json({ error: "bad_code", message: "This code is not right" }, 400);
    // Jeder Code gilt für ein Konto. Welcher vergeben ist, steht beim Konto selbst.
    for (let page = 1; ; page++) {
      const { data, error } = await admin().auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return json({ error: "failed", message: "That did not work, try again" }, 500);
      if (usedBy(invite, uid, data.users)) return json({ error: "bad_code", message: "This code has already been used" }, 400);
      if (data.users.length < 1000) break;
    }
    const { error } = await admin().auth.admin.updateUserById(uid, { app_metadata: { ai: true, invite } });
    if (error) return json({ error: "failed", message: "That did not work, try again" }, 500);
    return json({ ok: true });
  }
  const body = cleanBody(sent);
  if (!body) return json({ error: "bad_request" }, 400);

  let k;
  try { k = await askKey(uid, { kind: use?.kind, job: use?.job }); }
  catch (e) { if (e instanceof AiError) return json({ error: e.code, message: e.message }, e.status); throw e; }

  const t0 = Date.now();
  const r = await askGemini(uid, k, body, tier, { source: "app", kind: use?.kind, job: use?.job, run: use?.run }, Date.now() + 85000);
  const text = await r.text();
  // Diagnose ohne Inhalte: Dauer, Status und Namen der aufgerufenen Werkzeuge
  let calls = "", finish = "", out = 0;
  try { const j = JSON.parse(text); const c = j.candidates?.[0]; calls = (c?.content?.parts ?? []).filter((p: any) => p.functionCall).map((p: any) => p.functionCall.name).join(","); finish = c?.finishReason ?? ""; out = j.usageMetadata?.candidatesTokenCount ?? 0; } catch { /* keine JSON-Antwort */ }
  console.log(`gemini tier=${tier ?? "default"} status=${r.status} ms=${Date.now() - t0} msgs=${(body as any).contents.length} calls=${calls} finish=${finish} outTokens=${out}`);
  // Antwort und Status unverändert durchreichen, damit der Browser 429 (Limit) selbst behandeln kann.
  return new Response(text, { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
});
