// Firmenname als Schlüssel, damit Recherchen und Stellen derselben Firma zusammenfinden. Ohne Deno und Netz, damit die Tests es laden können.

/** Kurzname ohne Klammern und Rechtsform. Gleiche Regel wie rsShort in web/js/features/research.js. */
export function companyShort(n: unknown): string {
  let t = String(n ?? "").replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
  const cut = t.search(/\s(holdings?|s\.?\s?a\.?\s?r\.?\s?l\.?|gmbh|ag|se|kg|kgaa|inc\.?|corp\.?|corporation|ltd\.?|llc|plc|b\.?v\.?|n\.?v\.?|s\.?a\.?|s\.?p\.?a\.?|co\.?|company|&\s*co)\b/i);
  if (cut > 1) t = t.slice(0, cut);
  // Der Name steht in Anfragen, deren Ergebnis alle sehen. Deshalb nur Zeichen, die in Firmennamen vorkommen, und kurz.
  return t.replace(/[^\p{L}\p{N}&.,'’+/ -]/gu, " ").replace(/\s+/g, " ").replace(/[\s,&.-]+$/, "").trim().slice(0, 60).trim();
}

/** Schlüssel: Kurzname ohne Akzente, klein, nur a-z und 0-9. Leer, wenn nichts übrig bleibt. */
export const companyKey = (n: unknown): string => companyShort(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
