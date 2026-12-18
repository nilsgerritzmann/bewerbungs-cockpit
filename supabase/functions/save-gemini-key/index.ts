// Speichert den Gemini-Key des angemeldeten Nutzers verschlüsselt. Prüft ihn vorher mit einem Testaufruf.
import { cors, json, userIdFrom, putSecret } from "../_shared/crypto.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);

  const { apiKey } = await req.json().catch(() => ({}));
  if (typeof apiKey !== "string" || apiKey.trim().length < 20) return json({ error: "invalid_key" }, 400);

  const test = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
    headers: { "x-goog-api-key": apiKey.trim() },
  });
  if (!test.ok) return json({ error: "key_rejected", status: test.status }, 400);

  await putSecret(uid, "gemini_key", apiKey.trim());
  return json({ ok: true });
});
