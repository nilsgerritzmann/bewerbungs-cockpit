// Tagesgrenze je Konto für Dienste, die uns Geld oder Rechenzeit kosten. Zählt über denselben Tageszähler wie die App (0006).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { admin } from "./crypto.ts";
import { overDay } from "./dayrule.ts";

/** Zählt den Aufruf und sagt, ob die Grenze für heute überschritten ist. auth ist der Authorization-Header des Nutzers. */
export async function overDayLimit(uid: string, auth: string, name: string, limit: number): Promise<boolean> {
  const own = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const counted = await own.rpc("log_event", { p_kind: "use", p_name: name });
  if (counted.error) console.log("log_event", counted.error.code ?? "", counted.error.message);
  const { data, error } = await admin().from("app_events").select("n").eq("user_id", uid).eq("day", new Date().toISOString().slice(0, 10)).eq("kind", "use").eq("name", name);
  return overDay(counted.error || error ? null : (data ?? []).reduce((s: number, r: any) => s + (Number(r.n) || 0), 0), limit);
}
