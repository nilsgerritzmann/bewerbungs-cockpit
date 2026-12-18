// Start: Anmeldung, Datenverbindung, Einrichtungsassistent.
import { supabase, db, auth } from "./db.js";
import { sample, saveKey } from "./gemini.js";
import { openSettings } from "./settings.js";
import { callGoogle, connectGoogle, googleStatus, takeGoogleResult } from "./google.js";

const C = window.cockpit;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
// Eigene Meldung, weil toast() der App nicht von außen erreichbar ist
function say(m, long) {
  if (!m) return;
  const d = el("div", null, m); d.setAttribute("role", "status");
  d.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,92vw);background:#1D3BD1;color:#fff;padding:12px 16px;border-radius:12px;font:500 14px/1.4 Inter,system-ui,sans-serif;z-index:1000;box-shadow:0 8px 24px rgba(0,0,0,.25)";
  document.body.append(d); setTimeout(() => d.remove(), long ? 15000 : 4000);
}
let started = false, overlay = null;

// ---------- Anmeldung ----------
function showLogin(note) {
  overlay?.remove();
  overlay = el("div", "scrim on"); overlay.style.zIndex = 400;
  const box = el("form", "drawer"); box.style.width = "min(420px,100%)";
  box.append(el("h2", null, "Bewerbungs-Cockpit"), el("div", "note", "Melde dich an oder lege ein Konto an. Deine Daten sind nur für dich sichtbar."));
  const mk = (label, type, ac) => { const w = el("label"); w.style.cssText = "display:flex;flex-direction:column;gap:4px"; const i = el("input", "fld"); i.type = type; i.autocomplete = ac; i.required = true; w.append(el("span", "lbl", label), i); box.append(w); return i; };
  const email = mk("E-Mail", "email", "email"), pw = mk("Passwort (mind. 8 Zeichen)", "password", "current-password");
  const msg = el("div", "note"); msg.setAttribute("role", "status"); if (note) msg.textContent = note;
  const row = el("div"); row.style.cssText = "display:flex;gap:8px";
  const inB = el("button", "btn pri", "Anmelden"), upB = el("button", "btn", "Konto anlegen");
  inB.type = "submit"; upB.type = "button"; row.append(inB, upB); box.append(row, msg);
  const run = async (fn, ok) => {
    if (!box.reportValidity()) return;
    inB.disabled = upB.disabled = true; msg.textContent = "Einen Moment …";
    const { data, error } = await fn(email.value.trim(), pw.value);
    inB.disabled = upB.disabled = false;
    if (error) { msg.textContent = /invalid login/i.test(error.message) ? "E-Mail oder Passwort stimmt nicht." : error.message; return; }
    if (!data.session) msg.textContent = ok;
  };
  box.onsubmit = (e) => { e.preventDefault(); run(auth.signIn, ""); };
  upB.onclick = () => run(auth.signUp, "Fast geschafft: Wir haben dir eine E-Mail geschickt. Bestätige sie und melde dich dann an.");
  overlay.append(box); document.body.append(overlay); email.focus();
}

// ---------- Start nach Anmeldung ----------
function start() {
  if (started) return; started = true; overlay?.remove(); overlay = null;
  C.sample = sample;
  C.google = callGoogle;
  C.resolveDb({ doc: db.doc, collection: db.collection });
}

auth.onChange((s) => { if (s) start(); else if (started) location.reload(); });
auth.session().then((s) => (s ? start() : showLogin()));

// ---------- Profil und Einrichtung ----------
let step = 0, form = { name: "", city: "", text: "" }, st = { key: null }, ov = null;
const STEPS = ["Profil", "Gemini", "Google", "Fertig"];

function applyProfile() {
  const p = S.profile || {};
  UFULL = (p.name || "").trim();
  const parts = UFULL.split(/\s+/).filter(Boolean);
  UNAME = parts[0] || ""; ULAST = parts.length > 1 ? parts[parts.length - 1] : "";
  UCITY = (p.city || "").trim();
  PROFIL = (UFULL ? UFULL + ". " : "") + (p.text || "(noch kein Profil hinterlegt)");
  const sr = p.search || {};
  const want = [["Zielrollen", sr.roles], ["Branchen und Unternehmen", sr.industries], ["Orte", sr.locations], ["Arbeitsmodell", sr.mode], ["Verfügbar ab", sr.start], ["Wünsche und Ausschlüsse", sr.notes]].filter(([, v]) => v);
  if (want.length) PROFIL += "\n\nWas gesucht wird. " + want.map(([k, v]) => k + ": " + v).join(". ") + ".";
}

// Rückkehr von Google
const GOOGLE_MSG = { connected: "Google ist verbunden.", denied: "Die Google-Verbindung wurde abgebrochen.", error: "Die Google-Verbindung hat nicht geklappt. Versuche es noch einmal." };
const googleReason = new URL(location.href).searchParams.get("reason");
const googleBack = takeGoogleResult();

window.initProfile = () => {
  if (googleBack) setTimeout(() => say((GOOGLE_MSG[googleBack] || "") + (googleReason ? " (" + googleReason + ")" : ""), googleBack !== "connected"), 600);
  S.db.doc("meta/profile").onSnapshot((s) => {
    const d = s && s.exists ? s.data() : null;
    S.profile = d; applyProfile();
    if (!S.onbShown && (!d || !d.done)) { S.onbShown = true; form = { name: d?.name || "", city: d?.city || "", text: d?.text || "" }; openOnb(googleBack && d ? 2 : 0); }
  }, () => {});
};

async function keyStatus() { const { data } = await supabase.rpc("my_connections"); return Object.fromEntries((data || []).map((r) => [r.kind, r.updated_at])); }
async function saveProfile(done) {
  await S.db.doc("meta/profile").set({ name: form.name.trim(), city: form.city.trim(), text: form.text.trim(), done: !!done || !!S.profile?.done, updated: Date.now() });
}

function openOnb(s) {
  step = s;
  if (!ov) { ov = el("div", "scrim on"); ov.style.zIndex = 300; document.body.append(ov); }
  renderOnb();
}
const closeOnb = () => { ov?.remove(); ov = null; };

async function renderOnb() {
  ov.textContent = "";
  const dr = el("div", "drawer"); dr.style.width = "min(620px,100%)"; dr.setAttribute("role", "dialog"); dr.setAttribute("aria-modal", "true");
  const bar = el("div", "bar"), fill = el("i"); fill.style.width = ((step + 1) / STEPS.length) * 100 + "%"; bar.append(fill);
  dr.append(el("div", "note", `Schritt ${step + 1} von ${STEPS.length} · ${STEPS[step]}`), bar);
  const body = el("div"); body.style.cssText = "display:flex;flex-direction:column;gap:12px"; dr.append(body);
  const nav = el("div"); nav.style.cssText = "display:flex;gap:8px;justify-content:space-between;margin-top:6px";
  const back = el("button", "btn", "Zurück"); back.style.visibility = step ? "visible" : "hidden"; back.onclick = () => openOnb(step - 1);
  const next = el("button", "btn pri", step === STEPS.length - 1 ? "Fertig" : "Weiter");
  const mid = el("button", "btn", "Abmelden"); mid.onclick = () => auth.signOut();
  nav.append(back, mid, next);

  if (step === 0) {
    body.append(el("h2", null, "Willkommen"), el("div", "note", "Dein Profil nutzt die KI für Hinweise, Anschreiben und Interviewvorbereitung. Es bleibt in deinem privaten Bereich."));
    const mk = (lab, key, ph, area) => { const w = el("label"); w.style.cssText = "display:flex;flex-direction:column;gap:4px"; const i = el(area ? "textarea" : "input", "fld"); if (area) i.rows = 9; i.value = form[key]; i.placeholder = ph; i.oninput = () => (form[key] = i.value); w.append(el("span", "lbl", lab), i); return w; };
    body.append(mk("Dein Name", "name", "Vorname Nachname"), mk("Wohnort (für Anschreiben, optional)", "city", "z. B. Berlin"),
      mk("Profil: Lebenslauf, Stationen, Stärken, Ziele", "text", "Füge deinen Lebenslauf als Text ein oder schreibe Stichpunkte.", true));
    next.onclick = async () => { if (!form.name.trim()) return say("Bitte gib deinen Namen ein"); try { await saveProfile(false); openOnb(1); } catch { say("Profil konnte nicht gespeichert werden"); } };
  } else if (step === 1) {
    st.key = (await keyStatus()).gemini_key;
    body.append(el("h2", null, "Gemini-Key"), el("div", "note", "Die KI läuft über deinen eigenen kostenlosen Google-Gemini-Key. So hängt niemand an einem fremden Limit."));
    const ol = el("ol", "note"); ["Öffne aistudio.google.com/apikey und melde dich mit deinem Google-Konto an.", "Wähle „Create API key“ und kopiere den Key.", "Füge ihn unten ein. Er wird geprüft und verschlüsselt gespeichert, der Browser sieht ihn danach nie wieder."].forEach((t) => ol.append(el("li", null, t))); body.append(ol);
    const inp = el("input", "fld"); inp.type = "password"; inp.autocomplete = "off"; inp.placeholder = st.key ? "Key gespeichert, zum Ersetzen neuen Key einfügen" : "AIza…";
    const out = el("div", "note"); out.setAttribute("role", "status"); if (st.key) { out.textContent = "✓ Key ist gespeichert."; out.style.color = "var(--grnInk)"; }
    const b = el("button", "btn", "Key prüfen und speichern");
    b.onclick = async () => { if (!inp.value.trim()) return; b.disabled = true; out.style.color = ""; out.textContent = "Prüfe …"; try { await saveKey(inp.value.trim()); inp.value = ""; st.key = true; out.textContent = "✓ Key ist gespeichert."; out.style.color = "var(--grnInk)"; } catch (e) { out.textContent = "✗ " + e.message; out.style.color = "var(--red)"; } b.disabled = false; };
    body.append(inp, b, out); next.onclick = () => openOnb(2);
  } else if (step === 2) {
    const gs = await googleStatus();
    body.append(el("h2", null, "Google verbinden"), el("div", "note", "Verbinde, was du nutzen willst. Beides ist freiwillig und du kannst es später über das Zahnrad ändern. Das Cockpit verschickt nie selbst Mails."));
    const out = el("div", "note"); out.setAttribute("role", "status");
    if (googleBack === "denied" || googleBack === "error") { out.textContent = "✗ " + GOOGLE_MSG[googleBack]; out.style.color = "var(--red)"; }
    for (const [key, name, desc] of [["calendar", "Kalender", "Tagesplan, Termine für Interviews und Nachfassen."], ["gmail", "Gmail", "Bewerbungsmails als Vorschläge, Mailentwürfe."]]) {
      const w = el("div"); w.style.cssText = "display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap";
      const l = el("div"); l.append(el("strong", null, name + (gs[key] ? " ✓ verbunden" : "")), el("div", "note", desc));
      const g = el("button", "btn" + (gs[key] ? "" : " pri"), gs[key] ? "Neu verbinden" : "Verbinden");
      g.onclick = async () => { g.disabled = true; out.style.color = ""; out.textContent = "Weiter zu Google …"; try { await connectGoogle([key]); } catch (e) { g.disabled = false; out.textContent = "✗ " + e.message; out.style.color = "var(--red)"; } };
      w.append(l, g); body.append(w);
    }
    body.append(out, el("div", "note", "Google zeigt eventuell „Nicht bestätigte App“. Wähle dann „Erweitert“ und „Weiter“. Lass alle Häkchen gesetzt."));
    next.onclick = () => openOnb(3);
  } else {
    body.append(el("h2", null, "Alles bereit"));
    const ks = (await keyStatus()).gemini_key, gs = await googleStatus();
    [["Profil", !!form.name], ["Gemini-Key", !!ks], ["Kalender", !!gs.calendar], ["Gmail", !!gs.gmail]].forEach(([n, v]) => body.append(el("div", "sg", (v ? "✓ " : "○ ") + n)));
    next.onclick = async () => { try { await saveProfile(true); closeOnb(); say("Einrichtung abgeschlossen"); } catch { say("Konnte nicht speichern"); } };
  }
  dr.append(nav); ov.append(dr);
}

document.addEventListener("click", (e) => {
  if (e.target.closest?.("#setupBtn") && typeof S !== "undefined" && S.db) openSettings();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ov) closeOnb(); });
