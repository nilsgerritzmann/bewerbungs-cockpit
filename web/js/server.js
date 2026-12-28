// Aufruf einer unserer Edge Functions mit der Anmeldung des Nutzers. Ist sie abgelaufen, wird sie einmal erneuert.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=1.3.206";
import { fnName } from "./stage.js?v=1.3.206";
import { renewSession, supabase } from "./db.js?v=1.3.206";

export const err = (code, message) => Object.assign(new Error(message), { code });

export async function server(fn, body, signal) {
  for (let again = false; ; again = true) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw err("not_signed_in", "Please sign in");
    const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName(fn)}`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
    if (r.status !== 401 || again || !await renewSession()) return r;
  }
}
