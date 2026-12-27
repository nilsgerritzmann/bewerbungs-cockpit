// Fenster zum Eingeben des Einladungscodes. Kommt von selbst, sobald zum ersten Mal KI gebraucht wird und das Konto
// noch gesperrt ist, und über die Settings. Ein natives <dialog>, damit es auch über Einrichtung und Seitenfenstern liegt.
import { redeemCode } from "./gemini.js?v=1.3.184";
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

let box = null, asked = false;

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

addEventListener("ai-locked", () => { if (!asked) { asked = true; askCode(); } });
