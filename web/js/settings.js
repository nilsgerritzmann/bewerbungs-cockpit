// Einstellungen: Konto, KI-Key, Stellenprofil, Profil, Daten.
import { supabase, auth } from "./db.js";
import { saveKey, manage } from "./gemini.js";
import { connectGoogle, googleStatus, googleDisconnect } from "./google.js";

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const say = (m) => (typeof toast === "function" ? toast(m) : console.log(m));
let root = null;

const MODES = [["", "Egal"], ["vor Ort", "Vor Ort"], ["hybrid", "Hybrid"], ["remote", "Remote"]];

function section(title, desc) {
  const row = el("section", "st-row");
  const left = el("div", "st-left"); left.append(el("h2", null, title)); if (desc) left.append(el("p", "st-sub", desc));
  const card = el("div", "st-card");
  row.append(left, card); return { row, card };
}
function field(label, input, hint) {
  const w = el("label", "st-field"); w.append(el("span", "st-lbl", label), input); if (hint) w.append(el("span", "st-hint", hint)); return w;
}
function input(value, ph, type = "text") { const i = el("input", "st-in"); i.type = type; i.value = value || ""; i.placeholder = ph || ""; return i; }
function area(value, ph, rows = 4) { const i = el("textarea", "st-in"); i.rows = rows; i.value = value || ""; i.placeholder = ph || ""; return i; }
function btn(txt, kind) { const b = el("button", "st-btn" + (kind ? " " + kind : ""), txt); b.type = "button"; return b; }
function status() { const s = el("div", "st-status"); s.setAttribute("role", "status"); return s; }
const setStatus = (s, ok, msg) => { s.textContent = msg; s.dataset.state = ok ? "ok" : "err"; };

async function connections() { const { data } = await supabase.rpc("my_connections"); return Object.fromEntries((data || []).map((r) => [r.kind, r.updated_at])); }

async function mergeProfile(patch) {
  const cur = (typeof S !== "undefined" && S.profile) || {};
  await S.db.doc("meta/profile").set({ ...cur, ...patch, updated: Date.now() });
}

export async function openSettings() {
  if (root) return;
  const session = await auth.session();
  const conns = await connections();
  const p = (typeof S !== "undefined" && S.profile) || {};
  const sr = p.search || {};

  root = el("div"); root.id = "settings"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Einstellungen");
  const page = el("div", "st-page");
  const bar = el("div", "st-bar"); const back = btn("← Zurück zum Cockpit", "ghost"); back.onclick = closeSettings; bar.append(back);
  page.append(bar, el("h1", null, "Einstellungen"), el("p", "st-sub st-lead", "Konto, KI, dein Stellenprofil und deine Daten."));

  // --- Konto
  {
    const { row, card } = section("Konto", "Du bist angemeldet. Deine Daten sind nur für dich sichtbar.");
    const mail = el("div", "st-line"); mail.append(el("span", "st-lbl", "E-Mail"), el("strong", null, session?.user?.email || "unbekannt"));
    const out = btn("Abmelden"); out.onclick = async () => { await auth.signOut(); };
    card.append(mail, out); page.append(row);
  }

  // --- KI
  {
    const { row, card } = section("KI (Gemini)", "Schreibt Hinweise, Anschreiben und Interviewantworten. Dein Key wird verschlüsselt auf dem Server gespeichert und nie wieder an den Browser gesendet.");
    const state = el("div", "st-line"); state.append(el("span", "st-lbl", "Status"));
    const stv = el("strong", null); state.append(stv);
    const paint = (has, when) => { stv.textContent = has ? "Key gespeichert" + (when ? " · " + new Date(when).toLocaleDateString("de-DE") : "") : "Noch kein Key"; stv.dataset.state = has ? "ok" : "warn"; };
    paint(!!conns.gemini_key, conns.gemini_key);
    const key = input("", "AIza… (neuen Key einfügen)", "password"); key.autocomplete = "off";
    const st = status();
    const save = btn("Prüfen und speichern", "pri"), del = btn("Key entfernen", "danger-ghost");
    const link = el("a", "st-link", "Kostenlosen Key bei Google AI Studio holen"); link.href = "https://aistudio.google.com/apikey"; link.target = "_blank"; link.rel = "noopener noreferrer";
    save.onclick = async () => {
      if (!key.value.trim()) return setStatus(st, false, "Bitte füge zuerst einen Key ein.");
      save.disabled = true; st.textContent = "Prüfe …"; st.dataset.state = "";
      try { await saveKey(key.value.trim()); key.value = ""; paint(true, Date.now()); setStatus(st, true, "Key gespeichert."); } catch (e) { setStatus(st, false, e.message); }
      save.disabled = false;
    };
    del.onclick = async () => {
      if (!confirm("Gemini-Key wirklich entfernen? Der Assistent und die KI-Hinweise funktionieren dann nicht mehr, bis du einen neuen Key einträgst.")) return;
      try { await manage("delete_key"); paint(false); setStatus(st, true, "Key entfernt."); } catch (e) { setStatus(st, false, e.message); }
    };
    const acts = el("div", "st-acts"); acts.append(save, del);
    card.append(state, field("Gemini-Key", key, "Der Gratis-Tarif von Google hat Tageslimits. Eingaben im Gratis-Tarif kann Google zur Verbesserung seiner Modelle nutzen."), acts, st, link);
    page.append(row);
  }

  // --- Google
  {
    const { row, card } = section("Google", "Verbinde nur, was du brauchst. Das Cockpit verschickt nie selbst eine Mail und fasst nichts an, was du nicht im Cockpit auslöst.");
    const st = status();
    const items = [
      ["calendar", "Kalender", "Zeigt deinen Tag, legt Termine für Interviews und Nachfassen an und verschiebt sie."],
      ["gmail", "Gmail", "Liest neue Bewerbungsmails für Vorschläge und legt Mailentwürfe an."],
    ];
    const rows = {};
    for (const [key, name, desc] of items) {
      const line = el("div", "st-line"); line.style.cssText = "flex-wrap:wrap;gap:8px;align-items:center";
      const lab = el("div"); lab.style.flex = "1 1 220px"; lab.append(el("strong", null, name), el("div", "st-hint", desc));
      const stv = el("span", "st-lbl", "…"); const go = btn("Verbinden", "pri");
      go.onclick = async () => { go.disabled = true; st.dataset.state = ""; st.textContent = "Weiter zu Google …"; try { await connectGoogle([key]); } catch (e) { go.disabled = false; setStatus(st, false, e.message); } };
      line.append(lab, stv, go); card.append(line); rows[key] = { stv, go };
    }
    const off = btn("Alles trennen", "danger-ghost"); off.hidden = true;
    const paint = (g) => {
      for (const [key] of items) { const on = !!g[key]; rows[key].stv.textContent = on ? "Verbunden" : "Nicht verbunden"; rows[key].stv.dataset.state = on ? "ok" : "warn"; rows[key].go.textContent = on ? "Neu verbinden" : "Verbinden"; rows[key].go.className = "st-btn" + (on ? "" : " pri"); }
      off.hidden = !g.connected;
    };
    googleStatus().then(paint);
    off.onclick = async () => {
      if (!confirm("Google-Verbindung trennen? Kalender und Mails erscheinen dann nicht mehr im Cockpit. Deine gespeicherten Bewerbungen bleiben erhalten.")) return;
      try { await googleDisconnect(); paint({}); setStatus(st, true, "Verbindung getrennt."); } catch (e) { setStatus(st, false, e.message); }
    };
    card.append(st, off, el("p", "st-hint", "Google zeigt eventuell „Nicht bestätigte App“. Wähle dann „Erweitert“ und „Weiter“ und lass alle Häkchen gesetzt. Solange die App nicht von Google geprüft ist, läuft die Verbindung nach 7 Tagen ab und du verbindest neu."));
    page.append(row);
  }

  // --- Stellenprofil
  {
    const { row, card } = section("Stellenprofil", "Was du suchst. Die KI nutzt das für Bewertungen, Hinweise und Anschreiben.");
    const roles = area(sr.roles, "z. B. Trainee Finance & Controlling, Data & Analytics, Business Analyst", 3);
    const inds = input(sr.industries, "z. B. Konsumgüter, Logistik, Lebensmittel");
    const locs = input(sr.locations, "z. B. München, Frankfurt, Remote in Deutschland");
    const mode = el("select", "st-in"); MODES.forEach(([v, t]) => { const o = el("option", null, t); o.value = v; mode.append(o); }); mode.value = sr.mode || "";
    const start = input(sr.start, "z. B. sofort, ab 01.04.");
    const notes = area(sr.notes, "Ausschlüsse und Wünsche, z. B. keine reine Wirtschaftsprüfung, internationales Umfeld", 3);
    const st = status(); const save = btn("Stellenprofil speichern", "pri");
    save.onclick = async () => {
      save.disabled = true;
      try { await mergeProfile({ search: { roles: roles.value.trim(), industries: inds.value.trim(), locations: locs.value.trim(), mode: mode.value, start: start.value.trim(), notes: notes.value.trim() } }); setStatus(st, true, "Gespeichert."); } catch { setStatus(st, false, "Konnte nicht gespeichert werden."); }
      save.disabled = false;
    };
    card.append(field("Zielrollen", roles), field("Branchen und Unternehmen", inds), field("Orte", locs), field("Arbeitsmodell", mode), field("Verfügbar ab", start), field("Wünsche und Ausschlüsse", notes), save, st);
    page.append(row);
  }

  // --- Profil
  {
    const { row, card } = section("Profil", "Wer du bist: Lebenslauf, Stationen, Stärken. Grundlage für Anschreiben und Interviewvorbereitung.");
    const name = input(p.name, "Vorname Nachname"), city = input(p.city, "z. B. Berlin");
    const text = area(p.text, "Lebenslauf als Text oder Stichpunkte", 9);
    const st = status(); const save = btn("Profil speichern", "pri");
    save.onclick = async () => {
      if (!name.value.trim()) return setStatus(st, false, "Bitte gib deinen Namen ein.");
      save.disabled = true;
      try { await mergeProfile({ name: name.value.trim(), city: city.value.trim(), text: text.value.trim(), done: true }); setStatus(st, true, "Gespeichert."); } catch { setStatus(st, false, "Konnte nicht gespeichert werden."); }
      save.disabled = false;
    };
    card.append(field("Name", name), field("Wohnort", city, "Erscheint im Datum der Anschreiben."), field("Lebenslauf und Profil", text), save, st);
    page.append(row);
  }

  // --- Daten
  {
    const { row, card } = section("Daten", "Exportieren oder endgültig löschen.");
    const stE = status(); const exp = btn("Alle Daten exportieren (JSON)");
    exp.onclick = async () => {
      exp.disabled = true; stE.textContent = "Exportiere …"; stE.dataset.state = "";
      try {
        const all = []; for (let from = 0; ; from += 1000) { const { data, error } = await supabase.from("documents").select("path,data").range(from, from + 999); if (error) throw error; all.push(...data); if (data.length < 1000) break; }
        const a = el("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 1)], { type: "application/json" })); a.download = "cockpit-export-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.append(a); a.click(); a.remove();
        setStatus(stE, true, all.length + " Dokumente exportiert.");
      } catch { setStatus(stE, false, "Export fehlgeschlagen."); }
      exp.disabled = false;
    };
    const danger = el("div", "st-danger");
    danger.append(el("h3", null, "Gefahrenbereich"), el("p", "st-sub", "Das lässt sich nicht rückgängig machen. Exportiere vorher, wenn du etwas behalten willst."));
    const conf = input("", "Zur Bestätigung LÖSCHEN eintippen");
    const stD = status();
    const mk = (label, action, msg) => { const b = btn(label, "danger"); b.disabled = true; b.onclick = async () => { b.disabled = true; try { await manage(action); setStatus(stD, true, msg); setTimeout(async () => { if (action === "delete_account") await auth.signOut().catch(() => {}); location.reload(); }, 900); } catch (e) { setStatus(stD, false, e.message); b.disabled = false; } }; return b; };
    const delData = mk("Alle meine Daten löschen", "delete_data", "Daten gelöscht. Die Seite lädt neu …");
    const delAcc = mk("Konto und Daten löschen", "delete_account", "Konto gelöscht. Die Seite lädt neu …");
    conf.oninput = () => { const ok = conf.value.trim().toUpperCase() === "LÖSCHEN"; delData.disabled = delAcc.disabled = !ok; };
    const acts = el("div", "st-acts"); acts.append(delData, delAcc);
    danger.append(conf, acts, stD);
    card.append(exp, stE, danger); page.append(row);
  }

  root.append(page); document.body.append(root); document.body.style.overflow = "hidden";
  root.focus?.(); page.scrollTop = 0;
}

export function closeSettings() { if (root) { root.remove(); root = null; document.body.style.overflow = ""; } }
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && root) closeSettings(); });
