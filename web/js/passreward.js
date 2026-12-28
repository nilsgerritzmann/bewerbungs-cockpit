// Der Moment nach dem Kauf. Ein Fenster fächert die drei Leistungen auf wie die Spalten beim Aufklappen des Kalenders,
// nach "Continue" werden die gesperrten Knöpfe farbig. Gestartet wird nichts. Aussehen in css/pass.css.
import { holdLook, passInfo, passLeft } from "./core/pass.js?v=1.3.206";
import { FEATS, day, icon } from "./passpage.js?v=1.3.206";

const EASE = "cubic-bezier(.2,.8,.2,1)", SPRING = "cubic-bezier(.34,1.56,.64,1)", DECK = "cubic-bezier(.65,0,.35,1)";
const GREY = { offset: 0, backgroundColor: "#E9EAEC", borderColor: "#E9EAEC", color: "#55585F" }; // offset 0, ein einzelnes Bild wäre sonst das Ende
const seen = (q) => [...document.querySelectorAll(q)].filter((e) => e.offsetWidth);
const run = (e, frames, opts) => e.animate(frames, { fill: "backwards", easing: EASE, ...opts });

/** Ab jetzt zeigt die App den Pass. Was eben noch grau war, wird der Reihe nach farbig, federt auf und bekommt den Lichtstreifen. */
function unlock(still) {
  const free = document.documentElement.dataset.plan === "free", job = !!seen("#stP .lk").length, prep = !!seen("#drawer .lk[data-pass]").length;
  holdLook(false);
  if (still) return;
  if (job) for (const e of seen("#stP>:not(.clbar)")) run(e, [{ offset: 0, opacity: .5 }], { duration: 500 });
  const lit = [...(job ? seen("#stP .btn.pri") : []), ...(prep ? seen("#drawer .btn.pri[data-pass]") : []), ...(free ? seen("#planB,#mAs") : [])];
  lit.forEach((b, n) => {
    const delay = 150 + n * 200;
    run(b, [b.id === "mAs" ? { offset: 0, color: "#8B8E95" } : GREY], { duration: 420, delay });
    run(b, [{ transform: "none" }, { transform: "scale(.92)", offset: .25, easing: SPRING }, { transform: "none" }], { duration: 560, delay, easing: "ease-out" });
    run(b, [{ boxShadow: "0 0 0 0 rgba(200,242,92,.95)" }, { boxShadow: "0 0 0 18px rgba(200,242,92,0)" }], { duration: 800, delay: delay + 120, fill: "none" });
    if (b.id === "mAs") return;
    const s = document.createElement("i"); s.className = "pwsheen"; s.append(document.createElement("i")); b.append(s);
    run(s.firstChild, [{ transform: "translateX(-110%)" }, { transform: "translateX(110%)" }], { duration: 700, delay: delay + 260, easing: "linear" }).finished.catch(() => {}).then(() => s.remove());
  });
  const [tab] = free ? seen("#fab") : [];
  if (tab) {
    run(tab.querySelector(".s"), [{ offset: 0, backgroundColor: "#D5D7DA" }], { duration: 420, delay: 350 });
    for (const f of tab.querySelectorAll(".f")) run(f, [{ offset: 0, color: "#D5D7DA" }], { duration: 420, delay: 350 });
  }
}

/** Zeigt das Fenster. Fertig, sobald es wieder zu ist. */
export function reward() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, phone = innerWidth <= 700;
  const box = document.createElement("dialog"); box.className = "invite pwin"; box.setAttribute("aria-labelledby", "pwinT");
  box.innerHTML = `<div class="pwdeck">${FEATS.map(([i, t]) => `<div>${icon(i, 28)}<b>${t}</b></div>`).join("")}</div><h2 id="pwinT">Your pass is active</h2><p class="note">${passLeft()} applications until ${day(passInfo().until)}</p><button type="button" class="btn pri">Continue</button>`;
  document.body.append(box); box.showModal();
  const cards = [...box.querySelectorAll(".pwdeck>div")], go = (e, frames, opts) => (still ? null : e.animate(frames, { fill: "both", easing: EASE, ...opts }));
  const wide = phone ? 100 : 132, deck = (i) => `translate(${(i - 1) * 8}px,${i === 1 ? 0 : 4}px) rotate(${(i - 1) * 4}deg) scale(.9)`, fan = (i) => `translate(${(i - 1) * wide}px,${i === 1 ? -6 : 4}px) rotate(${(i - 1) * (phone ? 3 : 4)}deg)`;
  cards.forEach((c, i) => { c.style.transform = fan(i); go(c, [{ transform: deck(i) }, { transform: fan(i) }], { duration: 560, delay: 300 + i * 25, easing: DECK }); });
  go(box, [{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 260 });
  [...box.children].slice(1).forEach((e, i) => go(e, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 320, delay: 680 + i * 70 }));
  return new Promise((done) => {
    let leaving = false;
    const leave = async () => {
      if (leaving) return; leaving = true;
      cards.forEach((c, i) => go(c, [{ transform: fan(i) }, { transform: deck(i) }], { duration: 220, easing: DECK }));
      box.classList.add("bye"); await go(box, [{ opacity: 1 }, { opacity: 0, transform: "scale(.96)" }], { duration: 180, delay: 100 })?.finished.catch(() => {});
      box.close(); box.remove(); unlock(still); done();
    };
    box.querySelector("button").onclick = leave;
    box.addEventListener("cancel", (e) => { e.preventDefault(); leave(); });
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); }); // sonst schließt sich die Stelle darunter mit
  });
}
