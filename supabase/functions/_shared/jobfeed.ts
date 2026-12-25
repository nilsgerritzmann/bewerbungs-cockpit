// Stellen für alle Nutzer holen: höchstens eine bezahlte Suche je Woche, ausgelöst vom ersten Nutzer, der den Job radar öffnet. Öffnet ihn niemand, kostet es nichts.
// Quelle: Apify-Actor fantastic-jobs/career-site-job-listing-feed. Bedingungen (developer.fantastic.jobs/terms, gelesen 25.12.2026): Zeigen im eigenen Produkt erlaubt (9.5),
// kein Weiterverkauf als Datenbank (9.1), beanstandete Anzeigen binnen 30 Tagen entfernen (9.8).
import { admin } from "./crypto.ts";
import * as R from "./radarrules.ts";

const API = Deno.env.get("APIFY_API") ?? "https://api.apify.com/v2", ACTOR = "Dn2KJLnaNC5vFGkEw";
const START = { waitForFinish: "60", maxTotalChargeUsd: "1.2" }; // harte Kostengrenze je Lauf
const EVERY = 7 * R.DAY, RETRY = R.DAY;

async function api(path: string, init: RequestInit = {}) {
  const r = await fetch(API + path, { ...init, headers: { "content-type": "application/json", Authorization: "Bearer " + Deno.env.get("APIFY_TOKEN") }, signal: AbortSignal.timeout(70000) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`apify ${r.status} ${j?.error?.type ?? ""}`);
  return j;
}
const must = ({ error }: { error: any }) => { if (error) throw new Error("shared_jobs " + error.message); };

async function store(run: any) {
  const db = admin(), now = new Date().toISOString();
  const items: any[] = await api(`/datasets/${encodeURIComponent(run.defaultDatasetId)}/items?clean=true&format=json&limit=1000&fields=${R.FIELDS.join(",")}`);
  const rows = [...new Map(items.map((x) => R.rowOf(x, now)).filter((r) => !!r).map((r) => [r!.source_id, r!])).values()];
  if (!rows.length) throw new Error("no usable jobs");
  // Vor dem Übernehmen lesen, was auf Wunsch einer Firma entfernt wurde: das darf nicht wiederkommen
  const { data: blocked, error } = await db.from("shared_jobs").select("source_id").eq("source", R.SOURCE).eq("facts->>blocked", "true");
  must({ error });
  const no = new Set((blocked ?? []).map((b: any) => b.source_id)), keep = rows.filter((r) => !no.has(r.source_id));
  for (let i = 0; i < keep.length; i += 200) must(await db.from("shared_jobs").upsert(keep.slice(i, i + 200), { onConflict: "source,source_id" }));
  const since = R.goneSince(rows);
  if (since) must(await db.from("shared_jobs").update({ gone_at: now }).eq("source", R.SOURCE).is("gone_at", null).lt("last_seen", now).gte("posted_at", since));
  return keep.length;
}

/** Liefert den Stand der gemeinsamen Stellen und sucht vorher neu, wenn es an der Zeit ist. Wirft nur, wenn die Tabellen fehlen. */
export async function freshJobs(): Promise<string> {
  const db = admin(), at = Date.now(), now = new Date(at).toISOString();
  const { data: s, error } = await db.from("shared_jobs_run").select("*").eq("source", R.SOURCE).maybeSingle();
  if (error || !s) throw Object.assign(new Error("shared_jobs is not set up: " + (error?.message ?? "no row")), { off: true });
  const last = s.imported_at ? new Date(s.imported_at).toISOString() : ""; // Postgres schreibt die Zeit anders als JavaScript, der Radar vergleicht den Text
  if (!Deno.env.get("APIFY_TOKEN") || Date.parse(s.next_start) > at) return last;
  // Sperre in einem Schritt setzen: Nur wer die Zeile ändert, darf suchen
  const { data: mine } = await db.from("shared_jobs_run").update({ locked_until: new Date(at + 3 * 60000).toISOString() }).eq("source", R.SOURCE).lte("locked_until", now).lte("next_start", now).select("source");
  if (!mine?.length) return last;
  const done = async (o: Record<string, unknown>) => must(await db.from("shared_jobs_run").update({ locked_until: now, ...o }).eq("source", R.SOURCE));
  try {
    const wait = async (ms: number, note: string) => { await done({ next_start: new Date(at + ms).toISOString(), note }); return last; };
    const going = (r: any) => r?.status === "READY" || r?.status === "RUNNING";
    // Ein bezahlter Lauf, der noch nicht übernommen ist (etwa nach einem Abbruch), geht vor. Nach einem Fehlschlag einen Tag Pause
    let run = (await api(`/actors/${ACTOR}/runs/last`).catch((e) => { if (/ 404 /.test(e.message)) return null; throw e; }))?.data;
    if (going(run)) return await wait(5 * 60000, "still running");
    if (run && run.status !== "SUCCEEDED" && at - Date.parse(run.startedAt) < RETRY) return await wait(RETRY, "run " + run.status);
    if (run?.status !== "SUCCEEDED" || run.id === s.last_run_id || at - Date.parse(run.finishedAt) > EVERY) {
      // Vor dem Start vormerken: Bricht die Funktion ab, geht es frühestens in einer Stunde weiter, und dann zuerst mit diesem Lauf
      must(await db.from("shared_jobs_run").update({ next_start: new Date(at + 3600e3).toISOString() }).eq("source", R.SOURCE));
      run = (await api(`/actors/${ACTOR}/runs?${new URLSearchParams(START)}`, { method: "POST", body: JSON.stringify(R.QUERY) })).data;
      if (going(run)) return await wait(5 * 60000, "still running");
      if (run.status !== "SUCCEEDED") return await wait(RETRY, "run " + run.status);
    }
    const n = await store(run), next = Math.max(at + 3600e3, Date.parse(run.finishedAt) + EVERY);
    await done({ last_run_id: run.id, imported_at: now, next_start: new Date(next).toISOString(), note: n + " jobs" });
    return now;
  } catch (e) {
    const note = String((e as Error).message).slice(0, 200);
    console.log("job feed failed", note);
    await done({ next_start: new Date(at + RETRY).toISOString(), note }).catch(() => {});
    return last;
  }
}

export async function openJobs() {
  const { data, error } = await admin().from("shared_jobs").select("id,url,title,company,cities,language,level,facts,valid_until").eq("source", R.SOURCE).is("gone_at", null)
    .gte("posted_at", new Date(Date.now() - 45 * R.DAY).toISOString()).order("posted_at", { ascending: false }).limit(1000);
  if (error) throw error;
  return (data ?? []).filter((r: any) => !r.valid_until || Date.parse(r.valid_until) > Date.now() - R.DAY).map(R.jobOf);
}
