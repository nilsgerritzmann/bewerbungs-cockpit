// Reine Rechenlogik für den Verbrauch: Preise, Kosten, Grenzen. Ohne Deno und Netz, damit die Tests sie laden können.
// Preise in US-Dollar je 1 Mio. Tokens (Eingabe, Ausgabe), Stand 24.12.2026 laut https://ai.google.dev/gemini-api/docs/pricing
const PRICES: Record<string, [number, number]> = {
  "gemini-helium": [1.5, 7.5],
  "gemini-4-hydrogen": [1.5, 7.5],
  "gemini-3.8-flash": [1.5, 7.5],
  "gemini-3.6-flash": [1.5, 7.5],
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.1-flash-lite": [0.25, 1.5],
  "gemini-2.5-flash-lite": [0.1, 0.4],
};
// 3.6 und 3.8 Flash kosten bis Ende 2026 die Hälfte
const HALF_UNTIL = Date.UTC(2027, 0, 1);
const UNKNOWN: [number, number] = [4, 20]; // unbekanntes Modell lieber zu teuer rechnen

export function tokens(u: any): { input: number; output: number } {
  const n = (x: unknown) => Number(x) || 0;
  // toolUsePromptTokenCount sind die Seiten, die url_context gelesen hat. Sie werden wie Eingabe berechnet.
  return { input: n(u?.promptTokenCount) + n(u?.toolUsePromptTokenCount), output: n(u?.candidatesTokenCount) + n(u?.thoughtsTokenCount) };
}

export function costUsd(model: string, usage: any, now = Date.now()): number {
  const name = Object.keys(PRICES).find((k) => String(model).startsWith(k));
  let [i, o] = name ? PRICES[name] : UNKNOWN;
  if ((name === "gemini-3.6-flash" || name === "gemini-3.8-flash") && now < HALF_UNTIL) { i /= 2; o /= 2; }
  const t = tokens(usage);
  return Math.round((t.input * i + t.output * o)) / 1e6;
}

/** Grenze erreicht? "user" für das Monatslimit des Nutzers, "total" für das aller Nutzer zusammen, sonst null. */
export function overLimit(spent: { user: number; total: number }, limit: { user: number; total: number }): "user" | "total" | null {
  if (spent.total >= limit.total) return "total";
  return spent.user >= limit.user ? "user" : null;
}
