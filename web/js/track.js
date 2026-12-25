// Counts what is used and what fails, once per day and entry. Table app_events, see supabase/migrations/0006_admin.sql.
// Never put content in here: no companies, names, mails or server messages, only fixed labels, codes and places in the code.
import { supabase } from "./db.js?v=1.3.138";
import { VERSION } from "./version.js?v=1.3.138";

let off = false; // table not set up or no connection: stay quiet until the next visit
async function log(kind, name, detail = "") {
  if (off) return;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const { error } = await supabase.rpc("log_event", { p_kind: kind, p_name: name, p_detail: detail, p_version: VERSION });
    if (error) off = true;
  } catch { off = true; }
}

export const used = (name) => { log("use", name); };

/** Counts a failed call and hands the error back, so callers can write `throw failed(...)`. */
export function failed(name, e) {
  if (e && typeof e === "object") { if (e.counted) return e; try { e.counted = true; } catch {} }
  log("error", name, String(e?.code || "error").slice(0, 60));
  return e;
}

/** A message without anything that could be personal: quoted text, mails, addresses and long numbers are cut out. */
export const clean = (t) => String(t ?? "").replace(/https?:\S+/g, "…").replace(/\S+@\S+/g, "…").replace(/["'`„“”‚‘’«»][^]*["'`„“”‚‘’«»]/g, "…").replace(/["'`„“”‚‘’«»][^]*$/, "…").replace(/\d{5,}/g, "…").slice(0, 140);
const place = (s) => (String(s || "").match(/js\/([\w/]+\.js)[^:\s)]*:(\d+)/) || []).slice(1).join(":");

// What counts as using a feature: a click on these elements
const USES = { "#newBtn": "New job", ".card[data-open]": "Job opened", ".mrow[data-open]": "Job opened", "#radarBtn": "Job radar", "#storyBtn": "Interview stories", "#mathBtn": "Mental math", "#filesBtn": "Files", "#fab": "Assistant opened", "#mAs": "Assistant opened", "#setupBtn": "Settings" };

export function startTracking() {
  used("App opened");
  document.addEventListener("click", (e) => { for (const [s, name] of Object.entries(USES)) if (e.target.closest?.(s)) { used(name); break; } }, true);
  const crash = (e, where) => {
    if (e?.counted || e?.name === "AbortError") return;
    log("error", "App", [e?.code ? "code " + clean(e.code) : clean(e?.message ?? e), where || place(e?.stack)].filter(Boolean).join(" · "));
  };
  addEventListener("error", (e) => { if (e.message) crash(e.error ?? e.message, place(e.filename + ":" + e.lineno)); });
  addEventListener("unhandledrejection", (e) => crash(e.reason));
}
