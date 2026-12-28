// Jeder Gemini-Aufruf läuft hier durch: Schlüssel wählen, Monatsgrenzen prüfen, Verbrauch mitschreiben.
// Zentraler Schlüssel: Secret GEMINI_API_KEY. Er gilt erst, wenn auch die Tabelle ai_usage da ist (Migration 0005),
// sonst gäbe es weder Zähler noch Grenze. Bis dahin läuft alles wie bisher mit dem Schlüssel des Nutzers.
// Grenzen in US-Dollar je Kalendermonat: AI_USER_LIMIT_USD (Standard 10), AI_TOTAL_LIMIT_USD (Standard 50).
// Testphase: Konten mit Einladungslink haben insgesamt AI_INVITE_LIMIT_USD (Standard 10), neue Konten ohne Link keine KI.
import { admin, generate, getSecret } from "./crypto.ts";
import { costUsd, overLimit, tokens } from "./usage.ts";
import { invited, isLocked } from "./invite.ts";
import { passState, unlockJob } from "./pass.ts";
import { COUNTS, type PassState, refuse } from "./passrules.ts";

const limit = (name: string, fallback: number) => { const n = Number(Deno.env.get(name) || NaN); return Number.isFinite(n) && n >= 0 ? n : fallback; };

/** Monatsgrenzen für den zentralen Schlüssel in US-Dollar */
export const limits = () => ({ user: limit("AI_USER_LIMIT_USD", 10), total: limit("AI_TOTAL_LIMIT_USD", 50) });

export class AiError extends Error {
  constructor(public code: string, message: string, public status: number) { super(message); }
}

/** Wofür der Aufruf war: source vom Server, kind und job (Stelle) von der App. */
export type Use = { source?: string; kind?: string; job?: string; run?: string; tally?: Tally }; // run: alle Aufrufe eines Vorgangs, tally: Summe dieser Anfrage, setzt nur der Server
export type Tally = { calls: number; input: number; output: number; usd: number };

async function spent(uid: string): Promise<{ user: number; total: number } | null> {
  const { data, error } = await admin().rpc("ai_spend", { p_user: uid });
  if (error) return null;
  const r = Array.isArray(data) ? data[0] : data;
  return { user: Number(r?.user_usd) || 0, total: Number(r?.total_usd) || 0 };
}

/** Ist der zentrale Schlüssel aktiv? Dann muss niemand einen eigenen eintragen. */
export async function centralActive(uid: string): Promise<boolean> {
  return !!Deno.env.get("GEMINI_API_KEY") && !!(await spent(uid));
}

export const inviteCode = () => Deno.env.get("AI_INVITE_CODE") ?? "";
/** Muss dieses Konto erst den Einladungscode eingeben? Bei einer Störung gilt ja. */
export async function aiLocked(uid: string): Promise<boolean> {
  if (!inviteCode().trim()) return false;
  const { data } = await admin().auth.admin.getUserById(uid);
  return isLocked(inviteCode(), data?.user ?? null);
}
const LOCKED = "AI is locked. Enter your invite code in the settings under Account";

/** Was ein Konto seit Beginn verbraucht hat. Hört auf zu zählen, sobald die Grenze erreicht ist. */
async function spentEver(uid: string, cap: number): Promise<number> {
  let sum = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin().from("ai_usage").select("cost_usd").eq("user_id", uid).eq("central", true).order("id").range(from, from + 999);
    if (error) { console.log("ai_usage sum failed", error.code ?? "", error.message); throw new AiError("unavailable", "Your AI budget could not be checked, try again", 503); }
    for (const r of data) sum += Number(r.cost_usd) || 0;
    if (sum >= cap || data.length < 1000) return sum;
  }
}
/** Regeln der Testphase, vor jedem bezahlten Aufruf: ohne Einladung keine KI, mit Einladung bis zur festen Summe. Ohne Codes gilt nichts davon. */
async function checkInvite(uid: string): Promise<void> {
  if (!inviteCode().trim()) return;
  const { data } = await admin().auth.admin.getUserById(uid), user = data?.user ?? null;
  if (isLocked(inviteCode(), user)) throw new AiError("ai_locked", LOCKED, 403);
  const cap = limit("AI_INVITE_LIMIT_USD", 10);
  if (invited(user) && await spentEver(uid, cap) >= cap) throw new AiError("ai_limit", "Your AI budget for the test phase is used up", 402);
}

const readPass = (uid: string, job?: string): Promise<PassState | null> =>
  passState(uid, job).catch(() => { throw new AiError("unavailable", "Your pass could not be checked, try again", 503); });
/** Der Einladungscode gilt weiter, nur ein echter Pass ersetzt ihn. Ein Probekauf in der Testversion reicht nicht. */
const invite = async (uid: string, s: PassState | null) => { if (!(s?.until && s.real)) await checkInvite(uid); };

/** Für Seitenabrufe, die uns Geld kosten und auch ohne Pass gehen */
export const checkAi = async (uid: string): Promise<void> => invite(uid, await readPass(uid));

/** Für bezahlte Dienste neben Gemini, die nur Anschreiben und Briefing nutzen. */
export async function checkPaid(uid: string): Promise<void> {
  const s = await readPass(uid);
  if (s && !s.until) throw new AiError("no_pass", "You need a pass for this", 402);
  await invite(uid, s);
}

/** count: Diese Bewerbung zählt mit der ersten gelungenen Antwort. */
export type Key = { key: string; central: boolean; count?: boolean };
export async function askKey(uid: string, use: Use = {}): Promise<Key> {
  const central = Deno.env.get("GEMINI_API_KEY");
  if (central) {
    const sum = spent(uid); // läuft neben der Prüfung von Pass und Einladung her
    const pass = await readPass(uid, use.job), no = pass && refuse(use.kind, pass);
    if (no?.code === "no_pass") throw new AiError(no.code, no.message, 402);
    await invite(uid, pass);
    if (no) throw new AiError(no.code, no.message, 402);
    const s = await sum;
    if (s) {
      const over = overLimit(s, limits());
      if (over) throw new AiError("ai_limit", over === "user" ? "Your AI limit for this month is used up" : "The app's AI budget for this month is used up", 402);
      return { key: central, central: true, count: !!pass?.until && !pass.open && COUNTS.includes(use.kind ?? "") };
    }
    console.log("central key inactive, ai_spend failed (migration 0005 missing?)");
  }
  const own = await getSecret(uid, "gemini_key");
  if (!own) throw new AiError("no_gemini_key", "no_gemini_key", 412);
  return { key: own, central: false };
}

/** generate() mit Zählung. Gespeichert werden nur Zahlen, keine Inhalte. Ein Fehler beim Zählen hält die Antwort nicht auf. */
export async function askGemini(uid: string, k: Key, body: unknown, tier: string | undefined, use: Use, until = 0): Promise<Response> {
  const r = await generate(k.key, body, tier, 0, until);
  if (!r.ok) return r;
  const text = await r.text();
  try {
    const j = JSON.parse(text), t = tokens(j.usageMetadata), model = String(j.modelVersion ?? "");
    const row = { user_id: uid, source: String(use.source ?? "").slice(0, 20), kind: String(use.kind ?? "").slice(0, 20), job_id: String(use.job ?? "").slice(0, 60), tier: tier ?? "default", model, central: k.central, input_tokens: t.input, output_tokens: t.output, cost_usd: costUsd(model, j.usageMetadata) };
    if (k.count && j.candidates?.[0]?.content) { k.count = false; await unlockJob(uid, String(use.job ?? "")); }
    if (use.tally) { use.tally.calls++; use.tally.input += t.input; use.tally.output += t.output; use.tally.usd += row.cost_usd; }
    let { error } = await admin().from("ai_usage").insert({ ...row, run_id: String(use.run ?? "").slice(0, 20) });
    if (error && /run_id/.test(error.message)) ({ error } = await admin().from("ai_usage").insert(row)); // Spalte fehlt, solange 0006 nicht ausgeführt ist
    if (error) console.log("ai_usage insert failed", error.code ?? "", error.message);
  } catch (e) { console.log("ai_usage failed", String((e as Error)?.message ?? e).slice(0, 120)); }
  return new Response(text, { status: r.status });
}
