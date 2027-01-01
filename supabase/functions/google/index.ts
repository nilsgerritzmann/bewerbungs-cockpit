// Proxy für Gmail, Google Kalender und Websuche. Bildet die bisherigen Connector-Aufrufe
// (Gmail, Google Calendar, Parallel Search) nach, damit der Cockpit-Code unverändert bleibt.
// Body: { server, tool, input, tz }  →  { payload } oder { error, message }
import { admin, cors, json, userIdFrom } from "../_shared/crypto.ts";
import { AiError, askGemini, askKey, checkInvite, type Use } from "../_shared/ai.ts";
import { GoogleError, dropTokens, gfetch, loadTokens } from "../_shared/google.ts";
import { granted } from "../_shared/scopes.ts";
import { okUrl, safeFetch } from "../_shared/safefetch.ts";
import { overDayLimit } from "../_shared/daylimit.ts";
import { docs } from "../_shared/docs.ts";
import { bare, replyHead } from "../_shared/reply.ts";
import { KnowledgeError, shared } from "../_shared/knowledge.ts";
import { drive, DRIVE_TOOLS } from "../_shared/drive.ts";
import { type Job, decode, itemprop, itempropPlace, jobFrom, ldJob, looksLikeJob, normJobUrl, renderedPage, sectionsFrom, wholeJob } from "../_shared/jobpage.ts";

const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const GM = "https://gmail.googleapis.com/gmail/v1/users/me";
const pad = (n: number) => String(n).padStart(2, "0");

// ---------- Zeit ----------
function tzOffsetMin(tz: string, utcMs: number): number {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs) / 60000);
}
function localToRfc(local: string, tz: string): string {
  if (/(Z|[+-]\d\d:?\d\d)$/i.test(local)) return local;
  const m = local.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/);
  if (!m) throw new GoogleError("tool_error", "Zeit bitte als YYYY-MM-DDTHH:MM:SS");
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  let off = tzOffsetMin(tz, guess);
  off = tzOffsetMin(tz, guess - off * 60000);
  const a = Math.abs(off);
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || "00"}${off >= 0 ? "+" : "-"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

// ---------- Kalender ----------
async function calendar(uid: string, tool: string, i: any, tz: string) {
  const sendUpdates = i.notificationLevel === "NONE" ? "none" : "all";
  const when = (v: string) => (/^\d{4}-\d\d-\d\d$/.test(v) ? { date: v } : { dateTime: v, timeZone: tz });
  switch (tool) {
    case "list_events": {
      const q = new URLSearchParams({
        timeMin: localToRfc(i.startTime, tz), timeMax: localToRfc(i.endTime, tz),
        singleEvents: "true", orderBy: "startTime", timeZone: tz,
        maxResults: String(Math.min(Number(i.pageSize) || 100, 250)),
      });
      const r = await gfetch(uid, `${CAL}?${q}`);
      return { items: r.items ?? [] };
    }
    case "get_event": return await gfetch(uid, `${CAL}/${encodeURIComponent(i.eventId)}`);
    case "create_event": {
      const body: any = { summary: i.summary, start: when(i.startTime), end: when(i.endTime) };
      if (i.description) body.description = i.description;
      return await gfetch(uid, `${CAL}?sendUpdates=${sendUpdates}`, { method: "POST", body: JSON.stringify(body) });
    }
    case "update_event": {
      const body: any = {};
      if (i.summary !== undefined) body.summary = i.summary;
      if (i.description !== undefined) body.description = i.description;
      if (i.startTime) body.start = when(i.startTime);
      if (i.endTime) body.end = when(i.endTime);
      return await gfetch(uid, `${CAL}/${encodeURIComponent(i.eventId)}?sendUpdates=${sendUpdates}`, { method: "PATCH", body: JSON.stringify(body) });
    }
    case "delete_event":
      await gfetch(uid, `${CAL}/${encodeURIComponent(i.eventId)}?sendUpdates=${sendUpdates}`, { method: "DELETE" });
      return { ok: true };
  }
  throw new GoogleError("tool_error", "Unbekanntes Kalender-Werkzeug: " + tool);
}

// ---------- Gmail ----------
const hdr = (m: any, n: string) => m.payload?.headers?.find((h: any) => h.name.toLowerCase() === n)?.value ?? "";
const addrs = (s: string) => s ? s.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => x.trim()).filter(Boolean) : [];
const mapMsg = (m: any) => ({
  id: m.id, threadId: m.threadId, labelIds: m.labelIds ?? [],
  date: m.internalDate ? new Date(Number(m.internalDate)).toISOString() : hdr(m, "date"),
  sender: hdr(m, "from"), subject: hdr(m, "subject"), snippet: m.snippet ?? "",
  toRecipients: addrs(hdr(m, "to")), ccRecipients: addrs(hdr(m, "cc")),
});
const b64dec = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
function textOf(p: any): string {
  const find = (n: any, type: string): string | null => {
    if (n.mimeType === type && n.body?.data) return b64dec(n.body.data);
    for (const c of n.parts ?? []) { const r = find(c, type); if (r) return r; }
    return null;
  };
  const plain = find(p, "text/plain");
  if (plain) return plain;
  const html = find(p, "text/html");
  return html ? html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\n{3,}/g, "\n\n") : "";
}
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length); let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) { const j = k++; out[j] = await fn(items[j]); } }));
  return out;
}
const mime = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(s)))}?=`;
const b64urlStr = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function gmail(uid: string, tool: string, i: any) {
  switch (tool) {
    case "search_threads": {
      const q = new URLSearchParams({ q: String(i.query ?? ""), maxResults: String(Math.min(Number(i.pageSize) || 20, 50)) });
      const list = await gfetch(uid, `${GM}/threads?${q}`);
      const threads = await pool<any, any>(list.threads ?? [], 8, async (t) => {
        const th = await gfetch(uid, `${GM}/threads/${t.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date`);
        return { id: th.id, messages: (th.messages ?? []).map(mapMsg) };
      });
      return { threads };
    }
    case "get_thread": {
      const th = await gfetch(uid, `${GM}/threads/${encodeURIComponent(i.threadId)}?format=full`);
      return { id: th.id, messages: (th.messages ?? []).map((m: any) => ({ ...mapMsg(m), plaintextBody: textOf(m.payload ?? {}).slice(0, 20000) })) };
    }
    case "create_draft": {
      const lines: string[] = [];
      let threadId: string | undefined;
      let head = { to: bare(Array.isArray(i.to) ? i.to.map(String) : []), cc: bare(Array.isArray(i.cc) ? i.cc.map(String) : []), subject: String(i.subject ?? "").replace(/[\r\n]+/g, " ") };
      // Mit authuser öffnet der Link das verbundene Konto, auch wenn im Browser mehrere Google-Konten angemeldet sind
      const me = await gfetch(uid, `${GM}/profile`).catch(() => null);
      const threading: string[] = [];
      if (i.replyToMessageId) {
        const o = await gfetch(uid, `${GM}/messages/${encodeURIComponent(i.replyToMessageId)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=From&metadataHeaders=Reply-To&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject`);
        threadId = o.threadId;
        const mid = hdr(o, "message-id");
        if (mid) threading.push("In-Reply-To: " + mid, "References: " + [hdr(o, "references"), mid].filter(Boolean).join(" "));
        // Antwort an alle: Empfänger, CC und Betreff kommen aus der Originalmail, nicht vom Sprachmodell
        const r = replyHead({ from: hdr(o, "from"), replyTo: hdr(o, "reply-to"), to: hdr(o, "to"), cc: hdr(o, "cc"), subject: hdr(o, "subject") }, String(me?.emailAddress ?? ""), { to: head.to, cc: head.cc, noCc: i.replyAll === false });
        head = { to: r.to, cc: r.cc, subject: r.subject || head.subject };
      }
      if (head.to.length) lines.push("To: " + head.to.join(", "));
      if (head.cc.length) lines.push("Cc: " + head.cc.join(", "));
      lines.push(...threading);
      const body = btoa(String.fromCharCode(...new TextEncoder().encode(String(i.body ?? "")))).replace(/(.{76})/g, "$1\r\n");
      lines.push("Subject: " + mime(head.subject), "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", body);
      const d = await gfetch(uid, `${GM}/drafts`, { method: "POST", body: JSON.stringify({ message: { raw: b64urlStr(lines.join("\r\n")), ...(threadId ? { threadId } : {}) } }) });
      return { id: d.id, viewUrl: `https://mail.google.com/mail/${me?.emailAddress ? "?authuser=" + encodeURIComponent(me.emailAddress) : "u/0/"}#drafts?compose=${d.message?.id ?? ""}`, ...head };
    }
  }
  throw new GoogleError("tool_error", "Unbekanntes Gmail-Werkzeug: " + tool);
}

// ---------- Websuche über Gemini ----------
/** Für bezahlte Dienste neben Gemini gelten dieselben Regeln wie für die KI */
const paid = (uid: string) => checkInvite(uid).catch((e) => { throw e instanceof AiError ? new GoogleError(e.code, e.message, e.status) : e; });
async function gemini(uid: string, prompt: string, tool: Record<string, unknown>, tier = "fast", use?: Use) {
  const k = await askKey(uid).catch((e) => {
    if (e instanceof AiError && e.code === "no_gemini_key") throw new GoogleError("no_gemini_key", "Für die Websuche brauchst du deinen Gemini-Key (Einstellungen).", 412);
    throw e instanceof AiError ? new GoogleError(e.code, e.message, e.status) : e;
  });
  // Google-Suche kostet mit einem bezahlten Schlüssel extra und das Briefing ist damit nie erprobt. Deshalb aus, bis GEMINI_SEARCH=1 gesetzt ist.
  // Die App liest dann wie bisher selbst die Seiten.
  if (k.central && "google_search" in tool && Deno.env.get("GEMINI_SEARCH") !== "1") throw new GoogleError("tool_error", "Google-Suche ist ausgeschaltet", 400);
  const r = await askGemini(uid, k, { contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [tool] }, tier, { ...use, source: "google_search" in tool ? "search" : "read" });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) { console.log("gemini 429", JSON.stringify(j?.error ?? {}).slice(0, 600)); throw new GoogleError("rate_limited", "The Gemini limit is reached right now. Try again in a moment", 429); }
  if (!r.ok) throw new GoogleError("tool_error", j?.error?.message ?? "Gemini error " + r.status, 400);
  const c = j.candidates?.[0];
  return { text: (c?.content?.parts ?? []).map((p: any) => p.text ?? "").join(""), meta: c?.groundingMetadata ?? {}, urlMeta: c?.urlContextMetadata?.urlMetadata ?? c?.url_context_metadata?.url_metadata ?? [] };
}
function sources(text: string, meta: any) {
  const chunks = (meta.groundingChunks ?? []).map((c: any) => c.web).filter(Boolean);
  if (!chunks.length) return [{ url: "", title: "Antwort", excerpts: [text], full_content: text }];
  const ex: string[][] = chunks.map(() => []);
  for (const s of meta.groundingSupports ?? []) for (const ix of s.groundingChunkIndices ?? []) if (ex[ix] && s.segment?.text) ex[ix].push(s.segment.text);
  return chunks.map((c: any, k: number) => ({ url: c.uri, title: c.title ?? "", excerpts: k === 0 ? [text, ...ex[k]] : ex[k], full_content: "" }));
}
// Anzeige direkt lesen, ohne Gemini: Workday über die öffentliche Daten-Schnittstelle, sonst die Seite selbst.
const pageText = (html: string) => decode(html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " "));
function htmlText(html: string) {
  const ld = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join(" ");
  return (ld + " " + pageText(html)).trim();
}
// Schema.org Microdata (itemprop), z.B. BASF: Anzeige im HTML statt als JSON
function microJob(html: string): Job | undefined {
  const pick = (k: string) => decode(itemprop(html, k));
  const starts = [...html.matchAll(/itemprop="description"[^>]*>/gi)];
  for (const s of starts) {
    const from = s.index! + s[0].length; const rest = html.slice(from, from + 80000);
    if (!/^\s*</.test(rest.slice(0, 40))) continue;
    const end = rest.search(/<\/span>\s*<\/div>\s*<\/div>/i);
    const j = jobFrom(pick("title"), decode(itempropPlace(html)), pick("hiringOrganization") || pick("name"), end > 0 ? rest.slice(0, end) : rest, pick("addressCountry"));
    if (j) return j;
  }
  return undefined;
}
// Oracle Recruiting Cloud: Die Seite ist nur eine leere Hülle, die Anzeige kommt aus der öffentlichen Daten-Schnittstelle.
// Erkannt an der Hülle statt am Host, damit auch Karriereseiten mit eigener Domain gehen.
async function oracleJob(u: string, html: string): Promise<{ text: string; job?: Job; why: string } | undefined> {
  const attr = (k: string) => html.match(new RegExp(`\\b${k}="([^"]*)"`, "i"))?.[1] ?? "";
  const site = attr("data-sitenumber"), id = u.match(/\/(?:job|preview)\/(\d+)/)?.[1];
  if (!/^\w+$/.test(site) || !id) return undefined;
  try {
    const base = new URL(attr("data-apibaseurl"));
    if (!okUrl(base.href) || !base.hostname.endsWith(".oraclecloud.com")) return undefined;
    const r = await fetch(`${base.origin}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${id}%22,siteNumber=${site}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { text: "", why: `oracle ${r.status}` };
    const p = (await r.json())?.items?.[0];
    if (!p) return { text: "", why: "oracle: job not found, maybe offline" };
    const part = (head: string, v: unknown) => v ? `<h3>${head}</h3>${v}` : "";
    const extra = part("Responsibilities", p.ExternalResponsibilitiesStr) + part("Qualifications", p.ExternalQualificationsStr);
    const desc = String(p.ExternalDescriptionStr ?? "");
    const body = (extra && !sectionsFrom(desc).sections.length ? part("Job description", desc) : desc) + extra + part("About the company", p.CorporateDescriptionStr);
    const company = decode(html.match(/property="og:site_name"\s+content="([^"]*)"/i)?.[1] ?? "").replace(/\s+(careers?|jobs|karriere)$/i, "");
    return { text: decode([company, p.Title, p.PrimaryLocation, body].filter(Boolean).join(" \n ")), job: wholeJob(p.Title, p.PrimaryLocation, company, body, p.PrimaryLocationCountry), why: "oracle 200" };
  } catch (e) { return { text: "", why: `oracle error ${String((e as Error)?.message ?? e).slice(0, 60)}` }; }
}
async function directRead(u: string): Promise<{ text: string; job?: Job; why?: string }> {
  const why: string[] = [];
  const w = u.match(/^https:\/\/([^/]+\.myworkdayjobs\.com)\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)\/(job\/[^?#]+)/);
  if (w) {
    try {
      const r = await fetch(`https://${w[1]}/wday/cxs/${w[1].split(".")[0]}/${w[2]}/${w[3]}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
      why.push(`workday ${r.status}`);
      if (r.ok) {
        const j = await r.json(); const p = j?.jobPostingInfo ?? {};
        const text = decode([p.title, p.location, p.jobDescription].filter(Boolean).join(" \n "));
        if (text.length > 300) return { text, job: wholeJob(p.title, p.location, j?.hiringOrganization?.name, String(p.jobDescription ?? ""), p.country?.descriptor) };
      }
    } catch (e) { why.push(`workday error ${String((e as Error)?.message ?? e).slice(0, 60)}`); }
  }
  try {
    const { r } = await safeFetch(u, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", "Accept-Language": "en,de;q=0.8" }, signal: AbortSignal.timeout(6000) });
    why.push(`page ${r.status}`);
    if (r.ok) {
      const html = await r.text();
      const ora = await oracleJob(u, html);
      if (ora) { why.push(ora.why); if (ora.job || ora.text.length > 300) return { text: ora.text.slice(0, 18000), job: ora.job, why: why.join(", ") }; }
      const ld = ldJob(html); if (!ld.job) ld.job = microJob(html); const text = htmlText(html);
      // Enthalten die Strukturdaten nur einen Teil der Anzeige, die Seite aber mehr, liest die KI den Seitentext.
      const partial = !!ld.text && !looksLikeJob(ld.text) && looksLikeJob(pageText(html));
      if (partial) { ld.job = undefined; ld.text = ""; why.push("jobposting incomplete"); }
      why.push(`text ${text.length}`, ld.job ? "jobposting" : "no jobposting");
      if (text.length > 600 || ld.job) return { text: (ld.text.length > 300 ? ld.text : text).slice(0, 18000), job: ld.job, why: why.join(", ") };
    }
  } catch (e) { why.push(`page error ${String((e as Error)?.message ?? e).slice(0, 60)}`); }
  return { text: "", why: why.join(", ") };
}

// Online-Check ohne Gemini: Status, Weiterleitung, Ablaufdatum aus JobPosting und Seitentext. Die App entscheidet daraus selbst.
async function checkRead(u: string) {
  try {
    const { r, url: final, redirected } = await safeFetch(u, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", "Accept-Language": "en,de;q=0.8" }, signal: AbortSignal.timeout(8000) });
    const html = r.ok ? await r.text() : "";
    const vt = html.match(/"validThrough"\s*:\s*"([^"]+)"/i)?.[1] ?? "";
    const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").slice(0, 200);
    return { url: u, status: r.status, final_url: final, redirected, valid_through: vt, title, text: r.ok ? htmlText(html).slice(0, 12000) : "" };
  } catch (e) { return { url: u, status: 0, error: String((e as Error)?.message ?? e).slice(0, 80) }; }
}

async function resolveUri(u: string) {
  try { const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(4000) }); return r.headers.get("location") || u; } catch { return u; }
}


// Quellen ohne Google-Suche (Free-Keys haben keine): Wikipedia, Google News RSS und eine einfache Websuche, alles ohne Gemini.
const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15", "Accept-Language": "de,en;q=0.8" };
async function getText(u: string, ms = 6000) { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) }); return { status: r.status, text: r.ok ? await r.text() : "" }; }
async function wikiFind(q: string, lang: string) {
  try {
    const r = await getText(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&srsearch=${encodeURIComponent(q)}`);
    const t = JSON.parse(r.text || "{}")?.query?.search?.[0]?.title;
    return t ? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, "_"))}` : "";
  } catch { return ""; }
}
function rssItems(xml: string) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const x = m[1]; const g = (k: string) => decode((x.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) ?? [])[1] ?? "").replace(/^<!\[CDATA\[|\]\]>$/g, "");
    const d = new Date(g("pubDate"));
    return { title: g("title"), url: g("link"), snippet: g("description").slice(0, 300), source: g("source") || g("News:Source"), date: isNaN(+d) ? "" : d.toISOString().slice(0, 10) };
  }).filter((n) => n.title && okUrl(n.url));
}
const bingLink = (u: string) => { const k = u.match(/[?&]url=([^&]+)/); return k ? decodeURIComponent(k[1]) : u; };
async function bingNews(q: string, lang: string) {
  try { const r = await getText(`https://www.bing.com/news/search?format=rss&setlang=${lang}&cc=${lang === "de" ? "de" : "us"}&q=${encodeURIComponent(q)}`); return { status: r.status, items: rssItems(r.text).slice(0, 15).map((n) => ({ ...n, url: bingLink(n.url) })) }; }
  catch (e) { return { status: 0, items: [], error: String((e as Error)?.message ?? e).slice(0, 80) }; }
}
async function bingFind(q: string) {
  try { const r = await getText(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(q)}`); return { status: r.status, results: rssItems(r.text).slice(0, 10).map(({ url, title, snippet }) => ({ url, title, snippet })) }; }
  catch (e) { return { status: 0, results: [], error: String((e as Error)?.message ?? e).slice(0, 80) }; }
}
async function newsFind(q: string, lang: string) {
  try {
    const gl = lang === "de" ? "DE" : "US";
    const r = await getText(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${lang}&gl=${gl}&ceid=${gl}:${lang}`);
    return [...r.text.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 15).map((m) => {
      const x = m[1]; const g = (k: string) => decode((x.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) ?? [])[1] ?? "");
      const d = new Date(g("pubDate"));
      return { title: g("title"), url: g("link"), source: g("source"), site: (x.match(/<source url="([^"]+)"/) ?? [])[1] ?? "", date: isNaN(+d) ? "" : d.toISOString().slice(0, 10) };
    }).filter((n) => n.title && n.url);
  } catch { return []; }
}
async function searchFind(q: string) {
  try {
    const r = await getText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`);
    const out: { url: string; title: string; snippet: string }[] = [];
    for (const m of r.text.matchAll(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)) {
      let u = m[1].replace(/&amp;/g, "&"); const k = u.match(/[?&]uddg=([^&]+)/); if (k) u = decodeURIComponent(k[1]); if (u.startsWith("//")) u = "https:" + u;
      if (okUrl(u) && !/duckduckgo\.com\/y\.js/.test(u)) out.push({ url: u, title: decode(m[2]), snippet: decode(m[3]).slice(0, 300) });
    }
    return { status: r.status, results: out.slice(0, 8) };
  } catch (e) { return { status: 0, results: [], error: String((e as Error)?.message ?? e).slice(0, 80) }; }
}

// Eine Stellenanzeige lesen, für jedes Portal: 1. direkt und kostenlos, 2. sonst die Seite im Browser laden lassen.
// render = true überspringt den ersten Weg, wenn die App mit dem direkt gelesenen Text nichts anfangen konnte.
async function readJob(link: string, render: boolean, gate: Gate) {
  const u = normJobUrl(link);
  const d = render ? { text: "", why: "" } as Awaited<ReturnType<typeof directRead>> : await directRead(u);
  if (d.job || looksLikeJob(d.text)) return { ...d, via: "direct" };
  // Ohne KI-Guthaben bleibt es beim kostenlosen Weg
  try { await gate(); } catch (e) { if (e instanceof GoogleError && ["ai_locked", "ai_limit"].includes(e.code)) return { text: d.text, why: d.why, via: "direct" }; throw e; }
  const p = await renderedPage(u, Deno.env.get("PARALLEL_API_KEY"));
  const why = [d.why, p.why].filter(Boolean).join(", ");
  console.log(`job read host=${new URL(u).hostname} ${why}`); // zeigt in den Logs, welchem Portal ein direkter Weg fehlt
  return p.text.length > 300 ? { text: p.text, why, via: "render" } : { text: d.text, why, via: "render" };
}

// Parallel Search kostet uns je Aufruf, deshalb je Konto eine Tagesgrenze
const PAGE_LIMIT = 300;
type Gate = () => Promise<void>;
const pageGate = (uid: string, auth: string): Gate => async () => {
  await paid(uid);
  if (await overDayLimit(uid, auth, "Page reader", PAGE_LIMIT)) throw new GoogleError("rate_limited", "The daily limit for reading pages is reached. Try again tomorrow", 429);
};
const noGate: Gate = async () => { throw new GoogleError("tool_error", "not available here"); };

async function web(uid: string, tool: string, i: any, gate: Gate = noGate) {
  if (tool === "web_fetch" && i.raw === "check") {
    const urls: string[] = (i.urls ?? []).filter((u: string) => typeof u === "string" && okUrl(u)).slice(0, 10);
    return { checks: await Promise.all(urls.map(checkRead)) };
  }
  if (tool === "web_search") {
    const qs = (i.search_queries ?? []).join("; ");
    const { text, meta } = await gemini(uid, `Ziel: ${i.objective}\nSuchbegriffe: ${qs}\n\nRecherchiere im Web. Antworte knapp und sachlich auf Deutsch mit konkreten Angaben wie Namen, Adressen, E-Mail-Adressen, Zahlen. Nenne nur, was du gefunden hast.`, { google_search: {} });
    return { results: sources(text, meta) };
  }
  if (tool === "web_fetch") {
    const urls: string[] = (i.urls ?? []).filter((u: string) => typeof u === "string" && okUrl(u)).slice(0, 5);
    if (!urls.length) throw new GoogleError("tool_error", "Keine https-Adresse angegeben.");
    const results: { url: string; title: string; excerpts: string[]; full_content: string }[] = [];
    if (i.raw) { // Wortlaut der Seite, ohne Gemini
      const whys: string[] = [];
      for (const u of urls) { const x = i.raw === "only" || i.raw === "render" ? await readJob(u, i.raw === "render", gate) : { ...(await directRead(u)), via: "direct" }; if (!x.text && x.why) whys.push(x.why); if (x.text) results.push({ url: u, title: "", excerpts: [x.text.slice(0, 18000)], full_content: x.text.slice(0, 18000), ...(x.job ? { job: x.job } : {}), ...(x.why ? { why: x.why } : {}), via: x.via } as any); }
      if (!results.length && (i.raw === "only" || i.raw === "render")) throw new GoogleError("tool_error", "read failed: " + whys.join("; "), 502);
    }
    const rest = urls.filter((u) => !results.some((r) => r.url === u));
    if (rest.length && i.raw !== "only" && i.raw !== "render") {
      const ask = `Aufgabe: ${i.objective ?? "Fasse den Inhalt zusammen."}\nAntworte sachlich ${i.lang === "en" ? "auf Englisch" : "auf Deutsch"}, gib bei Stellenanzeigen Aufgaben, Anforderungen und Angebot vollständig wieder.`;
      let text = "";
      try { text = (await gemini(uid, `Lies diese Seiten:\n${rest.join("\n")}\n\n${ask}`, { url_context: {} }, "fast", i.use)).text; }
      catch (e) { // Reserve: über die Websuche
        if (e instanceof GoogleError && ["no_gemini_key", "ai_limit", "ai_locked"].includes(e.code)) throw e;
        try { text = (await gemini(uid, `Finde und lies diese Seite im Web:\n${rest.join("\n")}\n\n${ask}`, { google_search: {} }, "default", i.use)).text; }
        catch { throw e; }
      }
      for (const u of rest) results.push({ url: u, title: "", excerpts: [text], full_content: text });
    }
    return { results };
  }
  if (tool === "parallel_extract") { // Seiten über Parallel lesen, etwa ein öffentliches LinkedIn-Profil (die alte App las Profile so)
    const key = Deno.env.get("PARALLEL_API_KEY");
    if (!key) throw new GoogleError("no_parallel_key", "Parallel Search ist nicht eingerichtet.", 412);
    const urls = (Array.isArray(i.urls) ? i.urls : []).map(String).filter((u: string) => /^https:\/\//.test(u)).slice(0, 5);
    if (!urls.length) throw new GoogleError("tool_error", "Keine https-Adresse angegeben.");
    await gate();
    const max = Math.min(Number(i.maxChars) || 6000, 20000);
    const r = await fetch("https://api.parallel.ai/v1/extract", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key }, body: JSON.stringify({ urls, objective: String(i.objective || "").slice(0, 2000) || null, advanced_settings: { full_content: { max_chars_per_result: max } } }), signal: AbortSignal.timeout(45000) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) throw new GoogleError("rate_limited", "Parallel-Limit erreicht.", 429);
    if (r.status === 402) throw new GoogleError("parallel_credits", "Parallel-Guthaben aufgebraucht.", 402);
    if (!r.ok) { console.log("parallel extract", r.status, JSON.stringify(j).slice(0, 300)); throw new GoogleError("tool_error", "Page reader error " + r.status, 502); }
    return { results: (j.results || []).filter((x: any) => x && /^https:\/\//.test(x.url)).map((x: any) => ({ url: x.url, title: x.title || "", text: String(x.full_content || (x.excerpts || []).join("\n")).slice(0, max), excerpts: (x.excerpts || []).map((e: unknown) => String(e).slice(0, 3000)) })), errors: (j.errors || []).map((e: any) => ({ url: e.url, type: e.error_type, status: e.http_status_code })) };
  }
  if (tool === "parallel_search") { // App-weiter Parallel-Key (Secret PARALLEL_API_KEY). Eigener Web-Index inklusive öffentlicher LinkedIn-Profile, wie in der alten App.
    const key = Deno.env.get("PARALLEL_API_KEY");
    if (!key) throw new GoogleError("no_parallel_key", "Parallel Search ist nicht eingerichtet.", 412);
    const queries = (Array.isArray(i.queries) ? i.queries : []).map((q: unknown) => String(q).slice(0, 200)).filter(Boolean).slice(0, 5);
    if (!queries.length) throw new GoogleError("tool_error", "Keine Suchanfrage angegeben.");
    await gate();
    const body: Record<string, unknown> = { search_queries: queries, objective: String(i.objective || "").slice(0, 2000) || null, mode: "basic", max_chars_total: Math.min(Number(i.maxChars) || 12000, 30000), advanced_settings: { max_results: Math.min(Number(i.maxResults) || 8, 20) } };
    if (Array.isArray(i.domains) && i.domains.length) (body.advanced_settings as any).source_policy = { include_domains: i.domains.slice(0, 10).map(String) };
    const r = await fetch("https://api.parallel.ai/v1/search", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(40000) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) throw new GoogleError("rate_limited", "Parallel-Limit erreicht.", 429);
    if (r.status === 402) throw new GoogleError("parallel_credits", "Parallel-Guthaben aufgebraucht.", 402);
    if (!r.ok) { console.log("parallel", r.status, JSON.stringify(j).slice(0, 300)); throw new GoogleError("tool_error", "Page reader error " + r.status, 502); }
    return { results: (j.results || []).filter((x: any) => x && /^https:\/\//.test(x.url)).map((x: any) => ({ url: x.url, title: x.title || "", date: x.publish_date || "", excerpts: (x.excerpts || []).map((e: unknown) => String(e).slice(0, 3000)) })) };
  }
  if (tool === "web_sources") {
    const co = String(i.company ?? "").slice(0, 80);
    const qs: string[] = (i.queries ?? []).filter((q: unknown) => typeof q === "string").slice(0, 8);
    const [wen, wde, gde, gen, bde, ben, ...found] = await Promise.all([wikiFind(co, "en"), wikiFind(co, "de"), newsFind(co, "de"), newsFind(co, "en"), bingNews(co, "de"), bingNews(co, "en"), ...qs.map(bingFind)]);
    // Bing liefert nichts: einfache Websuche als Reserve
    const search = await Promise.all(qs.map(async (q, k) => found[k].results.length ? { q, ...found[k] } : { q, ...(await searchFind(q)), bing: found[k].status }));
    const news = [...gde, ...gen, ...bde.items, ...ben.items];
    return { wiki: [wen, wde].filter(Boolean), news, search, why: { google_news: gde.length + gen.length, bing_news: [bde.status, ben.status, bde.error ?? ""] } };
  }
  if (tool === "web_research" && Array.isArray(i.urls)) { // Seiten lesen statt suchen: Gemini öffnet die Adressen selbst (url_context geht auch mit Free-Keys)
    const urls: string[] = i.urls.filter((u: unknown) => typeof u === "string" && okUrl(u as string)).slice(0, 20);
    const { text, urlMeta } = await gemini(uid, `Lies diese Seiten\n${urls.join("\n")}\n\n${String(i.input ?? "")}`, { url_context: {} }, i.tier === "default" ? "default" : "fast", i.use);
    // Gemini meldet die Adressen leicht verändert zurück (www, Schrägstrich, Kodierung): über einen Schlüssel aus Host und Pfad zuordnen
    const key = (u: string) => { try { const x = new URL(decodeURI(String(u))); return x.hostname.replace(/^www\./, "").toLowerCase() + decodeURIComponent(x.pathname).replace(/\/+$/, "").toLowerCase(); } catch { return String(u); } };
    const meta = (urlMeta as any[]).map((m) => ({ k: key(m.retrievedUrl ?? m.retrieved_url ?? ""), s: m.urlRetrievalStatus ?? m.url_retrieval_status ?? "" }));
    const st = new Map(meta.map((m) => [m.k, m.s]));
    return { answer: text, results: urls.map((u) => ({ url: u, status: st.get(key(u)) ?? "" })), queries: [], meta: meta.length };
  }
  if (tool === "web_research") {
    const { text, meta } = await gemini(uid, String(i.input ?? ""), { google_search: {} }, i.tier === "default" ? "default" : "fast", i.use);
    let results = sources(text, meta);
    // Google liefert Umleitungsadressen. resolve holt die echten Adressen, ohne Gemini, damit die App Quellen prüfen kann.
    if (i.resolve) results = await Promise.all(results.map(async (r: any) => ({ ...r, url: r.url ? await resolveUri(r.url) : "" })));
    return { answer: text, results, queries: meta.webSearchQueries ?? [] };
  }
  throw new GoogleError("tool_error", "Unbekanntes Such-Werkzeug: " + tool);
}

// ---------- Verbindung ----------
async function disconnect(uid: string) {
  await dropTokens(uid, await loadTokens(uid));
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in", message: "Bitte melde dich an." }, 401);
  const { server, tool, input = {}, tz: tzIn } = await req.json().catch(() => ({}));
  const tz = typeof tzIn === "string" && /^[A-Za-z_\/+-]{1,40}$/.test(tzIn) ? tzIn : "Europe/Berlin";
  try {
    let payload: unknown;
    if (server === "Google" && tool === "status") {
      const t = await loadTokens(uid);
      payload = { connected: !!t, ...granted(t?.scope) };
    } else if (server === "Google" && tool === "disconnect") payload = await disconnect(uid);
    else if (server === "Google Calendar") payload = await calendar(uid, tool, input, tz);
    else if (server === "Gmail") payload = await gmail(uid, tool, input);
    else if (server === "Google Docs") payload = await (DRIVE_TOOLS.includes(tool) ? drive : docs)(uid, tool, input);
    else if (server === "Parallel Search") payload = await web(uid, tool, input, pageGate(uid, req.headers.get("Authorization") ?? ""));
    else if (server === "Shared research") {
      const spent = { calls: 0, input: 0, output: 0, usd: 0 }, use = { ...input?.use, tally: spent };
      payload = { ...await shared(uid, { ...input, use }, {
        read: (urls, prompt) => web(uid, "web_research", { urls, input: prompt, tier: "fast", use }) as any,
        wiki: async (co) => (await Promise.all([wikiFind(co, "en"), wikiFind(co, "de")])).filter(Boolean),
      }), spent };
    }
    else throw new GoogleError("server_not_connected", `${server} ist in dieser App nicht verfügbar.`, 404);
    return json({ payload });
  } catch (e) {
    if (e instanceof GoogleError || e instanceof KnowledgeError || e instanceof AiError) return json({ error: e.code, message: e.message }, e.status);
    return json({ error: "tool_error", message: String((e as Error).message ?? e).slice(0, 300) }, 500);
  }
});
