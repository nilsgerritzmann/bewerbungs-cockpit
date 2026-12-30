// Stellen gratis direkt aus den öffentlichen Listen der Firmen lesen (boardrules.ts). Jede Firma ist eine Zeile in shared_jobs_run mit source "board:<system>:<name>",
// neue kommen von selbst dazu, sobald die bezahlte Suche eine Stelle dort findet. Die Zeile "boards" merkt den Stand der Startliste und wann zuletzt etwas Neues kam.
import { admin } from "./crypto.ts";
import { type Posting, boardOf, detailText, entryOf, germanCities, readBoard, rowFrom, possible, SKIP, trim } from "./boardrules.ts";
import { BOARDS, LIST } from "./boardlist.ts";
import { isIntern } from "./fields.ts";
import { DAY } from "./radarrules.ts";

const EVERY = 0.9 * DAY, BATCH = 16, DETAILS = 40;
const must = <T>({ data, error }: { data: T; error: any }) => { if (error) throw new Error("boards " + error.message); return data; };

async function get(url: string) {
  const r = await fetch(url, { headers: { accept: "application/json, text/xml", "user-agent": "ApplicationTracker/1.0" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) { await r.body?.cancel(); throw Object.assign(new Error("http " + r.status), { status: r.status }); }
  const t = await r.text();
  return /^\s*</.test(t) ? t : JSON.parse(t);
}

const row = (n: string) => ({ source: "board:" + n, next_start: new Date(0).toISOString() }); // sofort fällig
/** Firmen aufnehmen, die wir noch nicht kennen. Die Adressen kommen aus der bezahlten Suche. */
export async function addBoards(urls: unknown[]) {
  const names = [...new Set(urls.map(boardOf).filter(Boolean))];
  for (let i = 0; i < names.length; i += 200) must(await admin().from("shared_jobs_run").upsert(names.slice(i, i + 200).map(row), { onConflict: "source", ignoreDuplicates: true }));
}
/** Beim ersten Mal und nach jeder Änderung der Startliste: Liste und alle bisher gefundenen Adressen aufnehmen */
async function setup() {
  const db = admin(), old = must(await db.from("shared_jobs_run").select("note").eq("source", "boards").maybeSingle()) as any;
  if (old?.note === LIST) return;
  must(await db.from("shared_jobs_run").upsert(BOARDS.map(row), { onConflict: "source", ignoreDuplicates: true }));
  await addBoards((must(await db.from("shared_jobs").select("url").eq("source", "fantastic").order("id", { ascending: false }).limit(1000)) as any[]).map((r) => r.url));
  // Bekannte Firmen gleich neu lesen, damit geänderte Auswahlregeln sofort gelten
  must(await db.from("shared_jobs_run").update({ next_start: new Date(0).toISOString() }).like("source", "board:%").not("imported_at", "is", null));
  must(await db.from("shared_jobs_run").update({ last_run_id: "" }).like("source", "board:%"));
  must(await db.from("shared_jobs_run").update({ next_start: new Date(0).toISOString() }).in("source", SKIP.map((n) => "board:" + n)));
  must(await db.from("shared_jobs_run").upsert({ source: "boards", note: LIST }, { onConflict: "source" }));
}

async function pull(source: string) {
  const db = admin(), board = source.slice("board:".length), now = new Date().toISOString();
  const all = SKIP.includes(board) ? [] : await readBoard(board, get);
  const known = new Map((must(await db.from("shared_jobs").select("source_id,gone_at,blocked:facts->>blocked,company").eq("source", source).limit(1000)) as any[]).map((r) => [r.source_id, r]));
  // Anzeigen, deren Text schon gelesen ist und nicht passt, nicht noch einmal öffnen. Sie stehen in der Zeile der Firma.
  const state = must(await db.from("shared_jobs_run").select("last_run_id").eq("source", source).maybeSingle()) as any;
  const no = new Set<string>(String(state?.last_run_id ?? "").split(",").filter(Boolean));
  // Bekannte zuerst, dann sichere Treffer, der Rest zufällig, damit jede Runde andere prüft
  const order = (p: Posting) => (known.has(p.id) && !known.get(p.id).gone_at ? 2 : 0) + (entryOf(p) === "sure" ? isIntern(p.title) ? 0.5 : 1 : 0) + Math.random() / 2;
  // Ohne Text in der Liste (SmartRecruiters) entscheidet erst die einzelne Anzeige
  const can = all.filter((p) => (p.detail ? possible(p) && !no.has(p.id) : entryOf(p)) && germanCities(p.places));
  const hits = trim(can.map((p) => ({ p, k: order(p) })).sort((a, b) => b.k - a.k).map((x) => x.p));
  // Ohne eigenen Firmennamen (Lever, Ashby) hilft die bezahlte Suche, sonst der Name des Boards
  const slug = board.slice(board.indexOf(":") + 1).replace(/\.(jobs\.personio|dvinci-hr|dvinci)\..*$/, ""), name = [...known.values()][0]?.company ?? (all[0]?.company || slug.split(/[-_.]/).map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" "));
  const again = hits.filter((p) => known.has(p.id) && known.get(p.id).blocked !== "true").map((p) => p.id), fresh = hits.filter((p) => !known.has(p.id)), open = fresh.filter((p) => p.detail).slice(0, DETAILS);
  await Promise.all([0, 1, 2, 3, 4].map(async (k) => { for (let i = k; i < open.length; i += 5) open[i].text = await get(open[i].detail!).then(detailText).catch(() => undefined); }));
  const rows = [...new Map(fresh.filter((p) => p.text !== undefined).map((p) => rowFrom(board, p, p.company || name, now)).filter((r) => !!r).map((r) => [r!.source_id, r!])).values()];
  if (rows.length) must(await db.from("shared_jobs").upsert(rows, { onConflict: "source,source_id" }));
  for (let i = 0; i < again.length; i += 100) must(await db.from("shared_jobs").update({ last_seen: now, gone_at: null }).eq("source", source).in("source_id", again.slice(i, i + 100)));
  const taken = new Set(rows.map((r) => r.source_id)), here = new Set(all.map((p) => p.id));
  const rejected = open.filter((p) => p.text !== undefined && !taken.has(p.id)).map((p) => p.id);
  must(await db.from("shared_jobs_run").update({ last_run_id: [...no, ...rejected].filter((id) => here.has(id)).join(",") }).eq("source", source));
  // Die Liste ist vollständig: Was fehlt, ist nicht mehr online
  if (known.size) must(await db.from("shared_jobs").update({ gone_at: now }).eq("source", source).is("gone_at", null).lt("last_seen", now));
  // Große Firmen in mehreren Schritten: noch ungelesene, und Platz, den abgelehnte frei gemacht haben
  const left = fresh.filter((p) => p.detail).length - open.length + (rejected.length && can.length > hits.length ? 1 : 0);
  return { added: rows.length, all: all.length, left, found: hits.length };
}

/** Liest die nächsten fälligen Firmen. Die App ruft das im Hintergrund auf, bis more false ist. */
export async function pullBoards() {
  const db = admin(), at = Date.now(), now = new Date(at).toISOString(), later = (ms: number) => new Date(at + ms).toISOString();
  await setup();
  const due = () => db.from("shared_jobs_run").select("source").like("source", "board:%").lte("next_start", now).order("next_start").order("source").limit(BATCH);
  const next = must(await due()) as any[];
  // Vormerken in einem Schritt: Zwei Nutzer gleichzeitig lesen nie dieselbe Firma
  const mine = next.length ? must(await db.from("shared_jobs_run").update({ next_start: later(3600e3) }).in("source", next.map((r) => r.source)).lte("next_start", now).select("source")) as any[] : [];
  let added = 0;
  await Promise.all(mine.map(async ({ source }) => {
    let o: Record<string, unknown>;
    try { const r = await pull(source); added += r.added; o = { imported_at: now, next_start: later(r.left > 0 ? 60000 : r.found ? EVERY : 7 * DAY), note: `${r.added} new of ${r.all}` + (r.left > 0 ? `, ${r.left} left` : "") }; }
    catch (e) { const gone = [400, 401, 403, 404, 410].includes((e as any)?.status); o = { next_start: later(gone ? 30 * DAY : DAY), note: String((e as Error).message).slice(0, 200) }; }
    const { error } = await db.from("shared_jobs_run").update(o).eq("source", source);
    if (error) console.log("board state", source, error.message);
  }));
  if (added) must(await db.from("shared_jobs_run").update({ last_run_id: "new" }).eq("source", "boards"));
  const more = (must(await due()) as any[]).length > 0;
  // Erst wenn alles gelesen ist, gilt der Bestand als neu, sonst bekäme jeder Nutzer nach jeder Firma neue Vorschläge
  // Bei tausenden Firmen ist oft etwas fällig, deshalb spätestens nach einem Tag
  const stamp = await boardsAt();
  if (!more || !stamp || at - Date.parse(stamp) > DAY) must(await db.from("shared_jobs_run").update({ imported_at: now, last_run_id: "" }).eq("source", "boards").eq("last_run_id", "new"));
  if (more) return { added, more };
  const open = async (kind: string) => (await db.from("shared_jobs").select("id", { count: "exact", head: true }).like("source", kind).is("gone_at", null)).count ?? 0;
  return { added, more, pool: { direct: await open("board:%"), paid: await open("fantastic") } };
}
export async function boardsAt(): Promise<string> {
  const { data } = await admin().from("shared_jobs_run").select("imported_at").eq("source", "boards").maybeSingle();
  return data?.imported_at ? new Date(data.imported_at).toISOString() : "";
}
