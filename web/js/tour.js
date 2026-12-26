// Intro tour: five short steps that put a soft spotlight on one part of the cockpit and explain it in a small card.
// Best practice it follows: at most five steps, progress dots, back and close on every step, short verb-first copy,
// ends with a real action, keyboard (arrows, Enter, Escape), started by the person, replayable from Settings → Account.

import { MOB } from "./features/board.js?v=1.3.162";
import { openPage } from "./features/mobile.js?v=1.3.162";

const NS = "http://www.w3.org/2000/svg";
const svg = (w, path, sw = 2) => { const s = document.createElementNS(NS, "svg"); for (const [k, v] of [["width", w], ["height", w], ["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", sw], ["stroke-linecap", "round"], ["stroke-linejoin", "round"], ["aria-hidden", "true"]]) s.setAttribute(k, String(v)); s.innerHTML = path; return s; };
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const visible = (n) => { if (!n) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

const STEPS = [
  { target: ["#board"], title: "Your applications", text: "Every job you save becomes a card. It moves from Saved to Offer as things progress. Open a card to see details and the next step.", side: "bottom" },
  { target: [".panel.today"], title: "Your day", text: "With Google connected, your calendar shows up here. Open an event to mark it done or move it.", side: "left" },
  { target: [".panel.pSugg"], title: "Replies from companies", text: "With Google connected, the app finds company emails in Gmail and suggests what to do with that job. You confirm with one click.", side: "top" },
  { target: ["#radarBtn", "#pracBtn", "#filesBtn", "#setupBtn"], title: "Tools up here", text: "Job radar suggests jobs. Practice trains interview answers and mental math. Files holds your documents. Settings has your CV, job search and Google.", side: "bottom" },
  { target: ["#newBtn"], title: "Add your first job", text: "Paste the link to a job posting and the app fills in company, role and details. No link? Type them in yourself.", side: "bottom", action: "Add first job" },
];

// Phone: the parts sit on several pages, so each step opens its page first (features/mobile.js)
const PHONE = [
  { ...STEPS[0], page: "pipeline", text: "Every job you save shows up here, sorted by phase. Tap a job to see details and the next step." },
  { ...STEPS[1], page: "today", text: "With Google connected, your calendar shows up here. Tap an event to mark it done or move it." },
  { ...STEPS[2], page: "today", text: STEPS[2].text.replace("one click", "one tap") },
  { target: ["#mnav"], page: "today", title: "Everything else", text: "Radar suggests jobs. Practice trains interview answers and mental math. Files holds your documents. Settings sits at the top of Today." },
  { ...STEPS[4], page: "pipeline" },
];

const PAD = 8, GAP = 14, EDGE = 16;
let root = null;

// Rectangle around all visible targets of a step, with a little air
function targetRect(step) {
  const nodes = step.target.map((s) => document.querySelector(s)).filter(visible);
  if (!nodes.length) return null;
  const rs = nodes.map((n) => n.getBoundingClientRect());
  const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top));
  const r = Math.max(...rs.map((r) => r.right)), b = Math.max(...rs.map((r) => r.bottom));
  return { left: l - PAD, top: t - PAD, width: r - l + 2 * PAD, height: b - t + 2 * PAD, nodes };
}

export function startTour({ onAction } = {}) {
  if (root) return;
  const before = document.activeElement;
  let i = 0, raf = 0;
  const steps = MOB.matches ? PHONE : STEPS.filter((s) => targetRect(s));
  if (!steps.length) return;

  root = el("div", "tour");
  const hole = el("div", "trh");
  const card = el("div", "trc"); card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "trT"); card.setAttribute("aria-describedby", "trB");
  const count = el("div", "trn"); count.setAttribute("aria-live", "polite");
  const x = el("button", "ib trx"); x.type = "button"; x.setAttribute("aria-label", "Close tour"); x.append(svg(16, '<path d="M6 6l12 12M18 6L6 18"/>'));
  const title = el("h2", "trt"); title.id = "trT";
  const body = el("p", "trb"); body.id = "trB";
  const dots = el("div", "trd"); dots.setAttribute("aria-hidden", "true");
  steps.forEach(() => dots.append(el("i")));
  const back = el("button", "btn", "Back"); back.type = "button";
  const next = el("button", "btn pri"); next.type = "button";
  const foot = el("div", "trf"); const btns = el("div", "trbs"); btns.append(back, next); foot.append(dots, btns);
  card.append(x, count, title, body, foot);
  root.append(hole, card);
  document.body.append(root);

  const place = () => {
    const st = steps[i]; const r = targetRect(st);
    const vw = innerWidth, vh = innerHeight;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    if (!r) { hole.style.opacity = "0"; card.style.left = (vw - cw) / 2 + "px"; card.style.top = (vh - ch) / 2 + "px"; return; }
    hole.style.opacity = "1";
    // keep the spotlight inside the window when the target is larger than it
    const hl = Math.max(4, r.left), ht = Math.max(4, r.top), hr = Math.min(vw - 4, r.left + r.width), hb = Math.min(vh - 4, r.top + r.height);
    Object.assign(hole.style, { left: hl + "px", top: ht + "px", width: Math.max(0, hr - hl) + "px", height: Math.max(0, hb - ht) + "px" });
    let left, top;
    if (vw <= 600) {
      // phones: the card sits at the bottom, the target above it
      left = EDGE; top = vh - ch - EDGE;
      if (hb > top - GAP && ht > ch + 2 * EDGE) top = EDGE; // target sits low, put the card on top
    } else {
      const fits = { bottom: vh - hb - GAP >= ch + EDGE, top: ht - GAP >= ch + EDGE, left: hl - GAP >= cw + EDGE, right: vw - hr - GAP >= cw + EDGE };
      const order = [st.side, "bottom", "top", "left", "right"];
      const side = order.find((s) => fits[s]) || "over";
      const cx = (hl + hr) / 2 - cw / 2, cy = (ht + hb) / 2 - ch / 2;
      if (side === "bottom") { left = cx; top = hb + GAP; }
      else if (side === "top") { left = cx; top = ht - GAP - ch; }
      else if (side === "left") { left = hl - GAP - cw; top = cy; }
      else if (side === "right") { left = hr + GAP; top = cy; }
      else { left = hr - cw - EDGE; top = hb - ch - EDGE; } // inside a very large target, in its lower right corner
      left = Math.min(Math.max(EDGE, left), vw - cw - EDGE);
      top = Math.min(Math.max(EDGE, top), vh - ch - EDGE);
    }
    card.style.left = Math.round(left) + "px"; card.style.top = Math.round(top) + "px";
  };
  const loop = () => { place(); raf = requestAnimationFrame(loop); };

  const show = (n) => {
    i = n; const st = steps[i]; if (st.page) openPage(st.page); const last = i === steps.length - 1;
    count.textContent = `Step ${i + 1} of ${steps.length}`;
    title.textContent = st.title; body.textContent = st.text;
    back.hidden = i === 0;
    next.textContent = last ? (st.action || "Done") : "Next";
    [...dots.children].forEach((d, k) => d.classList.toggle("on", k === i));
    // bring the target into view on small windows, below the sticky header
    const r = targetRect(st);
    if (r && (r.top < 80 || r.top + r.height > innerHeight - (innerWidth <= 600 ? card.offsetHeight + 2 * EDGE : 0))) {
      const top = r.nodes[0].getBoundingClientRect().top + scrollY - (innerWidth <= 600 ? 96 : 110);
      scrollTo({ top: Math.max(0, top), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    card.classList.remove("in"); void card.offsetWidth; card.classList.add("in");
    hole.classList.remove("pulse"); void hole.offsetWidth; hole.classList.add("pulse");
    next.focus({ preventScroll: true });
  };
  const close = () => {
    cancelAnimationFrame(raf); removeEventListener("keydown", onKey, true);
    root.remove(); root = null;
    try { before?.focus?.({ preventScroll: true }); } catch {}
  };
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); if (i < steps.length - 1) show(i + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); if (i > 0) show(i - 1); }
    else if (e.key === "Tab") { // keep focus in the card while the page behind is dimmed
      const f = [x, ...(back.hidden ? [] : [back]), next]; const k = f.indexOf(document.activeElement);
      e.preventDefault(); f[(k + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    }
  };
  x.onclick = close;
  back.onclick = () => show(i - 1);
  next.onclick = () => { if (i < steps.length - 1) return show(i + 1); const act = steps[i].action; close(); if (act && onAction) onAction(); };
  addEventListener("keydown", onKey, true);
  show(0); loop();
}

// Opens the "New job" dialog, the action at the end of the tour
export const startIntroTour = () => startTour({ onAction: () => document.getElementById("newBtn")?.click() });
