// Google-Anbindung: signierter OAuth-State, Tokens (verschlüsselt gespeichert), Aufrufe an Google-APIs.
import { getSecret, putSecret } from "./crypto.ts";

// Getrennt anfragbar: Der Kalender ist ein "sensibler" Bereich (kostenlose Prüfung), Gmail ein "eingeschränkter" (Audit).
export const PARTS: Record<string, string[]> = {
  calendar: ["https://www.googleapis.com/auth/calendar.events"],
  gmail: [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.compose", // Entwürfe anlegen (die App sendet nie selbst)
  ],
  docs: ["https://www.googleapis.com/auth/drive.file"], // nur Dateien, die die App selbst anlegt (nicht sensibel)
};

// Hierhin darf nach dem Login zurückgeleitet werden. Weitere über die Umgebungsvariable EXTRA_RETURN_URLS (kommagetrennt).
export function allowedReturn(url: string): boolean {
  const base = ["https://nilsgerritzmann.github.io/bewerbungs-cockpit/", "http://localhost:5173/"];
  const extra = (Deno.env.get("EXTRA_RETURN_URLS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  try { const u = new URL(url); const clean = u.origin + u.pathname; return [...base, ...extra].some((b) => clean === b || clean === b + "index.html"); }
  catch { return false; }
}

export const redirectUri = () => Deno.env.get("SUPABASE_URL")! + "/functions/v1/google-auth-callback";

// ---- State (HMAC) ----
async function hmacKey(): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(Deno.env.get("SECRETS_KEY")!), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function signState(payload: Record<string, unknown>): Promise<string> {
  const body = b64u(new TextEncoder().encode(JSON.stringify({ ...payload, ts: Date.now() })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(), new TextEncoder().encode(body)));
  return body + "." + b64u(sig);
}
export async function verifyState(state: string): Promise<Record<string, any> | null> {
  const [body, sig] = (state || "").split(".");
  if (!body || !sig) return null;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(), unb64u(sig), new TextEncoder().encode(body));
  if (!ok) return null;
  const p = JSON.parse(new TextDecoder().decode(unb64u(body)));
  return Date.now() - p.ts < 15 * 60 * 1000 ? p : null; // 15 Minuten gültig
}

// ---- Tokens ----
export type Tokens = { refresh_token: string; access_token?: string; expires_at?: number; scope?: string };
export const loadTokens = async (uid: string): Promise<Tokens | null> => {
  const s = await getSecret(uid, "google_tokens"); return s ? JSON.parse(s) : null;
};
export const saveTokens = (uid: string, t: Tokens) => putSecret(uid, "google_tokens", JSON.stringify(t));

export class GoogleError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}

export async function tokenRequest(params: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: Deno.env.get("GOOGLE_CLIENT_ID")!, client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET")!, ...params }),
  });
  return { ok: r.ok, j: await r.json().catch(() => ({})) };
}

/** Gültiges Access-Token; erneuert es bei Bedarf. */
export async function accessToken(uid: string): Promise<string> {
  const t = await loadTokens(uid);
  if (!t) throw new GoogleError("not_connected", "Google ist nicht verbunden.", 412);
  if (t.access_token && (t.expires_at ?? 0) > Date.now() + 60_000) return t.access_token;
  const { ok, j } = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  if (!ok) {
    if (j.error === "invalid_grant") throw new GoogleError("needs_reauth", "Die Google-Verbindung ist abgelaufen. Bitte verbinde Google neu.", 412);
    throw new GoogleError("token_error", "Google-Token konnte nicht erneuert werden: " + (j.error_description ?? j.error ?? "unbekannt"), 502);
  }
  await saveTokens(uid, { ...t, access_token: j.access_token, expires_at: Date.now() + (j.expires_in ?? 3600) * 1000, scope: j.scope ?? t.scope });
  return j.access_token;
}

export async function gfetch(uid: string, url: string, init: RequestInit = {}): Promise<any> {
  const token = await accessToken(uid);
  const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  if (r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message ?? ("Google-Fehler " + r.status);
    if (r.status === 401) throw new GoogleError("needs_reauth", "Bitte verbinde Google neu.", 412);
    if (r.status === 403 && /scope|insufficient/i.test(msg + JSON.stringify(j))) throw new GoogleError("scope_missing", "Dafür fehlt eine Berechtigung. Verbinde den Dienst in den Einstellungen und lass alle Häkchen gesetzt.", 412);
    throw new GoogleError("tool_error", msg, r.status === 404 ? 404 : 400);
  }
  return j;
}
