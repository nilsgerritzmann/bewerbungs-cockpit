// Design "fjuture" (Name, Farben, Symbole), seit 25.12.2026 in der Haupt- und der Test-App.
export const BRAND = true;
export const NAME = "fjuture";


const BOARD = '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M15 4v16"/>';

/** Schriftzug und Handy-Symbol in die Kopfzeile, Board-Symbol in die untere Leiste. */
export function decorate() {
  if (!BRAND) return;
  const h = document.querySelector(".top h1");
  if (h && !h.parentElement.querySelector(".bw")) {
    const word = document.createElement("span"); word.className = "bw"; word.append(NAME, document.createElement("i"));
    const sym = document.createElement("img"); sym.className = "bs"; sym.src = "icons/fj/logo.svg"; sym.alt = NAME;
    // Free oder Pass, ein Klick führt zur Seite "Pass". Ohne Bezahlschranke steht dort "Test"
    const plan = document.createElement("button"); plan.type = "button"; plan.id = "planB";
    const LABEL = { free: ["Free", "Free plan, see the pass"], pass: ["Pass", "Your pass"], test: ["Test", "Test phase, everything is free"] };
    const paint = () => { const p = document.documentElement.dataset.plan, [text, hint] = LABEL[p] ?? ["", ""]; plan.hidden = !p; plan.dataset.plan = p ?? ""; plan.textContent = text; plan.title = hint; plan.setAttribute("aria-label", hint); plan.disabled = p === "test"; };
    plan.onclick = () => dispatchEvent(new Event("need-pass")); addEventListener("pass", paint); paint();
    h.before(word, sym); h.after(plan);
  }
  const nav = document.querySelector('#mnav [data-nav="pipeline"] svg');
  if (nav) nav.innerHTML = BOARD;
}
