// Aktionen der Adminseite, die der Browser nicht selbst darf. Die Zahlen liest admin.html direkt über admin_data (Migration 0006).
// Body: { action: "limits" }, { action: "radar" } oder { action: "block" | "unblock", user: <id> }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { admin, cors, json, userIdFrom } from "../_shared/crypto.ts";
import { limits } from "../_shared/ai.ts";
import { tally } from "../_shared/radarrules.ts";

/** Fragt die Datenbank mit dem Token des Aufrufers. Sie prüft Eintrag in app_admins und Anmeldung in zwei Schritten. */
async function isAdmin(req: Request): Promise<boolean> {
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data, error } = await asUser.rpc("is_app_admin");
  return !error && data === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  if (!(await isAdmin(req))) return json({ error: "not_admin" }, 403);
  const { action, user } = await req.json().catch(() => ({}));

  if (action === "limits") return json({ ...limits(), central: !!Deno.env.get("GEMINI_API_KEY") });
  // Job radar: wie oft welche Stufe gespeichert und ausgeblendet wird, nur Summen über alle Nutzer
  if (action === "radar") {
    const rows: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin().from("documents").select("status:data->>status,score:data->>score").like("path", "radar/job-%").in("data->>status", ["In Job List", "Nicht relevant"]).order("user_id").order("path").range(from, from + 999);
      if (error) return json({ error: "failed", message: error.message }, 500);
      rows.push(...data); if (data.length < 1000) break;
    }
    return json({ tiers: tally(rows) });
  }
  if (action !== "block" && action !== "unblock") return json({ error: "bad_action" }, 400);
  if (typeof user !== "string" || !/^[0-9a-f-]{36}$/i.test(user)) return json({ error: "bad_user" }, 400);

  const sb = admin();
  const { data: other, error: e0 } = await sb.from("app_admins").select("user_id").eq("user_id", user).maybeSingle();
  if (e0 || other) return json({ error: other ? "is_admin" : "failed" }, other ? 400 : 500);
  // erst protokollieren, dann handeln: keine Sperrung ohne Eintrag
  const { error: e1 } = await sb.from("admin_log").insert({ admin_id: uid, action, target_id: user });
  if (e1) return json({ error: "failed", message: e1.message }, 500);
  const { error: e2 } = await sb.auth.admin.updateUserById(user, { ban_duration: action === "block" ? "876000h" : "none" });
  if (e2) return json({ error: "failed", message: e2.message }, 500);
  return json({ ok: true });
});
