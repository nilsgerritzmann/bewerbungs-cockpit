// Stand des Passes, wie ihn der Server zuletzt gemeldet hat (google.js, loadPass). Ohne Bezahlschranke ist on false und nichts ändert sich.
// Der Server prüft jeden KI-Aufruf selbst. Hier geht es nur darum, vorher zur richtigen Seite zu führen.

let info = { on: false }, shown = info; // shown: was die Oberfläche gerade zeigt
let held = false;
export const passInfo = () => info;
export function setPass(next) {
  info = next?.on ? next : { on: false };
  return show();
}
function show() {
  if (!held) shown = info;
  if (globalThis.document) document.documentElement.dataset.plan = !shown.on ? "test" : live(shown) ? "pass" : "free"; // Aussehen in css/pass.css
  dispatchEvent(new Event("pass")); return info;
}
/** Beim Kauf bleibt alles grau, bis das Fenster danach zu ist (passreward.js). Danach zeichnet sich alles auf einmal neu. */
export function holdLook(on) { if (held === on) return; held = on; if (!on) show(); }

const live = (p = info) => !!p.until && Date.parse(p.until) > Date.now();
const missing = (p, job) => p.on && (!live(p) || (job !== undefined && p.used >= p.total && !p.jobs.includes(job)));
export const passActive = () => info.on && live();
/** Noch freie Bewerbungen */
export const passLeft = () => (passActive() ? Math.max(0, info.total - info.used) : 0);
/** Fehlt für diese Sache ein Pass? Mit job geht es um eine Bewerbung. Schon begonnene gehen auch weiter, wenn der Pass aufgebraucht ist. */
export const passMissing = (job) => missing(info, job);
/** Dasselbe für das Aussehen: grau und mit Schloss */
export const passLocked = (job) => missing(shown, job);

/** Fehlt der Pass, öffnet sich die Seite "Pass" mit einem Satz, warum. Antwort: ob das so war. */
export function needPass(why, job) {
  if (!passMissing(job)) return false;
  dispatchEvent(new CustomEvent("need-pass", { detail: why }));
  return true;
}
/** Kurzer Hinweis neben einem Knopf. Die Restzahl steht dort erst, wenn es knapp wird. */
export function passNote(job) {
  if (passLocked(job)) return "Needs a pass";
  return passActive() && !info.jobs.includes(job) && passLeft() <= 5 ? passLeft() + " left in your pass" : "";
}
