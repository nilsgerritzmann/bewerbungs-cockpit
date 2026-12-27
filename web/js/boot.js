// Start: sign in, data connection, first-run setup. Built from the cockpit design system (small pop-up, steps, footer).
import { supabase, db, auth, returned } from "./db.js?v=1.3.186";
import { S } from "./core/state.js?v=1.3.186";
import { user } from "./core/user.js?v=1.3.186";
import { VERSION } from "./version.js?v=1.3.186";
import { LOGO, TEST, local } from "./stage.js?v=1.3.186";
import { googleMissing, missingText } from "./gguide.js?v=1.3.186";
import { slideShow } from "./slides.js?v=1.3.186";
import { NAME, decorate } from "./brand.js?v=1.3.186";
import { sample } from "./gemini.js?v=1.3.186";
import { openSettings } from "./settings.js?v=1.3.186";
import { invite, redeemInvite } from "./invite.js?v=1.3.186";
import { captcha } from "./captcha.js?v=1.3.186";
import { callGoogle, googleFinished, googleStatus, loadPass, takeGoogleParts, takeGoogleResult } from "./google.js?v=1.3.186";
import { withOwnCalendar } from "./features/owncal.js?v=1.3.186";
import { openRadar } from "./features/radar.js?v=1.3.186";
import { openSetup } from "./onboard.js?v=1.3.186";
import { PRICE } from "./passpage.js?v=1.3.186";
import { startTracking } from "./track.js?v=1.3.186";

const C = window.cockpit;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
// Own toast (design system: ink ground, white text, corner 16), because the app's toast() is not reachable from here
function say(m, long) {
  if (!m) return;
  const d = el("div", null, m); d.setAttribute("role", "status");
  d.style.cssText = "position:fixed;left:50%;bottom:var(--sayB,24px);transform:translateX(-50%);max-width:min(560px,92vw);background:var(--ink,#161A2B);color:#fff;padding:12px 16px;border-radius:16px;font:15px/1.45 -apple-system,'SF Pro Text',Inter,system-ui,sans-serif;z-index:1000;box-shadow:0 12px 32px rgba(22,26,43,.16)";
  document.body.append(d); setTimeout(() => d.remove(), long ? 15000 : 4000);
}
const msgNode = () => { const m = el("span", "note stmsg"); m.setAttribute("role", "status"); return m; };
const setMsg = (m, ok, t) => { m.textContent = t; m.dataset.state = ok === null ? "" : ok ? "ok" : "err"; };
function field(label, control, hint) {
  const w = el("label", "stf"); w.append(el("span", "stfl", label), control); if (hint) w.append(el("span", "note", hint)); return w;
}
const input = (type, ph, ac) => { const i = el("input", "fld"); i.type = type; i.placeholder = ph || ""; if (ac) i.autocomplete = ac; return i; };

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
  const legal = el("a", "lglegal", "Privacy policy"); legal.href = "privacy.html"; legal.target = "_blank"; legal.rel = "noopener noreferrer";
  const check = el("div", "lgcheck");
  // vorerst nur in der Testversion, solange der Pass in der Haupt-App nicht gilt
  const price = el("p", "note pwlgn", "Free to use. Cover letters need a pass, " + PRICE + " for 3 months");
  form.append(brand, title, lead, emailF, pwF, pw2F, forgot, check, go, price, msg, swap, legal);
  let human;
  // ein Nachweis gilt für eine Anfrage, danach sofort den nächsten holen
  const proof = async () => { try { return { token: await human.token() }; } catch (e) { return { error: e }; } };
  let mode = "in";
  const setMode = (m) => {
    mode = m; const t = LOGIN[m], fresh = m === "up" || m === "new";
    title.textContent = t.title; lead.textContent = t.lead; go.textContent = t.go;
    swapTxt.textContent = t.swapTxt; swapB.textContent = t.swap;
    pwF.hidden = m === "forgot"; pw2F.hidden = m !== "new"; forgot.hidden = m !== "in"; price.hidden = !TEST || m !== "up";
    pw.required = !pwF.hidden; pw2.required = !pw2F.hidden; pw.value = pw2.value = "";
    pwF.querySelector(".stfl").textContent = m === "new" ? "New password" : "Password";
    pw.placeholder = fresh ? "At least 8 characters" : ""; pw.autocomplete = fresh ? "new-password" : "current-password";
    // in "new" the email only shows whose password it is, and lets password managers store the pair
    email.readOnly = m === "new"; if (m === "new") email.value = reset.email;
    go.disabled = false; setMsg(msg, null, "");
  };
  // wer über einen Einladungslink kommt, legt meist gerade ein Konto an
  setMode(reset ? "new" : invite() && !note ? "up" : "in"); if (note) setMsg(msg, /confirmed|saved/i.test(note) ? true : null, note);
  swapB.onclick = () => { if (mode === "new") { location.reload(); return; } setMode(LOGIN[mode].to); email.focus(); };
  forgot.onclick = () => { setMode("forgot"); email.focus(); };

  const sendLink = async () => {
    const p = await proof();
    if (p.error) { go.disabled = false; setMsg(msg, false, p.error.message); return; }
    const { error } = await auth.requestReset(email.value.trim(), p.token);
    human.reset();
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
    const p = await proof();
    if (p.error) { go.disabled = false; setMsg(msg, false, p.error.message); return; }
    const { data, error } = await (up ? auth.signUp(email.value.trim(), pw.value, p.token, invite()) : auth.signIn(email.value.trim(), pw.value, p.token));
    human.reset();
    // signed in: the page stays as it is until start() knows what to show
    if (!error && data.session) return;
    go.disabled = false;
    if (error) { setMsg(msg, false, /invalid login/i.test(error.message) ? "Email or password is wrong" : authErr(error)); return; }
    setMsg(msg, true, "We sent you an email. Confirm it, then sign in. No email? Check spam, or sign in if you already have an account");
  };

  // right: the four slides that show what the tool does
  const side = el("aside", "lgside");
  side.append(...slideShow());

  card.append(form, side); overlay.append(card); document.body.append(overlay); human = captcha(check); (reset ? pw : email).focus();
}

// ---------- Start after sign in ----------
// The admin account has no cockpit of its own: its session moves over to admin.html
function toAdmin(s) {
  started = true;
  localStorage.setItem(local("admin-auth"), JSON.stringify(s)); localStorage.removeItem(supabase.auth.storageKey);
  location.replace("admin.html");
}
// A new user goes from the sign in straight to the setup: the cockpit stays hidden (html.starting, see settings.css) until the profile is here.
// Whoever finished the setup on this device sees the cockpit at once.
let doneKey = "", revealTimer = 0;
function reveal() { clearTimeout(revealTimer); overlay?.remove(); overlay = null; document.documentElement.classList.remove("starting"); }
function start(s) {
  if (started) return;
  if (s?.user?.app_metadata?.admin) return toAdmin(s);
  started = true;
  doneKey = local("setup-done:" + s.user.id);
  if (localStorage.getItem(doneKey)) reveal();
  else { document.documentElement.classList.add("starting"); revealTimer = setTimeout(reveal, 8000); } // never stay hidden if the profile does not arrive
  document.documentElement.classList.remove("signed-out");
  startTracking();
  loadPass();
  C.sample = sample;
  C.google = withOwnCalendar(callGoogle, db);
  redeemInvite(s.user, (text, bad) => say(text, bad));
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
  const back = googleBack === "confirm" ? await googleFinished() : googleBack;
  if (back === "connected" && googleParts.length) {
    const gs = await googleStatus().catch(() => null);
    const miss = gs?.connected ? googleMissing(gs, googleParts) : [];
    if (miss.length) return [missingText(miss), true];
  }
  return [(GOOGLE_MSG[back] || "") + (googleReason ? " (" + googleReason + ")" : ""), back !== "connected"];
}

window.initProfile = () => {
  if (googleBack) setTimeout(async () => { say(...await googleReturnMsg()); }, 600);
  S.db.doc("meta/profile").onSnapshot((s) => {
    const d = s && s.exists ? s.data() : null;
    S.profile = d; applyProfile(); dispatchEvent(new Event("profile"));
    if (d?.done) localStorage.setItem(doneKey, "1"); else localStorage.removeItem(doneKey);
    reveal(); // the setup opens in the same step, so the cockpit is never painted in between
    if (!S.onbShown && (!d || !d.done)) { S.onbShown = true; openSetup({ profile: d || {}, save: saveSetup, signOut: () => auth.signOut(), then: openRadar }); }
  }, () => { reveal(); dispatchEvent(new Event("profile")); });
};

async function saveSetup(form, done) {
  const cur = S.profile || {};
  const next = { ...cur, name: form.name.trim(), city: form.city.trim(), text: form.text.trim(), goal: form.goal.trim(), cv: form.text.trim() ? form.cv : null, done: done || !!cur.done, updated: Date.now(), ...(form.search ? { search: form.search } : {}) };
  await S.db.doc("meta/profile").set(next);
  S.profile = next; applyProfile();
}

// Ein Knopf, für den der Pass fehlt, führt auf die Seite "Pass". Ist er nur aufgebraucht, sagt sie das selbst
addEventListener("need-pass", (e) => openSettings("pass", { why: e.detail }));
document.addEventListener("click", (e) => {
  if (e.target.closest?.("#setupBtn") && typeof S !== "undefined" && S.db) openSettings();
});
