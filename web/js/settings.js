// Settings pop-up, built from the cockpit design system: header, tabs, body, footer.
// Uses the shared classes (.scrim .drawer .dh .ptabs .psec .pfoot .chip .btn .fld), no styles of its own beyond settings.css.
import { supabase, auth } from "./db.js?v=1.3.72";
import { S } from "./core/state.js?v=1.3.72";
import { saveKey, manage } from "./gemini.js?v=1.3.72";
import { connectGoogle, googleStatus, googleDisconnect } from "./google.js?v=1.3.72";
import { VERSION, RELEASED } from "./version.js?v=1.3.72";
import { googleGuide, googleLead, googleMissing } from "./gguide.js?v=1.3.72";
import { startIntroTour } from "./tour.js?v=1.3.72";

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const NS = "http://www.w3.org/2000/svg";
const icon = (inner, filled) => {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("width", "18"); s.setAttribute("height", "18"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  if (filled) s.setAttribute("fill", "currentColor");
  else { s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); }
  s.innerHTML = inner; return s;
};
const X = () => icon('<path d="M6 6l12 12M18 6L6 18"/>');
const MORE = () => icon('<circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/>', true);

const MODES = [["", "No preference"], ["vor Ort", "On site"], ["hybrid", "Hybrid"], ["remote", "Remote"]];
const fmtDate = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function btn(txt, cls) { const b = el("button", "btn" + (cls ? " " + cls : ""), txt); b.type = "button"; return b; }
function input(value, ph, type = "text") { const i = el("input", "fld"); i.type = type; i.value = value || ""; i.placeholder = ph || ""; return i; }
function area(value, ph, rows = 4) { const i = el("textarea", "fld"); i.rows = rows; i.value = value || ""; i.placeholder = ph || ""; return i; }
function field(label, control, hint) {
  const w = el("label", "stf"); w.append(el("span", "stfl", label), control);
  if (hint) w.append(typeof hint === "string" ? el("span", "note", hint) : hint);
  return w;
}
function section(title, ...kids) { const s = el("section", "psec"); const h = el("div", "psh"); h.append(el("h3", null, title)); s.append(h, ...kids); return s; }
const card = (...kids) => { const c = el("div", "stcard"); c.append(...kids); return c; };
function row(title, sub, ...trail) {
  const r = el("div", "strow"); const tx = el("div", "strt"); tx.append(el("div", "stt", title)); if (sub) tx.append(el("div", "note", sub));
  const end = el("div", "stend"); end.append(...trail); r.append(tx, end); return r;
}
const list = (...rows) => { const c = el("div", "stlist"); c.append(...rows); return c; };
const msgNode = () => { const m = el("span", "note stmsg"); m.setAttribute("role", "status"); return m; };
const say = (m, ok, text) => { m.textContent = text; m.dataset.state = ok === null ? "" : ok ? "ok" : "err"; };
// A button that only fires after it is held down: fills while held, cancels when released early
function holdBtn(label, onDone, ms = 1500) {
  const b = el("button", "btn hold"); b.type = "button";
  const t = el("span", "holdt", label); b.append(t);
  let raf = 0, t0 = 0, on = false;
  const stop = (reset) => { on = false; cancelAnimationFrame(raf); b.style.setProperty("--p", "0%"); t.textContent = label; b.classList.remove("holding"); if (reset) b.blur(); };
  const tick = (now) => {
    if (!on) return;
    const p = Math.min(1, (now - t0) / ms); b.style.setProperty("--p", p * 100 + "%");
    if (p >= 1) { stop(false); onDone(); return; }
    raf = requestAnimationFrame(tick);
  };
  const start = () => { if (on) return; on = true; t0 = performance.now(); b.classList.add("holding"); t.textContent = "Keep holding"; raf = requestAnimationFrame(tick); };
  b.addEventListener("pointerdown", (e) => { if (e.button !== 0) return; e.preventDefault(); b.setPointerCapture?.(e.pointerId); start(); });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, () => stop(false));
  b.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } });
  b.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") stop(false); });
  b.addEventListener("blur", () => stop(false));
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  return b;
}
const foot = (msg, ...btns) => { const f = el("div", "pfoot"); f.append(msg, el("span", "sp"), ...btns); return f; };

async function connections() { const { data } = await supabase.rpc("my_connections"); return Object.fromEntries((data || []).map((r) => [r.kind, r.updated_at])); }
async function mergeProfile(patch) {
  const cur = (typeof S !== "undefined" && S.profile) || {};
  await S.db.doc("meta/profile").set({ ...cur, ...patch, updated: Date.now() });
}

let ui = null;

export async function openSettings(tab = "profile") {
  if (ui) return;
  ui = {};
  const session = await auth.session();
  const [conns, g0] = await Promise.all([connections().catch(() => ({})), googleStatus().catch(() => ({}))]);
  const state = { email: session?.user?.email || "", key: conns.gemini_key || null, g: g0 || {} };
  const p = (typeof S !== "undefined" && S.profile) || {};
  const sr = p.search || {};

  const scrim = el("div", "scrim on ds-pop"); scrim.id = "stScrim";
  const drawer = el("aside", "drawer"); drawer.id = "stDrawer"; drawer.setAttribute("role", "dialog"); drawer.setAttribute("aria-modal", "true"); drawer.setAttribute("aria-label", "Settings"); drawer.tabIndex = -1;
  scrim.append(drawer);

  // ---- header
  const paintFacts = () => {};
  const flash = (m) => {
    const d = el("div", null, m); d.setAttribute("role", "status");
    d.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,92vw);background:var(--ink);color:#fff;padding:12px 16px;border-radius:16px;font-size:15px;line-height:22px;z-index:1000;box-shadow:var(--shOver)";
    document.body.append(d); setTimeout(() => d.remove(), 4000);
  };

  const close = el("button", "ib"); close.type = "button"; close.setAttribute("aria-label", "Close"); close.append(X());
  const more = el("button", "ib"); more.type = "button"; more.setAttribute("aria-label", "More actions"); more.setAttribute("aria-expanded", "false"); more.append(MORE());
  const menu = el("div", "pmenu"); menu.hidden = true;
  const item = (label, cls) => { const b = el("button", cls || null, label); b.type = "button"; menu.append(b); return b; };
  const miOut = item("Sign out");
  const miExp = item("Export my data");
  const miGoo = item("Disconnect Google");
  const setMenu = (on) => { menu.hidden = !on; more.setAttribute("aria-expanded", String(on)); };
  more.onclick = () => setMenu(menu.hidden);
  const paintMenu = () => { miGoo.hidden = !state.g.connected; };

  const dh = el("div", "dh");
  const dht = el("div", "dht"); const nd = el("div", "nd-t"); nd.append(el("h2", null, "Settings")); dht.append(nd);
  const dha = el("div", "dha"); const pmw = el("span", "pmw"); pmw.append(more, menu); dha.append(pmw, close);
  dh.append(dht, dha);

  // ---- tabs
  const TABS = [["profile", "Profile"], ["ai", "AI key"], ["google", "Google"], ["account", "Account"], ["about", "About"]];
  const tabs = el("div", "ptabs"); tabs.setAttribute("role", "tablist");
  const tabBtns = {};
  for (const [id, name] of TABS) { const b = el("button", null, name); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.t = id; tabs.append(b); tabBtns[id] = b; }

  // ---- panel: profile
  const panels = {};
  {
    const name = input(p.name, "First and last name"), city = input(p.city, "e.g. Berlin");
    const text = area(p.text, "CV as text or bullet points", 9);
    const roles = area(sr.roles, "e.g. Trainee finance and controlling, data and analytics, business analyst", 3);
    const inds = input(sr.industries, "e.g. Consumer goods, logistics, food");
    const locs = input(sr.locations, "e.g. Munich, Frankfurt, remote in Germany");
    const mode = el("select", "fld stsel"); MODES.forEach(([v, t]) => { const o = el("option", null, t); o.value = v; mode.append(o); }); mode.value = sr.mode || "";
    const start = input(sr.start, "e.g. now, from 1 Apr");
    const notes = area(sr.notes, "Exclusions and wishes, e.g. no pure audit, international team", 3);
    const node = el("div", "ptp stbody");
    node.append(
      section("About you", card(field("Name", name), field("City", city, "Shows in the date of cover letters"), field("CV and profile", text))),
      section("Job search", card(field("Target roles", roles), field("Industries and companies", inds), field("Locations", locs), field("Work mode", mode), field("Available from", start), field("Wishes and exclusions", notes))),
    );
    const msg = msgNode(); const save = btn("Save", "pri");
    save.onclick = async () => {
      if (!name.value.trim()) { say(msg, false, "Enter your name first"); name.focus(); return; }
      save.disabled = true; say(msg, null, "Saving");
      try {
        await mergeProfile({ name: name.value.trim(), city: city.value.trim(), text: text.value.trim(), done: true, search: { roles: roles.value.trim(), industries: inds.value.trim(), locations: locs.value.trim(), mode: mode.value, start: start.value.trim(), notes: notes.value.trim() } });
        say(msg, true, "Saved");
      } catch { say(msg, false, "Could not save, try again"); }
      save.disabled = false;
    };
    panels.profile = { node, foot: foot(msg, save) };
  }

  // ---- panel: AI key
  {
    const chip = el("span", "chip"); const rm = btn("Remove", "sm");
    const keyRow = row("Gemini key", null, chip, rm);
    const subNote = el("div", "note"); keyRow.querySelector(".strt").append(subNote);
    const key = input("", "AIza…", "password"); key.autocomplete = "off";
    const link = el("a", null, "Get a free key at Google AI Studio"); link.href = "https://aistudio.google.com/apikey"; link.target = "_blank"; link.rel = "noopener noreferrer";
    const hint = el("span", "note"); hint.append(link, document.createTextNode(". On Google's free tier, inputs may be used to improve its models."));
    const msg = msgNode(); const save = btn("Check and save", "pri");
    const paint = () => {
      const has = !!state.key;
      chip.textContent = has ? "Saved" : "Missing"; chip.className = "chip " + (has ? "ok" : "warn");
      subNote.textContent = has ? "Saved " + fmtDate(state.key) + ", stored encrypted" : "Needed for the assistant, hints and cover letters";
      rm.hidden = !has; paintFacts();
    };
    paint();
    save.onclick = async () => {
      if (!key.value.trim()) { say(msg, false, "Paste a key first"); key.focus(); return; }
      save.disabled = true; say(msg, null, "Checking");
      try { await saveKey(key.value.trim()); key.value = ""; state.key = Date.now(); paint(); say(msg, true, "Key saved"); } catch (e) { say(msg, false, e.message || "Could not save the key"); }
      save.disabled = false;
    };
    rm.onclick = async () => {
      rm.disabled = true;
      try { await manage("delete_key"); state.key = null; paint(); say(msg, true, "Key removed"); } catch (e) { say(msg, false, e.message || "Could not remove the key"); }
      rm.disabled = false;
    };
    const node = el("div", "ptp stbody");
    node.append(section("Gemini", list(keyRow)), section("New key", card(field("Key", key, hint))));
    panels.ai = { node, foot: foot(msg, save) };
  }

  // ---- panel: Google
  {
    const msg = msgNode();
    const ITEMS = [
      ["calendar", "Calendar", "Shows your day, creates and moves interview events"],
      ["gmail", "Gmail", "Reads application mails for suggestions, creates drafts, never sends"],
      ["docs", "Google Docs", "Creates a folder, cover letter and PDF per application, sees only its own files"],
    ];
    const lead = el("p", "stlead");
    const rows = {};
    const rowEls = ITEMS.map(([k, name, desc]) => {
      const chip = el("span", "chip"); const go = btn("Connect", "sm");
      go.onclick = async () => { go.disabled = true; say(msg, null, "Opening Google"); try { await connectGoogle([k]); } catch (e) { go.disabled = false; say(msg, false, e.message || "Could not start the connection"); } };
      rows[k] = { chip, go }; return row(name, desc, chip, go);
    });
    const paint = () => {
      for (const [k] of ITEMS) { const on = !!state.g[k]; rows[k].chip.textContent = on ? "Connected" : "Not connected"; rows[k].chip.className = "chip" + (on ? " ok" : ""); rows[k].go.textContent = on ? "Reconnect" : "Connect"; }
      const miss = googleMissing(state.g).length;
      lead.textContent = googleLead(state.g); all.textContent = miss ? "Connect all" : "Reconnect all"; all.classList.toggle("pri", miss > 0);
      paintFacts(); paintMenu();
    };
    ui.googlePaint = paint;
    const note = el("p", "note stlead", "You only connect again if you change your Google password or do not use the app for six months.");
    // Ein Klick für alles: Google zeigt dann eine einzige Anmeldung mit allen Diensten
    const all = btn("Connect all", "pri"); all.style.alignSelf = "flex-start";
    all.onclick = async () => { all.disabled = true; say(msg, null, "Opening Google"); try { await connectGoogle(); } catch (e) { all.disabled = false; say(msg, false, e.message || "Could not start the connection"); } };
    const how = el("details", "stdet"); how.append(el("summary", null, "How the Google screens look"), googleGuide());
    paint();
    how.open = googleMissing(state.g).length > 0; // whoever still has to connect sees the steps right away
    const node = el("div", "ptp stbody");
    node.append(lead, all, how, section("Connections", list(...rowEls)), note, msg);
    panels.google = { node, foot: null };
  }

  // ---- panel: Account
  {
    const since = session?.user?.created_at ? fmtDate(session.user.created_at) : "";
    const out = btn("Sign out", "acb"); out.onclick = () => auth.signOut();
    const exp = btn("Export", "acb"); exp.onclick = () => miExp.onclick();
    const delD = holdBtn("Hold to delete data", () => confirmView("data"));
    const delA = holdBtn("Hold to delete account", () => confirmView("account"));
    const node = el("div", "ptp stbody");
    node.append(
      section("Your account", list(row("Email", since ? "Member since " + since : null, el("span", "stval", state.email || "Not signed in")), row("Sign out", "On this device", out), row("Export my data", "A file with everything you saved", exp))),
      section("Delete", list(
        row("Delete my data", "Removes applications, stories, notes, your key and the Google connection. Your login stays", delD),
        row("Delete account", "Removes your account and everything in it. This cannot be undone", delA)),
        el("p", "note stlead", "Press and hold the button, then confirm once more on the next screen.")),
    );
    panels.account = { node, foot: null };
  }

  // ---- panel: About (version)
  {
    const logo = el("img", "stlogo"); logo.src = "icons/logo.svg"; logo.alt = ""; logo.width = logo.height = 48;
    const id = el("div", "stid"); const nm = el("div", "stt", "Application Tracker"); id.append(nm, el("div", "note", "Version " + VERSION));
    const head = el("div", "strow stabout"); head.append(logo, id);
    const reload = btn("Reload", "sm");
    reload.onclick = async () => {
      reload.disabled = true;
      try {
        for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.unregister();
        for (const k of await caches?.keys?.() || []) await caches.delete(k);
        // refetch every app file past the browser cache (GitHub Pages lets browsers keep files for 10 minutes)
        const files = ["./", "settings.css", "config.js", "manifest.webmanifest",
          ...["base", "nd", "ds", "overrides"].map((n) => "css/" + n + ".css"),
          ...["app", "boot", "db", "gemini", "google", "gguide", "slides", "settings", "tour", "version"].map((n) => "js/" + n + ".js"),
          ...["bridge", "country", "lang", "state", "ui", "user", "util"].map((n) => "js/core/" + n + ".js"),
          ...["assistant", "board", "calendar", "country", "coverletter", "dashboard", "detail", "drag", "job", "letter", "mail", "mailconf", "manual", "math", "plan", "prep", "radar", "research", "stories", "zeit"].map((n) => "js/features/" + n + ".js")];
        await Promise.all(files.map((f) => fetch(f, { cache: "reload" }).catch(() => {})));
      } catch {}
      location.reload();
    };
    const pv = el("a", "btn sm", "Open"); pv.href = "privacy.html"; pv.target = "_blank"; pv.rel = "noopener";
    const tour = btn("Start", "sm");
    tour.onclick = () => { closeSettings(); setTimeout(startIntroTour, 300); };
    const node = el("div", "ptp stbody");
    node.append(section("App", list(head, row("Released", null, el("span", "note", fmtDate(RELEASED))), row("Intro tour", "Five short steps through the cockpit", tour), row("Privacy", "What the app stores and who processes it", pv), row("Latest code", "Clears the cache and reloads, use it if something looks outdated", reload))));
    panels.about = { node, foot: null };
  }

  // ---- assemble and switch tabs
  drawer.append(dh, tabs, ...TABS.map(([id]) => panels[id].node));
  const show = (id) => {
    if (!panels[id]) id = "profile";
    for (const [t] of TABS) { panels[t].node.hidden = t !== id; const on = t === id; tabBtns[t].classList.toggle("on", on); tabBtns[t].setAttribute("aria-selected", String(on)); }
    drawer.querySelectorAll(":scope > .pfoot").forEach((f) => f.remove());
    if (panels[id].foot) drawer.append(panels[id].foot);
  };
  tabs.onclick = (e) => { const b = e.target.closest("button[data-t]"); if (b) show(b.dataset.t); };
  paintFacts(); paintMenu(); show(tab);

  // ---- confirm views (delete)
  const confirmView = (kind) => {
    const cfg = kind === "account"
      ? { title: "Delete account", action: "delete_account", done: "Account deleted, reloading", text: "This deletes your account and everything in it: applications, stories, notes, your Gemini key and the Google connection. You cannot sign in with it again.", btn: "Delete account" }
      : { title: "Delete my data", action: "delete_data", done: "Data deleted, reloading", text: "This deletes your applications, stories, notes, your Gemini key and the Google connection. Your account and login stay.", btn: "Delete my data" };
    const keep = [...drawer.childNodes];
    const back = el("button", "rback", "Settings"); back.type = "button";
    const x = el("button", "ib"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.append(X());
    const bc = el("div", "phbc"); const nav = el("nav"); const cs = el("span", null, cfg.title); cs.style.color = "var(--ink)"; nav.append(back, el("span", null, "›"), cs); bc.append(nav, x);
    const ht = el("div", "dht"); ht.append(el("h2", null, cfg.title), el("div", "note", "This cannot be undone"));
    const head = el("div", "dh ph"); head.append(bc, ht);
    const body = el("div", "ptp stbody"); body.append(card(el("p", "stp", cfg.text), el("p", "note", "You held the button. Confirm once more to delete.")));
    const msg = msgNode(); const cancel = btn("Cancel"); const go = btn(cfg.btn, "stdanger");
    const f = foot(msg, cancel, go); msg.textContent = "Export your data first if you want a copy";
    const restore = () => drawer.replaceChildren(...keep);
    back.onclick = cancel.onclick = restore; x.onclick = closeSettings;
    go.onclick = async () => {
      go.disabled = cancel.disabled = true; say(msg, null, "Deleting");
      try { await manage(cfg.action); say(msg, true, cfg.done); setTimeout(async () => { if (cfg.action === "delete_account") await auth.signOut().catch(() => {}); location.reload(); }, 900); }
      catch (e) { say(msg, false, e.message || "Could not delete"); cancel.disabled = false; go.disabled = false; }
    };
    drawer.replaceChildren(head, body, f); drawer.scrollTop = 0; cancel.focus();
  };

  // ---- menu actions
  miOut.onclick = async () => { setMenu(false); await auth.signOut(); };
  miGoo.onclick = async () => {
    setMenu(false);
    try { await googleDisconnect(); state.g = {}; ui.googlePaint(); flash("Google disconnected"); } catch (e) { flash(e.message || "Could not disconnect"); }
  };
  miExp.onclick = async () => {
    setMenu(false); flash("Exporting");
    try {
      const all = []; for (let from = 0; ; from += 1000) { const { data, error } = await supabase.from("documents").select("path,data").range(from, from + 999); if (error) throw error; all.push(...data); if (data.length < 1000) break; }
      const a = el("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 1)], { type: "application/json" })); a.download = "cockpit-export-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.append(a); a.click(); a.remove();
      flash(all.length + " documents exported");
    } catch { flash("Export failed"); }
  };

  // ---- open and close
  close.onclick = closeSettings;
  scrim.addEventListener("click", (e) => { if (e.target === scrim) closeSettings(); else if (!e.target.closest(".pmw")) setMenu(false); });
  const onKey = (e) => { if (e.key === "Escape") { if (!menu.hidden) setMenu(false); else closeSettings(); } };
  document.addEventListener("keydown", onKey);
  ui.scrim = scrim; ui.onKey = onKey;
  // before the assistant button, so the shared rule `.scrim.on ~ .fab` hides it like in every other pop-up
  const fab = document.getElementById("fab");
  if (fab && fab.parentNode === document.body) document.body.insertBefore(scrim, fab); else document.body.append(scrim);
  setTimeout(() => drawer.focus({ preventScroll: true }), 0);
}

export function closeSettings() {
  if (!ui || !ui.scrim) return;
  const { scrim, onKey } = ui; ui = null;
  document.removeEventListener("keydown", onKey);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { scrim.remove(); return; }
  scrim.classList.add("bye"); setTimeout(() => scrim.remove(), 130);
}
