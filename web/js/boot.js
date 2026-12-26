// Start: sign in, data connection, first-run setup. Built from the cockpit design system (small pop-up, steps, footer).
import { supabase, db, auth, returned } from "./db.js?v=1.3.162";
import { S } from "./core/state.js?v=1.3.162";
import { user } from "./core/user.js?v=1.3.162";
import { VERSION } from "./version.js?v=1.3.162";
import { LOGO, local } from "./stage.js?v=1.3.162";
import { googleGuide, googleMissing, googlePicker, googlePrivacy, missingText } from "./gguide.js?v=1.3.162";
import { slideShow } from "./slides.js?v=1.3.162";
import { NAME, decorate } from "./brand.js?v=1.3.162";
import { sample } from "./gemini.js?v=1.3.162";
import { openSettings } from "./settings.js?v=1.3.162";
import { callGoogle, connectGoogle, googleStatus, takeGoogleParts, takeGoogleResult } from "./google.js?v=1.3.162";
import { fileRows, library } from "./features/basefiles.js?v=1.3.162";
import { cvField } from "./features/cvread.js?v=1.3.162";
import { startTracking } from "./track.js?v=1.3.162";
import { startIntroTour } from "./tour.js?v=1.3.162";

const C = window.cockpit;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const NS = "http://www.w3.org/2000/svg";
const checkIcon = () => { const s = document.createElementNS(NS, "svg"); for (const [k, v] of [["width", "14"], ["height", "14"], ["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "2.5"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"], ["aria-hidden", "true"]]) s.setAttribute(k, v); s.innerHTML = '<path d="M5 12.5l4.5 4.5L19 7.5"/>'; return s; };
// Own toast (design system: ink ground, white text, corner 16), because the app's toast() is not reachable from here
function say(m, long) {
  if (!m) return;
  const d = el("div", null, m); d.setAttribute("role", "status");
  d.style.cssText = "position:fixed;left:50%;bottom:var(--sayB,24px);transform:translateX(-50%);max-width:min(560px,92vw);background:var(--ink,#161A2B);color:#fff;padding:12px 16px;border-radius:16px;font:15px/1.45 -apple-system,'SF Pro Text',Inter,system-ui,sans-serif;z-index:1000;box-shadow:0 12px 32px rgba(22,26,43,.16)";
  document.body.append(d); setTimeout(() => d.remove(), long ? 15000 : 4000);
}
const btn = (txt, cls) => { const b = el("button", "btn" + (cls ? " " + cls : ""), txt); b.type = "button"; return b; };
const msgNode = () => { const m = el("span", "note stmsg"); m.setAttribute("role", "status"); return m; };
const setMsg = (m, ok, t) => { m.textContent = t; m.dataset.state = ok === null ? "" : ok ? "ok" : "err"; };
const footer = (msg, ...btns) => { const f = el("div", "pfoot"); f.append(msg, el("span", "sp"), ...btns); return f; };
function head(title, sub, ...actions) {
  const dh = el("div", "dh"); const dht = el("div", "dht"); const nd = el("div", "nd-t");
  if (title === NAME) { const l = el("img", "stlogo"); l.src = LOGO; l.alt = ""; l.width = l.height = 32; nd.append(l); }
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
let started = false, overlay = null, resetting = returned === "recovery";
decorate();

// ---------- Sign in ----------
// A page of its own, the cockpit stays hidden until someone is signed in (html.signed-out, see settings.css).
// Modes: "in" sign in, "up" create account, "forgot" ask for the reset mail, "new" set the new password (reset = auth.openReset())
const LOGIN = {
  in: { title: "Welcome back", lead: "Sign in to continue", go: "Sign in", swapTxt: "New here?", swap: "Create an account", to: "up" },
  up: { title: "Create your account", lead: "Your data is only visible to you", go: "Create account", swapTxt: "Already have an account?", swap: "Sign in", to: "in" },
  forgot: { title: "Reset your password", lead: "Enter your email and we send you a link", go: "Send link", swapTxt: "", swap: "Back to sign in", to: "in" },
  new: { title: "Set a new password", lead: "Then you are signed in right away", go: "Save password", swapTxt: "", swap: "Back to sign in", to: "in" },
};
const MIN_PW = 8;
const RESET_ERR = { same_password: "Choose a password you have not used before", over_email_send_rate_limit: "Too many emails right now. Try again in a few minutes", over_request_rate_limit: "Too many attempts. Try again in a few minutes", email_not_confirmed: "Please confirm your email first. The link is in your inbox, check spam too", user_already_exists: "This email already has an account. Sign in instead", email_address_invalid: "This email address does not work. Check the spelling", weak_password: "This password is too easy to guess. Choose another one", unexpected_failure: "That did not work. Try again in a few minutes", session_not_found: "This link no longer works. Request a new one", session_expired: "This link no longer works. Request a new one", bad_jwt: "This link no longer works. Request a new one" };
const authErr = (e) => RESET_ERR[e.code] || (e.name === "AuthRetryableFetchError" ? (navigator.onLine === false || !e.status ? "No connection. Try again" : "The server does not answer right now. Try again in a moment") : e.message);

function showLogin(note, reset) {
  overlay?.remove();
  document.documentElement.classList.add("signed-out");
  overlay = el("div", "lg ds-pop"); overlay.id = "loginPage";
  const card = el("div", "lgcard");

  // left: form
  const form = el("form", "lgform"); form.setAttribute("aria-label", "Sign in");
  const brand = el("div", "lgbrand"); const logo = el("img"); logo.src = LOGO; logo.alt = ""; logo.width = logo.height = 32; const nm = el("span", null, NAME); nm.append(el("i", "dot")); brand.append(logo, nm);
  const title = el("h1", "lgtitle"), lead = el("p", "note");
  const email = input("email", "you@example.com", "email"), pw = input("password", "", "current-password"), pw2 = input("password", "", "new-password");
  email.required = true;
  const emailF = field("Email", email), pwF = field("Password", pw), pw2F = field("Repeat password", pw2);
  const forgot = el("button", "lglink lgforgot", "Forgot password?"); forgot.type = "button";
  const msg = msgNode(); msg.classList.add("lgmsg");
  const go = el("button", "btn pri lgbtn"); go.type = "submit";
  const swap = el("p", "lgswap"); const swapTxt = el("span"); const swapB = el("button", "lglink"); swapB.type = "button"; swap.append(swapTxt, document.createTextNode(" "), swapB);
  form.append(brand, title, lead, emailF, pwF, pw2F, forgot, go, msg, swap);
  let mode = "in";
  const setMode = (m) => {
    mode = m; const t = LOGIN[m], fresh = m === "up" || m === "new";
    title.textContent = t.title; lead.textContent = t.lead; go.textContent = t.go;
    swapTxt.textContent = t.swapTxt; swapB.textContent = t.swap;
    pwF.hidden = m === "forgot"; pw2F.hidden = m !== "new"; forgot.hidden = m !== "in";
    pw.required = !pwF.hidden; pw2.required = !pw2F.hidden; pw.value = pw2.value = "";
    pwF.querySelector(".stfl").textContent = m === "new" ? "New password" : "Password";
    pw.placeholder = fresh ? "At least 8 characters" : ""; pw.autocomplete = fresh ? "new-password" : "current-password";
    // in "new" the email only shows whose password it is, and lets password managers store the pair
    email.readOnly = m === "new"; if (m === "new") email.value = reset.email;
    go.disabled = false; setMsg(msg, null, "");
  };
  setMode(reset ? "new" : "in"); if (note) setMsg(msg, /confirmed|saved/i.test(note) ? true : null, note);
  swapB.onclick = () => { if (mode === "new") { location.reload(); return; } setMode(LOGIN[mode].to); email.focus(); };
  forgot.onclick = () => { setMode("forgot"); email.focus(); };

  const sendLink = async () => {
    const { error } = await auth.requestReset(email.value.trim());
    if (mode !== "forgot") return;
    go.disabled = false;
    if (error) { setMsg(msg, false, authErr(error)); return; }
    // same answer whether or not the account exists
    go.textContent = "Send again";
    setMsg(msg, true, "If this email has an account, a link is on its way. Check your spam folder too");
  };
  const savePw = async () => {
    const error = await reset.save(pw.value);
    if (mode !== "new") return;
    if (error) { go.disabled = false; setMsg(msg, false, authErr(error)); return; }
    resetting = false; // from here on a session may start the app
    if (await reset.signIn().catch(() => false)) say("Your new password is saved"); else showLogin("Your new password is saved. Please sign in");
  };
  form.onsubmit = async (e) => {
    e.preventDefault(); if (!form.reportValidity()) return;
    if (["new", "up"].includes(mode) && pw.value.length < MIN_PW) { setMsg(msg, false, "Use at least 8 characters"); pw.focus(); return; }
    if (mode === "new" && pw.value !== pw2.value) { setMsg(msg, false, "The passwords do not match"); pw2.focus(); return; }
    go.disabled = true; setMsg(msg, null, "One moment");
    if (mode === "forgot") return sendLink();
    if (mode === "new") return savePw();
    const up = mode === "up";
    const { data, error } = await (up ? auth.signUp : auth.signIn)(email.value.trim(), pw.value);
    go.disabled = false;
    if (error) { setMsg(msg, false, /invalid login/i.test(error.message) ? "Email or password is wrong" : authErr(error)); return; }
    if (!data.session) setMsg(msg, true, "We sent you an email. Confirm it, then sign in. No email? Check spam, or sign in if you already have an account"); else setMsg(msg, null, "");
  };

  // right: the four slides that show what the tool does
  const side = el("aside", "lgside");
  side.append(...slideShow());

  card.append(form, side); overlay.append(card); document.body.append(overlay); (reset ? pw : email).focus();
}

// ---------- Start after sign in ----------
// The admin account has no cockpit of its own: its session moves over to admin.html
function toAdmin(s) {
  started = true;
  localStorage.setItem(local("admin-auth"), JSON.stringify(s)); localStorage.removeItem(supabase.auth.storageKey);
  location.replace("admin.html");
}
function start(s) {
  if (started) return;
  if (s?.user?.app_metadata?.admin) return toAdmin(s);
  started = true; overlay?.remove(); overlay = null; document.documentElement.classList.remove("signed-out");
  startTracking();
  C.sample = sample;
  C.google = callGoogle;
  C.resolveDb({ doc: db.doc, collection: db.collection });
}

const LINK_DEAD = "This link no longer works. Request a new one with Forgot password, or create the account again";
auth.onChange((s) => { if (resetting) return; if (s) start(s); else if (started) location.reload(); });
async function boot() {
  if (returned === "recovery") {
    const reset = await auth.openReset().catch(() => null);
    if (reset) return showLogin("", reset);
    resetting = false; // dead link: carry on as usual, an account already signed in stays signed in
    const s = await auth.session();
    return s ? start(s) : showLogin(LINK_DEAD);
  }
  let s = await auth.session();
  if (s && returned) { try { await auth.signOut(); } catch {} s = null; }
  if (s) start(s); else showLogin(returned === "confirmed" ? "Email confirmed. Please sign in" : returned === "expired" ? LINK_DEAD : "");
}
boot();

// ---------- Profile and setup ----------
let step = 0, form = { name: "", city: "", text: "", cv: null }, ov = null;
const STEPS = ["About you", "Google", "Done"];
const skipped = new Set(); // steps left with "Skip for now" get no check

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
    S.profile = d; applyProfile(); dispatchEvent(new Event("profile"));
    if (!S.onbShown && (!d || !d.done)) { S.onbShown = true; form = { name: d?.name || "", city: d?.city || "", text: d?.text || "", cv: d?.cv || null }; openOnb(googleBack && d ? 1 : 0); }
  }, () => dispatchEvent(new Event("profile")));
};

async function saveProfile(done) {
  const cur = S.profile || {};
  await S.db.doc("meta/profile").set({ ...cur, name: form.name.trim(), city: form.city.trim(), text: form.text.trim(), cv: form.text.trim() ? form.cv : null, done: !!done || !!cur.done, updated: Date.now() });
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
    const li = el("li", i < step ? (skipped.has(i) ? "" : "done") : i === step ? "cur" : ""); if (i === step) li.setAttribute("aria-current", "step");
    const lab = el("span", "obl"); if (i < step && !skipped.has(i)) lab.append(checkIcon()); lab.append(document.createTextNode(n)); li.append(lab); ol.append(li);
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
    name.value = form.name; city.value = form.city;
    // the CV comes first, it fills in name and city
    const cv = cvField(form, (x) => { if (!name.value.trim() && x.name) name.value = form.name = x.name; if (!city.value.trim() && x.city) city.value = form.city = x.city; });
    name.oninput = () => (form.name = name.value); city.oninput = () => (form.city = city.value);
    body.append(el("p", "stlead", "Upload your CV and we fill in what we find. It stays in your private area."), cv, card(field("Name", name), field("City", city, "Optional, shows in the date of cover letters")));
    next.onclick = async () => { if (!form.name.trim()) { setMsg(out, false, "Enter your name first"); name.focus(); return; } next.disabled = true; try { await saveProfile(false); openOnb(1); } catch { setMsg(out, false, "Could not save, try again"); next.disabled = false; } };
  } else if (step === 1) {
    gs = await googleStatus().catch(() => ({}));
    const lib = gs.docs ? await library().catch(() => null) : null;
    if (my !== renderOnb.n) return;
    if (googleBack === "denied" || googleBack === "error") setMsg(out, false, GOOGLE_MSG[googleBack]);
    // one button for all services, the switches decide what it asks Google for
    const pick = googlePicker(gs, () => show()), lead = el("p", "stlead"), go = btn("Connect Google", "pri"); go.style.alignSelf = "flex-start";
    const show = () => { const v = pick.view(); lead.textContent = v.lead; go.textContent = v.label; go.classList.toggle("pri", v.pri); go.disabled = v.off; };
    go.onclick = async () => { go.disabled = true; setMsg(out, null, "Opening Google"); try { await connectGoogle(pick.parts()); } catch (e) { go.disabled = false; setMsg(out, false, e.message || "Could not start the connection"); } };
    show();
    body.append(lead, list(...pick.rows), go, card(googlePrivacy()));
    if (!gs.connected) body.append(card(googleGuide()));
    // with Drive connected the two files go in right here, so the first application starts with one click
    if (lib) body.append(el("p", "stlead", "Add your latest cover letter and CV. The app adapts the letter for every application."), list(...fileRows(lib)));
    body.append(el("p", "note stlead", "Google is optional. You can also connect it later in the settings."));
    const has = !!(gs.calendar || gs.gmail || gs.docs);
    next.textContent = has ? "Next" : "Skip for now"; next.classList.toggle("pri", has); // Connect Google is the main button until then
    next.onclick = () => { skipped[has ? "delete" : "add"](1); openOnb(2); };
  } else {
    title = "All set";
    gs = await googleStatus().catch(() => ({}));
    if (my !== renderOnb.n) return;
    const r = ([n, v, skip]) => row(n, null, v ? chip("Done", "ok") : chip(skip || "Skipped"));
    body.append(list(...[["About you", !!form.name || !!S.profile?.name], ["Calendar", !!gs.calendar], ["Gmail", !!gs.gmail], ["Google Docs", !!gs.docs]].map(r)));
    // the tour is offered, not forced: people who start it themselves finish it far more often
    body.append(el("p", "note stlead", "Want a quick look around? Five short steps show you where everything is."));
    next.textContent = "Show me around";
    const later = btn("Not now");
    const finish = async (tour) => { next.disabled = later.disabled = true; try { await saveProfile(true); closeOnb(); if (tour) setTimeout(startIntroTour, 350); else say("Setup finished. The tour is in Settings, Account"); } catch { setMsg(out, false, "Could not save"); next.disabled = later.disabled = false; } };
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
