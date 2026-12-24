// Settings pop-up, built from the cockpit design system: header, tabs, body, footer.
// Uses the shared classes (.scrim .drawer .dh .ptabs .psec .pfoot .chip .btn .fld), no styles of its own beyond settings.css.
import { supabase, auth } from "./db.js?v=1.3.116";
import { S } from "./core/state.js?v=1.3.116";
import { saveKey, manage, aiIncluded } from "./gemini.js?v=1.3.116";
import { connectGoogle, googleStatus, googleDisconnect } from "./google.js?v=1.3.116";
import { feedbackAdmin, listFeedback, markFeedback, openFeedback, ownFeedback } from "./feedback.js?v=1.3.116";
import { VERSION, RELEASED } from "./version.js?v=1.3.116";
import { LOGO } from "./stage.js?v=1.3.116";
import { mailLog } from "./features/maillog.js?v=1.3.116";
import { googleGuide, googlePicker, googlePrivacy } from "./gguide.js?v=1.3.116";
import { fileRows, library } from "./features/basefiles.js?v=1.3.116";
import { startIntroTour } from "./tour.js?v=1.3.116";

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
  const b = el("button", "btn sm acb hold"); b.type = "button";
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

/** What the app opened in Gmail, newest first. The first five are visible, the rest folds out. */
function logView(items) {
  if (!items.length) return [el("p", "note stlead", "Nothing opened yet. The list starts with version 1.3.110.")];
  const when = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const rows = items.map((x) => (x.q
    ? row("Search by the assistant", x.q + " · " + when(x.at))
    : row(x.subject || "(no subject)", (x.from || "Unknown sender") + " · opened " + when(x.at) + (x.by === "assistant" ? " by the assistant" : ""))));
  const out = [list(...rows.slice(0, 5))];
  if (rows.length > 5) { const d = el("details", "stdet"); d.append(el("summary", null, "Show " + (rows.length - 5) + " more"), list(...rows.slice(5))); out.push(d); }
  out.push(el("p", "note stlead", "Kept for 90 days, only in your account. For each search Gmail also returns sender, subject and a short preview of the mails it finds."));
  return out;
}

let ui = null;

export async function openSettings(tab = "profile") {
  if (ui) return;
  ui = {};
  const session = await auth.session();
  const [conns, g0, included] = await Promise.all([connections().catch(() => ({})), googleStatus().catch(() => ({})), aiIncluded()]);
  const state = { email: session?.user?.email || "", key: conns.gemini_key || null, g: g0 || {} };
  const p = (typeof S !== "undefined" && S.profile) || {};
  const sr = p.search || {};

  const scrim = el("div", "scrim on ds-pop"); scrim.id = "stScrim";
  const drawer = el("aside", "drawer"); drawer.id = "stDrawer"; drawer.setAttribute("role", "dialog"); drawer.setAttribute("aria-modal", "true"); drawer.setAttribute("aria-label", "Settings"); drawer.tabIndex = -1;
  scrim.append(drawer);

  // ---- header
  const pmw = el("span", "pmw");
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
  const miGoo = item("Disconnect Google");
  const setMenu = (on) => { menu.hidden = !on; more.setAttribute("aria-expanded", String(on)); };
  more.onclick = () => setMenu(menu.hidden);
  // the menu only holds "Disconnect Google", so it goes away while nothing is connected
  const paintMenu = () => { pmw.hidden = !state.g.connected; if (pmw.hidden) setMenu(false); };

  const dh = el("div", "dh");
  const dht = el("div", "dht"); const nd = el("div", "nd-t"); nd.append(el("h2", null, "Settings")); dht.append(nd);
  const dha = el("div", "dha"); pmw.append(more, menu); dha.append(pmw, close);
  dh.append(dht, dha);

  // ---- tabs
  const TABS = [["profile", "Profile"], ["ai", included ? "AI" : "AI key"], ["google", "Google"], ["account", "Account"], ["about", "About"]];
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
  if (included) {
    // the app brings its own key, there is nothing to set up
    const chip = el("span", "chip ok", "Included");
    const node = el("div", "ptp stbody");
    node.append(section("Gemini", list(row("AI is included", "Nothing to set up", chip))));
    panels.ai = { node, foot: foot(msgNode()) };
  } else {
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
    const lead = el("p", "stp");
    // one button for all services, the switches decide what it asks Google for
    const pick = googlePicker(state.g, () => show());
    const show = () => { const v = pick.view(); lead.textContent = v.lead; go.textContent = v.label; go.classList.toggle("pri", v.pri); go.disabled = v.off; };
    const paint = () => { pick.paint(state.g); show(); paintFacts(); paintMenu(); };
    ui.googlePaint = paint;
    const note = el("p", "note stlead", "You only connect again if you change your Google password or do not use the app for six months.");
    const go = btn("Connect Google", "pri");
    go.onclick = async () => { go.disabled = true; say(msg, null, "Opening Google"); try { await connectGoogle(pick.parts()); } catch (e) { go.disabled = false; say(msg, false, e.message || "Could not start the connection"); } };
    const how = el("details", "stdet"); how.append(el("summary", null, "How the Google screens look"), googleGuide());
    paint();
    how.open = !state.g.connected; // whoever still has to connect sees the steps right away
    const node = el("div", "ptp stbody");
    const log = section("Mails the app opened"); log.hidden = true;
    if (state.g.gmail) mailLog().then((l) => { log.append(...logView(l)); log.hidden = false; }).catch(() => {});
    // cover letter and CV that every application starts from, needs Google Drive
    const mine = section("Your documents"); mine.hidden = true;
    if (state.g.docs) library().then((lib) => { mine.append(list(...fileRows(lib)), el("p", "note stlead", "Every application starts from the cover letter you used last. Upload a file to start from that one instead.")); mine.hidden = false; }).catch(() => {});
    node.append(section("Services", lead, list(...pick.rows)), section("Good to know", card(googlePrivacy(), how), note), log, mine);
    panels.google = { node, foot: foot(msg, go) };
  }

  // ---- panel: Account
  {
    const since = session?.user?.created_at ? fmtDate(session.user.created_at) : "";
    const out = btn("Sign out", "sm acb"); out.onclick = () => auth.signOut();
    const exp = btn("Export", "sm acb"); exp.onclick = () => exportData();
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
    const logo = el("img", "stlogo"); logo.src = LOGO; logo.alt = ""; logo.width = logo.height = 48;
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
          ...["base", "nd", "ds", "files", "overrides"].map((n) => "css/" + n + ".css"),
          ...["app", "boot", "db", "feedback", "gemini", "google", "gguide", "slides", "settings", "stage", "tour", "version"].map((n) => "js/" + n + ".js"),
          ...["bridge", "country", "lang", "state", "ui", "user", "util"].map((n) => "js/core/" + n + ".js"),
          ...["assistant", "basefiles", "board", "calendar", "country", "coverletter", "dashboard", "detail", "drag", "drive", "files", "job", "letter", "letteragent", "letterfacts", "mail", "mailconf", "maillog", "mailquery", "manual", "math", "pdfview", "plan", "prep", "progress", "radar", "research", "stories", "done"].map((n) => "js/features/" + n + ".js")];
        await Promise.all(files.map((f) => fetch(f, { cache: "reload" }).catch(() => {})));
      } catch {}
      location.reload();
    };
    const pv = el("a", "btn sm", "Open"); pv.href = "privacy.html"; pv.target = "_blank"; pv.rel = "noopener";
    const tour = btn("Start", "sm");
    tour.onclick = () => { closeSettings(); setTimeout(startIntroTour, 300); };
    const node = el("div", "ptp stbody");
    node.append(section("App", list(head, row("Released", null, el("span", "stval", fmtDate(RELEASED))), row("Intro tour", "Five short steps through the cockpit", tour), row("Privacy", "What the app stores and who processes it", pv), row("Latest code", "Clears the cache and reloads, use it if something looks outdated", reload))));
    // only the account of the app owner gets this section
    feedbackAdmin().then(async (yes) => {
      if (!yes) return;
      const chip = el("span", "chip"); chip.hidden = true; const go = btn("Open", "sm");
      const paint = () => openFeedback().then((n) => { chip.textContent = n + " open"; chip.className = "chip" + (n ? " warn" : ""); chip.hidden = false; }).catch(() => {});
      go.onclick = () => feedbackView(paint);
      node.append(section("For you", list(row("User wishes", "What people sent you from the assistant", chip, go)))); paint();
    });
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

  // ---- a page of its own inside the pop-up, returns the way back to the tabs
  const subView = (title, note, body, f) => {
    const keep = [...drawer.childNodes];
    const back = el("button", "rback", "Settings"); back.type = "button";
    const x = el("button", "ib"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.append(X());
    const bc = el("div", "phbc"); const nav = el("nav"); const cs = el("span", null, title); cs.style.color = "var(--ink)"; nav.append(back, el("span", null, "›"), cs); bc.append(nav, x);
    const ht = el("div", "dht"); ht.append(el("h2", null, title), el("div", "note", note));
    const head = el("div", "dh ph"); head.append(bc, ht);
    const restore = () => drawer.replaceChildren(...keep);
    back.onclick = restore; x.onclick = closeSettings;
    drawer.replaceChildren(...[head, body, f].filter(Boolean)); drawer.scrollTop = 0;
    return { restore, back };
  };

  // ---- wishes of all users, only for the app owner
  const feedbackView = async (onChange) => {
    const body = el("div", "ptp stbody"); const state = el("p", "note stlead", "Loading"); body.append(state);
    subView("User wishes", "Newest first, done ones at the end", body).back.focus();
    let rows;
    try { rows = await listFeedback(); } catch { state.textContent = "Could not load the wishes, try again"; return; }
    if (!rows.length) { state.textContent = "No wishes yet. They show up here as soon as someone sends one from the assistant."; return; }
    const line = (r) => {
      const n = el("div", "strow fbrow"); const tx = el("div", "strt");
      const b = btn("", "sm"); const reply = el("a", "btn sm", "Reply"); reply.href = "mailto:" + encodeURIComponent(r.email) + "?subject=" + encodeURIComponent("Your wish for the Application Tracker");
      const end = el("div", "stend"); if (r.email) end.append(reply); end.append(b);
      tx.append(el("div", "fbt", r.text), el("div", "note", [r.email || "No email", fmtDate(r.created_at), r.version && "Version " + r.version].filter(Boolean).join(" · ")));
      const paint = () => { b.textContent = r.done ? "Reopen" : "Mark done"; n.classList.toggle("fbdone", r.done); };
      b.onclick = async () => { b.disabled = true; try { await markFeedback(r.id, !r.done); r.done = !r.done; paint(); onChange(); } catch { flash("Could not save, try again"); } b.disabled = false; };
      paint(); n.append(tx, end); return n;
    };
    body.replaceChildren(list(...rows.map(line)));
  };

  // ---- confirm views (delete)
  const confirmView = (kind) => {
    const cfg = kind === "account"
      ? { title: "Delete account", action: "delete_account", done: "Account deleted, reloading", text: "This deletes your account and everything in it: applications, stories, notes, your Gemini key and the Google connection. You cannot sign in with it again.", btn: "Delete account" }
      : { title: "Delete my data", action: "delete_data", done: "Data deleted, reloading", text: "This deletes your applications, stories, notes, your Gemini key and the Google connection. Your account and login stay.", btn: "Delete my data" };
    const body = el("div", "ptp stbody"); body.append(card(el("p", "stp", cfg.text), el("p", "note", "You held the button. Confirm once more to delete.")));
    const msg = msgNode(); const cancel = btn("Cancel"); const go = btn(cfg.btn, "stdanger");
    const f = foot(msg, cancel, go); msg.textContent = "Export your data first if you want a copy";
    cancel.onclick = subView(cfg.title, "This cannot be undone", body, f).restore;
    go.onclick = async () => {
      go.disabled = cancel.disabled = true; say(msg, null, "Deleting");
      try { await manage(cfg.action); say(msg, true, cfg.done); setTimeout(async () => { if (cfg.action === "delete_account") await auth.signOut().catch(() => {}); location.reload(); }, 900); }
      catch (e) { say(msg, false, e.message || "Could not delete"); cancel.disabled = false; go.disabled = false; }
    };
    cancel.focus();
  };

  // ---- menu actions
  miGoo.onclick = async () => {
    setMenu(false);
    try { await googleDisconnect(); state.g = {}; ui.googlePaint(); flash("Google disconnected"); } catch (e) { flash(e.message || "Could not disconnect"); }
  };
  const exportData = async () => {
    flash("Exporting");
    try {
      const all = []; for (let from = 0; ; from += 1000) { const { data, error } = await supabase.from("documents").select("path,data").range(from, from + 999); if (error) throw error; all.push(...data); if (data.length < 1000) break; }
      const docs = all.length;
      if (await feedbackAdmin() !== null) for (const r of await ownFeedback(session.user.id)) all.push({ path: "feedback", data: r });
      const a = el("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 1)], { type: "application/json" })); a.download = "cockpit-export-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.append(a); a.click(); a.remove();
      flash(docs + " documents exported");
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
