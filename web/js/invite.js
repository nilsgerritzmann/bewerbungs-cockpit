// Fenster zum Eingeben des Einladungscodes. Kommt von selbst, sobald zum ersten Mal KI gebraucht wird und das Konto
// noch gesperrt ist, und über die Settings. Ein natives <dialog>, damit es auch über Einrichtung und Seitenfenstern liegt.
import { redeemCode } from "./gemini.js?v=1.3.213";
import { local } from "./stage.js?v=1.3.213";
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

let box = null, asked = false, pending = null;

// Einladungslink (…/?invite=CODE): Code merken, aus der Adresse nehmen, nach der Anmeldung von selbst einlösen.
const KEY = local("invite"), DONE = local("invite-done");
const store = { get: (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} } };
let fromLink = "";
{
  const u = new URL(location.href), c = (u.searchParams.get("invite") || "").trim().slice(0, 100);
  if (u.searchParams.has("invite")) { u.searchParams.delete("invite"); history.replaceState(null, "", u.pathname + u.search + u.hash); }
  if (c) { fromLink = c; store.set(KEY, c); }
}
/** Der Code, der noch eingelöst werden soll. Bei der Registrierung geht er mit ans Konto, damit er den Weg über die Bestätigungsmail übersteht, auch auf einem anderen Gerät. */
export const invite = () => fromLink || store.get(KEY);

/** Nach der Anmeldung. done(text, fehler) zeigt die Meldung. Bei einer Störung bleibt der Code für das nächste Mal. */
export function redeemInvite(user, done) {
  const code = invite() || String(user?.user_metadata?.invite ?? "");
  // Gemerkt wird je Konto: Wer den Link öffnet, während noch ein freies Konto angemeldet ist, darf ihn dem neuen nicht wegnehmen
  const mark = user?.id + ":" + code;
  if (!code || user?.app_metadata?.ai === true || mark === store.get(DONE)) return;
  const settle = () => { store.set(KEY, ""); store.set(DONE, mark); fromLink = ""; };
  pending = redeemCode(code).then((j) => {
    if (j.off) return; // noch keine Codes eingerichtet
    if (j.already) return store.set(DONE, mark); // nichts verbraucht, der Code bleibt für ein neues Konto
    settle();
    done("AI is unlocked"); dispatchEvent(new Event("ai-unlocked"));
  }).catch((e) => { if (e.code === "bad_code") { settle(); done(e.message, true); } });
}

export function askCode() {
  if (box) return;
  box = el("dialog", "invite"); box.setAttribute("aria-label", "Unlock AI");
  const form = el("form"), input = el("input", "fld"), msg = el("span", "note stmsg"), later = el("button", "btn", "Later"), go = el("button", "btn pri", "Unlock");
  input.required = true; input.autocomplete = "off"; input.setAttribute("aria-label", "Invite code"); input.placeholder = "Invite code";
  later.type = "button"; later.onclick = () => box.close(); go.type = "submit"; msg.setAttribute("role", "status");
  const acts = el("div", "inacts"); acts.append(later, go);
  form.append(el("h2", null, "Unlock AI"), el("p", "note", "Enter your invite code once to use cover letters, briefings and the assistant"), input, msg, acts);
  form.onsubmit = async (e) => {
    e.preventDefault(); go.disabled = true; msg.textContent = ""; msg.dataset.state = "";
    try {
      await redeemCode(input.value);
      form.replaceChildren(el("h2", null, "AI is unlocked"), el("p", "note", "Try again what you just did"), acts); acts.replaceChildren(later); later.textContent = "Done"; later.focus();
      dispatchEvent(new Event("ai-unlocked"));
    } catch (x) { msg.textContent = x.message; msg.dataset.state = "err"; go.disabled = false; input.select(); }
  };
  box.append(form); box.addEventListener("close", () => { box.remove(); box = null; });
  document.body.append(box); box.showModal(); input.focus();
}

// läuft gerade das Einlösen aus dem Link, erst abwarten
let unlocked = false;
addEventListener("ai-unlocked", () => { unlocked = true; });
addEventListener("ai-locked", async () => { await pending; if (!asked && !unlocked) { asked = true; askCode(); } });
