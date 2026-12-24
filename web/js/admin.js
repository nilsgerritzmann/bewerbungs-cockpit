// Admin page. Only for accounts in app_admins, after a sign-in in two steps. The database checks both (see 0006_admin.sql), this page only shows.
// It keeps its own sign-in, so the normal account can stay signed in next to it.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=1.3.118";
import { LOGO, fnName, local } from "./stage.js?v=1.3.118";

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { storageKey: local("admin-auth"), detectSessionInUrl: false } });
const root = document.getElementById("admin");
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const btn = (txt, cls) => { const b = el("button", "btn" + (cls ? " " + cls : ""), txt); b.type = "button"; return b; };
const logo = () => { const i = el("img"); i.src = LOGO; i.alt = ""; i.width = i.height = 32; return i; };

const int = (n) => Math.round(Number(n) || 0).toLocaleString("en-GB");
const one = (n) => (Number(n) || 0).toLocaleString("en-GB", { maximumFractionDigits: 1 });
const usd = (n) => { const v = Number(n) || 0; return "$" + v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: v && v < 1 ? 4 : 2 }); };
const date = (t) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Never");
const time = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// ---------- Sign in ----------
let gate = null;
const closeGate = () => { gate?.remove(); gate = null; };
/** One card with a form. fields: [label, input] pairs. submit returns an error text or nothing. */
function showGate({ title, lead, extra = [], fields = [], go, submit, signOut }) {
  closeGate(); root.replaceChildren();
  gate = el("div", "lg ds-pop"); gate.id = "loginPage";
  const card = el("div", "lgcard"), form = el("form", "lgform"), brand = el("div", "lgbrand"); brand.append(logo(), el("span", null, "Tracker Admin"));
  const msg = el("span", "note stmsg lgmsg"); msg.setAttribute("role", "status");
  form.append(brand, el("h1", "lgtitle", title), el("p", "note", lead), ...extra);
  for (const [label, inp] of fields) { const w = el("label", "stf"); inp.required = true; inp.classList.add("fld"); w.append(el("span", "stfl", label), inp); form.append(w); }
  if (go) {
    const b = el("button", "btn pri lgbtn", go); b.type = "submit"; form.append(b);
    form.onsubmit = async (e) => {
      e.preventDefault(); b.disabled = true; msg.textContent = "One moment"; msg.dataset.state = "";
      const err = await submit().catch((x) => x?.message || "That did not work, try again");
      if (err) { msg.textContent = err; msg.dataset.state = "err"; b.disabled = false; }
    };
  }
  form.append(msg);
  if (signOut) { const o = el("button", "lglink", "Use another account"); o.type = "button"; o.onclick = leave; form.append(o); }
  card.append(form); gate.append(card); document.body.append(gate); fields[0]?.[1].focus();
}
const field = (type, ac) => { const i = el("input"); i.type = type; i.autocomplete = ac; return i; };
const codeField = () => { const i = field("text", "one-time-code"); i.inputMode = "numeric"; i.pattern = "[0-9 ]{6,7}"; i.maxLength = 7; i.placeholder = "123456"; return i; };
async function leave() { await sb.auth.signOut({ scope: "local" }).catch(() => {}); showSignIn(); }

function showSignIn() {
  const email = field("email", "email"), pw = field("password", "current-password");
  showGate({ title: "Admin sign in", lead: "Only for the admin account", fields: [["Email", email], ["Password", pw]], go: "Sign in", submit: async () => {
    const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pw.value });
    if (error) return /invalid login/i.test(error.message) ? "Email or password is wrong" : error.message;
    await enter();
  } });
}
const verify = (factorId, code) => async () => {
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.value.replace(/\s/g, "") });
  if (error) { code.select(); return /invalid/i.test(error.message) ? "This code is wrong or expired" : error.message; }
  await enter();
};
/** Second step. The first time it shows the QR code that links the authenticator app. */
async function showSecondStep() {
  const { data, error } = await sb.auth.mfa.listFactors(); if (error) throw error;
  const ready = data.totp.find((f) => f.status === "verified"), code = codeField();
  if (ready) return showGate({ title: "Enter your code", lead: "Open your authenticator app", fields: [["Six digit code", code]], go: "Continue", submit: verify(ready.id, code), signOut: true });
  for (const f of data.all) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id }); // left over from an attempt that was not finished
  const { data: n, error: e } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Admin", issuer: "Tracker Admin" }); if (e) throw e;
  const qr = el("img", "adqr"); qr.src = n.totp.qr_code; qr.alt = "QR code for the authenticator app";
  showGate({ title: "Set up the second step", lead: "Scan the code with an authenticator app such as Google Authenticator or Apple Passwords, then enter the six digits", extra: [qr, el("span", "adsec", "No camera? Enter this key " + n.totp.secret)], fields: [["Six digit code", code]], go: "Finish setup", submit: verify(n.id, code), signOut: true });
}
/** Decides what comes next: sign in, second step or the dashboard. */
async function enter() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return showSignIn();
  const { data: yes, error, status } = await sb.rpc("is_admin_account");
  if (error && status === 401) return showSignIn();
  if (error || !yes) return showGate({ title: "No access", lead: error ? "The admin area is not set up yet or there is no connection" : "This account is not an admin account", signOut: true });
  const { data: level } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level?.currentLevel !== "aal2") return showSecondStep();
  closeGate(); await dashboard();
}

// ---------- Data ----------
const PERIODS = [["month", "This month"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["", "All time"]];
const KINDS = { letter: "Cover letter", briefing: "Interview briefing", job: "Read job posting", mail: "Mail check", assistant: "Assistant", training: "Interview practice", other: "Other" };
const view = { tab: "overview", period: "month", user: "" };
const from = (p) => (p === "month" ? new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)) : p ? new Date(Date.now() - p * 864e5) : null)?.toISOString() ?? null;
async function load() {
  const { data, error } = await sb.rpc("admin_data", { p_from: from(view.period), p_user: view.user || null });
  if (error) throw error;
  return data;
}
async function action(body) {
  const { data } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("admin")}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}`, apikey: SUPABASE_ANON_KEY }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || "failed");
  return j;
}

// ---------- Building blocks ----------
const cell = (main, sub) => { const f = document.createDocumentFragment(); f.append(main instanceof Node ? main : document.createTextNode(main)); if (sub) f.append(el("span", "note", sub)); return f; };
/** heads: [text, class]. rows: arrays of text or nodes, or { sum, cells }. */
function table(heads, rows, cls) {
  const box = el("div", "adtab"), t = el("table", cls), hr = el("tr");
  for (const [h, c] of heads) { const th = el("th", c, h); th.scope = "col"; hr.append(th); }
  const th = el("thead"), tb = el("tbody"); th.append(hr);
  for (const r of rows) { const tr = el("tr", r.sum ? "sum" : ""); (r.cells || r).forEach((c, i) => { const td = el("td", heads[i][1]); td.append(c); tr.append(td); }); tb.append(tr); }
  t.append(th, tb); box.append(t); return box;
}
const section = (title, ...kids) => { const s = el("section", "psec"), h = el("div", "psh"); h.append(el("h3", null, title)); s.append(h, ...kids); return s; };
const tile = (label, value, note) => { const d = el("div", "adtile"); d.append(el("span", null, label), el("b", null, value), el("span", "note", note)); return d; };
const tiles = (...t) => { const g = el("div", "adtiles"); g.append(...t); return g; };
const empty = (t) => el("p", "note stlead", t);
function select(label, options, value, onChange) {
  const s = el("select", "fld stsel"); s.setAttribute("aria-label", label);
  for (const [v, t] of options) { const o = el("option", null, t); o.value = v; s.append(o); }
  s.value = value; s.onchange = () => onChange(s.value); return s;
}

// ---------- Panels ----------
let data = null, limits = null;
const filters = () => {
  const f = el("div", "adfil");
  f.append(select("Period", PERIODS, view.period, (v) => { view.period = v; refresh(); }), select("User", [["", "All users"], ...data.users.map((u) => [u.id, u.email || "No email"])], view.user, (v) => { view.user = v; refresh(); }));
  return f;
};
const PANELS = {
  overview() {
    const o = data.overview, share = o.users ? Math.round((o.started / o.users) * 100) : 0;
    const cost = !limits ? "Limit could not be loaded" : limits.central ? usd(o.month_central_usd) + " of the " + usd(limits.total) + " limit used" : "On the users' own keys, no limit active";
    return [tiles(
      tile("Accounts", int(o.users), int(o.new7) + " new in 7 days"),
      tile("Active", int(o.active7), "In the last 7 days"),
      tile("Got started", int(o.started), share + "% added a first job"),
      tile("Jobs", int(o.jobs), int(o.sent) + " applied"),
      tile("AI cost this month", usd(o.month_usd), cost),
      tile("Open wishes", int(o.wishes), int(o.errors7) + " errors in 7 days"))];
  },
  usage() {
    const t = data.total, per = (n, runs, f) => f(runs ? n / runs : 0) + " per run";
    const line = (name, x) => [name, cell(int(x.runs), x.jobs ? one(x.runs / x.jobs) + " per job" : ""), cell(int(x.calls), one(x.runs ? x.calls / x.runs : 0) + " per run"), cell(int(x.input), per(x.input, x.runs, int)), cell(int(x.output), per(x.output, x.runs, int)), cell(usd(x.usd), per(x.usd, x.runs, usd))];
    const heads = [["Workflow"], ["Runs", "num"], ["AI calls", "num"], ["Input tokens", "num"], ["Output tokens", "num"], ["Cost", "num"]];
    return [filters(),
      tiles(tile("AI cost", usd(t.usd), "Estimated from tokens and list prices"), tile("Cost per job", usd(t.jobs ? t.job_usd / t.jobs : 0), "Across " + int(t.jobs) + " jobs with AI work"), tile("Runs", int(t.runs), int(t.calls) + " AI calls")),
      section("Workflows", data.usage.length ? table(heads, [...data.usage.map((x) => line(KINDS[x.kind] || x.kind, x)), { sum: true, cells: line("Total", { ...t, jobs: 0 }) }]) : empty("No AI use in this period.")),
      section("Features", data.features.length ? table([["Feature"], ["Times used", "num"], ["Users", "num"]], data.features.map((x) => [x.name, int(x.n), int(x.users)])) : empty("Nothing counted in this period yet."))];
  },
  users() {
    const row = (u) => {
      const name = el("button", "lglink", u.email || "No email"); name.type = "button"; name.title = "Show usage"; name.onclick = () => { view.user = u.id; view.period = ""; view.tab = "usage"; refresh(); };
      const b = btn("", "sm"); let sure = 0;
      const paint = () => { b.textContent = sure ? "Really block" : u.blocked ? "Unblock" : "Block"; b.classList.toggle("warn", !!sure); };
      b.onclick = async () => {
        if (!u.blocked && !sure) { sure = setTimeout(() => { sure = 0; paint(); }, 4000); return paint(); }
        clearTimeout(sure); sure = 0; b.disabled = true;
        try { await action({ action: u.blocked ? "unblock" : "block", user: u.id }); u.blocked = !u.blocked; paint(); note.textContent = ""; status.textContent = u.blocked ? "Blocked" : ""; }
        catch { paint(); note.textContent = "Could not change " + (u.email || "this account") + ", try again"; }
        b.disabled = false;
      };
      const status = el("span", "note", u.blocked ? "Blocked" : ""), who = document.createDocumentFragment(); who.append(name, status); paint();
      return [who, date(u.created_at), date(u.last_at), cell(int(u.jobs), int(u.sent) + " applied"), usd(u.usd), b];
    };
    const note = el("p", "note stlead"); note.setAttribute("role", "status");
    if (!data.users.length) return [empty("No accounts yet.")];
    return [table([["Account", "wrapw"], ["Signed up", "day"], ["Last active", "day"], ["Jobs", "num"], ["AI cost", "num"], ["", "num"]], data.users.map(row), "mid"), note,
      empty("A blocked account cannot sign in. An open session ends within an hour.")];
  },
  errors() {
    return [filters(), data.errors.length
      ? table([["Where"], ["What", "wrapw"], ["Times", "num"], ["Users", "num"], ["Last seen", "day"], ["Version"]], data.errors.map((x) => [x.name, x.detail, int(x.n), int(x.users), time(x.last_at), x.version]))
      : empty("No errors in this period.")];
  },
  wishes() {
    const box = el("div", "stlist"), out = empty("Loading");
    (async () => {
      const { data: rows, error } = await sb.from("feedback").select("id,email,text,version,done,created_at").order("done").order("created_at", { ascending: false }).limit(200);
      if (error) { out.textContent = "Could not load the wishes, try again"; return; }
      if (!rows.length) { out.textContent = "No wishes yet. They show up here as soon as someone sends one from the assistant."; return; }
      out.textContent = "";
      box.append(...rows.map((r) => {
        const n = el("div", "strow fbrow"), tx = el("div", "strt"), end = el("div", "stend"), b = btn("", "sm");
        if (r.email) { const a = el("a", "btn sm", "Reply"); a.style.cssText = "display:inline-flex;align-items:center;text-decoration:none"; a.href = "mailto:" + encodeURIComponent(r.email) + "?subject=" + encodeURIComponent("Your wish for the Application Tracker"); end.append(a); }
        end.append(b); tx.append(el("div", "fbt", r.text), el("div", "note", [r.email || "No email", date(r.created_at), r.version && "Version " + r.version].filter(Boolean).join(" · ")));
        const paint = () => { b.textContent = r.done ? "Reopen" : "Mark done"; n.classList.toggle("fbdone", r.done); };
        b.onclick = async () => {
          b.disabled = true; const { error: e } = await sb.from("feedback").update({ done: !r.done }).eq("id", r.id);
          if (e) out.textContent = "Could not save, try again"; else { r.done = !r.done; data.overview.wishes += r.done ? -1 : 1; out.textContent = ""; paint(); }
          b.disabled = false;
        };
        paint(); n.append(tx, end); return n;
      }));
    })();
    return [box, out];
  },
};

// ---------- Page ----------
const TABS = [["overview", "Overview"], ["usage", "Usage"], ["users", "Users"], ["errors", "Errors"], ["wishes", "Wishes"]];
let pane = null, tabBar = null, turn = 0;
function paint() {
  for (const b of tabBar.children) { const on = b.dataset.t === view.tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); }
  pane.replaceChildren(...PANELS[view.tab]());
}
async function refresh() {
  const my = ++turn;
  try { const d = await load(); if (my !== turn) return; data = d; paint(); }
  catch (e) {
    if (my !== turn) return;
    if (e?.code === "42501" || /JWT/i.test(e?.message || "")) return enter(); // signed out or second step missing
    const again = btn("Try again"); again.style.alignSelf = "flex-start"; again.onclick = refresh;
    pane.replaceChildren(empty("The numbers could not be loaded."), again);
  }
}
async function dashboard() {
  const head = el("div", "adhead"), out = btn("Sign out", "sm"); out.onclick = leave;
  head.append(logo(), el("h1", null, "Tracker Admin"), out);
  tabBar = el("div", "ptabs"); tabBar.setAttribute("role", "tablist");
  for (const [id, name] of TABS) { const b = el("button", null, name); b.type = "button"; b.dataset.t = id; b.setAttribute("role", "tab"); b.onclick = () => { view.tab = id; if (data) paint(); }; tabBar.append(b); }
  pane = el("div", "adpane"); pane.append(empty("Loading"));
  root.replaceChildren(head, tabBar, pane);
  limits = await action({ action: "limits" }).catch(() => null);
  await refresh();
}
enter().catch(() => showGate({ title: "No connection", lead: "Reload the page to try again", signOut: true }));
