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

export function decode(s: string) {
  return s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();
}
// Anzeige-HTML in Einleitung und Abschnitte (Überschrift + Stichpunkte) zerlegen, ohne KI
export function sectionsFrom(html: string) {
  if (/&lt;(p|ul|li|h\d|b|strong)\b/i.test(html) && !/<(p|ul|li|h\d)\b/i.test(html)) html = html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const h = html.replace(/<\/?(div|span|ul|ol|section|article|font|a|table|tbody|tr|td)\b[^>]*>/gi, "\n");
  const out: { head: string; items: string[] }[] = []; const intro: string[] = []; let cur: { head: string; items: string[] } | null = null;
  const re = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi; let m: RegExpExecArray | null;
  while ((m = re.exec(h))) {
    const tag = m[1].toLowerCase(), inner = m[2], txt = decode(inner); if (!txt) continue;
    const bold = /^\s*<(b|strong)\b[^>]*>[\s\S]*<\/\1>\s*(<br\s*\/?>)?\s*$/i.test(inner);
    if (tag[0] === "h" || (tag === "p" && txt.length <= 80 && (bold || /:$/.test(txt)))) { cur = { head: txt.replace(/:$/, ""), items: [] }; out.push(cur); }
    else if (cur) cur.items.push(txt); else intro.push(txt);
  }
  return { intro: intro.join("\n\n").slice(0, 1500), sections: out.filter((s) => s.items.length).slice(0, 10).map((s) => ({ head: s.head.slice(0, 80), items: s.items.slice(0, 40).map((x) => x.slice(0, 2000)) })) };
}
export type Job = { title: string; location: string; country?: string; company: string; intro: string; sections: { head: string; items: string[] }[] };
export function jobFrom(title: string, location: string, company: string, html: string, country: unknown = ""): Job | undefined {
  const s = sectionsFrom(html);
  return s.sections.length ? { title: decode(title || "").slice(0, 160), location: decode(location || "").slice(0, 120), country: typeof country === "string" ? decode(country).slice(0, 120) : "", company: decode(company || "").slice(0, 80), ...s } : undefined;
}
// Wie jobFrom, aber nur, wenn beim Zerlegen kaum Text verloren geht (Text außerhalb von Absätzen, sehr lange Einleitung). Sonst gliedert die KI den vollständigen Text.
export function wholeJob(title: string, location: string, company: string, html: string, country: unknown = ""): Job | undefined {
  const j = jobFrom(title, location, company, html, country);
  if (!j) return undefined;
  const kept = letters(j.intro + j.sections.map((s) => s.head + s.items.join("")).join("")).length;
  return kept >= letters(linesOf(html).join(" ")).length * .9 ? j : undefined;
}
// Manche Portale verteilen die Anzeige auf mehrere Felder der Strukturdaten (REMONDIS: Profil in responsibilities, Benefits in incentiveCompensation, Kontakt in additionalInformation).
const LD_FIELDS: [string, string][] = [
  ["responsibilities", "Responsibilities"], ["qualifications", "Requirements"], ["skills", "Requirements"], ["experienceRequirements", "Requirements"], ["educationRequirements", "Requirements"],
  ["jobBenefits", "Benefits"], ["benefits", "Benefits"], ["incentiveCompensation", "Benefits"], ["employerOverview", "About the company"], ["additionalInformation", "Additional information"],
];
const PROFILE = /studium|abgeschlossen|berufserfahrung|kenntnisse|ihr profil|dein profil|degree|years of experience|qualification/i;
const letters = (s: string) => decode(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
// HTML oder Klartext in einzelne Zeilen: je Stichpunkt, Absatz oder Umbruch eine
export function linesOf(html: string): string[] {
  if (/&lt;(p|ul|li|h\d|b|strong|br)\b/i.test(html)) html = html.replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  if (/<(p|li|br|div)\b/i.test(html)) html = html.replace(/\s*\n\s*/g, " "); // Umbrüche im Quelltext sind dort keine Absätze
  return html.replace(/<\/?(p|li|ul|ol|div|h[1-6]|section|br)\b[^>]*>/gi, "\n").split(/\n+/).map((x) => decode(x).replace(/^[-•*·]\s+/, "")).filter(Boolean);
}
const ldText = (v: any): string => typeof v === "string" ? v : Array.isArray(v) ? v.map(ldText).filter(Boolean).join("\n") : v && typeof v === "object" ? ldText(v.description ?? v.name ?? "") : "";
// Felder neben description, soweit ihr Inhalt dort noch nicht steht. Viele Portale wiederholen den Haupttext in diesen Feldern.
export function ldExtras(j: any, desc: string): { head: string; items: string[] }[] {
  const out: { head: string; items: string[] }[] = []; let seen = letters(desc);
  for (const [key, label] of LD_FIELDS) {
    const items = linesOf(ldText(j[key])).filter((x) => { const k = letters(x); return k.length > 2 && !seen.includes(k); });
    const all = letters(items.join("")); if (all.length < 15) continue; // Kürzel wie "n/a"
    seen += all;
    const head = key === "responsibilities" && PROFILE.test(items.join(" ")) ? "Requirements" : label;
    const same = out.find((x) => x.head === head);
    if (same) same.items.push(...items); else out.push({ head, items });
  }
  return out;
}
export function ldJob(html: string): { job?: Job; text: string } {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (x: any): any => Array.isArray(x) ? x.map(walk).find(Boolean) : x && typeof x === "object" ? (String(x["@type"]).includes("JobPosting") ? x : walk(x["@graph"] ?? [])) : undefined;
      const j = walk(JSON.parse(m[1])); if (!j?.description) continue;
      const loc = [].concat(j.jobLocation ?? []).map((l: any) => [l?.address?.addressLocality, l?.address?.addressCountry?.name ?? l?.address?.addressCountry].filter((v: any) => typeof v === "string").join(", ")).filter(Boolean).join("; ");
      const land = [...new Set([].concat(j.jobLocation ?? []).map((l: any) => l?.address?.addressCountry?.name ?? l?.address?.addressCountry).filter((v: any) => typeof v === "string" && v))].join("; ");
      const desc = String(j.description), more = ldExtras(j, desc);
      // Hat der Haupttext keine Überschriften, gliedert ihn die KI. Sie bekommt dann alle Teile, nicht nur den Haupttext.
      const job = wholeJob(j.title, loc, j.hiringOrganization?.name, desc, land);
      if (job) job.sections.push(...more.map((x) => ({ head: x.head, items: x.items.slice(0, 40).map((t) => t.slice(0, 2000)) })));
      return { job, text: [[j.title, j.hiringOrganization?.name, loc].filter((v) => typeof v === "string" && v).map(decode).join("\n"), decode(desc), ...more.map((x) => x.head + "\n" + x.items.join("\n"))].join("\n\n") };
    } catch { /* nächster Block */ }
  }
  return { text: "" };
}
