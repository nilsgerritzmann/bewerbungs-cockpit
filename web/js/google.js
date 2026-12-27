// Google-Anbindung (Gmail, Kalender, Websuche) über die Edge Functions.
import { renewSession, supabase } from "./db.js?v=1.3.198";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=1.3.198";
import { fnName } from "./stage.js?v=1.3.198";
import { failed } from "./track.js?v=1.3.198";
import { passInfo, setPass } from "./core/pass.js?v=1.3.198";

const QUIET = ["not_signed_in", "server_not_connected", "service_off", "needs_reauth", "shared_off", "ai_locked", "no_pass"];
const err = (code, message) => Object.assign(new Error(message), { code });
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return "Europe/Berlin"; } };

async function post(fn, body, again = false) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw err("not_signed_in", "Please sign in");
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName(fn)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && j.error === "not_signed_in" && !again && await renewSession()) return post(fn, body, true);
  if (!r.ok) {
    // Die App kennt die Codes der früheren Connectoren
    const MAP = { not_connected: "server_not_connected", google_not_configured: "server_not_connected", no_gemini_key: "server_not_connected", scope_missing: "needs_reauth" };
    // Gmail und Kalender kann man abwählen, das ist keine kaputte Verbindung
    const off = j.error === "scope_missing" && (body.server === "Gmail" || body.server === "Google Calendar");
    const code = off ? "service_off" : MAP[j.error] || j.error || "tool_error";
    if (code === "ai_locked") dispatchEvent(new Event("ai-locked"));
    if (code === "no_pass") loadPass();
    throw err(code, j.message || "The Google request failed (" + r.status + ")");
  }
  return j;
}

let finishing = null; // Rückkehr von Google: erst die Verbindung speichern, dann weiterfragen

/** Ersatz für die früheren Connector-Aufrufe: (server, tool, input) → Ergebnis. */
export async function callGoogle(server, tool, input) {
  await finishing;
  try { return (await post("google", { server, tool, input: input || {}, tz: tz() })).payload; }
  catch (e) {
    // not connected or switched off is no error, and the briefing expects its first search to fail (resolve)
    throw QUIET.includes(e.code) || input?.resolve ? e : failed(server + " · " + tool, e);
  }
}

/** Word → PDF auf unserem Server. { docx, tries } als base64 und Text, siehe supabase/functions/pdf. Antwort: { pdf, pages, level }. */
export const makePdf = (body) => post("pdf", body).catch((e) => { throw QUIET.includes(e.code) ? e : failed("PDF", e); });

/** Pass kaufen oder zurückgeben, Antwort ist der neue Stand. Ohne Angabe nur der Stand. */
export const passCall = async (body) => setPass(await post("pass", body));
/** Stand des Passes neu holen, still. Scheitert das, gilt der letzte weiter, und der Server entscheidet bei jedem Aufruf ohnehin selbst. */
export const loadPass = () => passCall({}).catch((e) => { console.warn("pass", e); return passInfo(); });

/** Füllt den Job radar aus den gemeinsamen Stellen. Antwort: { state: "ok" | "profile", jobs }, beste zuerst. */
export const fillRadar = () => post("radar", {}).catch((e) => { throw QUIET.includes(e.code) ? e : failed("Job radar", e); });
/** Dieselbe Liste ohne neue Suche und ohne KI, für die Zahl am Knopf. */
export const listRadar = () => post("radar", { step: "list" });

/** Offene Stellen in Kurzform und die Orte dazu, für das Fenster "Job search". Gilt zehn Minuten, dann wird neu geladen. */
let pool = null, poolAt = 0;
export function jobPool() {
  if (!pool || Date.now() - poolAt > 6e5) { poolAt = Date.now(); pool = post("radar", { step: "pool" }); pool.catch(() => { pool = null; }); }
  return pool;
}

let places;
/** Alle deutschen Orte, größte zuerst: [Name, Breite, Länge, Bundesland]. Kopie der Liste in supabase/functions/_shared/geo.ts, ein Test vergleicht beide. Ohne Verbindung leer. */
export function allPlaces() {
  places ??= fetch(new URL("../data/places.txt", import.meta.url)).then((r) => (r.ok ? r.text() : Promise.reject(new Error("places " + r.status))))
    .then((t) => t.trim().split(";").map((x) => { const [n, a, o, s] = x.split("|"); return [n, +a, +o, +s]; }));
  return places.catch(() => { places = null; return []; });
}

/** Lässt den Server die nächsten Firmenlisten lesen, bis keine mehr fällig ist. Läuft im Hintergrund, Fehler stören niemanden. */
export async function readBoards() { try { for (let i = 0; i < 40 && (await post("radar", { step: "boards" })).more; i++); } catch (e) { console.warn("boards", e); } }

export const googleStatus = () => callGoogle("Google", "status").catch(() => ({ connected: false, calendar: false, gmail: false, docs: false }));
export const googleDisconnect = () => callGoogle("Google", "disconnect");

/** Leitet zu Google weiter und kommt mit ?google=connected zurück. parts ist die ganze Auswahl, mit add kommen die Dienste zu den verbundenen dazu. */
export async function connectGoogle(parts, add = false) {
  const returnTo = location.origin + location.pathname;
  const j = await post("google-auth-start", { returnTo, parts, ...(add ? { add } : {}) });
  try { sessionStorage.setItem("googleParts", JSON.stringify(parts)); } catch {}
  location.assign(j.url);
}

/** Welche Dienste zuletzt angefragt wurden, um nach der Rückkehr fehlende Häkchen zu erkennen. */
export function takeGoogleParts() {
  try { const p = JSON.parse(sessionStorage.getItem("googleParts")); sessionStorage.removeItem("googleParts"); return Array.isArray(p) ? p : []; } catch { return []; }
}

/** Meldung nach der Rückkehr von Google; entfernt die Parameter aus der Adresse.
"confirm": Google hat zugestimmt, googleFinished() speichert die Verbindung für das angemeldete Konto. */
export function takeGoogleResult() {
  const u = new URL(location.href), r = u.searchParams.get("google");
  if (!r) return null;
  const code = u.searchParams.get("gcode"), state = u.searchParams.get("gstate");
  for (const k of ["google", "reason", "gcode", "gstate"]) u.searchParams.delete(k);
  history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
  if (r === "confirm") finishing = post("google-auth-start", { finish: { code, state } }).then(() => "connected", (e) => { failed("Google connect", e); return "error"; });
  return r;
}
export const googleFinished = () => finishing;
