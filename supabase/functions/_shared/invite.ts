// Einladungscode für die KI. Ohne Deno und Netz, damit die Tests es laden können.
// Die Codes stehen im Secret AI_INVITE_CODE, getrennt durch Komma oder Zeilenumbruch. Jeder Code schaltet ein Konto frei.
// Ohne Secret ist die KI für alle offen.

/** Konten von davor bleiben frei */
export const OPEN_BEFORE = "2026-12-27T11:00:00Z";

const plain = (s: unknown) => String(s ?? "").replace(/\s+/g, "").toLowerCase();
export const codes = (list: string): string[] => list.split(/[,;\n]/).map(plain).filter(Boolean);
/** Der passende Code in Normalform oder "". */
export const matchCode = (sent: unknown, list: string): string => codes(list).find((c) => c === plain(sent)) ?? "";
/** Hat schon ein anderes Konto diesen Code? */
export const usedBy = (code: string, uid: string, users: { id: string; app_metadata?: Record<string, unknown> }[]): boolean =>
  users.some((u) => u.id !== uid && u.app_metadata?.invite === code);

/** Hat das Konto einen Einladungslink eingelöst? */
export const invited = (user: { app_metadata?: Record<string, unknown> } | null): boolean => user?.app_metadata?.ai === true;

/** user: Konto aus Supabase Auth. app_metadata kann nur der Server setzen, nicht der Nutzer. */
export const isLocked = (code: string, user: { created_at?: string; app_metadata?: Record<string, unknown> } | null): boolean =>
  codes(code).length > 0 && !invited(user) && !(Date.parse(user?.created_at ?? "") < Date.parse(OPEN_BEFORE));
