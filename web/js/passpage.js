// Alles, was man vom Pass sieht: die Seite "Pass" in den Settings und die Bausteine, die sie mit der Einrichtung teilt. Aussehen in css/pass.css.
import { holdLook, passActive, passInfo, passLeft } from "./core/pass.js?v=1.3.200";
import { loadPass, passCall } from "./google.js?v=1.3.200";
import { reward } from "./passreward.js?v=1.3.200";

export const PRICE = "€29.99";
const DAY = 864e5, BACK_DAYS = 14;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const button = (txt, cls, fn) => { const b = el("button", "btn" + (cls ? " " + cls : ""), txt); b.type = "button"; b.onclick = fn; return b; };
const html = (cls, inner) => { const d = el("div", cls); d.innerHTML = inner; return d; };
export const day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const euro = (cents) => "€" + (cents / 100).toFixed(2);
export const activeText = () => "Your pass is active until " + day(passInfo().until);

const IC = {
  letter: '<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9.5 13h6M9.5 16.5h4"/>',
  talk: '<path d="M20 12a7.5 7.5 0 0 1-7.5 7.5c-1.2 0-2.4-.3-3.4-.8L4.5 20l1.3-4.3A7.5 7.5 0 1 1 20 12z"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
};
export const icon = (name, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[name]}</svg>`;
export const FEATS = [["letter", "30 cover letters", "Built on your CV and each job ad"], ["talk", "Interview preparation", "Briefing and practice for each interview"], ["mail", "Assistant and Gmail", "Plans your day and spots replies"]];
const feats = () => html("cf", FEATS.map(([i, t, n]) => `<div class="cfr">${icon(i, 22)}<div><b>${t}</b><span>${n}</span></div></div>`).join(""));
const total = () => html("ctot", `<div><b>3-month pass</b><span>Pay once, ends by itself</span></div><strong>${PRICE}</strong>`);

/** Das Häkchen vor der Zahlung, nie vorausgewählt. miss() zeigt in Rot, dass es fehlt. */
export function consent(onchange) {
  const l = el("label", "pwc"), box = el("input"), t = el("span"); box.type = "checkbox";
  const rest = "If I withdraw within 14 days, I pay for the applications I used";
  const paint = (miss) => { l.classList.toggle("miss", miss); box.setAttribute("aria-invalid", String(miss)); t.textContent = (miss ? "Tick this box so your pass can start now. " : "Start my pass now. ") + rest; };
  box.onchange = () => { paint(false); onchange?.(box.checked); };
  l.append(box, t); paint(false);
  return { node: l, box, miss: () => { paint(true); box.focus(); } };
}
/** Der Hinweis unter dem Knopf. Terms und Widerrufsbelehrung kommen mit der echten Bezahlung dazu. */
export const legal = (first = "") => el("p", "note", first + "No VAT charged under § 19 UStG." + (passInfo().test ? " This is the test version, no money moves." : ""));

/** Platzhalter für die Zahlungsseite, nur in der Testversion. Antwort: ob "bezahlt" wurde. Ein natives <dialog> liegt auch über der Einrichtung. */
function testPayment() {
  return new Promise((done) => {
    const box = el("dialog", "invite"), acts = el("div", "inacts"); let paid = false;
    box.setAttribute("aria-label", "Test payment");
    acts.append(button("Cancel", "", () => box.close()), button("Pay " + PRICE + " as a test", "pri", () => { paid = true; box.close(); }));
    const f = el("form"); f.append(el("h2", null, "Test payment"), el("p", "note", "Here the payment page will open later. In the test version no money moves and nobody asks for a card."), acts); box.append(f);
    box.addEventListener("close", () => { box.remove(); done(paid); });
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); }); // sonst schließen sich die Settings darunter mit
    document.body.append(box); box.showModal();
  });
}
/** Bezahlen und Pass anlegen. Antwort: true nach dem Kauf, false nach Abbruch. Wirft mit einem Satz für den Nutzer. */
export async function buyPass() {
  if (!passInfo().test) throw new Error("The pass cannot be bought yet");
  if (!await testPayment()) return false;
  holdLook(true); // bis reward() das Fenster schließt
  try { await passCall({ buy: true, consent: true }); } catch (e) { holdLook(false); throw e; }
  return true;
}

/**
 * Seite "Pass" für die Settings. row und list bauen dort die Zeilen, foot die Leiste unten am Handy, sub öffnet eine Unterseite.
 * why ist der Grund, wenn ein gesperrter Knopf hierher geführt hat, back() schließt die Settings nach dem Kauf, damit man sieht, was frei wird. Nur beim Nachkaufen bleibt die Seite stehen. changed() zeichnet die Leiste neu.
 */
export function passPanel({ row, list, foot, sub, flash, why, back, changed }) {
  const node = el("div", "ptp stbody pwsec"), panel = { node, foot: null };
  let adding = false;

  function buyView() {
    const p = passInfo(), msg = el("span", "note stmsg"), ok = consent(() => { msg.textContent = ""; }); msg.setAttribute("role", "status");
    const top = passActive() ? (passLeft() ? "A new pass adds 30 applications and 3 months" : "You used all " + p.total + " applications. A new pass adds 30 more and 3 months")
      : p.ended && !why ? "Your pass ended on " + day(p.ended) + ". Your letters and files stay here" : why;
    const go = button("Continue to payment", "pri", async () => {
      if (!ok.box.checked) { ok.miss(); return; }
      go.disabled = true; msg.textContent = "";
      try {
        const more = passActive() && !why;
        if (await buyPass()) {
          if (!more) back(); else { adding = false; draw(); node.parentElement?.scrollTo(0, 0); }
          reward(); return;
        }
      } catch (e) { msg.textContent = e.message; msg.dataset.state = "err"; }
      go.disabled = false;
    });
    const card = el("div", "pwcard"), pay = el("div", "pwcard"); card.append(feats(), total()); pay.append(ok.node);
    if (top) node.append(el("p", "cend", top));
    node.append(card, pay);
    if (innerWidth > 700) node.append(go, msg); else { go.classList.add("sm"); panel.foot = foot(msg, go); }
    node.append(legal());
    if (!p.until && !top) node.append(el("p", "note", "Always free are the pipeline, calendar, files, jobs from a link and the job radar"));
  }

  function activeView() {
    const p = passInfo(), left = passLeft(), card = el("div", "pwcard");
    const n = el("div", "cbig"); n.append(el("b", null, left), el("span", null, left === 1 ? "application left" : "applications left"));
    const bar = el("div", "pwbar"), fill = el("i"); fill.style.width = (left / p.total) * 100 + "%"; bar.append(fill); bar.setAttribute("aria-hidden", "true");
    card.append(n, bar, el("p", "note", "Active until " + day(p.until) + ", then it ends by itself"));
    const rows = [row("Add another pass", "Adds 3 months and 30 applications", button("Add", "sm", () => { adding = true; draw(); }))];
    for (const b of p.bought) rows.push(b.kind === "tester" ? row("Pass for testers", "Given on " + day(b.at), el("span", "stval", "Free")) : row("3-month pass", (b.kind === "test" ? "Test purchase on " : "Bought on ") + day(b.at), el("span", "stval", euro(b.cents))));
    const own = p.bought.filter((b) => b.kind !== "tester"), until = own.length ? Date.parse(own.at(-1).at) + BACK_DAYS * DAY : 0;
    if (p.test && until > Date.now()) rows.push(row("Withdraw from contract", "Possible until " + day(until), button("Withdraw", "sm", () => withdraw(own))));
    node.append(card, list(...rows));
  }

  /** Was schon benutzt wurde, bleibt bezahlt. In der Testversion fließt nichts, der Probekauf endet nur. */
  function withdraw(own) {
    const p = passInfo(), sum = own.reduce((s, b) => s + b.cents, 0), body = el("div", "ptp stbody pwsec"), msg = el("span", "note stmsg"); msg.setAttribute("role", "status");
    const cash = el("p", "cend"); cash.append("You get ", el("b", null, euro(Math.round(sum * (1 - p.used / p.total)))), " back");
    body.append(cash, el("p", "note", "You used " + p.used + " of " + p.total + " applications. Your pass ends today." + (p.test ? " This is the test version, no money moves." : "")));
    const go = button("Confirm withdrawal", "pri sm", async () => {
      go.disabled = true;
      try { await passCall({ withdraw: true }); view.restore(); draw(); flash("Your pass has ended"); } catch (e) { msg.textContent = e.message; msg.dataset.state = "err"; go.disabled = false; }
    });
    const view = sub("Withdraw from contract", "", body, foot(msg, go));
  }

  function draw() {
    node.replaceChildren(); panel.foot = null;
    if (passActive() && !adding && (passLeft() || !why)) activeView(); else buyView();
    changed();
  }
  panel.open = () => { adding = false; draw(); };
  // Der Stand kann vom letzten Start sein, deshalb beim ersten Öffnen neu fragen. Hat jemand schon das Häkchen gesetzt, bleibt die Seite stehen
  panel.load = () => { const was = JSON.stringify(passInfo()); loadPass().then((p) => { if (p.on && node.isConnected && JSON.stringify(p) !== was && !node.querySelector("input:checked")) draw(); }); };
  return panel;
}
