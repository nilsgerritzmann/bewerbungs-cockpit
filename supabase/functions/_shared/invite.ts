// Einladungscode für die KI. Ohne Deno und Netz, damit die Tests es laden können.
// Der Code steht im Secret AI_INVITE_CODE. Ohne Secret ist die KI für alle offen.

/** Konten von davor bleiben frei */
export const OPEN_BEFORE = "2026-12-27T11:00:00Z";

/** user: Konto aus Supabase Auth. app_metadata kann nur der Server setzen, nicht der Nutzer. */
export const isLocked = (code: string, user: { created_at?: string; app_metadata?: Record<string, unknown> } | null): boolean =>
  !!code.trim() && user?.app_metadata?.ai !== true && !(Date.parse(user?.created_at ?? "") < Date.parse(OPEN_BEFORE));

const plain = (s: unknown) => String(s ?? "").replace(/\s+/g, "").toLowerCase();
export const sameCode = (sent: unknown, code: string): boolean => !!plain(code) && plain(sent) === plain(code);
