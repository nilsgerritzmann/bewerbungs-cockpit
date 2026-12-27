// Adressen, die ein Nutzer mitschickt, darf der Server nur im offenen Netz lesen. Ohne Deno, damit die Tests es laden können.

/** Öffentliche Adresse mit Namen? Keine IP-Adressen, kein localhost, keine internen Namen. http nur, wenn eine Seite dorthin weiterleitet. */
export function okUrl(u: string, http = false): boolean {
  try {
    const x = new URL(u), h = x.hostname.toLowerCase().replace(/\.+$/, "");
    if (x.protocol !== "https:" && !(http && x.protocol === "http:")) return false;
    return h.includes(".") && !/\.(local|internal|localhost|home\.arpa)$/.test(h) && !/^[\d.]+$/.test(h) && !h.includes(":");
  } catch { return false; }
}

/** fetch, das jede Weiterleitung einzeln prüft. url ist die Adresse, die am Ende geantwortet hat. */
export async function safeFetch(u: string, init: RequestInit = {}): Promise<{ r: Response; url: string; redirected: boolean }> {
  let url = u;
  for (let hop = 0; hop <= 10; hop++) {
    if (!okUrl(url, hop > 0)) throw new Error("address not allowed");
    const r = await fetch(url, { ...init, redirect: "manual" });
    const to = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!to) return { r, url, redirected: hop > 0 };
    await r.body?.cancel();
    url = new URL(to, url).href;
  }
  throw new Error("too many redirects");
}
