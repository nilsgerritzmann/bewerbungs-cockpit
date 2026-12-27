// Settings pop-up, built from the cockpit design system: header, tabs, body, footer.
// Uses the shared classes (.scrim .drawer .dh .psec .pfoot .btn .fld), no styles of its own beyond settings.css.
import { supabase, auth } from "./db.js?v=1.3.191";
import { S } from "./core/state.js?v=1.3.191";
import { aiLocked, manage } from "./gemini.js?v=1.3.191";
import { askCode } from "./invite.js?v=1.3.191";
import { callGoogle, connectGoogle, googleDisconnect } from "./google.js?v=1.3.191";
import { feedbackAdmin, ownFeedback } from "./feedback.js?v=1.3.191";
import { VERSION, RELEASED } from "./version.js?v=1.3.191";
import { mailLog } from "./features/maillog.js?v=1.3.191";
import { googleGuide, googlePicker, googlePrivacy } from "./gguide.js?v=1.3.191";
import { TEMPLATE, fileRow, importFile, usable } from "./features/basefiles.js?v=1.3.191";
import { zip } from "./features/docx.js?v=1.3.191";
import { exportFiles } from "./features/ownfiles.js?v=1.3.191";
import { cvField, cvPatch } from "./features/cvread.js?v=1.3.191";
import { jobSearch } from "./features/jobsearch.js?v=1.3.191";
import { startIntroTour } from "./tour.js?v=1.3.191";
import { passActive, passInfo } from "./core/pass.js?v=1.3.191";
import { passPanel } from "./passpage.js?v=1.3.191";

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

const CHEV = () => icon('<path d="M9 6l6 6-6 6"/>');
const NAV_ICONS = {
  pass: '<path d="M4 8a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4z"/><path d="M14 6.5v11" stroke-dasharray="2 2.6"/>',
  jobs: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  google: '<path d="M9 15l6-6M10.5 6.5l1.5-1.5a5 5 0 017 7l-1.5 1.5M13.5 17.5L12 19a5 5 0 01-7-7l1.5-1.5"/>',
  tour: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  privacy: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  account: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.5c1.2-2.2 3.2-3.5 5.5-3.5s4.3 1.3 5.5 3.5"/>',
};
const fmtDate = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function btn(txt, cls) { const b = el("button", "btn" + (cls ? " " + cls : ""), txt); b.type = "button"; return b; }
function input(value, ph, type = "text") { const i = el("input", "fld"); i.type = type; i.value = value || ""; i.placeholder = ph || ""; return i; }
function field(label, control, hint) {
  const w = el("label", "stf"); w.append(el("span", "stfl", label), control);
  if (hint) w.append(typeof hint === "string" ? el("span", "note", hint) : hint);
  return w;
}
const card = (...kids) => { const c = el("div", "stcard"); c.append(...kids); return c; };
function row(title, sub, ...trail) {
  const r = el("div", "strow"); const tx = el("div", "strt"); tx.append(el("div", "stt", title)); if (sub) tx.append(el("div", "note", sub));
  const end = el("div", "stend"); end.append(...trail); r.append(tx, end); return r;
}
const list = (...rows) => { const c = el("div", "stlist"); c.append(...rows); return c; };
/** A whole row that does something. With href it is a link into a new tab. */
function goRow(title, onClick, { href, cls } = {}) {
  const r = el(href ? "a" : "button", "strow stgo" + (cls ? " " + cls : ""));
  if (href) { r.href = href; r.target = "_blank"; r.rel = "noopener"; } else { r.type = "button"; r.onclick = onClick; }
  const tx = el("span", "strt"); tx.append(el("span", "stt", title)); r.append(tx, CHEV()); return r;
}
/** Row of the start list on a phone: icon tile, name, state on the right. */
function navRow(id, title, onClick, opt) {
  const r = goRow(title, onClick, opt), tile = el("span", "sttile"), val = el("span", "stval"); tile.dataset.i = id; tile.append(icon(NAV_ICONS[id]));
  r.prepend(tile); r.lastChild.before(val); r.val = val; return r;
}
const initials = (name) => name.trim().split(/\s+/).filter(Boolean).filter((_, i, a) => i === 0 || i === a.length - 1).map((w) => w[0].toUpperCase()).join("");
const heading = (title, ...kids) => { const s = el("section", "psec"); s.append(el("h3", "stgl", title), ...kids); return s; };
const pair = (...kids) => { const g = el("div", "stpair"); g.append(...kids); return g; };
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

/** ask: Fragen vor dem ersten Start des Job radars. Dann gibt es nur die Seite "Job search", nach dem Speichern läuft ask. why: Satz auf der Seite "Pass", wenn ein gesperrter Knopf dorthin geführt hat. */
export function openSettings(tab, { ask, why } = {}) {
  if (ui) return;
  const me = ui = {};
  // The pop-up opens at once. Sign-in data and the answer from Google arrive later and fill their own page.
  let session = null;
  const state = { g: {} };
  const p = (typeof S !== "undefined" && S.profile) || {};
  const sr = p.search || {};

  const scrim = el("div", "scrim on ds-pop"); scrim.id = "stScrim";
  const drawer = el("aside", "drawer"); drawer.id = "stDrawer"; drawer.setAttribute("role", "dialog"); drawer.setAttribute("aria-modal", "true"); drawer.setAttribute("aria-label", ask ? "Job radar" : "Settings"); drawer.classList.toggle("sub", !!ask); drawer.tabIndex = -1;
  scrim.append(drawer);

  // ---- header
  const pmw = el("span", "pmw");
  const flash = (m) => {
    const d = el("div", null, m); d.setAttribute("role", "status");
    d.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,92vw);background:var(--ink);color:#fff;padding:12px 16px;border-radius:16px;font-size:15px;line-height:22px;z-index:1000;box-shadow:var(--shOver)";
    document.body.append(d); setTimeout(() => d.remove(), 4000);
  };

  const close = el("button", "ib"); close.type = "button"; close.setAttribute("aria-label", "Close"); close.append(X());
  const more = el("button", "ib"); more.type = "button"; more.setAttribute("aria-label", "More actions"); more.setAttribute("aria-expanded", "false"); more.append(MORE());
  const menu = el("div", "pmenu"); menu.hidden = true;
  const item = (label, cls) => { const b = el("button", cls || null, label); b.type = "button"; menu.append(b); return b; };
  const miRe = item("Reconnect Google");
  const miGoo = item("Disconnect Google");
  const setMenu = (on) => { menu.hidden = !on; more.setAttribute("aria-expanded", String(on)); };
  more.onclick = () => setMenu(menu.hidden);
  // the menu only holds Google actions, so it shows on the Google page and only while something is connected
  let current = "account";
  const paintMenu = () => { pmw.hidden = current !== "google" || !state.g.connected; if (pmw.hidden) setMenu(false); paintRoot(); };

  // header: the title names the page. A phone starts with the list of pages, there it says "Settings" and the arrow leads back to it
  const dh = el("div", "dh");
  const dht = el("div", "dht"); const h2 = el("h2"); const page = el("span", "stpage"); h2.append(page, el("span", "stname", "Settings")); dht.append(h2);
  const dha = el("div", "dha"); pmw.append(more, menu); dha.append(pmw, close);
  const back = el("button", "ib stback"); back.type = "button"; back.setAttribute("aria-label", "Back to settings");
  dh.append(dht, dha, back);

  // ---- side bar, only on a wide window
  const paid = passInfo().on;
  const TABS = [["account", "Account"], ...(paid ? [["pass", "Pass"]] : []), ["jobs", "Job search"], ["google", "Extras"]];
  const side = el("nav", "stside"); side.setAttribute("aria-label", "Settings pages");
  const tabs = el("div", "stnav"); tabs.setAttribute("role", "tablist");
  const tabBtns = {};
  for (const [id, name] of TABS) { const b = el("button"); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.t = id; b.append(icon(NAV_ICONS[id]), el("span", null, name)); tabs.append(b); tabBtns[id] = b; }
  const ver = el("div", "stver"); ver.append(el("div", null, "Version " + VERSION), el("div", null, fmtDate(RELEASED)));
  side.append(el("h2", null, "Settings"), tabs, ver);

  // ---- start list, only on a phone
  const root = el("div", "stroot"), rootFoot = el("p", "note stlead", "Version " + VERSION + ", " + fmtDate(RELEASED));
  const meRow = goRow("", () => show("account"), { cls: "stme" }), face = el("span", "stface"), mailLine = el("span", "note");
  face.setAttribute("aria-hidden", "true"); meRow.prepend(face); meRow.querySelector(".strt").append(mailLine);
  const gRow = navRow("google", "Extras", () => show("google")), pRow = paid ? navRow("pass", "Pass", () => show("pass")) : null;
  root.append(list(meRow),
    list(...(paid ? [pRow] : []), navRow("jobs", "Job search", () => show("jobs")), gRow),
    list(navRow("tour", "Intro tour", () => runTour()), navRow("privacy", "Privacy", null, { href: "privacy.html" })), rootFoot);
  const runTour = () => { closeSettings(); setTimeout(startIntroTour, 300); };
  let myName = p.name || "";
  const paintRoot = () => {
    const name = myName;
    meRow.querySelector(".stt").textContent = name || "Account"; face.replaceChildren(name ? initials(name) : icon(NAV_ICONS.account));
    if (paid) pRow.val.textContent = passActive() ? "Active" : "Free plan";
    gRow.val.textContent = state.g.connected ? "Connected" : state.g.connected === undefined ? "" : "Optional";
  };

  const panels = {};
  // ---- name, city and CV, the top of the account page
  const own = {};
  {
    const name = input(p.name, "First and last name"), city = input(p.city, "e.g. Berlin");
    const goal = el("textarea", "fld"); goal.rows = 3; goal.maxLength = 800; goal.value = p.goal || ""; goal.placeholder = "e.g. I want to plan events. At our school festival I noticed that I enjoy it.";
    const mine = { text: p.text || "", cv: p.cv || null };
    // an upload counts at once, the file itself goes along with every application
    const cv = cvField(mine, async (x, file) => { await mergeProfile(cvPatch(x)); importFile("cv", file).catch((e) => console.warn("cv file", e)); });
    // the cover letter that the next application starts from
    const letter = el("div", "stcard"); letter.hidden = true;
    usable().then((lib) => { letter.append(fileRow("letter", lib, TEMPLATE)); letter.hidden = false; }).catch((e) => console.warn("letter", e));
    const saveFoot = () => {
      const msg = msgNode(); const save = btn("Save", "pri sm");
      save.onclick = async () => {
        if (!name.value.trim()) { say(msg, false, "Enter your name first"); name.focus(); return; }
        save.disabled = true; say(msg, null, "Saving");
        try {
          await mergeProfile({ name: name.value.trim(), city: city.value.trim(), goal: goal.value.trim(), text: mine.text.trim(), cv: mine.text.trim() ? mine.cv : null, done: true });
          say(msg, true, "Saved"); myName = name.value.trim(); paintRoot();
        } catch { say(msg, false, "Could not save, try again"); }
        save.disabled = false;
      };
      const f = foot(msg, save); f.classList.add("stsave"); return f;
    };
    own.nodes = [pair(field("Name", name), field("City", city, "Shows in the date of cover letters")), field("What you want from your job and how you noticed it", goal, "Your cover letters use it as your reason"), cv, letter]; own.foot = saveFoot();
    panels.jobs = jobSearch({ search: sr, save: (search) => mergeProfile({ search }), start: ask && (() => { if (ui !== me) return; closeSettings(); ask(); }) });
  }

  // ---- panel: Extras, the optional Google services. Until the answer is there it says so
  {
    const b = el("div", "ptp stbody"); const t = el("p", "note stlead", "Checking your Google connection"); t.setAttribute("role", "status"); b.append(t);
    panels.google = { node: b, foot: null };
  }
  const googlePanel = () => {
    const msg = msgNode();
    const lead = el("p", "note stlead");
    // one button for all services, the switches decide what it asks Google for
    const pick = googlePicker(state.g, () => paintPick());
    const go = btn("Connect Google", "pri sm");
    const bottom = foot(msg, go);
    // nothing to do: no button, "Reconnect Google" waits in the menu
    const paintPick = () => {
      const v = pick.view();
      lead.textContent = v.lead; go.textContent = v.label; go.disabled = false; msg.textContent = "";
      bottom.hidden = !!v.idle; paintSteps();
    };
    const connect = async (fail) => { try { await connectGoogle(pick.parts()); } catch (e) { fail(e.message || "Could not start the connection"); } };
    go.onclick = () => { if (pick.view().drop) { disconnect(); return; } go.disabled = true; say(msg, null, "Opening Google"); connect((t) => { go.disabled = false; say(msg, false, t); }); };
    miRe.onclick = () => { setMenu(false); flash("Opening Google"); connect(flash); };

    const note = () => el("p", "note stlead", "You only connect again if you change your Google password or do not use the app for six months.");
    const open = (d) => { d.open = true; d.classList.add("stpage-only"); return d; };
    const page = (title, ...kids) => { const b = el("div", "ptp stbody"); b.append(...kids); subView(title, "", b); };
    const moreList = el("div", "stlist"), steps = el("div"); steps.hidden = true;
    const paintMore = () => {
      const rows = [];
      if (state.g.gmail) rows.push(goRow("Mails the app opened", async () => { const items = await mailLog().catch(() => null); if (items) page("Mails the app opened", ...logView(items)); else flash("Could not load the list"); }));
      rows.push(goRow("What the app reads", () => page("What the app reads", open(googlePrivacy()))));
      if (state.g.connected) rows.push(goRow("How the Google screens look", () => page("How the Google screens look", googleGuide(), note())));
      moreList.replaceChildren(...rows);
    };
    // whoever switches something on for the first time sees what comes next
    const paintSteps = () => {
      const on = !state.g.connected && pick.parts().length > 0; if (on === !steps.hidden) return;
      steps.replaceChildren(); steps.hidden = !on;
      if (on) { const how = el("details", "stdet"); how.open = true; how.append(el("summary", null, "How the Google screens look"), googleGuide()); steps.append(how); }
    };
    const paint = () => { pick.paint(state.g); paintPick(); paintMore(); paintMenu(); };
    ui.googlePaint = paint;

    const node = el("div", "ptp stbody");
    const services = list(...pick.rows); services.classList.add("stsvc");
    node.append(lead, services, steps, heading("More", moreList));
    return { node, foot: bottom, paint };
  };
  const setGoogle = (p) => {
    panels.google.node.replaceWith(p.node); panels.google = p; p.node.hidden = current !== "google"; p.paint?.();
    if (current === "google") show("google");
  };
  const loadGoogle = async () => {
    const g = await callGoogle("Google", "status").catch(() => null);
    if (ui !== me) return; // closed in the meantime
    if (g) { state.g = g; setGoogle(googlePanel()); return; }
    const b = el("div", "ptp stbody"), again = btn("Try again", "sm"); again.style.alignSelf = "flex-start";
    again.onclick = () => { again.disabled = true; loadGoogle(); };
    b.append(el("p", "note stlead", "Google could not be checked right now. Your connection stays as it is."), again);
    setGoogle({ node: b, foot: null });
  };

  // ---- panel: Account
  {
    const reload = goRow("Reload app", async () => {
      reload.disabled = true;
      try {
        for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.unregister();
        for (const k of await caches?.keys?.() || []) await caches.delete(k);
        // refetch every app file past the browser cache (GitHub Pages lets browsers keep files for 10 minutes)
        const files = ["./", "settings.css", "config.js", "manifest.webmanifest",
          "data/places.txt", "vendor/fonts/manrope-latin.woff2", "vendor/fonts/manrope-latin-ext.woff2", "icons/fj/logo.svg",
          ...["base", "nd", "ds", "files", "overrides", "mobile", "brand", "onboard", "pass"].map((n) => "css/" + n + ".css"),
          ...["app", "boot", "brand", "captcha", "db", "feedback", "gemini", "google", "gguide", "invite", "onboard", "passpage", "passreward", "slides", "settings", "stage", "tour", "track", "version"].map((n) => "js/" + n + ".js"),
          ...["bridge", "country", "lang", "pass", "search", "state", "ui", "user", "util"].map((n) => "js/core/" + n + ".js"),
          ...["assistant", "basefiles", "board", "calendar", "country", "coverletter", "cvread", "dashboard", "detail", "docx", "drag", "drive", "extras", "files", "job", "jobsearch", "letter", "letteradapt", "letteragent", "letterfacts", "lettertext", "mail", "mailconf", "maillog", "mailquery", "manual", "math", "mobile", "owncal", "ownfiles", "pdfview", "plan", "prep", "progress", "radar", "research", "stories", "done"].map((n) => "js/features/" + n + ".js")];
        await Promise.all(files.map((f) => fetch(f, { cache: "reload" }).catch(() => {})));
      } catch {}
      location.reload();
    });
    const deletePage = () => {
      const b = el("div", "ptp stbody");
      b.append(list(
        row("Delete my data", "Removes applications, stories, notes and the Google connection. Your login stays", holdBtn("Hold to delete data", () => confirmView("data"))),
        row("Delete account", "Removes your account and everything in it. This cannot be undone", holdBtn("Hold to delete account", () => confirmView("account")))),
        el("p", "note stlead", "Press and hold the button, then confirm once more on the next screen."));
      subView("Delete data or account", "", b);
    };
    const node = el("div", "ptp stbody");
    let mail = row("Email", null, el("span", "stval", "Loading"));
    auth.session().catch(() => null).then((s) => {
      session = s;
      const next = row("Email", s?.user?.created_at ? "Member since " + fmtDate(s.user.created_at) : null, el("span", "stval", s?.user?.email || "Not signed in"));
      mail.replaceWith(next); mail = next; mailLine.textContent = s?.user?.email || "";
    });
    // one flat list on a wide window, groups on a phone where tour and privacy already stand in the start list
    const group = (cls, ...rows) => { const l = list(...rows); l.classList.add(cls); return l; };
    const rows = el("div", "stacc"); rows.append(
      group("stg1", mail),
      group("stg4", goRow("Sign out", () => auth.signOut())),
      group("stg2",
        goRow("Export my data", () => exportData()),
        goRow("Intro tour", () => runTour(), { cls: "stdesk" }),
        goRow("Privacy", null, { href: "privacy.html", cls: "stdesk" }),
        reload),
      group("stg3", goRow("Delete data or account", deletePage, { cls: "stred" })));
    // nur solange das Konto auf den Einladungscode wartet
    const unlock = group("stai", goRow("Unlock AI", () => askCode())); unlock.hidden = true; rows.children[1].before(unlock);
    aiLocked().then((yes) => { unlock.hidden = !yes; });
    addEventListener("ai-unlocked", () => { unlock.hidden = true; }, { once: true });
    node.append(...own.nodes, rows);
    panels.account = { node, foot: own.foot };
  }

  // ---- panel: Pass, only while the paywall is on
  if (paid) panels.pass = passPanel({ row, list, foot, flash, why, sub: (...a) => subView(...a), back: why && closeSettings, changed: () => { if (current === "pass") show("pass", true); } });

  // ---- assemble and switch pages
  const panes = el("div", "stpanes"); panes.append(...TABS.map(([id]) => panels[id].node));
  drawer.append(...(ask ? [] : [side]), dh, root, panes);
  const show = (id, drawn) => {
    if (!panels[id]) id = "account";
    if (id === "pass" && !drawn) { current = id; panels.pass.open(); if (panels.pass.load) { const { load } = panels.pass; panels.pass.load = null; load(); } return; }
    current = id; drawer.classList.remove("root");
    for (const [t, label] of TABS) { panels[t].node.hidden = t !== id; const on = t === id; tabBtns[t].classList.toggle("on", on); tabBtns[t].setAttribute("aria-selected", String(on)); if (on) page.textContent = ask ? "Job radar" : label; }
    drawer.querySelectorAll(":scope > .pfoot").forEach((f) => f.remove());
    if (panels[id].foot) drawer.append(panels[id].foot);
    panes.scrollTop = 0; paintMenu();
    if (id === "jobs" && panels.jobs.load) { const { load } = panels.jobs; panels.jobs.load = null; load(); }
  };
  tabs.onclick = (e) => { const b = e.target.closest("button[data-t]"); if (b) show(b.dataset.t); };
  const toRoot = () => { show("account"); drawer.classList.add("root"); };
  back.onclick = ask || why ? closeSettings : toRoot; if (ask || why) back.setAttribute("aria-label", "Back");
  if (tab) show(tab); else toRoot();
  loadGoogle();

  // ---- a page of its own inside the pop-up, returns the way back
  const subView = (title, note, body, f) => {
    const keep = [...drawer.childNodes], was = drawer.classList.contains("sub");
    const back = el("button", "rback", "Settings"); back.type = "button";
    const x = el("button", "ib"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.append(X());
    const bc = el("div", "phbc"); const nav = el("nav"); const cs = el("span", null, title); cs.style.color = "var(--ink)"; nav.append(back, el("span", null, "›"), cs); bc.append(nav, x);
    const ht = el("div", "dht"); ht.append(el("h2", null, title)); if (note) ht.append(el("div", "note", note));
    const head = el("div", "dh ph"); head.append(bc, ht);
    const wrap = el("div", "stpanes"); wrap.append(body);
    const restore = () => { drawer.classList.toggle("sub", was); drawer.replaceChildren(...keep); };
    back.onclick = restore; x.onclick = closeSettings;
    drawer.classList.add("sub"); drawer.replaceChildren(...[head, wrap, f].filter(Boolean));
    return { restore, back };
  };

  // ---- confirm views (delete)
  const confirmView = (kind) => {
    const cfg = kind === "account"
      ? { title: "Delete account", action: "delete_account", done: "Account deleted, reloading", text: "This deletes your account and everything in it: applications, files, stories, notes and the Google connection. You cannot sign in with it again.", btn: "Delete account" }
      : { title: "Delete my data", action: "delete_data", done: "Data deleted, reloading", text: "This deletes your applications, files, stories, notes and the Google connection. Your account and login stay.", btn: "Delete my data" };
    const body = el("div", "ptp stbody"); body.append(card(el("p", "stp", cfg.text), el("p", "note", "You held the button. Confirm once more to delete.")));
    const msg = msgNode(); const cancel = btn("Cancel", "sm"); const go = btn(cfg.btn, "sm stdanger");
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
  const disconnect = async () => {
    setMenu(false);
    try { await googleDisconnect(); state.g = { connected: false }; dispatchEvent(new CustomEvent("google-changed", { detail: "off" })); ui?.googlePaint?.(); flash("Google disconnected"); } catch (e) { flash(e.message || "Could not disconnect"); }
  };
  miGoo.onclick = disconnect;
  const exportData = async () => {
    flash("Exporting");
    try {
      session ||= await auth.session();
      const all = []; for (let from = 0; ; from += 1000) { const { data, error } = await supabase.from("documents").select("path,data").range(from, from + 999); if (error) throw error; all.push(...data); if (data.length < 1000) break; }
      const docs = all.length;
      if (await feedbackAdmin() !== null) for (const r of await ownFeedback(session.user.id)) all.push({ path: "feedback", data: r });
      const text = JSON.stringify(all, null, 1), name = "cockpit-export-" + new Date().toISOString().slice(0, 10);
      // letters, CVs and PDFs go along, then the export is a zip
      const { files, missing } = await exportFiles();
      let blob = new Blob([text], { type: "application/json" }), end = ".json";
      if (files.length) { const z = await zip(); blob = new Blob([z.zipSync({ "data.json": z.strToU8(text), ...Object.fromEntries(files) }, { level: 1 })], { type: "application/zip" }); end = ".zip"; }
      const a = el("a"); a.href = URL.createObjectURL(blob); a.download = name + end; document.body.append(a); a.click(); a.remove();
      flash(missing ? missing + " files could not be read, the rest is exported" : docs + " entries" + (files.length ? " and " + files.length + " files" : "") + " exported");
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
