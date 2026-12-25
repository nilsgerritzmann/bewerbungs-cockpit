// Füllt den Job radar eines Nutzers aus den gemeinsamen Stellen. Regeln sortieren vor, ein KI-Aufruf beurteilt die besten 20.
// Mit step "boards" liest sie stattdessen die nächsten Firmenlisten, Antwort { added, more }. Mit step "count" zählt sie nur die offenen Stellen je Fach, zur Kontrolle der Suche.
// Mit step "pool" liefert sie alle offenen Stellen in Kurzform, damit das Fenster "Job search" zählen kann, was zur Auswahl passt.
// Antwort: { state: "ok" | "profile", added, open }. Ohne Tabellen (Migration 0008) kommt shared_off, dann bleibt alles wie bisher.
import { cors, json, admin, userIdFrom } from "../_shared/crypto.ts";
import { askGemini, askKey } from "../_shared/ai.ts";
import { pullBoards } from "../_shared/boardfeed.ts";
import { freshJobs, openJobs, stillOpen } from "../_shared/jobfeed.ts";
import { entryKind, fieldOf } from "../_shared/fields.ts";
import { placeOf } from "../_shared/geo.ts";
import { rank, realPlaces, suitable, titleKey } from "../_shared/jobmatch.ts";
import { placeList } from "../_shared/searchrules.ts";
import * as R from "../_shared/radarrules.ts";
import { parseJson } from "../_shared/researchrules.ts";

const PILE = 20, REFILL = 10, MAX = 40; // Nachgefüllt wird auf 20, sobald höchstens 10 offen sind. Nach jeder neuen Suche kommen 10 dazu, bis 40 offen sind

async function ask(uid: string, prompt: string) {
  const k = await askKey(uid);
  const r = await askGemini(uid, k, { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }, "fast", { source: "shared", kind: "radar" }, Date.now() + 40000);
  if (!r.ok) throw new Error("gemini " + r.status);
  const j = await r.json();
  return parseJson((j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join(""));
}
/** Ohne Schlüssel, Kontingent oder bei Störung zählen die Regeln allein. */
const quiet = (p: Promise<any>) => p.catch((e) => { console.log("radar ai", String(e?.code ?? e?.message ?? e).slice(0, 120)); return null; });

async function fill(uid: string) {
  const db = admin(), rows = async (q: any) => { const { data, error } = await q; if (error) throw error; return data ?? []; };
  const docs = () => db.from("documents").select("path,data").eq("user_id", uid);
  const meta = Object.fromEntries((await rows(docs().in("path", ["meta/profile", R.STATE]))).map((d: any) => [d.path, d.data]));
  const w = R.wishes(meta["meta/profile"]);
  if (R.nothing(w)) return { state: "profile", added: 0 };

  const feed = await freshJobs(), old = meta[R.STATE] ?? {}, hash = R.hashOf([R.PREFS, w]), same = old.hash === hash;
  const mine = await rows(docs().like("path", "radar/%"));
  const isNew = !!feed && old.feed !== feed;
  let waiting = mine.filter((d: any) => d.path.startsWith("radar/job-") && d.data?.status === "Neu");
  if (isNew && waiting.length) { // Vorschläge, die es nicht mehr gibt, wandern ins Archiv
    const gone = new Set((await rows(db.from("shared_jobs").select("id").in("id", waiting.map((d: any) => Number(d.path.slice("radar/job-".length)))).not("gone_at", "is", null))).map((r: any) => "radar/job-" + r.id));
    for (const d of waiting) if (gone.has(d.path)) await db.from("documents").update({ data: { ...d.data, status: "Offline", online: false, statusBy: "check" } }).eq("user_id", uid).eq("path", d.path).eq("data->>status", "Neu");
    waiting = waiting.filter((d: any) => !gone.has(d.path));
  }
  const room = !same ? PILE : isNew ? Math.min(MAX - waiting.length, Math.max(REFILL, PILE - waiting.length)) : waiting.length > REFILL || old.empty ? 0 : PILE - waiting.length;
  if (room <= 0) return { state: "ok", added: 0, open: waiting.length };

  let prefs = old.prefs, byAi = !!old.byAi;
  if (!same || !byAi) { const g = R.guessPrefs(w), a = await quiet(ask(uid, R.prefsPrompt(w))); prefs = R.cleanPrefs(a, g); byAi = !!a; if (!a) prefs.languages = g.languages; }
  // Neue Wünsche: Vorschläge, zu denen der Nutzer noch nichts gesagt hat, passen nicht mehr. Nur eigene Einträge des Radars.
  const stale = same ? [] : waiting.map((d: any) => d.path);
  const known = new Set(mine.filter((d: any) => !stale.includes(d.path)).map((d: any) => d.path.slice("radar/job-".length)));
  const skipped: string[] = same ? old.skipped ?? [] : [];
  for (const s of skipped) known.add(s);
  const kept = mine.filter((d: any) => !stale.includes(d.path)).map((d: any) => ({ link: d.data?.link, title: d.data?.stelle, company: d.data?.firma }));
  const apps = await rows(db.from("documents").select("link:data->>link,title:data->>position,company:data->>company").eq("user_id", uid).like("path", "apps/%"));
  // Auch neu geschaltete Anzeigen erkennen, die der Nutzer unter anderer Nummer schon gesehen oder gespeichert hat
  const had = [...kept, ...apps], links = new Set(had.map((x: any) => R.urlKey(x.link)).filter(Boolean)), titles = new Set(had.filter((x: any) => x.title && x.company).map(titleKey));

  const jobs = (await openJobs()).filter((j) => !known.has(j.id) && !links.has(R.urlKey(j.url)) && !titles.has(titleKey(j)));
  const picks = await stillOpen(rank(jobs, prefs, { limit: room }) as R.Pick[]);
  const rated = R.applyJudge(picks, picks.length ? await quiet(ask(uid, R.judgePrompt(w, picks))) : null);
  const good = rated.filter((r) => r.score >= 50), today = new Date().toISOString().slice(0, 10);

  if (stale.length) { const { error } = await db.from("documents").delete().eq("user_id", uid).in("path", stale).eq("data->>status", "Neu"); if (error) throw error; }
  if (good.length) {
    const { error } = await db.from("documents").upsert(good.map((r) => ({ user_id: uid, path: "radar/job-" + r.job.id, data: R.radarDoc(r, prefs, today) })), { onConflict: "user_id,path", ignoreDuplicates: true });
    if (error) throw error;
  }
  const low = rated.filter((r) => r.score < 50).map((r) => r.job.id);
  const { error } = await db.from("documents").upsert({ user_id: uid, path: R.STATE, data: { hash, prefs, byAi, feed, empty: !picks.length, skipped: [...skipped, ...low].slice(-1000), at: new Date().toISOString() } }, { onConflict: "user_id,path" });
  if (error) throw error;
  return { state: "ok", added: good.length, open: waiting.length - stale.length + good.length };
}

/** Offene Stellen in Kurzform, gleiche Anzeigen einer Firma nur einmal, dazu die Orte und was die KI schon aus dem CV gelesen hat */
async function pool(uid: string) {
  const { data, error } = await admin().from("documents").select("path,data").eq("user_id", uid).in("path", ["meta/profile", R.STATE]);
  if (error) throw error;
  const meta = Object.fromEntries((data ?? []).map((d: any) => [d.path, d.data])), w = R.wishes(meta["meta/profile"]), old = meta[R.STATE];
  const seen = new Map<string, any[]>();
  for (const j of await openJobs()) {
    if (!suitable(j)) continue;
    const k = titleKey(j), cities = realPlaces(j).map((c) => placeOf(c)?.[0] ?? c), was = seen.get(k), { field } = fieldOf(j);
    if (was) was[3] = [...new Set([...was[3], ...cities])]; else seen.set(k, [j.id, j.title, j.company, [...new Set(cities)], field, entryKind(j.title, field), /remote/i.test(j.arrangement ?? "") ? 1 : 0]);
  }
  const jobs = [...seen.values()], guess = old?.hash === R.hashOf([R.PREFS, w]) ? old.prefs : R.guessPrefs(w);
  return { jobs, geo: placeList(jobs.flatMap((j) => j[3])), guess: { fields: guess.tracks ?? [] } };
}

/** Jede Stelle zählt einmal, bei ihrem Fach */
async function count() {
  const direct: Record<string, number> = {}, paid: Record<string, number> = {};
  for (const j of await openJobs()) { const k = fieldOf(j).field || "other", to = j.source === R.SOURCE ? paid : direct; to[k] = (to[k] ?? 0) + 1; }
  return { direct, paid };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in", message: "Please sign in" }, 401);
  const step = req.headers.get("content-type")?.includes("json") ? (await req.json().catch(() => null))?.step : "";
  try { return json(step === "boards" ? await pullBoards() : step === "count" ? await count() : step === "pool" ? await pool(uid) : await fill(uid)); }
  catch (e) {
    if ((e as any)?.off) return json({ error: "shared_off", message: (e as Error).message }, 503);
    console.log("radar failed", String((e as Error)?.message ?? e).slice(0, 200));
    return json({ error: "tool_error", message: "The job radar could not be filled" }, 500);
  }
});
