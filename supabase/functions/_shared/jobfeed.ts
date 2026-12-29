// Stellen für alle Nutzer holen: höchstens alle vier Tage eine bezahlte Suche, abwechselnd nach Fächern und nach großen Arbeitgebern, ausgelöst vom ersten Nutzer, der den Job radar öffnet. Öffnet ihn niemand, kostet es nichts.
// Quelle: Apify-Actor fantastic-jobs/career-site-job-listing-feed. Bedingungen (developer.fantastic.jobs/terms, gelesen 25.12.2026): Zeigen im eigenen Produkt erlaubt (9.5),
// kein Weiterverkauf als Datenbank (9.1), beanstandete Anzeigen binnen 30 Tagen entfernen (9.8).
import { admin } from "./crypto.ts";
import { addBoards, boardsAt } from "./boardfeed.ts";
import * as R from "./radarrules.ts";

const API = Deno.env.get("APIFY_API") ?? "https://api.apify.com/v2", ACTOR = "Dn2KJLnaNC5vFGkEw";
const START = { waitForFinish: "60", maxTotalChargeUsd: "0.62" }; // harte Kostengrenze je Lauf
const EVERY = 4 * R.DAY, RETRY = R.DAY;

async function api(path: string, init: RequestInit = {}) {
  const r = await fetch(API + path, { ...init, headers: { "content-type": "application/json", Authorization: "Bearer " + Deno.env.get("APIFY_TOKEN") }, signal: AbortSignal.timeout(70000) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`apify ${r.status} ${j?.error?.type ?? ""}`);
  return j;
}
const must = ({ error }: { error: any }) => { if (error) throw new Error("shared_jobs " + error.message); };

async function store(run: any, kind: R.Run) {
  const db = admin(), now = new Date().toISOString();
  const items: any[] = await api(`/datasets/${encodeURIComponent(run.defaultDatasetId)}/items?clean=true&format=json&limit=1000&fields=${[...R.FIELDS, "error"].join(",")}`);
  const rows = [...new Map(items.map((x) => R.rowOf(x, now)).filter((r) => !!r).map((r) => [r!.source_id, r!])).values()];
  if (!rows.length) { console.log("job feed empty", String(items[0]?.error ?? "")); return 0; }
  // Vor dem Übernehmen lesen, was auf Wunsch einer Firma entfernt wurde: das darf nicht wiederkommen
  const { data: blocked, error } = await db.from("shared_jobs").select("source_id").eq("source", R.SOURCE).eq("facts->>blocked", "true");
  must({ error });
  const no = new Set((blocked ?? []).map((b: any) => b.source_id)), keep = rows.filter((r) => !no.has(r.source_id));
  for (let i = 0; i < keep.length; i += 200) must(await db.from("shared_jobs").upsert(keep.slice(i, i + 200), { onConflict: "source,source_id" }));
  const since = kind === "fields" ? R.goneSince(rows) : null; // der Lauf nach Arbeitgebern sagt nichts über die übrigen Firmen
  if (since) must(await db.from("shared_jobs").update({ gone_at: now }).eq("source", R.SOURCE).is("gone_at", null).lt("last_seen", now).gte("posted_at", since).or(R.ALWAYS.map((t) => `title.ilike.*${t}*`).join()));
  await addBoards(keep.map((r) => r.url)).catch((e) => console.log("boards not added", e.message));
  return keep.length;
}

/** Firmen aus den gratis gelesenen Listen */
async function direct(): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < 25; i++) {
    const { data, error } = await admin().from("shared_jobs").select("company").like("source", "board:%").is("gone_at", null).order("id").range(i * 1000, i * 1000 + 999);
    if (error) console.log("direct companies not read", error.message);
    out.push(...(data ?? []).map((d: any) => String(d.company ?? "")));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** Liefert den Stand der gemeinsamen Stellen und sucht vorher neu, wenn es an der Zeit ist. Wirft nur, wenn die Tabellen fehlen. */
export async function freshJobs(): Promise<string> {
  const [paid, free] = await Promise.all([search(), boardsAt().catch(() => "")]);
  return free ? paid + "|" + free : paid;
}
async function search(): Promise<string> {
  const db = admin(), at = Date.now(), now = new Date(at).toISOString();
  const { data: s, error } = await db.from("shared_jobs_run").select("*").eq("source", R.SOURCE).maybeSingle();
  if (error || !s) throw Object.assign(new Error("shared_jobs is not set up: " + (error?.message ?? "no row")), { off: true });
  const last = s.imported_at ? new Date(s.imported_at).toISOString() : ""; // Postgres schreibt die Zeit anders als JavaScript, der Radar vergleicht den Text
  const due = last && / jobs$/.test(s.note) ? Math.min(Date.parse(s.next_start), Date.parse(last) + EVERY) : Date.parse(s.next_start); // gilt auch, wenn der Abstand kürzer geworden ist
  if (!Deno.env.get("APIFY_TOKEN") || due > at) return last;
  // Sperre in einem Schritt setzen: Nur wer die Zeile ändert, darf suchen
  const { data: mine } = await db.from("shared_jobs_run").update({ locked_until: new Date(at + 3 * 60000).toISOString() }).eq("source", R.SOURCE).lte("locked_until", now).eq("next_start", s.next_start).select("source");
  if (!mine?.length) return last;
  const done = async (o: Record<string, unknown>) => must(await db.from("shared_jobs_run").update({ locked_until: now, ...o }).eq("source", R.SOURCE));
  try {
    let kind: R.Run = R.runOf(s.note); // ein noch nicht übernommener Lauf ist der, den der Vermerk nennt
    const wait = async (ms: number, note: string) => { await done({ next_start: new Date(at + ms).toISOString(), note: kind + ", " + note }); return last; };
    const going = (r: any) => r?.status === "READY" || r?.status === "RUNNING";
    // Ein bezahlter Lauf, der noch nicht übernommen ist (etwa nach einem Abbruch), geht vor. Nach einem Fehlschlag einen Tag Pause
    let run = (await api(`/actors/${ACTOR}/runs/last`).catch((e) => { if (/ 404 /.test(e.message)) return null; throw e; }))?.data;
    if (going(run)) return await wait(5 * 60000, "still running");
    if (run && run.status !== "SUCCEEDED" && at - Date.parse(run.startedAt) < RETRY) return await wait(RETRY, "run " + run.status);
    const open = run?.status === "SUCCEEDED" && run.id !== s.last_run_id && at - Date.parse(run.finishedAt) <= EVERY;
    let n = open ? await store(run, kind) : 0;
    if (!n) { // auch, wenn der vorige Lauf nichts gebracht hat
      // Vor dem Start vormerken: Bricht die Funktion ab, geht es frühestens in einer Stunde weiter, und dann zuerst mit diesem Lauf
      if (open || / (jobs|empty)$/.test(s.note)) kind = R.nextRun(s.note); // nach einer Störung dieselbe Art noch einmal, nach einem leeren Lauf die andere
      must(await db.from("shared_jobs_run").update({ next_start: new Date(at + 3600e3).toISOString(), note: kind + ", started" }).eq("source", R.SOURCE));
      const query = kind === "employers" ? R.bigQuery() : R.without(R.openQuery(), await direct());
      run = (await api(`/actors/${ACTOR}/runs?${new URLSearchParams(START)}`, { method: "POST", body: JSON.stringify(query) })).data;
      if (going(run)) return await wait(5 * 60000, "still running");
      if (run.status !== "SUCCEEDED") return await wait(RETRY, "run " + run.status);
      n = await store(run, kind);
      // Die Quelle meldet auch eine ungültige Suche als Erfolg. Der Lauf gilt als erledigt, morgen kommt die andere Art dran
      if (!n) { await done({ last_run_id: run.id, next_start: new Date(at + RETRY).toISOString(), note: kind + ", empty" }); return last; }
    }
    const next = Math.max(at + 3600e3, Date.parse(run.finishedAt) + EVERY);
    await done({ last_run_id: run.id, imported_at: now, next_start: new Date(next).toISOString(), note: `${kind}, ${n} jobs` });
    return now;
  } catch (e) {
    const note = R.runOf((await db.from("shared_jobs_run").select("note").eq("source", R.SOURCE).maybeSingle()).data?.note) + ", " + String((e as Error).message).slice(0, 200);
    console.log("job feed failed", note);
    await done({ next_start: new Date(at + RETRY).toISOString(), note }).catch(() => {});
    return last;
  }
}

type Jobs = ReturnType<typeof R.jobOf>[];
const KEEP = 5 * 60000;
let kept: { stamp: string; until: number; jobs: Promise<Jobs> } | undefined;
/** Alle offenen Stellen, fünf Minuten je Instanz gemerkt: Jeder Start der App fragt danach. Hat sich der Stand (freshJobs) geändert, wird neu gelesen. Nur lesen, die Liste gehört allen. */
export function openJobs(stamp?: string): Promise<Jobs> {
  if (kept && kept.until > Date.now() && (stamp === undefined || stamp === kept.stamp)) return kept.jobs;
  const mine = kept = { stamp: stamp ?? "", until: Date.now() + KEEP, jobs: readJobs() };
  mine.jobs.catch(() => { if (kept === mine) kept = undefined; });
  return mine.jobs;
}
/** Direkt gelesene Listen sind vollständig, dort zählt nur, ob die Stelle noch dabei ist, bei der bezahlten Suche auch das Alter. */
async function readJobs(): Promise<Jobs> {
  const db = admin(), since = (days: number) => new Date(Date.now() - days * R.DAY).toISOString(), out: any[] = [];
  const list = async (q: (from: number) => any) => { for (let i = 0; i < 25; i++) { const { data, error } = await q(i * 1000); if (error) throw error; out.push(...data ?? []); if ((data ?? []).length < 1000) return; } };
  const base = () => db.from("shared_jobs").select("id,source,url,title,company,cities,language,level,facts,posted_at,valid_until,first_seen").is("gone_at", null).order("posted_at", { ascending: false }).order("id");
  await Promise.all([list((n) => base().eq("source", R.SOURCE).gte("posted_at", since(45)).range(n, n + 999)), list((n) => base().like("source", "board:%").gte("posted_at", since(180)).gte("last_seen", since(14)).range(n, n + 999))]);
  return out.filter((r) => !r.valid_until || Date.parse(r.valid_until) > Date.now() - R.DAY).map(R.jobOf);
}
/** Vor dem Vorschlagen kurz nachsehen, ob die Anzeige noch da ist. Nur eine klare Absage der Seite zählt. */
export async function stillOpen<T extends { job: { id: string | number; url: string } }>(picks: T[]): Promise<T[]> {
  const gone = new Set((await Promise.all(picks.map(async ({ job }) => {
    try { const r = await fetch(job.url, { signal: AbortSignal.timeout(5000) }); await r.body?.cancel(); return r.status === 404 || r.status === 410 ? String(job.id) : ""; } catch { return ""; }
  }))).filter(Boolean));
  if (gone.size) { kept = undefined; const { error } = await admin().from("shared_jobs").update({ gone_at: new Date().toISOString() }).in("id", [...gone].map(Number)); if (error) console.log("gone not saved", error.message); }
  return picks.filter((p) => !gone.has(String(p.job.id)));
}
