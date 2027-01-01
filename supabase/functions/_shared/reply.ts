// Empfänger und Betreff einer Antwort aus der Originalmail. Reine Logik ohne Deno und Netz, damit die Tests sie laden können.
const split = (s: string) => String(s || "").split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
const ADDR = /[^\s<>",;:()]+@[^\s<>",;:()]+\.[^\s<>",;:()]+/;
/** Nur die reinen Adressen, ohne Anzeigenamen. So braucht die Kopfzeile keine Umlaut-Kodierung und lässt sich nicht umbrechen. */
export const bare = (list: string | string[]) => (Array.isArray(list) ? list : split(list)).map((x) => (String(x).match(/<([^<>]*)>\s*$/)?.[1] ?? String(x)).match(ADDR)?.[0] ?? "").filter(Boolean);
const NOREPLY = /^(no[._-]?reply|do[._-]?not[._-]?reply|noreply)/i;

export type Orig = { from: string; replyTo: string; to: string; cc: string; subject: string };
export function replyHead(o: Orig, me: string, want: { to?: string[]; cc?: string[]; noCc?: boolean } = {}) {
  const mine = me.toLowerCase();
  const own = !!mine && bare(o.from).some((a) => a.toLowerCase() === mine); // Nachfassen auf die eigene Mail
  const seen = new Set<string>(mine ? [mine] : []);
  const take = (l: string[]) => l.filter((a) => { const k = a.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  const asked = bare(want.to ?? []);
  const sender = bare(o.replyTo || o.from);
  let to = take(asked.length ? asked : own ? bare(o.to) : sender);
  if (!to.length) to = bare(asked.length ? asked : sender); // Mail an sich selbst, etwa im Test
  const others = want.noCc ? [] : [...(own ? [] : sender), ...bare(o.to), ...bare(o.cc)].filter((a) => !NOREPLY.test(a));
  const cc = take([...bare(want.cc ?? []), ...others]);
  const base = String(o.subject || "").replace(/[\r\n]+/g, " ").replace(/^(\s*(re|aw|antw)\s*:\s*)+/i, "").trim();
  return { to, cc, subject: base ? "Re: " + base : "" };
}
