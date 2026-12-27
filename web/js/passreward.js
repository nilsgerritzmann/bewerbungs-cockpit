// Der Moment nach dem Kauf. Ein Fenster fächert die drei Leistungen auf wie die Spalten beim Aufklappen des Kalenders,
// nach "Continue" werden die gesperrten Knöpfe farbig. Gestartet wird nichts. Aussehen in css/pass.css.
import { passInfo, passLeft } from "./core/pass.js?v=1.3.191";
import { FEATS, day, icon } from "./passpage.js?v=1.3.191";

const EASE = "cubic-bezier(.2,.8,.2,1)", SPRING = "cubic-bezier(.34,1.56,.64,1)", DECK = "cubic-bezier(.65,0,.35,1)";
const GREY = { offset: 0, backgroundColor: "#E9EAEC", color: "#55585F" }; // offset 0, ein einzelnes Bild wäre sonst das Ende

/** Alles, was gerade noch grau war und zu sehen ist. Die Animationen stehen am Anfang still und halten es grau, bis play() kommt. */
function locked() {
  const runs = [], halt = (e, frames, opts) => { const a = e.animate(frames, { fill: "backwards", easing: EASE, ...opts }); a.pause(); runs.push(a); };
  const lit = ["#stP .btn.pri", "#drawer .btn.pri[data-pass]", "#planB", "#mAs"].flatMap((s) => [...document.querySelectorAll(s)]).filter((e) => e.offsetWidth);
  [...new Set(lit)].forEach((b, n) => {
    const delay = n * 160;
    halt(b, [b.id === "mAs" ? { offset: 0, color: "#8B8E95" } : GREY], { duration: 420, delay });
    halt(b, [{ transform: "scale(.9)" }, { transform: "scale(1)" }], { duration: 480, delay, easing: SPRING, fill: "none" });
    halt(b, [{ boxShadow: "0 0 0 0 rgba(200,242,92,.95)" }, { boxShadow: "0 0 0 16px rgba(200,242,92,0)" }], { duration: 800, delay: delay + 100, fill: "none" });
  });
  const tab = document.getElementById("fab");
  if (tab?.offsetWidth) {
    halt(tab.querySelector(".s"), [{ offset: 0, backgroundColor: "#D5D7DA" }], { duration: 420, delay: 320 });
    for (const f of tab.querySelectorAll(".f")) halt(f, [{ offset: 0, color: "#D5D7DA" }], { duration: 420, delay: 320 });
  }
  return () => runs.forEach((a) => a.play());
}

/** Zeigt das Fenster. Fertig, sobald es wieder zu ist. */
export function reward() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, phone = innerWidth <= 700, unlock = still ? () => {} : locked();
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
      box.close(); box.remove(); unlock(); done();
    };
    box.querySelector("button").onclick = leave;
    box.addEventListener("cancel", (e) => { e.preventDefault(); leave(); });
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); }); // sonst schließt sich die Stelle darunter mit
  });
}
