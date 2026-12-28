// Datenadapter: bildet die bisherige Artefakt-API (db.doc / db.collection / onSnapshot) auf Supabase ab.
// So muss der bestehende Cockpit-Code kaum geändert werden.
import { createClient } from "../vendor/supabase-js-2.121.0/supabase.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=1.3.205";
import { TEST, local } from "./stage.js?v=1.3.205";

// Coming back from the confirmation mail: do not sign in automatically, just report it
const _h = new URLSearchParams(location.hash.replace(/^#/, ""));
// Coming back from the reset mail: the tokens stay in memory only, nobody is signed in before the new password is saved
const _rec = _h.get("type") === "recovery" && _h.get("access_token") ? { access_token: _h.get("access_token"), refresh_token: _h.get("refresh_token") || "" } : null;
export const returned = _rec ? "recovery" : _h.get("type") === "signup" ? "confirmed" : (_h.get("error_code") || _h.get("error") ? "expired" : "");
if (returned) history.replaceState(null, "", location.pathname + location.search);
// the live app keeps the default storage key, so nobody is signed out
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { detectSessionInUrl: !returned, ...(TEST ? { storageKey: local("auth") } : {}) } });

const appUrl = () => location.origin + location.pathname.replace(/[^/]*$/, "");

const snapDoc = (id, data) => ({ id, exists: data !== undefined, data: () => structuredClone(data) });
const snapList = (docs) => ({ docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) });
const lastPart = (path) => path.slice(path.lastIndexOf("/") + 1);
const table = () => supabase.from("documents");
const ok = ({ data, error }) => { if (error) throw error; return data; };

const PAGE = 1000; // mehr Zeilen gibt Supabase je Abfrage nicht heraus
/** Alle Zeilen zu einem Filter (PostgREST or=…), auch über die Grenze je Abfrage hinaus. */
async function select(filter) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const part = ok(await table().select("path,data").or(filter).order("path").range(from, from + PAGE - 1));
    out.push(...part);
    if (part.length < PAGE) return out;
  }
}
// Eine Sammlung wie "apps" umfasst nur direkte Kinder, keine tieferen Pfade
const oneDoc = (path) => ({ filter: `path.eq."${path}"`, has: (p) => p === path, snap: () => snapDoc(lastPart(path), rows.get(path)) });
const oneList = (name) => {
  const prefix = name + "/", has = (p) => p.startsWith(prefix) && !p.includes("/", prefix.length);
  return { filter: `path.like."${prefix}%"`, has, snap: () => snapList([...rows].filter(([p]) => has(p)).map(([p, d]) => snapDoc(lastPart(p), d))) };
};

function docRef(path) {
  const write = async (request) => { ok(await request); wrote(path); };
  return {
    path,
    get: async () => snapDoc(lastPart(path), ok(await table().select("data").eq("path", path).maybeSingle())?.data),
    set: (obj) => write(table().upsert({ path, data: obj }, { onConflict: "user_id,path" })),
    update: (patch) => write(supabase.rpc("doc_update", { p_path: path, p_patch: patch })),
    delete: () => write(table().delete().eq("path", path)),
    onSnapshot: (next, fail) => subscribe(oneDoc(path), next, fail),
  };
}
function collectionRef(name) {
  const l = oneList(name);
  return {
    get: async () => snapList((await select(l.filter)).filter((r) => l.has(r.path)).map((r) => snapDoc(lastPart(r.path), r.data))),
    onSnapshot: (next, fail) => subscribe(l, next, fail),
  };
}

// ---- Live-Stand ---------------------------------------------------------
// Alles Abonnierte liegt einmal in rows. Beim Start holt es eine gemeinsame Abfrage, danach schickt ein gemeinsamer Realtime-Kanal
// jede geänderte Zeile samt Inhalt. Nachgeladen wird nur, was fehlt: einzelne Zeilen, wenn die Meldung ausbleibt oder keinen Inhalt hat
// (Ruhezustand, gesperrte WebSockets, sehr große Zeilen), und alles, wenn die Verbindung weg war.
const RETRY = 15000; // so lange bis zum nächsten Versuch, wenn das Laden ganz gescheitert ist
const LATE = 3000; // kommt die Meldung zu einem eigenen Schreibzugriff bis dahin nicht, wird die Zeile gelesen
const rows = new Map(); // Pfad → Inhalt
const subs = new Set();
const todo = new Set(); // Pfade und Abos, die zu laden sind
const changed = new Set(); // Pfade, die den Abos noch zu melden sind
const late = new Map(); // Pfad → Wecker nach einem eigenen Schreibzugriff
let channel = null, uid = "", loading = false, during = null, loadTimer = 0, tellTimer = 0;

const wanted = (path) => [...subs].some((s) => s.has(path));
function need(what, ms) { for (const w of what) todo.add(w); clearTimeout(loadTimer); loadTimer = setTimeout(load, ms); }
const reload = () => need(subs, 120);
addEventListener("online", reload);

function put(path, data) {
  clearTimeout(late.get(path)); late.delete(path);
  if (data === undefined) rows.delete(path); else rows.set(path, data);
  changed.add(path);
}
function tell(force = []) {
  const paths = [...changed]; changed.clear();
  for (const s of [...subs]) {
    if (!force.includes(s) && !(s.ready && paths.some(s.has))) continue;
    s.ready = true;
    try { s.next(s.snap()); } catch (e) { s.fail?.(e); }
  }
}
function wrote(path) {
  if (!wanted(path)) return;
  if (channel?.state !== "joined") return need([path], 120);
  clearTimeout(late.get(path)); late.set(path, setTimeout(() => need([path], 0), LATE));
}

async function load() {
  if (loading) return; // der laufende Durchgang nimmt danach den Rest mit
  loading = true;
  try {
    while (todo.size) {
      const items = [...todo].filter((x) => typeof x === "string" ? wanted(x) : subs.has(x)); todo.clear();
      if (!items.length) break;
      const asked = items.filter((x) => typeof x !== "string"), one = items.filter((x) => typeof x === "string" && !asked.some((s) => s.has(x)));
      let got;
      // Direkt nach der Anmeldung lehnt Supabase das neue Token manchmal kurz ab: erst nach drei weiteren Versuchen aufgeben
      for (let i = 0; !got; i++) {
        during = new Set();
        try { got = await select([...asked.map((s) => s.filter), ...one.map((p) => oneDoc(p).filter)].join()); } catch (e) {
          if (i < 3) { await new Promise((r) => setTimeout(r, 800 * 2 ** i)); continue; }
          for (const s of asked) { if (!s.down) { s.down = true; s.fail?.(e); } }
          need(items, RETRY);
          return;
        }
      }
      // Was der Kanal inzwischen gemeldet hat, ist neuer als diese Antwort
      const fresh = new Map(got.map((r) => [r.path, r.data])), newer = during; during = null;
      for (const p of [...rows.keys()]) if (!fresh.has(p) && !newer.has(p) && (one.includes(p) || asked.some((s) => s.has(p)))) put(p);
      for (const [p, d] of fresh) if (!newer.has(p)) put(p, d);
      const first = asked.filter((s) => !s.ready || s.down);
      for (const s of asked) s.down = false;
      clearTimeout(tellTimer); tell(first);
    }
  } finally { loading = false; during = null; }
}

async function listen() {
  uid = (await supabase.auth.getSession()).data.session?.user?.id || "";
  let joined = false;
  channel = supabase.channel("documents")
    .on("postgres_changes", { event: "*", schema: "public", table: "documents" }, (e) => {
      const gone = e.eventType === "DELETE", { path, user_id, data } = (gone ? e.old : e.new) || {};
      if (!path) return reload();
      if (user_id !== uid || !wanted(path)) return; // gelöschte Zeilen meldet Supabase allen, auch die fremder Konten
      if (!gone && (!data || typeof data !== "object")) return need([path], 120); // über 1 MB kommt die Meldung ohne Inhalt
      during?.add(path); put(path, gone ? undefined : data);
      clearTimeout(tellTimer); tellTimer = setTimeout(tell, 120); // mehrere Änderungen bündeln
    })
    .subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (joined) reload(); // wieder verbunden, dazwischen kann etwas verpasst worden sein
      joined = true;
    });
}
function subscribe(what, next, fail) {
  const s = { ...what, next, fail, ready: false, down: false };
  subs.add(s);
  if (subs.size === 1 && !channel) { channel = {}; listen(); }
  need([s], 10); // die Abos beim Start kommen kurz nacheinander und teilen sich so eine Abfrage
  return () => { subs.delete(s); };
}

export const db = { doc: docRef, collection: collectionRef };

// ---- Login -------------------------------------------------------------
// Der Server kennt die Sitzung nicht mehr, etwa nach einer Passwortänderung auf einem anderen Gerät. Einmal erneuern.
// Lehnt der Server auch das endgültig ab, meldet sich nur dieser Browser ab und die Anmeldeseite erscheint. Bei Netzfehlern bleibt alles, wie es ist.
let renewing = null;
export const renewSession = () => renewing ??= (async () => {
  try {
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && data.session) return true;
    if (error && [400, 401, 403].includes(error.status)) await supabase.auth.signOut({ scope: "local" });
  } catch {}
  return false;
})().finally(() => { renewing = null; });

export const auth = {
  session: async () => (await supabase.auth.getSession()).data.session,
  signUp: (email, password, captchaToken, invite) => supabase.auth.signUp({ email, password, options: { emailRedirectTo: appUrl(), captchaToken, ...(invite ? { data: { invite } } : {}) } }),
  signIn: (email, password, captchaToken) => supabase.auth.signInWithPassword({ email, password, options: { captchaToken } }),
  signOut: () => supabase.auth.signOut({ scope: "local" }), // nur dieses Gerät, Entscheidung von Nils (23.12.2026)
  requestReset: (email, captchaToken) => supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl(), captchaToken }),
  // Opens the session of the reset link in a client of its own, so an account already signed in here is not touched.
  // Returns null if the link no longer works.
  async openReset() {
    const tmp = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "password-reset" } });
    const { data, error } = await tmp.auth.setSession(_rec);
    if (error || !data.session) return null;
    return {
      email: data.user?.email || "",
      save: async (password) => (await tmp.auth.updateUser({ password })).error,
      // hands the session over to the app, false if that fails and the person has to sign in
      async signIn() {
        const { data: d } = await tmp.auth.getSession();
        if (!d.session) return false;
        await supabase.auth.signOut({ scope: "local" }); // other tabs with another account reload
        const { error: e } = await supabase.auth.setSession({ access_token: d.session.access_token, refresh_token: d.session.refresh_token });
        return !e;
      },
    };
  },
  onChange: (f) => supabase.auth.onAuthStateChange((_e, s) => f(s)),
};
