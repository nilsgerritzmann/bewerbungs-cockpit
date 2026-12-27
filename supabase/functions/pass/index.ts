// Pass des angemeldeten Nutzers: Stand lesen, in der Testversion ein Probekauf und dessen Rückgabe ohne Geld.
// Body: {} oder { buy: true, consent: true } oder { withdraw: true }
// Die echte Bezahlung kommt später dazu. Bis dahin gibt es hier keinen Weg, der einen echten Pass anlegt.
import { admin, cors, json, userIdFrom } from "../_shared/crypto.ts";
import { mode, passState } from "../_shared/pass.ts";
import { PRICE_CENTS } from "../_shared/passrules.ts";

const failed = (message = "That did not work, try again") => json({ error: "failed", message }, 500);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  const { buy, consent, withdraw } = await req.json().catch(() => ({}));
  const sb = admin(), test = mode() === "test";

  if (buy || withdraw) {
    if (!test) return json({ error: "not_open", message: "The pass cannot be bought yet" }, 400);
    if (buy) {
      if (consent !== true) return json({ error: "no_consent", message: "Tick the box first" }, 400);
      const { error } = await sb.rpc("add_pass", { p_user: uid, p_kind: "test", p_cents: PRICE_CENTS, p_session: null, p_consent: new Date().toISOString(), p_by: null });
      if (error) return failed();
    } else {
      const { error } = await sb.from("purchases").update({ refunded_at: new Date().toISOString() }).eq("user_id", uid).eq("kind", "test").is("refunded_at", null);
      if (error) return failed();
    }
  }

  let s;
  try { s = await passState(uid); } catch { return failed(); }
  if (!s) return json({ on: false });
  // Einzelne Käufe zeigt die Seite "Pass", die offenen Bewerbungen braucht die App, wenn der Pass aufgebraucht ist
  const now = new Date().toISOString();
  let q = sb.from("purchases").select("kind,amount_cents,created_at").eq("user_id", uid).is("refunded_at", null).gt("ends_at", now).order("created_at");
  if (!test) q = q.neq("kind", "test");
  const [bought, jobs] = await Promise.all([q, sb.from("unlocks").select("job_id").eq("user_id", uid)]);
  if (bought.error || jobs.error) return failed();
  return json({ on: true, test, until: s.until, total: s.total, used: s.used, ended: s.ended, bought: bought.data.map((b: any) => ({ kind: b.kind, cents: b.amount_cents, at: b.created_at })), jobs: jobs.data.map((j: any) => j.job_id) });
});
