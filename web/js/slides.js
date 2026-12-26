// Karussell der Anmeldeseite. Die fünf Bilder sind echte Ausschnitte der App mit erfundenen Daten (web/img/login, je 1200 x 800).
// Ändert sich eine der Ansichten, muss ihr Bild neu aufgenommen und IMG_V hochgezählt werden.
const IMG_V = 1;
const SLIDES = [
  { img: "pipeline", title: "All your applications in one place", text: "Add a job by link. Gmail replies suggest your next step." },
  { img: "radar", title: "Swipe through jobs that fit", text: "New postings arrive scored. Save or hide them in seconds." },
  { img: "letter", title: "A cover letter for every job", text: "Your own letter, adapted to the role and the company." },
  { img: "interview", title: "Walk into every interview ready", text: "A practice plan for each round, so you know what is left." },
  { img: "week", title: "Your week, planned", text: "Applications, practice and interviews in one calendar." },
];
const src = (s) => new URL("../img/login/" + s.img + ".webp?i=" + IMG_V, import.meta.url).href;

const mk = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
const chev = (d) => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

/** Gibt [Titel, Text, Bühne, Steuerung] zurück, zum Anhängen an die rechte Spalte. Aufräumen passiert, sobald die Spalte aus dem Dokument entfernt wird. */
export function slideShow() {
  const title = mk("h2", "lgst"), text = mk("p", "lgsx");
  const stage = mk("div", "lgstage"); stage.setAttribute("aria-hidden", "true");
  const inner = mk("img", "lgshot"); inner.alt = ""; inner.loading = "lazy"; inner.width = 1200; inner.height = 800; stage.append(inner);
  const ctl = mk("div", "lgctl");
  const prev = mk("button", "lgarrow"); prev.type = "button"; prev.setAttribute("aria-label", "Previous slide"); prev.innerHTML = chev("M15 18l-6-6 6-6");
  const next = mk("button", "lgarrow"); next.type = "button"; next.setAttribute("aria-label", "Next slide"); next.innerHTML = chev("M9 18l6-6-6-6");
  const dots = SLIDES.map((s, n) => { const b = mk("button", "lgdot"); b.type = "button"; b.setAttribute("aria-label", "Slide " + (n + 1) + ", " + s.title); b.append(mk("span")); return b; });
  ctl.append(prev, ...dots, next);

  let i = 0, timer = 0;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const show = (n, user) => {
    i = (n + SLIDES.length) % SLIDES.length;
    title.textContent = SLIDES[i].title; text.textContent = SLIDES[i].text;
    inner.src = src(SLIDES[i]);
    inner.classList.remove("in"); void inner.offsetWidth; inner.classList.add("in");
    dots.forEach((d, k) => { d.classList.toggle("on", k === i); d.setAttribute("aria-current", k === i ? "true" : "false"); });
    if (user) restart();
  };
  const restart = () => { clearInterval(timer); if (!reduce) timer = setInterval(() => { if (!document.body.contains(stage)) { clearInterval(timer); return; } show(i + 1); }, 6000); };
  prev.onclick = () => show(i - 1, true); next.onclick = () => show(i + 1, true);
  dots.forEach((d, k) => { d.onclick = () => show(k, true); });
  [stage, ctl].forEach((n) => { n.addEventListener("pointerenter", () => clearInterval(timer)); n.addEventListener("pointerleave", restart); });

  // am Handy ist die Spalte ausgeblendet, dort wird nichts vorgeladen
  if (window.matchMedia("(min-width: 761px)").matches) SLIDES.slice(1).forEach((x) => { new Image().src = src(x); });
  show(0); restart();
  return [title, text, stage, ctl];
}
