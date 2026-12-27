// Datenadapter: bildet die bisherige Artefakt-API (db.doc / db.collection / onSnapshot) auf Supabase ab.
// So muss der bestehende Cockpit-Code kaum geändert werden.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=1.3.194";
import { TEST, local } from "./stage.js?v=1.3.194";

// Coming back from the confirmation mail: do not sign in automatically, just report it
const _h = new URLSearchParams(location.hash.replace(/^#/, ""));
// Coming back from the reset mail: the tokens stay in memory only, nobody is signed in before the new password is saved
const _rec = _h.get("type") === "recovery" && _h.get("access_token") ? { access_token: _h.get("access_token"), refresh_token: _h.get("refresh_token") || "" } : null;
export const returned = _rec ? "recovery" : _h.get("type") === "signup" ? "confirmed" : (_h.get("error_code") || _h.get("error") ? "expired" : "");
if (returned) history.replaceState(null, "", location.pathname + location.search);
// the live app keeps the default storage key, so nobody is signed out
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { detectSessionInUrl: !returned, ...(TEST ? { storageKey: local("auth") } : {}) } });

const appUrl = () => location.origin + location.pathname.replace(/[^/]*$/, "");

const snapDoc = (row, id) => ({
  id,
  exists: !!row,
  data: () => (row ? structuredClone(row.data) : undefined),
});
const meta = { fromCache: false, hasPendingWrites: false };

function docRef(path) {
  return {
    path,
    async get() {
      const { data, error } = await supabase.from("documents").select("data").eq("path", path).maybeSingle();
      if (error) throw error;
      return { ...snapDoc(data, path.split("/").pop()), metadata: meta };
    },
    async set(obj) {
      const { error } = await supabase.from("documents").upsert({ path, data: obj }, { onConflict: "user_id,path" });
      if (error) throw error;
      wrote(path);
    },
    async update(patch) {
      const { error } = await supabase.rpc("doc_update", { p_path: path, p_patch: patch });
      if (error) throw error;
      wrote(path);
    },
    async delete() {
      const { error } = await supabase.from("documents").delete().eq("path", path);
      if (error) throw error;
      wrote(path);
    },
    onSnapshot(next, fail) {
      return subscribe(
        () => path,
        async () => (await this.get()),
        (p) => p.path === path,
        next, fail,
      );
    },
  };
}

function collectionRef(name) {
  const prefix = name + "/";
  const load = async () => {
    const { data, error } = await supabase.from("documents").select("path,data").like("path", prefix + "%");
    if (error) throw error;
    // nur direkte Kinder, keine tieferen Pfade
    const docs = data.filter((r) => !r.path.slice(prefix.length).includes("/"))
      .map((r) => snapDoc(r, r.path.slice(prefix.length)));
    return { docs, size: docs.length, empty: !docs.length, metadata: meta, forEach: (f) => docs.forEach(f) };
  };
  return {
    get: load,
    onSnapshot(next, fail) {
      return subscribe(() => name, load, (p) => p.path.startsWith(prefix), next, fail);
    },
  };
}

// Erste Ladung per Abfrage, danach bei jeder Änderung neu laden (einfach und robust).
// Änderungen meldet Realtime. Fällt das aus (Ruhezustand, Netzwechsel, gesperrte WebSockets), wird nach eigenen Schreibzugriffen
// und bei neuer Verbindung selbst nachgeladen.
const RETRY = 15000; // so lange bis zum nächsten Versuch, wenn das Laden ganz gescheitert ist
const subs = new Set();
const wrote = (path) => subs.forEach((s) => { if (!s.live() && s.matches({ path })) s.soon(); });
addEventListener("online", () => subs.forEach((s) => s.soon()));

let chanSeq = 0;
function subscribe(_key, load, matches, next, fail) {
  let alive = true, timer = null, seq = 0, down = false, joined = false;
  const run = async () => {
    const my = ++seq, current = () => alive && my === seq; // ein neuerer Lauf löst ältere ab
    // Direkt nach der Anmeldung lehnt Supabase das neue Token manchmal kurz ab: erst nach drei weiteren Versuchen aufgeben
    for (let i = 0; current(); i++) {
      let s;
      try { s = await load(); } catch (e) {
        if (!current()) return;
        if (i < 3) { await new Promise((r) => setTimeout(r, 800 * 2 ** i)); continue; }
        soon(RETRY);
        if (!down && fail) fail(e);
        down = true;
        return;
      }
      if (!current()) return;
      down = false;
      try { next(s); } catch (e) { if (fail) fail(e); }
      return;
    }
  };
  const soon = (ms = 120) => { clearTimeout(timer); timer = setTimeout(run, ms); }; // mehrere Änderungen bündeln
  run();
  const ch = supabase.channel("docs-" + (++chanSeq))
    .on("postgres_changes", { event: "*", schema: "public", table: "documents" }, (payload) => {
      const row = payload.new?.path ? payload.new : payload.old;
      if (row && row.path && !matches(row)) return;
      soon();
    })
    .subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (joined) soon(); // wieder verbunden, dazwischen kann etwas verpasst worden sein
      joined = true;
    });
  const sub = { matches, soon: () => soon(), live: () => ch.state === "joined" };
  subs.add(sub);
  return () => { alive = false; subs.delete(sub); clearTimeout(timer); supabase.removeChannel(ch); };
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
