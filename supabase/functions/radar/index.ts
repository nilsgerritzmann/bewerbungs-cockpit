// Bewertet die gemeinsamen Stellen für einen Nutzer, per Skript und ohne KI (jobmatch.ts). Die KI liest nur den CV, einmal je Fassung.
// Antwort: { state: "ok" | "profile", jobs, total }. jobs sind alle passenden Stellen, beste zuerst, ohne die schon entschiedenen. Gespeichert wird eine Stelle erst, wenn der Nutzer sie nimmt oder ausblendet.
// Mit step "list" sucht die Funktion nichts Neues und fragt keine KI, für die Zahl am Knopf. Mit step "boards" liest sie die nächsten Firmenlisten, Antwort { added, more }.
// Mit step "count" zählt sie nur die offenen Stellen je Fach, zur Kontrolle der Suche.
// Mit step "pool" liefert sie alle offenen Stellen in Kurzform, damit das Fenster "Job search" zählen kann, was zur Auswahl passt.
// Ohne Tabellen (Migration 0008) kommt shared_off, dann bleibt alles wie bisher.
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

const CHECK = 20, CHECK_EVERY = R.DAY / 2; // so viele der besten Stellen prüft der Server, ob es sie noch gibt

async function ask(uid: string, prompt: string) {
  const k = await askKey(uid, { kind: "radar" });
  const r = await askGemini(uid, k, { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }, "fast", { source: "shared", kind: "radar" }, Date.now() + 40000);
  if (!r.ok) throw new Error("gemini " + r.status);
  const j = await r.json();
  return parseJson((j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join(""));
}
/** Ohne Schlüssel, Kontingent oder bei Störung zählt, was wörtlich im CV steht. */
const quiet = (p: Promise<any>) => p.catch((e) => { console.log("radar ai", String(e?.code ?? e?.message ?? e).slice(0, 120)); return null; });

async function fill(uid: string, listOnly: boolean) {
  const db = admin(), rows = async (q: any) => { const { data, error } = await q; if (error) throw error; return data ?? []; };
  const docs = () => db.from("documents").select("path,data").eq("user_id", uid);
  const meta = Object.fromEntries((await rows(docs().in("path", ["meta/profile", R.STATE]))).map((d: any) => [d.path, d.data]));
  const w = R.wishes(meta["meta/profile"]);
  if (R.nothing(w)) return { state: "profile", jobs: [] };
  const stamp = listOnly ? undefined : await freshJobs();

  // Kurzprofil: gilt, bis sich der CV ändert. Ein neuer Ort oder ein neues Fach kostet nichts.
  const old = meta[R.STATE] ?? {}, cvHash = R.hashOf([R.CV_V, w.cv]), guess = R.guessCv(w.cv), known = old.cvHash === cvHash && old.byAi;
  let cv: R.Cv = known ? R.cleanCv({ degree: old.cv?.degree, languages: old.cv?.languages, skills: old.cv?.terms, studies: old.cv?.studies }, guess) : guess, byAi = !!known;
  if (!known && !listOnly && w.cv.length > 40) { const a = await quiet(ask(uid, R.cvPrompt(w.cv))); if (a) { cv = R.cleanCv(a, guess); byAi = true; } }
  const prefs = R.prefsOf(w, cv);

  // Was der Nutzer schon entschieden oder gespeichert hat, kommt nicht wieder, auch nicht neu geschaltet unter anderer Nummer
  const [mine, apps, open] = await Promise.all([
    rows(db.from("documents").select("path,status:data->>status,link:data->>link,title:data->>stelle,company:data->>firma").eq("user_id", uid).like("path", "radar/%")),
    rows(db.from("documents").select("link:data->>link,title:data->>position,company:data->>company").eq("user_id", uid).like("path", "apps/%")),
    openJobs(stamp),
  ]);
  const done = mine.filter((d: any) => !(d.path.startsWith("radar/job-") && d.status === "Neu"));
  const ids = new Set(done.map((d: any) => d.path.slice("radar/job-".length))), had = [...done, ...apps];
  const links = new Set(had.map((x: any) => R.urlKey(x.link)).filter(Boolean)), titles = new Set(had.filter((x: any) => x.title && x.company).map(titleKey));
  const jobs = open.filter((j) => !ids.has(j.id) && !links.has(R.urlKey(j.url)) && !titles.has(titleKey(j)));

  let list = rank(jobs, prefs) as R.Pick[], checked = Number(old.checked) || 0;
  if (!listOnly && Date.now() - checked > CHECK_EVERY) { list = [...await stillOpen(list.slice(0, CHECK)), ...list.slice(CHECK)]; checked = Date.now(); }
  if (!listOnly) {
    const { error } = await db.from("documents").upsert({ user_id: uid, path: R.STATE, data: { cvHash, cv, byAi, prefs: { tracks: prefs.tracks }, checked, at: new Date().toISOString() } }, { onConflict: "user_id,path" });
    if (error) throw error;
  }
  const today = new Date().toISOString().slice(0, 10);
  return { state: "ok", total: list.length, jobs: list.map((m) => ({ id: "job-" + m.job.id, ...R.radarDoc(m, prefs, today) })) };
}

/** Offene Stellen in Kurzform, gleiche Anzeigen einer Firma nur einmal, dazu die Orte. Vorgewählt wird nichts. */
async function pool() {
  const seen = new Map<string, any[]>();
  for (const j of await openJobs()) {
    if (!suitable(j)) continue;
    const k = titleKey(j), cities = realPlaces(j).map((c) => placeOf(c)?.[0] ?? c), was = seen.get(k), { field } = fieldOf(j);
    if (was) was[3] = [...new Set([...was[3], ...cities])]; else seen.set(k, [j.id, j.title, j.company, [...new Set(cities)], field, entryKind(j.title, field), /remote/i.test(j.arrangement ?? "") ? 1 : 0]);
  }
  const jobs = [...seen.values()];
  return { jobs, geo: placeList(jobs.flatMap((j) => j[3])) };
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
  try { return json(step === "boards" ? await pullBoards() : step === "count" ? await count() : step === "pool" ? await pool() : await fill(uid, step === "list")); }
  catch (e) {
    if ((e as any)?.off) return json({ error: "shared_off", message: (e as Error).message }, 503);
    console.log("radar failed", String((e as Error)?.message ?? e).slice(0, 200));
    return json({ error: "tool_error", message: "The job radar could not be filled" }, 500);
  }
});
