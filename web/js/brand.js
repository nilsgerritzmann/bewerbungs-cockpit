// Neues Design "fjuture" (Name, Farben, Symbole). Vorerst nur in der Test-App, die Haupt-App bleibt wie sie ist.
// Für die Haupt-App: BRAND auf true setzen, dazu in index.html data-brand, Titel, Manifest und Icons.
import { TEST } from "./stage.js?v=1.3.147";

export const BRAND = TEST;
export const NAME = "fjuture";

// Anmeldefolien bringen ihre Farben als Text mit (slides.js), hier werden sie übersetzt
const COLORS = [["#0A6CFF", "#14513A"], ["#0B4FB3", "#14513A"], ["#E3EDFF", "#E8F3EC"], ["#FAFBFE", "#FFFFFF"], ["#161A2B", "#10231B"], ["#5A6180", "#62646B"], ["#2B3150", "#2C2D31"], ["#AFC4F8", "#C8F25C"], ["#D9DDE8", "#E2E3E6"], ["rgba(22,26,43", "rgba(20,20,22"], ["rgba(48,64,130", "rgba(20,20,22"], ["rgba(10,108,255", "rgba(20,81,58"]];
export const paint = (html) => (BRAND ? COLORS.reduce((s, [from, to]) => s.replaceAll(from, to), html) : html);

const BOARD = '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M15 4v16"/>';

/** Schriftzug und Handy-Symbol in die Kopfzeile, Board-Symbol in die untere Leiste. */
export function decorate() {
  if (!BRAND) return;
  const h = document.querySelector(".top h1");
  if (h && !h.parentElement.querySelector(".bw")) {
    const word = document.createElement("span"); word.className = "bw"; word.append(NAME, document.createElement("i"));
    const sym = document.createElement("img"); sym.className = "bs"; sym.src = "icons/brand/logo.svg"; sym.alt = NAME;
    h.before(word, sym);
  }
  const nav = document.querySelector('#mnav [data-nav="pipeline"] svg');
  if (nav) nav.innerHTML = BOARD;
}
