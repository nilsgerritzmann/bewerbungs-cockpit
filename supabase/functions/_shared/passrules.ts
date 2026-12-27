// Regeln für den Pass. Ohne Deno und Netz, damit die Tests sie laden können.
// Der Pass gilt 3 Monate für 30 Bewerbungen. Eine Bewerbung zählt beim ersten Anschreiben oder Briefing, danach nie wieder.
// kind und job schickt der Browser und lassen sich fälschen. Deshalb gibt es zusätzlich feste Grenzen nach Kosten.

export const PRICE_CENTS = 2999;
export const PAID = ["letter", "briefing", "training", "assistant", "mail"]; // braucht einen Pass
export const COUNTS = ["letter", "briefing"]; // zählt als Bewerbung
export const CAP = { job: 1, pass: 15, free: 0.2 }; // US-Dollar: je Bewerbung, je Pass, ohne Pass im Monat

/** Antwort von pass_state (Migration 0010) */
export type PassState = { until: string | null; total: number; used: number; real: boolean; ended: string | null; open: boolean; job_usd: number; pass_usd: number; free_usd: number };
export type Refusal = { code: "no_pass" | "ai_limit"; message: string };

/** Darf dieser Aufruf laufen? null heißt ja. */
export function refuse(kind: string | undefined, s: PassState): Refusal | null {
  const k = String(kind ?? "");
  if (!s.until) {
    if (PAID.includes(k)) return { code: "no_pass", message: "You need a pass for this" };
    return Number(s.free_usd) >= CAP.free ? { code: "ai_limit", message: "Your free AI for this month is used up" } : null;
  }
  if (COUNTS.includes(k) && !s.open && s.used >= s.total) return { code: "no_pass", message: "You used all applications of your pass" };
  if (Number(s.pass_usd) >= CAP.pass * Math.max(1, s.total / 30)) return { code: "ai_limit", message: "The AI limit of your pass is reached" };
  if (Number(s.job_usd) >= CAP.job) return { code: "ai_limit", message: "The AI limit for this application is reached" };
  return null;
}
