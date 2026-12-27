// Gemeinsame Recherche: erst im Speicher nachsehen, sonst einmal recherchieren und für alle ablegen (Tabelle shared_research, Migration 0007).
// Quellen sind nur Trefferseiten und Webseiten, die Gemini öffnet. Parallel Search kommt hier nie vor:
// Dessen Bedingungen verbieten, Ergebnisse für andere Endkunden zu speichern (parallel.ai/customer-terms 2(b), gelesen 25.12.2026).
import { askGemini, askKey, type Use } from "./ai.ts";
import { companyKey, companyShort } from "./company.ts";
import { admin } from "./crypto.ts";
import * as R from "./researchrules.ts";

/** Seiten lesen und Wikipedia finden, beides liefert die Funktion google. */
export type Web = {
  read: (urls: string[], prompt: string) => Promise<{ answer: string; results: { url: string; status: string }[] }>;
  wiki: (company: string) => Promise<string[]>;
};
export class KnowledgeError extends Error { constructor(public code: string, message: string, public status: number) { super(message); } }

type Row = { kind: string; key: string; data: any; sources: string[]; ok: boolean; version: number; fetched_at: string; expires_at: string };
const today = () => new Date().toISOString().slice(0, 10);
const fresh = (r?: Row) => !!r && Date.parse(r.expires_at) > Date.now();

async function load(kinds: string[], key: string): Promise<Record<string, Row>> {
  const { data, error } = await admin().from("shared_research").select("*").in("kind", kinds).eq("key", key).eq("version", R.VERSION);
  if (error) throw new KnowledgeError("shared_off", "shared_research is not set up: " + error.message, 503);
  return Object.fromEntries((data ?? []).map((r: Row) => [r.kind, r]));
}
async function store(kind: string, key: string, data: any, sources: string[], ok: boolean, days: number): Promise<Row> {
  const row: Row = { kind, key, data, sources: [...new Set(sources)].slice(0, 200), ok, version: R.VERSION, fetched_at: new Date().toISOString(), expires_at: new Date(Date.now() + days * R.DAY).toISOString() };
  const { error } = await admin().from("shared_research").upsert(row);
  if (error) console.log("shared_research upsert failed", error.message); // der Nutzer bekommt sein Ergebnis trotzdem
  return row;
}
/** Die Erneuerung ging schief: alten guten Stand noch eine Woche zeigen, fetched_at bleibt ehrlich. */
async function keep(r: Row): Promise<Row> {
  await admin().from("shared_research").update({ expires_at: new Date(Date.now() + 7 * R.DAY).toISOString() }).eq("kind", r.kind).eq("key", r.key);
  return r;
}

const FATAL = ["no_gemini_key", "ai_limit", "ai_locked", "no_pass"];
const quiet = <T>(p: Promise<T>, none: T): Promise<T> => p.catch((e) => { if (FATAL.includes(e?.code)) throw e; console.log("shared step failed", String(e?.message ?? e).slice(0, 160)); return none; });

/** Trefferseiten lesen, dann die gefundenen Seiten. Liefert Notizen, Kurztexte und die Adressen, die als Quelle zählen. */
async function gather(web: Web, kind: "process" | "company" | "news", t: R.Topic, extra: string[]) {
  const pages = R.pagesFor(kind, t), size = pages.length > 5 ? Math.ceil(pages.length / 2) : pages.length;
  const groups = [pages.slice(0, size), pages.slice(size)].filter((g) => g.length);
  const hits = (await Promise.all(groups.map((g) => quiet(web.read(g.map((p) => p.url), R.hitsPrompt(g)).then((r) => R.parseHits(r.answer, g)), [])))).flat();
  // Bis zu 30 Seiten in zwei Aufrufen. Das Ergebnis gilt für alle und lange, da lohnt sich mehr Material als bei einem einzelnen Briefing.
  const urls = R.readList(hits, extra, 30), half = Math.ceil(urls.length / 2);
  const notes = await Promise.all((urls.length > 8 ? [urls.slice(0, half), urls.slice(half)] : urls.length ? [urls] : []).map((l) => quiet(web.read(l, R.notesPrompt(kind, t.company)), { answer: "", results: [] })));
  const good = notes.map((n) => ({ text: n.answer, ok: n.results.filter((r) => /SUCCESS/.test(r.status)).map((r) => r.url) })).filter((n) => n.ok.length);
  const read = good.flatMap((n) => n.ok);
  const sn = hits.filter((h) => h.snippet.length > 40).slice(0, 30);
  return { notes: good.map((n) => n.text.slice(0, 20000)).join("\n"), snippets: sn.map((h) => `${h.url} ${h.title}${h.date ? " " + h.date : ""} Kurztext ${h.snippet}`).join("\n"), sources: [...read, ...sn.map((h) => h.url)] };
}

type Ask = (prompt: string) => Promise<any>;
/** Ein Auswertungsaufruf mit JSON-Modus. Ist die Antwort trotzdem kaputt, ein zweiter Versuch. */
const asker = (uid: string, use: Use): Ask => async (prompt) => {
  const k = await askKey(uid, use);
  for (let n = 0; ; n++) {
    const r = await askGemini(uid, k, { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }, "default", { ...use, source: "shared" }, Date.now() + 50000);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new KnowledgeError(r.status === 429 ? "rate_limited" : "tool_error", j?.error?.message ?? "Gemini error " + r.status, r.status === 429 ? 429 : 502);
    try { return R.parseJson((j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("")); } catch (e) { if (n) throw e; }
  }
};

/** trace: Material und rohe Antworten für die Fehlersuche, nur auf Wunsch (input.debug) und nie gespeichert. */
async function runProcess(web: Web, ask: Ask, t: R.Topic, trace: any[]) {
  const g = await gather(web, "process", t, []);
  trace.push({ notes: g.notes, snippets: g.snippets, sources: g.sources });
  if (!g.sources.length) return null;
  const run = async (parts: string[], hint: string) => {
    const [iv, pr] = await Promise.all(["interview", "process"].map((p) => (parts.includes(p) ? quiet(ask(R.evalPrompt(p, t, g.notes, g.snippets, today()) + hint), null) : null)));
    trace.push(structuredClone({ interview: iv, process: pr }));
    return R.cleanProcess(R.ground(iv ?? {}, g.sources), R.ground(pr ?? {}, g.sources));
  };
  let data = await run(["interview", "process"], "");
  // Eine Lücke bekommt einen zweiten Blick auf dasselbe Material, bevor der Lauf als zu dünn gilt
  const gaps = R.processGaps(data);
  if (gaps.length) data = R.mergeProcess(data, await run(gaps, R.SECOND_LOOK));
  return { data, sources: g.sources };
}
async function runCompany(web: Web, ask: Ask, t: R.Topic, kind: "company" | "news") {
  const wiki = kind === "company" ? (await quiet(web.wiki(t.company), [])).filter((u) => R.wikiFits(u, t.company)) : [];
  const g = await gather(web, kind, t, wiki);
  if (!g.sources.length) return null;
  const o = await quiet(ask(R.evalPrompt(kind, t, g.notes, g.snippets, today())), null);
  return o ? { data: R.ground(o, g.sources), sources: g.sources } : null;
}

const newsDays = (l: unknown[]) => (l.length < 3 ? R.TTL.fewNews : R.TTL.news);
const out = (r: Row, cached: boolean) => ({ data: r.data, sources: r.sources, fetchedAt: r.fetched_at, cached });

/** input: { kind: "process" | "company", company, category, position, country, renew, use }. Was der Nutzer schickt, geht nur gefiltert in Aufträge. */
export async function shared(uid: string, i: any, web: Web) {
  let name = companyShort(i.company), key = companyKey(i.company);
  if (key.length < 2 || !["process", "company"].includes(i.kind)) throw new KnowledgeError("bad_request", "company or kind missing", 400);
  const kinds = i.kind === "company" ? ["company", "news"] : ["process"];
  const { data: al } = await admin().from("company_alias").select("company_key,name").eq("alias_key", key).maybeSingle();
  if (al) { key = al.company_key; name = al.name; }
  const tr = R.trackOf(i.category, i.position), t: R.Topic = { company: name, track: tr.label, trackKey: tr.key, country: R.countryOf(i.country) };
  const id = i.kind === "company" ? key : R.processKey(key, t);
  const have = await load(kinds, id);
  // renew: neu suchen, aber höchstens einmal je Woche, egal wer es auslöst
  const use = (r?: Row) => fresh(r) && !(i.renew === true && Date.now() - Date.parse(r!.fetched_at) > 7 * R.DAY);
  // peek: nur nachsehen, was im Speicher liegt, kostet nie einen KI-Aufruf
  if (i.peek === true) return { peek: kinds.map((k) => ({ kind: k, stored: !!have[k], ok: !!have[k]?.ok, fresh: fresh(have[k]), fetchedAt: have[k]?.fetched_at ?? null, expiresAt: have[k]?.expires_at ?? null })) };
  const ask = asker(uid, i.use ?? {}), t0 = Date.now();

  if (i.kind === "process") {
    const trace: any[] = [], more = i.debug === true ? { trace } : {};
    const old = have.process;
    if (use(old)) return old.ok ? { process: out(old, true) } : { process: null, thin: true };
    const n = await runProcess(web, ask, t, trace);
    console.log(`shared process ${id} ms=${Date.now() - t0} questions=${n?.data.interview.questions.length ?? 0} stages=${n?.data.process.stages.length ?? 0} sources=${n?.sources.length ?? 0}`);
    if (!n) return { process: old?.ok ? out(await keep(old), true) : null, thin: !old?.ok, ...more };
    const data = R.mergeProcess(old?.data, n.data), ok = R.goodProcess(data);
    const row = await store("process", id, data, [...n.sources, ...(old?.sources ?? [])], ok, ok ? R.TTL.process : data.interview.questions.length >= 3 ? R.TTL.retry : R.TTL.thin);
    if (!ok) console.log(`shared process ${id} thin, questions=${data.interview.questions.length} stages=${data.process.stages.length}`);
    return ok ? { process: out(row, false), ...more } : { process: null, thin: true, ...more, have: [data.interview.questions.length, data.process.stages.length, n.sources.length] };
  }

  let { company, news } = have, ran = false;
  if (!use(company)) {
    const n = await runCompany(web, ask, t, "company"), c = n && R.cleanCompany(n.data);
    if (n && c && typeof c.about === "string") {
      const data = R.mergeCompany(company?.data, c), nw = R.mergeNews(news?.data?.news, R.cleanNews(n.data.news, today()), today()), good = R.goodCompany(data);
      company = await store("company", id, data, n.sources, true, good ? R.TTL.company : R.TTL.thin);
      if (nw.length) news = await store("news", id, { news: nw }, n.sources, true, newsDays(nw));
      ran = true;
    } else if (company) company = await keep(company);
  }
  if (!company) return { company: null };
  if (!ran && !use(news)) {
    const n = await runCompany(web, ask, t, "news"), nw = R.mergeNews(news?.data?.news, R.cleanNews(n?.data?.news, today()), today());
    // auch ohne Treffer ablegen, sonst sucht jedes Briefing dieselben Nachrichten vergeblich
    if (n) news = await store("news", id, { news: nw }, n.sources, true, newsDays(nw));
  }
  console.log(`shared company ${id} ms=${Date.now() - t0} ran=${ran} news=${news?.data?.news?.length ?? 0}`);
  return { company: out(company, !ran), news: news ? out(news, !ran) : null };
}
