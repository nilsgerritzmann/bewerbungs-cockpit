// Konto-Verwaltung für den angemeldeten Nutzer.
// Body: { action: "delete_key" | "delete_data" | "delete_account" }
import { admin, cors, json, userIdFrom } from "../_shared/crypto.ts";
import { loadTokens } from "../_shared/google.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  const { action } = await req.json().catch(() => ({}));
  const sb = admin();

  const wipe = async (table: string, extra?: (q: any) => any) => {
    let q = sb.from(table).delete().eq("user_id", uid);
    if (extra) q = extra(q);
    const { error } = await q;
    if (error) throw new Error(error.message);
  };

  // Google-Zugriff beim Löschen von Daten oder Konto widerrufen (best effort)
  const revokeGoogle = async () => {
    const t = await loadTokens(uid).catch(() => null);
    if (t?.refresh_token) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: t.refresh_token }) }).catch(() => {});
  };

  // Eigene Dateien (Bucket files). Vor dem Konto löschen: Supabase lehnt das Löschen eines Kontos ab, dem noch Dateien gehören.
  const wipeFiles = async () => {
    const box = sb.storage.from("files");
    for (let n = 0; n < 50; n++) {
      const { data, error } = await box.list(uid, { limit: 100 });
      if (error) throw new Error(error.message);
      if (!data?.length) return;
      const { error: e } = await box.remove(data.map((f: any) => uid + "/" + f.name));
      if (e) throw new Error(e.message);
    }
    throw new Error("files left");
  };

  try {
    if (action === "delete_key") {
      await wipe("user_secrets", (q) => q.eq("kind", "gemini_key"));
    } else if (action === "delete_data") {
      await revokeGoogle();
      await wipeFiles();
      await wipe("documents");
      await wipe("feedback").catch((e) => { if (!/feedback/.test(e.message)) throw e; }); // Tabelle fehlt, solange 0004 nicht ausgeführt ist
      await wipe("app_events").catch((e) => { if (!/app_events/.test(e.message)) throw e; }); // dasselbe für 0006
      await wipe("user_secrets");
    } else if (action === "delete_account") {
      await revokeGoogle();
      await wipeFiles();
      await wipe("documents");
      await wipe("user_secrets");
      const { error } = await sb.auth.admin.deleteUser(uid);
      if (error) throw new Error(error.message);
    } else {
      return json({ error: "bad_action" }, 400);
    }
    return json({ ok: true });
  } catch (e) {
    return json({ error: "failed", message: String((e as Error).message ?? e) }, 500);
  }
});
