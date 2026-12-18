// Gemeinsame Helfer für Edge Functions: Login prüfen, Geheimnisse ver- und entschlüsseln.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export function admin() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

/** Liefert die Nutzer-ID aus dem Login-Token oder null. */
export async function userIdFrom(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

async function key(): Promise<CryptoKey> {
  const secret = Deno.env.get("SECRETS_KEY"); // 32 Byte, base64: openssl rand -base64 32
  if (!secret) throw new Error("SECRETS_KEY fehlt");
  const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encrypt(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(plain)));
  const all = new Uint8Array(iv.length + ct.length);
  all.set(iv); all.set(ct, iv.length);
  return btoa(String.fromCharCode(...all));
}

export async function decrypt(b64: string): Promise<string> {
  const all = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await key(), all.slice(12));
  return new TextDecoder().decode(pt);
}

export async function getSecret(userId: string, kind: string): Promise<string | null> {
  const { data } = await admin().from("user_secrets").select("ciphertext").eq("user_id", userId).eq("kind", kind).maybeSingle();
  return data ? await decrypt(data.ciphertext) : null;
}

export async function putSecret(userId: string, kind: string, plain: string) {
  const { error } = await admin().from("user_secrets").upsert({
    user_id: userId, kind, ciphertext: await encrypt(plain), updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

// Gemini-Modelle ändern sich: Google schaltet ältere für neue Nutzer ab. Wir probieren der Reihe nach
// und merken uns pro Serverinstanz das erste, das antwortet.
const MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
let preferred = 0;
export async function generate(apiKey: string, body: unknown): Promise<Response> {
  let last: Response | null = null;
  for (let k = 0; k < MODELS.length; k++) {
    const i = (preferred + k) % MODELS.length;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS[i]}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, body: JSON.stringify(body),
    });
    if (r.status !== 404) { preferred = i; return r; } // 404 = Modell für diesen Key nicht verfügbar
    last = r;
  }
  return last!;
}
