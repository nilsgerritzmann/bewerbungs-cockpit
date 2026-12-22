// Stellenanzeigen aus beliebigen Portalen: Adresse vereinheitlichen, gelesenen Text bewerten und Seiten im Browser laden lassen (Parallel Extract).
// Ohne Abhängigkeiten zu Deno, damit tests/unit die Regeln direkt mit Node prüfen kann.

// Wer die Adresse aus einer Trefferliste kopiert, bekommt die Liste statt der Anzeige. Die Kennung der offenen Anzeige steckt in der Adresse.
export function normJobUrl(u: string): string {
  try {
    const x = new URL(u), h = x.hostname, q = x.searchParams;
    if (/(^|\.)linkedin\.com$/.test(h)) {
      const id = q.get("currentJobId") ?? x.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d{6,})/)?.[1];
      if (id && /^\d+$/.test(id)) return `https://www.linkedin.com/jobs/view/${id}`;
    }
    if (/(^|\.)indeed\.com$/.test(h)) {
      const jk = q.get("vjk") ?? q.get("jk");
      if (jk && /^\w+$/.test(jk)) return `https://${h}/viewjob?jk=${jk}`;
    }
    if (h.endsWith(".myworkdayjobs.com")) return x.origin + x.pathname.replace(/\/details\//, "/job/").replace(/\/apply(\/.*)?$/, "");
    return u;
  } catch { return u; }
}

// Ist das eine Anzeige oder nur Menü, Cookie-Hinweis oder Anmeldeseite? Eine Anzeige hat mindestens zwei der üblichen Abschnitte.
const SIGNS = [
  /aufgaben|responsibilit|what you.{0,3}ll do|your role|your mission|deine rolle|ihre rolle|erwartet dich|tätigkeiten|the role|your tasks/i,
  /anforderung|qualifi[ck]ation|requirements|dein profil|ihr profil|your profile|bringst du mit|bringen sie mit|what you bring|who you are|about you|voraussetzung/i,
  /wir bieten|we offer|benefits|vorteile|unser angebot|bieten wir|perks/i,
  /studium|berufserfahrung|years of experience|degree|kenntnisse|ausbildung/i,
];
export function looksLikeJob(text: string): boolean {
  return text.length >= 900 && SIGNS.filter((r) => r.test(text)).length >= 2;
}

// Markdown auf den lesbaren Text kürzen: Menü vor der ersten Überschrift weg, Bilder weg, von Links nur die Beschriftung.
export function cleanMarkdown(md: string): string {
  let t = md.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const h = t.search(/^#{1,2} \S/m);
  if (h > 0 && t.length - h >= 900) t = t.slice(h);
  return t;
}

// Lädt die Seite wie ein Browser, also auch Portale, deren Text erst per JavaScript kommt. Kostet Kontingent, deshalb nur als Rückfall.
export async function renderedPage(u: string, key: string | undefined): Promise<{ text: string; why: string }> {
  if (!key) return { text: "", why: "render: no key" };
  try {
    const r = await fetch("https://api.parallel.ai/v1/extract", {
      method: "POST", headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify({ urls: [u], objective: "Full job posting with title, company, location, tasks, requirements, benefits, salary and contact", advanced_settings: { full_content: { max_chars_per_result: 20000 }, fetch_policy: { timeout_seconds: 30 } } }),
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) return { text: "", why: `render ${r.status}` };
    const x = (await r.json())?.results?.[0];
    const text = cleanMarkdown(String(x?.full_content || (x?.excerpts ?? []).join("\n"))).slice(0, 18000);
    const title = String(x?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    return { text: text && title ? title + "\n" + text : text, why: `render 200, text ${text.length}` };
  } catch (e) { return { text: "", why: `render error ${String((e as Error)?.message ?? e).slice(0, 60)}` }; }
}

// Schema.org-Angabe aus dem HTML: steht im Attribut content (SAP SuccessFactors) oder als Text im Element.
export function itemprop(html: string, key: string): string {
  const m = html.match(new RegExp(`<[^>]*\\bitemprop="${key}"[^>]*>`, "i"));
  if (!m) return "";
  const c = m[0].match(/\bcontent="([^"]*)"/i);
  if (c) return c[1].trim();
  if (/^<(meta|link)\b/i.test(m[0])) return "";
  return html.slice(m.index! + m[0].length).match(/^([\s\S]*?)<\//)?.[1].trim() ?? "";
}
// Ort aus der Adresse, bei SuccessFactors etwa "Weissenhorn, DE, 89264"
export function itempropPlace(html: string): string {
  return itemprop(html, "addressLocality") || itemprop(html, "streetAddress").replace(/,\s*[\d -]{4,}$/, "") || itemprop(html, "jobLocation").replace(/<[^>]*>/g, " ").trim();
}
