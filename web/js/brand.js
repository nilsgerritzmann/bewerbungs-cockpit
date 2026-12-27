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
    h.before(word, sym);
    // Solange die App in der Testphase ist, trägt sie dieses Schild. Mit dem Pass stehen dort "Free" und "Pass"
    const plan = document.createElement("span"); plan.id = "planB"; plan.dataset.plan = "test"; plan.textContent = "Test"; plan.title = "Test phase, everything is free";
    h.after(plan);
  }
  const nav = document.querySelector('#mnav [data-nav="pipeline"] svg');
  if (nav) nav.innerHTML = BOARD;
}
