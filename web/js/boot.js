// Start: sign in, data connection, first-run setup. Built from the cockpit design system (small pop-up, steps, footer).
import { supabase, db, auth, returned } from "./db.js?v=1.3.74";
import { S } from "./core/state.js?v=1.3.74";
import { user } from "./core/user.js?v=1.3.74";
import { VERSION } from "./version.js?v=1.3.74";
import { googleGuide, googleLead, googleMissing, missingText } from "./gguide.js?v=1.3.74";
import { slideShow } from "./slides.js?v=1.3.74";
import { sample, saveKey } from "./gemini.js?v=1.3.74";
import { openSettings } from "./settings.js?v=1.3.74";
import { callGoogle, connectGoogle, googleStatus, takeGoogleParts, takeGoogleResult } from "./google.js?v=1.3.74";
import { startIntroTour } from "./tour.js?v=1.3.74";

const C = window.cockpit;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const NS = "http://www.w3.org/2000/svg";
const checkIcon = () => { const s = document.createElementNS(NS, "svg"); for (const [k, v] of [["width", "14"], ["height", "14"], ["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "2.5"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"], ["aria-hidden", "true"]]) s.setAttribute(k, v); s.innerHTML = '<path d="M5 12.5l4.5 4.5L19 7.5"/>'; return s; };
// Own toast (design system: ink ground, white text, corner 16), because the app's toast() is not reachable from here
function say(m, long) {
  if (!m) return;
  const d = el("div", null, m); d.setAttribute("role", "status");
  d.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,92vw);background:var(--ink,#161A2B);color:#fff;padding:12px 16px;border-radius:16px;font:15px/1.45 -apple-system,'SF Pro Text',Inter,system-ui,sans-serif;z-index:1000;box-shadow:0 12px 32px rgba(22,26,43,.16)";
  document.body.append(d); setTimeout(() => d.remove(), long ? 15000 : 4000);
}
const btn = (txt, cls) => { const b = el("button", "btn" + (cls ? " " + cls : ""), txt); b.type = "button"; return b; };
const msgNode = () => { const m = el("span", "note stmsg"); m.setAttribute("role", "status"); return m; };
const setMsg = (m, ok, t) => { m.textContent = t; m.dataset.state = ok === null ? "" : ok ? "ok" : "err"; };
const footer = (msg, ...btns) => { const f = el("div", "pfoot"); f.append(msg, el("span", "sp"), ...btns); return f; };
function head(title, sub, ...actions) {
  const dh = el("div", "dh"); const dht = el("div", "dht"); const nd = el("div", "nd-t");
  if (title === "Application Tracker") { const l = el("img", "stlogo"); l.src = "icons/logo.svg"; l.alt = ""; l.width = l.height = 32; nd.append(l); }
  nd.append(el("h2", null, title)); dht.append(nd);
  if (sub) dht.append(el("div", "note", sub));
  const dha = el("div", "dha"); dha.append(...actions); dh.append(dht, dha); return dh;
}
function field(label, control, hint) {
  const w = el("label", "stf"); w.append(el("span", "stfl", label), control); if (hint) w.append(el("span", "note", hint)); return w;
}
const input = (type, ph, ac) => { const i = el("input", "fld"); i.type = type; i.placeholder = ph || ""; if (ac) i.autocomplete = ac; return i; };
const card = (...k) => { const c = el("div", "stcard"); c.append(...k); return c; };
function row(title, sub, ...trail) {
  const r = el("div", "strow"); const tx = el("div", "strt"); tx.append(el("div", "stt", title)); if (sub) tx.append(el("div", "note", sub));
  const end = el("div", "stend"); end.append(...trail); r.append(tx, end); return r;
}
const list = (...r) => { const c = el("div", "stlist"); c.append(...r); return c; };
const chip = (txt, cls) => el("span", "chip" + (cls ? " " + cls : ""), txt);

// before the assistant button, so the shared rule `.scrim.on ~ .fab` hides it
const mount = (n) => { const fab = document.getElementById("fab"); if (fab && fab.parentNode === document.body) document.body.insertBefore(n, fab); else document.body.append(n); };
let started = false, overlay = null;

// ---------- Sign in ----------
// A page of its own, the cockpit stays hidden until someone is signed in (html.signed-out, see settings.css).
function showLogin(note) {
  overlay?.remove();
  document.documentElement.classList.add("signed-out");
  overlay = el("div", "lg ds-pop"); overlay.id = "loginPage";
  const card = el("div", "lgcard");

  // left: form
  const form = el("form", "lgform"); form.setAttribute("aria-label", "Sign in");
  const brand = el("div", "lgbrand"); const logo = el("img"); logo.src = "icons/logo.svg"; logo.alt = ""; logo.width = logo.height = 32; brand.append(logo, el("span", null, "Application Tracker"));
  const title = el("h1", "lgtitle"), lead = el("p", "note");
  const email = input("email", "you@example.com", "email"), pw = input("password", "", "current-password");
  email.required = pw.required = true;
  const msg = msgNode(); msg.classList.add("lgmsg");
  const go = el("button", "btn pri lgbtn"); go.type = "submit";
  const swap = el("p", "lgswap"); const swapTxt = el("span"); const swapB = el("button", "lglink"); swapB.type = "button"; swap.append(swapTxt, document.createTextNode(" "), swapB);
  form.append(brand, title, lead, field("Email", email), field("Password", pw), go, msg, swap);
  let mode = "in";
  const paint = () => {
    const up = mode === "up";
    title.textContent = up ? "Create your account" : "Welcome back";
    lead.textContent = up ? "Your data is only visible to you" : "Sign in to continue";
    pw.placeholder = up ? "At least 8 characters" : ""; pw.autocomplete = up ? "new-password" : "current-password";
    go.textContent = up ? "Create account" : "Sign in";
    swapTxt.textContent = up ? "Already have an account?" : "New here?"; swapB.textContent = up ? "Sign in" : "Create an account";
    setMsg(msg, null, "");
  };
  paint(); if (note) setMsg(msg, /confirmed/i.test(note) ? true : null, note);
  swapB.onclick = () => { mode = mode === "in" ? "up" : "in"; paint(); email.focus(); };
  form.onsubmit = async (e) => {
    e.preventDefault(); if (!form.reportValidity()) return;
    go.disabled = true; setMsg(msg, null, "One moment");
    const up = mode === "up";
    const { data, error } = await (up ? auth.signUp : auth.signIn)(email.value.trim(), pw.value);
    go.disabled = false;
    if (error) { setMsg(msg, false, /invalid login/i.test(error.message) ? "Email or password is wrong" : error.message); return; }
    if (!data.session) setMsg(msg, true, "We sent you an email. Confirm it, then sign in"); else setMsg(msg, null, "");
  };

  // right: the four slides that show what the tool does
  const side = el("aside", "lgside");
  side.append(...slideShow());

  card.append(form, side); overlay.append(card); document.body.append(overlay); email.focus();
}

// ---------- Start after sign in ----------
function start() {
  if (started) return; started = true; overlay?.remove(); overlay = null; document.documentElement.classList.remove("signed-out");
  C.sample = sample;
  C.google = callGoogle;
  C.resolveDb({ doc: db.doc, collection: db.collection });
}

auth.onChange((s) => { if (s) start(); else if (started) location.reload(); });
auth.session().then(async (s) => { if (s && returned) { try { await auth.signOut(); } catch {} s = null; } return s; }).then((s) => (s ? start() : showLogin(returned === "confirmed" ? "Email confirmed. Please sign in" : returned === "expired" ? "This link has expired. Sign in, or create the account again" : "")));

// ---------- Profile and setup ----------
let step = 0, form = { name: "", city: "", text: "" }, st = { key: null }, ov = null;
const STEPS = ["Profile", "AI key", "Google", "Done"];

function applyProfile() {
  const p = S.profile || {};
  user.full = (p.name || "").trim();
  const parts = user.full.split(/\s+/).filter(Boolean);
  user.name = parts[0] || ""; user.last = parts.length > 1 ? parts[parts.length - 1] : "";
  user.city = (p.city || "").trim();
  user.profil = (user.full ? user.full + ". " : "") + (p.text || "(noch kein Profil hinterlegt)");
  const sr = p.search || {};
  const want = [["Zielrollen", sr.roles], ["Branchen und Unternehmen", sr.industries], ["Orte", sr.locations], ["Arbeitsmodell", sr.mode], ["Verfügbar ab", sr.start], ["Wünsche und Ausschlüsse", sr.notes]].filter(([, v]) => v);
  if (want.length) user.profil += "\n\nWas gesucht wird. " + want.map(([k, v]) => k + ": " + v).join(". ") + ".";
}

// Return from Google
const GOOGLE_MSG = { connected: "Google is connected.", denied: "The Google connection was cancelled.", error: "The Google connection did not work. Try again." };
const googleReason = new URL(location.href).searchParams.get("reason");
const googleBack = takeGoogleResult();
const googleParts = takeGoogleParts();
// Google lets people untick single services, so check what really arrived
async function googleReturnMsg() {
  if (googleBack === "connected" && googleParts.length) {
    const gs = await googleStatus().catch(() => null);
    const miss = gs?.connected ? googleMissing(gs, googleParts) : [];
    if (miss.length) return [missingText(miss), true];
  }
  return [(GOOGLE_MSG[googleBack] || "") + (googleReason ? " (" + googleReason + ")" : ""), googleBack !== "connected"];
}

window.initProfile = () => {
  if (googleBack) setTimeout(async () => { const m = await googleReturnMsg(); if (!ov || googleBack === "connected") say(...m); }, 600); // setup shows a failure in its own footer
  S.db.doc("meta/profile").onSnapshot((s) => {
    const d = s && s.exists ? s.data() : null;
    S.profile = d; applyProfile();
    if (!S.onbShown && (!d || !d.done)) { S.onbShown = true; form = { name: d?.name || "", city: d?.city || "", text: d?.text || "" }; openOnb(googleBack && d ? 2 : 0); }
  }, () => {});
};

async function keyStatus() { const { data } = await supabase.rpc("my_connections"); return Object.fromEntries((data || []).map((r) => [r.kind, r.updated_at])); }
async function saveProfile(done) {
  const cur = S.profile || {};
  await S.db.doc("meta/profile").set({ ...cur, name: form.name.trim(), city: form.city.trim(), text: form.text.trim(), done: !!done || !!cur.done, updated: Date.now() });
}

function openOnb(s) {
  step = s;
  if (!ov) { ov = el("div", "scrim on ds-pop"); ov.style.zIndex = 300; mount(ov); }
  renderOnb();
}
const closeOnb = () => { ov?.remove(); ov = null; };

// Steps: a 2 px line over each step, the current one in ink, done ones with a green check
function stepsBar() {
  const ol = el("ol", "obsteps"); ol.setAttribute("aria-label", "Setup progress");
  STEPS.forEach((n, i) => {
    const li = el("li", i < step ? "done" : i === step ? "cur" : ""); if (i === step) li.setAttribute("aria-current", "step");
    const lab = el("span", "obl"); if (i < step) lab.append(checkIcon()); lab.append(document.createTextNode(n)); li.append(lab); ol.append(li);
  });
  return ol;
}

async function renderOnb() {
  const my = ++renderOnb.n;
  const out = msgNode();
  const body = el("div", "ptp stbody");
  const back = btn("Back"), next = btn("Next", "pri");
  let title = STEPS[step], sub = null, gs = {}, extra = null;

  if (step === 0) {
    title = "Welcome";
    const name = input("text", "First and last name"), city = input("text", "e.g. Berlin");
    const text = el("textarea", "fld"); text.rows = 9; text.placeholder = "CV as text or bullet points";
    name.value = form.name; city.value = form.city; text.value = form.text;
    name.oninput = () => (form.name = name.value); city.oninput = () => (form.city = city.value); text.oninput = () => (form.text = text.value);
    body.append(card(field("Name", name), field("City", city, "Optional, shows in the date of cover letters"), field("CV and profile", text, "Used for hints, cover letters and interview prep. Stays in your private area")));
    next.onclick = async () => { if (!form.name.trim()) { setMsg(out, false, "Enter your name first"); name.focus(); return; } next.disabled = true; try { await saveProfile(false); openOnb(1); } catch { setMsg(out, false, "Could not save the profile"); next.disabled = false; } };
  } else if (step === 1) {
    st.key = (await keyStatus()).gemini_key;
    if (my !== renderOnb.n) return;
    // three small tiles instead of a text list
    const guide = el("div", "gd");
    const tile = (n, vis, cap) => { const d = el("div", "gdt"); const v = el("div", "gdv"); v.append(vis); d.append(el("span", "gdn", String(n)), v, el("div", "gdc", cap)); return d; };
    const open = el("a", "gdlink", "aistudio.google.com"); open.href = "https://aistudio.google.com/apikey"; open.target = "_blank"; open.rel = "noopener noreferrer";
    const im = (src, cls) => { const i = el("img", cls); i.src = src; i.alt = ""; return i; };
    guide.append(tile(1, open, "Open AI Studio and sign in"), tile(2, im("guide/create.png?v=" + VERSION, "gdwide"), "Create an API key"), tile(3, im("guide/copy.png?v=" + VERSION, "gdicon"), "Copy it, paste it below"));
    const key = input("password", "AIza…", "off");
    const save = btn("Check and save");
    const form = el("div", "stf"); form.append(field("Key", key, "Free tier of Google Gemini. Stored encrypted, the browser never sees it again"), save);
    save.style.alignSelf = "flex-start";
    // clear success state
    const ok = el("div", "stok"); const okIc = el("span", "stoki"); okIc.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const okT = el("div", "stokt"); okT.append(el("div", "stt", "Gemini key saved"), el("div", "note", "Checked and stored encrypted. The assistant is ready"));
    const swap = btn("Replace key", "sm"); ok.append(okIc, okT, swap);
    const card1 = card(guide, form, ok);
    body.append(card1);
    const paint = () => { const has = !!st.key; ok.hidden = !has; form.hidden = has; guide.hidden = has; next.textContent = has ? "Next" : "Skip for now"; next.classList.toggle("pri", has); };
    swap.onclick = () => { ok.hidden = true; form.hidden = false; guide.hidden = false; key.focus(); };
    paint();
    save.onclick = async () => { if (!key.value.trim()) { setMsg(out, false, "Paste a key first"); key.focus(); return; } save.disabled = true; setMsg(out, null, "Checking"); try { await saveKey(key.value.trim()); key.value = ""; st.key = true; paint(); setMsg(out, null, ""); } catch (e) { setMsg(out, false, e.message || "Could not save the key"); } save.disabled = false; };
    next.onclick = () => openOnb(2);
  } else if (step === 2) {
    gs = await googleStatus().catch(() => ({}));
    if (my !== renderOnb.n) return;
    if (googleBack === "denied" || googleBack === "error") setMsg(out, false, GOOGLE_MSG[googleBack]);
    const rows = [["calendar", "Calendar", "Shows your day, creates and moves interview events"], ["gmail", "Gmail", "Reads application mails for suggestions, creates drafts, never sends"], ["docs", "Google Docs", "Creates a folder, cover letter and PDF per application, sees only its own files"]].map(([k, name, desc]) => {
      const on = !!gs[k]; const go = btn(on ? "Reconnect" : "Connect", "sm");
      go.onclick = async () => { go.disabled = true; setMsg(out, null, "Opening Google"); try { await connectGoogle([k]); } catch (e) { go.disabled = false; setMsg(out, false, e.message || "Could not start the connection"); } };
      return row(name, desc, chip(on ? "Connected" : "Not connected", on ? "ok" : ""), go);
    });
    const all = btn("Connect all", "pri"); all.style.alignSelf = "flex-start";
    all.onclick = async () => { all.disabled = true; setMsg(out, null, "Opening Google"); try { await connectGoogle(); } catch (e) { all.disabled = false; setMsg(out, false, e.message || "Could not start the connection"); } };
    body.append(el("p", "stlead", googleLead(gs)));
    if (googleMissing(gs).length) body.append(all, card(googleGuide()));
    body.append(list(...rows), el("p", "note stlead", "Google is optional. You can also connect single services here or later in the settings."));
    next.textContent = gs.calendar || gs.gmail || gs.docs ? "Next" : "Skip for now";
    next.onclick = () => openOnb(3);
  } else {
    title = "All set";
    const ks = (await keyStatus()).gemini_key; gs = await googleStatus().catch(() => ({}));
    if (my !== renderOnb.n) return;
    const r = ([n, v, skip]) => row(n, null, v ? chip("Done", "ok") : chip(skip || "Skipped"));
    body.append(list(...[["Profile", !!form.name || !!S.profile?.name], ["AI key", !!ks], ["Calendar", !!gs.calendar], ["Gmail", !!gs.gmail], ["Google Docs", !!gs.docs]].map(r)));
    if (!ks) body.append(el("p", "note stlead", "Without an AI key the assistant and hints stay off. Add it any time in the settings."));
    // the tour is offered, not forced: people who start it themselves finish it far more often
    body.append(el("p", "note stlead", "Want a quick look around? Five short steps show you where everything is."));
    next.textContent = "Show me around";
    const later = btn("Not now");
    const finish = async (tour) => { next.disabled = later.disabled = true; try { await saveProfile(true); closeOnb(); if (tour) setTimeout(startIntroTour, 350); else say("Setup finished. The tour is in Settings, About"); } catch { setMsg(out, false, "Could not save"); next.disabled = later.disabled = false; } };
    next.onclick = () => finish(true); later.onclick = () => finish(false);
    extra = later;
  }

  back.onclick = () => openOnb(step - 1);
  const signOut = btn("Sign out", "sm"); signOut.onclick = () => auth.signOut();
  const dr = el("div", "drawer"); dr.setAttribute("role", "dialog"); dr.setAttribute("aria-modal", "true"); dr.setAttribute("aria-label", "Setup");
  dr.append(head(title, sub, signOut), stepsBar(), body, footer(out, ...(step ? [back] : []), ...(extra ? [extra] : []), next));
  if (ov.firstChild) dr.style.animation = "none"; // no re-animation between steps
  ov.replaceChildren(dr);
}
renderOnb.n = 0;

document.addEventListener("click", (e) => {
  if (e.target.closest?.("#setupBtn") && typeof S !== "undefined" && S.db) openSettings();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ov) closeOnb(); });
