// Gemeinsame Helfer für Edge Functions: Login prüfen, Geheimnisse ver- und entschlüsseln.
import { noteStage } from "./stage.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

let db: ReturnType<typeof createClient<any>> | undefined;
/** Datenbankzugang des Servers. Er kennt keinen angemeldeten Nutzer, deshalb reicht einer je Instanz. */
export const admin = () => db ??= createClient<any>(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });

/** Liefert die Nutzer-ID aus dem Login-Token oder null. */
export async function userIdFrom(req: Request): Promise<string | null> {
  noteStage(req.url);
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
// fast: Assistent und kurze Aufgaben (schnell, wenig Denkaufwand). default: Briefings und Auswertungen (besser, langsamer). text: Anschreiben, das beste kostenlose Modell zuerst.
// Stand 23.12.2026, alle im Gratis-Tarif (https://aistudio.google.com/docs/pricing). 3.5-flash leitet Google auf 3.6-flash um, 2.5-flash auf 3.5-flash-lite.
const CHAINS: Record<string, string[]> = {
  fast: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-2.5-flash-lite"],
  default: ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite"],
  // review: plant und prüft das Anschreiben. Bewusst ein anderes Modell als das schreibende, das Tageslimit zählt je Modell.
  review: ["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  text: ["gemini-helium", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
};
const preferred: Record<string, number> = { fast: 0, default: 0, text: 0, review: 0 };

// Denkaufwand begrenzen: 3.5-flash brauchte sonst über eine Minute pro Aufruf. Beim ausführlichen Tier etwas mehr als beim schnellen.
function withThinking(model: string, body: any, tier: string) {
  const cfg = !model.startsWith("gemini-2") ? { thinkingLevel: tier === "text" && model === "gemini-helium" ? "medium" : "low" } : tier === "fast" ? { thinkingBudget: 0 } : { thinkingBudget: 1024 };
  return { ...body, generationConfig: { ...(body.generationConfig ?? {}), thinkingConfig: cfg } };
}

export async function generate(apiKey: string, body: unknown, tierIn = "default", round = 0, until = 0, hung = new Set<string>()): Promise<Response> {
  const tier = CHAINS[tierIn] ? tierIn : "default";
  const chain = CHAINS[tier];
  // until: Zeitgrenze für alles zusammen. Supabase bricht nach rund 100 s hart ab, deshalb bekommt ein hängendes Modell höchstens 40 s, dann ist das nächste dran.
  const send = async (model: string, b: unknown, ms: number) => {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, body: JSON.stringify(b), ...(until ? { signal: AbortSignal.timeout(ms) } : {}),
      });
      return until ? new Response(await r.text(), { status: r.status }) : r;
    } catch (e) {
      if (!until) throw e;
      return new Response(JSON.stringify({ error: { message: "Gemini is not answering right now" } }), { status: 504 });
    }
  };
  let last: Response | null = null;
  // Welche Fehlantwort am Ende zählt: Limit vor Überlastung vor abgeschaltetem Modell. Sonst verdeckt ein 404 die Überlastung und niemand versucht es noch einmal.
  const rank = (s: number) => s === 429 ? 3 : s >= 500 ? 2 : 1;
  const keep = (r: Response) => { if (!last || rank(r.status) > rank(last.status)) last = r; };
  let limited = false; // nach 429 das Ausweichmodell nicht für alle merken: Kontingente gelten je Nutzer
  for (let k = 0; k < chain.length; k++) {
    const i = (preferred[tier] + k) % chain.length, left = until - Date.now();
    if (hung.has(chain[i])) continue;
    if (until && k && left < 5000) break;
    const ms = Math.max(1000, Math.min(left, k ? 25000 : 40000));
    let r = await send(chain[i], withThinking(chain[i], body, tier), ms);
    if (r.status === 400) { // Modell kennt die Denk-Einstellung nicht: ohne sie wiederholen
      const msg = await r.clone().text();
      if (/thinking/i.test(msg)) r = await send(chain[i], body, ms);
    }
    // Für neue Nutzer abgeschaltetes Modell (kommt als 400/403, nicht 404): wie nicht verfügbar behandeln, ein früheres 429 bleibt die Antwort
    if ((r.status === 400 || r.status === 403) && /no longer available|not found|is not supported/i.test(await r.clone().text())) { keep(r); continue; }
    // 429 = Kontingent dieses Modells leer (Free-Tier zählt je Modell, Google-Suche gibt es dort nicht für jedes Modell): nächstes Modell
    if (r.status !== 404 && r.status !== 503 && r.status !== 500 && r.status !== 504 && r.status !== 429) { if (!limited) preferred[tier] = i; return r; } // 404 = Modell nicht verfügbar, 503 = überlastet: nächstes Modell
    if (r.status === 429 || r.status === 504) limited = true;
    if (r.status === 504) hung.add(chain[i]); // in dieser Anfrage nicht noch einmal warten
    keep(r);
  }
  const end = last as Response | null; // TypeScript sieht die Zuweisung in keep nicht
  // Überlastet: kurz warten und die übrigen Modelle noch einmal fragen. Ohne Zeitgrenze einmal, mit Zeitgrenze bis zu dreimal.
  if ((!end || end.status === 503 || end.status === 500 || end.status === 504) && hung.size < chain.length && (until ? round < 3 && until - Date.now() > 12000 : !round)) {
    await new Promise((res) => setTimeout(res, 1200 * (round + 1)));
    const again = await generate(apiKey, body, tierIn, round + 1, until, hung);
    return again;
  }
  return end ?? new Response(JSON.stringify({ error: { message: "Gemini is not answering right now" } }), { status: 504 });
}
