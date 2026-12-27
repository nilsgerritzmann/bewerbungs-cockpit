// Stand des Passes, wie ihn der Server zuletzt gemeldet hat (google.js, loadPass). Ohne Bezahlschranke ist on false und nichts ändert sich.
// Der Server prüft jeden KI-Aufruf selbst. Hier geht es nur darum, vorher zur richtigen Seite zu führen.

let info = { on: false };
export const passInfo = () => info;
export function setPass(next) {
  info = next?.on ? next : { on: false };
  if (globalThis.document) document.documentElement.dataset.plan = !info.on ? "" : live() ? "pass" : "free"; // Aussehen in css/pass.css
  dispatchEvent(new Event("pass")); return info;
}

const live = () => !!info.until && Date.parse(info.until) > Date.now();
export const passActive = () => info.on && live();
/** Noch freie Bewerbungen */
export const passLeft = () => (passActive() ? Math.max(0, info.total - info.used) : 0);
/** Fehlt für diese Sache ein Pass? Mit job geht es um eine Bewerbung. Schon begonnene gehen auch weiter, wenn der Pass aufgebraucht ist. */
export const passMissing = (job) => info.on && (!live() || (job !== undefined && !passLeft() && !info.jobs.includes(job)));

/** Fehlt der Pass, öffnet sich die Seite "Pass" mit einem Satz, warum. Antwort: ob das so war. */
export function needPass(why, job) {
  if (!passMissing(job)) return false;
  dispatchEvent(new CustomEvent("need-pass", { detail: why }));
  return true;
}
/** Kurzer Hinweis neben einem Knopf. Die Restzahl steht dort erst, wenn es knapp wird. */
export function passNote(job) {
  if (passMissing(job)) return "Needs a pass";
  return passActive() && !info.jobs.includes(job) && passLeft() <= 5 ? passLeft() + " left in your pass" : "";
}
