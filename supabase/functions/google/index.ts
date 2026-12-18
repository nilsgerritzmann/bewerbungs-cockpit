// Proxy für Gmail, Google Kalender und Websuche. Bildet die bisherigen Connector-Aufrufe
// (Gmail, Google Calendar, Parallel Search) nach, damit der Cockpit-Code unverändert bleibt.
// Body: { server, tool, input, tz }  →  { payload } oder { error, message }
import { admin, cors, getSecret, json, userIdFrom } from "../_shared/crypto.ts";
import { GoogleError, gfetch, loadTokens } from "../_shared/google.ts";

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
      if (Array.isArray(i.to) && i.to.length) lines.push("To: " + i.to.join(", "));
      let threadId: string | undefined;
      if (i.replyToMessageId) {
        const o = await gfetch(uid, `${GM}/messages/${encodeURIComponent(i.replyToMessageId)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`);
        threadId = o.threadId;
        const mid = hdr(o, "message-id");
        if (mid) { lines.push("In-Reply-To: " + mid, "References: " + [hdr(o, "references"), mid].filter(Boolean).join(" ")); }
      }
      const body = btoa(String.fromCharCode(...new TextEncoder().encode(String(i.body ?? "")))).replace(/(.{76})/g, "$1\r\n");
      lines.push("Subject: " + mime(String(i.subject ?? "")), "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", body);
      const d = await gfetch(uid, `${GM}/drafts`, { method: "POST", body: JSON.stringify({ message: { raw: b64urlStr(lines.join("\r\n")), ...(threadId ? { threadId } : {}) } }) });
      return { id: d.id, viewUrl: `https://mail.google.com/mail/u/0/#drafts?compose=${d.message?.id ?? ""}` };
    }
  }
  throw new GoogleError("tool_error", "Unbekanntes Gmail-Werkzeug: " + tool);
}

// ---------- Websuche über Gemini (mit dem Key des Nutzers) ----------
async function gemini(uid: string, prompt: string, tool: Record<string, unknown>) {
  const key = await getSecret(uid, "gemini_key");
  if (!key) throw new GoogleError("no_gemini_key", "Für die Websuche brauchst du deinen Gemini-Key (Einstellungen).", 412);
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [tool] }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw new GoogleError("rate_limited", "Gemini-Limit erreicht. Versuche es gleich noch einmal.", 429);
  if (!r.ok) throw new GoogleError("tool_error", j?.error?.message ?? "Gemini-Fehler " + r.status, 400);
  const c = j.candidates?.[0];
  return { text: (c?.content?.parts ?? []).map((p: any) => p.text ?? "").join(""), meta: c?.groundingMetadata ?? {} };
}
function sources(text: string, meta: any) {
  const chunks = (meta.groundingChunks ?? []).map((c: any) => c.web).filter(Boolean);
  if (!chunks.length) return [{ url: "", title: "Antwort", excerpts: [text], full_content: text }];
  const ex: string[][] = chunks.map(() => []);
  for (const s of meta.groundingSupports ?? []) for (const ix of s.groundingChunkIndices ?? []) if (ex[ix] && s.segment?.text) ex[ix].push(s.segment.text);
  return chunks.map((c: any, k: number) => ({ url: c.uri, title: c.title ?? "", excerpts: k === 0 ? [text, ...ex[k]] : ex[k], full_content: "" }));
}
async function web(uid: string, tool: string, i: any) {
  if (tool === "web_search") {
    const qs = (i.search_queries ?? []).join("; ");
    const { text, meta } = await gemini(uid, `Ziel: ${i.objective}\nSuchbegriffe: ${qs}\n\nRecherchiere im Web. Antworte knapp und sachlich auf Deutsch mit konkreten Angaben wie Namen, Adressen, E-Mail-Adressen, Zahlen. Nenne nur, was du gefunden hast.`, { google_search: {} });
    return { results: sources(text, meta) };
  }
  if (tool === "web_fetch") {
    const urls: string[] = (i.urls ?? []).filter((u: string) => /^https:\/\//.test(u)).slice(0, 5);
    if (!urls.length) throw new GoogleError("tool_error", "Keine https-Adresse angegeben.");
    const { text } = await gemini(uid, `Lies diese Seiten:\n${urls.join("\n")}\n\nAufgabe: ${i.objective ?? "Fasse den Inhalt zusammen."}\nAntworte sachlich auf Deutsch, gib bei Stellenanzeigen Aufgaben, Anforderungen und Angebot vollständig wieder.`, { url_context: {} });
    return { results: urls.map((u) => ({ url: u, title: "", excerpts: [text], full_content: text })) };
  }
  if (tool === "web_research") {
    const { text, meta } = await gemini(uid, String(i.input ?? ""), { google_search: {} });
    return { answer: text, results: sources(text, meta) };
  }
  throw new GoogleError("tool_error", "Unbekanntes Such-Werkzeug: " + tool);
}

// ---------- Verbindung ----------
async function disconnect(uid: string) {
  const t = await loadTokens(uid);
  if (t?.refresh_token) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: t.refresh_token }) }).catch(() => {});
  await admin().from("user_secrets").delete().eq("user_id", uid).eq("kind", "google_tokens");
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
      const sc = (t?.scope ?? "").split(" ");
      payload = { connected: !!t, calendar: sc.some((s) => s.endsWith("/calendar.events")), gmail: sc.some((s) => s.endsWith("/gmail.readonly")) && sc.some((s) => s.endsWith("/gmail.compose")) };
    } else if (server === "Google" && tool === "disconnect") payload = await disconnect(uid);
    else if (server === "Google Calendar") payload = await calendar(uid, tool, input, tz);
    else if (server === "Gmail") payload = await gmail(uid, tool, input);
    else if (server === "Parallel Search") payload = await web(uid, tool, input);
    else throw new GoogleError("server_not_connected", `${server} ist in dieser App nicht verfügbar.`, 404);
    return json({ payload });
  } catch (e) {
    if (e instanceof GoogleError) return json({ error: e.code, message: e.message }, e.status);
    return json({ error: "tool_error", message: String((e as Error).message ?? e).slice(0, 300) }, 500);
  }
});
