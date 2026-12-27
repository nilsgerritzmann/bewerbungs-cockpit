// Einrichtung für neue Nutzer: Begrüßung, CV, Bereiche, Orte, Beweggrund, Free oder Pass, Abschluss. Jede Frage zeigt daneben, wofür die Antwort gut ist. Aussehen in css/onboard.css.
// Bereiche und Orte sind dieselben Angaben wie im Fenster "Job search" (features/jobsearch.js), das Job radar fragt danach nicht noch einmal.
import * as Q from "./core/search.js?v=1.3.205";
import { esc } from "./core/util.js?v=1.3.205";
import { allPlaces, jobPool } from "./google.js?v=1.3.205";
import { cvPatch, readCv } from "./features/cvread.js?v=1.3.205";
import { importFile } from "./features/basefiles.js?v=1.3.205";
import { pick } from "./features/drive.js?v=1.3.205";
import { LOGO } from "./stage.js?v=1.3.205";
import { NAME } from "./brand.js?v=1.3.205";
import { passActive, passInfo } from "./core/pass.js?v=1.3.205";
import { PRICE, activeText, buyPass, consent, legal } from "./passpage.js?v=1.3.205";
import { reward } from "./passreward.js?v=1.3.205";

const I = (p, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const P = {
  up: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>', tick: '<path d="M5 12l5 5 9-10"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-6"/>', pen: '<path d="M4 20l1-5L16 4l4 4L9 19zM13 7l4 4"/>', cap: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5"/>',
  cons: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', fin: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5a4.5 4.5 0 1 0 0 7M7 11h6M7 13.5h5"/>', com: '<path d="M4 10v4h4l8 5V5l-8 5zM19.5 9a4 4 0 0 1 0 6"/>', ops: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
  eng: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2"/>', tech: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>', corp: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3.5 3.5 0 0 1 0 6M18 14.5c2 .8 3 2.7 3 5.5"/>',
  sci: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9"/>', law: '<path d="M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/>',
};

// ---------- Deutschlandkarte aus Punkten ----------
const EDGE = [[8.6, 54.9], [9.4, 54.8], [10, 54.6], [11, 54.4], [10.9, 54], [12.1, 54.2], [12.9, 54.45], [13.6, 54.65], [13.9, 54.1], [14.3, 53.8], [14.4, 53.2], [14.15, 52.85], [14.6, 52.5], [14.7, 52], [14.75, 51.5], [15, 51.2], [14.8, 50.85], [14.3, 51], [13.5, 50.65], [12.9, 50.4], [12.2, 50.25], [12.4, 49.8], [12.7, 49.4], [13.4, 49], [13.8, 48.7], [13.4, 48.4], [13, 48.25], [12.8, 47.95], [13.05, 47.6], [12.2, 47.65], [11.4, 47.5], [10.5, 47.5], [10.2, 47.35], [9.6, 47.55], [8.6, 47.75], [7.6, 47.6], [7.6, 48.1], [8.1, 48.9], [7, 49.15], [6.4, 49.45], [6.4, 49.8], [6.1, 50.1], [6.2, 50.6], [6, 50.9], [6, 51.4], [6.3, 51.85], [6.8, 52], [7.05, 52.3], [7.05, 52.65], [7.1, 53.2], [7, 53.4], [7.2, 53.65], [8, 53.7], [8.5, 53.6], [8.6, 53.9], [9, 54], [8.8, 54.3]];
const DEG = 66, WIDE = 0.63, x = (lon) => (lon - 5.8) * WIDE * DEG + 66, y = (lat) => (55 - lat) * DEG + 12;
const shape = EDGE.map(([lon, lat]) => [x(lon), y(lat)]);
const within = (px, py) => { let r = false; for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) { const [a, b] = shape[i], [c, d] = shape[j]; if ((b > py) !== (d > py) && px < (c - a) * (py - b) / (d - b) + a) r = !r; } return r; };
const DOTS = []; // [x, y, Bundesland oder nichts]
for (let py = 14, n = 0; py < 530; py += 11, n++) for (let px = 60 + (n % 2) * 5.5; px < 470; px += 11) if (within(px, py)) DOTS.push([px, py]);

function map(places) {
  const states = places.filter((p) => p.s).map((p) => p.s), cities = places.filter((p) => !p.s && Q.spot(p.n)).sort((a, b) => Q.spot(b.n)[1] - Q.spot(a.n)[1]), used = [];
  const dots = DOTS.map((d) => { if (states.length) d[2] ??= Q.stateAt(55 - (d[1] - 12) / DEG, (d[0] - 66) / (WIDE * DEG) + 5.8); return `<circle cx="${d[0]}" cy="${d[1]}" r="2.3"${states.includes(d[2]) ? ' fill="#C8F25C"' : ""}/>`; }).join("");
  // Namen neben den Kreis, wo noch Platz ist. Bei vielen nahen Städten bleibt ein Name weg, der Kreis nicht
  const label = (n, cx, cy, r) => {
    const w = n.length * 9 + 8, at = [[cx, cy - r - 9, "middle", cx - w / 2], [cx, cy + r + 20, "middle", cx - w / 2], [cx + r + 8, cy + 5, "start", cx + r + 8], [cx - r - 8, cy + 5, "end", cx - r - 8 - w]].find(([, ty, , l]) => !used.some((u) => l < u[0] + u[2] && l + w > u[0] && Math.abs(ty - u[1]) < 20));
    if (!at) return ""; used.push([at[3], at[1], w]);
    return `<text x="${at[0]}" y="${at[1]}" text-anchor="${at[2]}">${esc(n)}</text>`;
  };
  const rings = cities.map((p) => { const g = Q.spot(p.n), cx = x(g[2]), cy = y(g[1]); return `<circle cx="${cx}" cy="${cy}" r="${Math.max(9, p.km / 111 * DEG)}" fill="rgba(200,242,92,.3)" stroke="#C8F25C" stroke-width="1.5"/><circle cx="${cx}" cy="${cy}" r="6" fill="#C8F25C"/>`; }).join("");
  const names = cities.map((p) => { const g = Q.spot(p.n); return label(p.n, x(g[2]), y(g[1]), Math.max(9, p.km / 111 * DEG)); }).join("");
  const rest = Q.POPULAR.filter((n) => !cities.some((p) => p.n === n) && Q.spot(n)).map((n) => { const g = Q.spot(n); return `<circle cx="${x(g[2])}" cy="${y(g[1])}" r="4" fill="#fff"/>`; }).join("");
  return `<svg class="obmap" width="520" height="530" aria-hidden="true"><g fill="rgba(255,255,255,.3)">${dots}</g>${rest}${rings}${names}</svg>`;
}

/**
 * profile sind die gespeicherten Angaben. save(form, done) schreibt sie. Nach dem Schließen steht die normale Startseite da.
 */
export function openSetup({ profile, save, signOut, onEnd }) {
  const form = { name: profile.name || "", city: profile.city || "", text: profile.text || "", goal: profile.goal || "", cv: profile.cv || null, search: null };
  const s = { ...Q.empty(), ...structuredClone(profile.search?.pick ?? {}) };
  let step = 0, jobs = null, last = s.areas.at(-1), paste = false, reading = "", cvErr = "", note = "", busy = false, plan = "", bought = false;

  const root = document.createElement("div"); root.className = "ob"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Setup");
  const box = document.createElement("div"), q = document.createElement("section"), v = document.createElement("section");
  box.className = "obcard"; q.className = "obq"; v.className = "obv"; box.append(q, v); root.append(box);
  const fab = document.getElementById("fab"); if (fab?.parentNode === document.body) document.body.insertBefore(root, fab); else document.body.append(root);
  const behind = [...document.body.children].filter((n) => n !== root && !n.inert && !/^(SCRIPT|STYLE)$/.test(n.tagName)); for (const n of behind) n.inert = true;

  const first = () => form.name.trim().split(/\s+/)[0] || "";
  const count = () => (jobs ? Q.found(jobs, s).length : null);
  const fit = (n) => (n === 1 ? "1 job fits" : n + " jobs fit");
  const names = () => s.places.map((p) => (p.s ? Q.stateName(p.s) : p.n));

  // ---------- Bilder ----------
  /** Echte Stelle aus dem Pool, möglichst aus dem zuletzt gewählten Bereich */
  const sampleJob = () => { if (!jobs || !s.areas.length) return null; const l = Q.found(jobs, s); return l.find((j) => Q.areaOf(j[4]) === last) ?? l[0] ?? null; };
  const deck = () => {
    const j = sampleJob(), near = j?.[3].find((c) => s.places.some((p) => Q.inside(c, p))) ?? j?.[3][0];
    return `<div class="obp objc b1"></div><div class="obp objc b2"></div><div class="obp objc b0">${j
      ? `<div><span class="obtag g">${esc(Q.LABEL[j[4]] ?? "Several areas")}</span></div><div class="obn obco">${esc(j[2])}</div><h3>${esc(j[1])}</h3><div>${near ? `<span class="obtag">${esc(near)}</span>` : ""}<span class="obtag">${esc(Q.ENTRY[j[5]] ?? "")}</span></div><div class="obft"><i></i><span>Fits what you picked</span></div>`
      : '<div><i class="obl" style="width:34%;height:24px;margin:0;background:#DDF3E6"></i></div><i class="obl" style="width:30%;margin-top:22px"></i><i class="obl" style="width:78%;height:14px;margin-top:14px"></i><i class="obl" style="width:52%;margin-top:20px"></i><div class="obft"><i></i><i class="obl" style="width:60%;height:7px;border-radius:4px;background:#E6E8E7;margin:0"></i></div>'}</div>`;
  };
  const cvView = () => `<div class="obst" style="--k:.46"><div class="obcap"><b>Upload once, used everywhere</b><span>Your CV makes the rest personal</span></div>
    <div class="obp" style="left:28px;top:130px;width:238px;height:330px;padding:26px 24px;transform:rotate(-3deg);overflow:hidden"><div style="display:flex;gap:12px;align-items:center"><span class="obic" style="border-radius:50%">${I(P.me)}</span><div style="line-height:1.35;min-width:0;overflow-wrap:anywhere">${esc(form.name.trim().slice(0, 40)) || "Your name"}<div class="obn">${esc(form.city.trim().slice(0, 30)) || "Your city"}</div></div></div>
    ${[90, 70, 0, 100, 82, 94, 0, 76, 100, 58].map((w, i) => (w ? `<i class="obl${form.text.trim() && [1, 3, 7].includes(i) ? " lit" : ""}" style="width:${w}%"></i>` : '<div style="height:14px"></div>')).join("")}</div>
    <svg style="position:absolute;inset:0" width="520" height="600" fill="none" stroke="#C8F25C" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round" aria-hidden="true"><path d="M262 230C290 200 270 180 292 180M264 290h28M262 350c28 30 8 52 30 52"/></svg>
    ${[["radar", "Job matches", "See why a job fits", 146], ["pen", "Cover letters", "Your real experience", 256], ["cap", "Interview prep", "Questions that fit you", 366]].map(([i, t, d, top]) => `<div class="obp obout" style="top:${top}px"><span class="obic">${I(P[i], 20)}</span><div>${t}<span class="obn">${d}</span></div></div>`).join("")}</div>`;
  const pill = () => { const n = count(); return !s.areas.length ? "Pick an area to see jobs" : n === null ? "" : n ? fit(n) : "No job fits right now"; };
  const fieldView = () => `<div class="obst" style="--k:.5"><div class="obcap"><b>Your job radar</b><span>Swipe through jobs and save the ones you like</span></div>${deck()}<div style="position:absolute;top:446px;left:0;right:0;text-align:center">${pill() ? `<span class="obpill" role="status">${pill()}</span>` : ""}</div></div>`;
  const mapView = () => { const n = count(), l = names(); return `<div class="obst" style="--k:.4"><div class="obcap"><b role="status">${l.length ? (n === null ? "Your places" : n ? fit(n) : "No job fits right now") : "All of Germany"}</b><span>${l.length ? esc(l.length > 4 ? l.slice(0, 3).join(", ") + " and " + (l.length - 3) + " more" : l.join(", ")) : "Pick a place to narrow it down"}</span></div>${map(s.places)}</div>`; };

  /** Ein Brief, in dem der Absatz über den Beweggrund die eigenen Worte zeigt */
  const goalView = () => { const t = form.goal.trim(), row = (l, lit) => l.map((w) => `<i class="obl${lit ? " lit" : ""}" style="width:${w}%"></i>`).join("");
    return `<div class="obst" style="--k:.46"><div class="obcap"><b>Your reason, in your words</b><span>It makes every cover letter sound like you</span></div>
    <div class="obp" style="left:95px;top:130px;width:330px;height:370px;padding:30px 30px;transform:rotate(-2deg);overflow:hidden"><b>Dear Ms Weber,</b>${row([94, 58])}<div style="height:12px"></div>${row([100, 88, 96, 62])}
    <div class="obwhy">${t ? `<span>${esc(t.length > 150 ? t.slice(0, 147).trimEnd() + "..." : t)}</span>` : row([92, 100, 70], true)}</div>${row([96, 84, 40])}</div></div>`; };

  /** Was in Free steckt und was mit dem Pass dazukommt. Bei Free treten die beiden Karten des Passes zurück. */
  const planView = () => {
    const mini = (t, bg) => `<span class="obmini" style="background:${bg}">${t}</span>`, row = (c, p, bg) => `<div class="plr"><span>${c}</span>${mini(p, bg)}</div>`, free = plan === "free";
    const card = (t, body, paid) => `<div class="plc${paid && free ? " dim" : ""}"><div class="obp">${body}</div><b>${t}</b></div>`;
    const [t, n] = plan === "pass" ? ["The whole way to the offer", "Letters and interview prep are included"] : free ? ["Find jobs and keep track", "Letters and interview prep can come later"] : ["Four things in one app", "Two are free, two come with the pass"];
    return `<div class="obst" style="--k:.5"><div class="obcap"><b>${t}</b><span>${n}</span></div><div class="plg" aria-hidden="true">${card("Find", `<span class="obtag g">Strong match</span><b style="margin-top:12px">Trainee Strategy</b><span class="obn">Solvane, Hamburg</span><div style="display:flex;gap:6px;margin-top:20px">${mini("Hide", "#F0F1F1")}${mini("Save to list", "var(--lm)")}</div>`)}${card("Keep track", row("Halden", "Applied", "#F0F1F1") + row("Norrland", "Interview", "#DDF3E6") + row("Castellan", "Offer", "var(--lm)"))}${
      card("Apply", "<b>Dear Ms Weber,</b>" + [94, -78, 100, -60, 86, 44].map((w) => `<i class="obl${w < 0 ? " lit" : ""}" style="width:${Math.abs(w)}%"></i>`).join(""), true)}${card("Prepare", '<b>Case round</b><span class="obn">Norrland, in 3 days</span><i class="obl" style="margin:20px 0 10px"><i class="obl" style="width:60%;margin:0;background:var(--fir)"></i></i><span class="obn">3 of 5 topics ready</span>', true)}</div></div>`;
  };

  // ---------- Erste und letzte Seite ----------
  const hello = () => `<button type="button" class="obout0" data-a="out">Sign out</button><div class="obhero"><div class="oblogo"><img src="${LOGO}" alt="">${NAME}</div><h1 tabindex="-1">From job ad to job offer, all in one place</h1><p class="oblead">${NAME} finds jobs that fit you and helps you all the way to the contract.</p>
    <ul class="obway">
    <li><div class="obp" aria-hidden="true"><span class="obphi">${I(P.radar, 30)}</span><span class="obtag g">Strong match</span><b style="margin-top:12px">Trainee Strategy</b><span class="obn">Solvane, Hamburg</span><div style="display:flex;gap:6px;margin-top:18px"><span class="obmini">Hide</span><span class="obmini" style="background:var(--lm)">Save to list</span></div></div><h3>Find</h3><p>Swipe through jobs or save one with its link.</p></li>
    <li><div class="obp" aria-hidden="true"><span class="obphi">${I(P.pen, 30)}</span><b>Dear Ms Weber,</b>${[94, -78, 100, -60, 86, 44].map((w) => `<i class="obl${w < 0 ? " lit" : ""}" style="width:${Math.abs(w)}%"></i>`).join("")}</div><h3>Apply</h3><p>Your cover letter, adapted to every job.</p></li>
    <li><div class="obp" aria-hidden="true"><span class="obphi">${I(P.cons, 30)}</span>${[["Halden", "Applied", "#F0F1F1"], ["Norrland", "Interview", "#DDF3E6"], ["Castellan", "Offer", "var(--lm)"]].map(([c, p, b]) => `<div style="display:flex;justify-content:space-between;align-items:center;height:46px"><span style="font-size:14px">${c}</span><span class="obmini" style="background:${b}">${p}</span></div>`).join("")}</div><h3>Keep track</h3><p>See where each application stands and what is next.</p></li>
    <li><div class="obp" aria-hidden="true"><span class="obphi">${I(P.cap, 30)}</span><b>Case round</b><span class="obn">Norrland, in 3 days</span><i class="obl" style="margin:20px 0 10px"><i class="obl" style="width:60%;margin:0;background:var(--fir)"></i></i><span class="obn">3 of 5 topics ready</span></div><h3>Prepare</h3><p>A practice plan for every interview.</p></li></ul>
    <div class="obact"><button type="button" class="obb lime" data-a="go">Set it up in 2 minutes</button></div></div>`;
  const finish = () => {
    const n = s.areas.length ? count() : 0, f = first() ? ", " + esc(first()) : "", radar = s.areas.length > 0;
    return `<button type="button" class="obout0" data-a="back">Back</button><div class="obhero"><div class="obend"><div><h1 tabindex="-1">${n ? fit(n) + " your search" + f : "You are all set" + f}</h1><p class="oblead">${n ? "They are waiting in the job radar. What you save there lands in your pipeline." : radar ? "The job radar looks for new jobs about twice a week. You can also add a job with its link." : "The job radar shows you jobs that fit. You can also add a job with its link."}</p>
      ${bought ? `<p class="oblead" role="status">${activeText()}</p>` : ""}<div class="obact"><button type="button" class="obb lime" data-a="end">Get started</button></div></div><div class="deck" aria-hidden="true">${deck()}</div></div></div>`;
  };

  // ---------- Fragen ----------
  // Die Wahl kommt nur, solange die Bezahlschranke an ist und noch kein Pass läuft
  const offer = () => passInfo().on && !passActive();
  const bar = () => { const n = offer() || step === 5 ? 5 : 4; return `<div class="obbar">${Array.from({ length: n }, (_, i) => `<i class="${i < step ? "on" : ""}"></i>`).join("")}<span class="obn">${step} of ${n}</span></div>`; };
  const foot = (ok, skip, go = "Continue") => `<div class="obfoot"><button type="button" class="obb txt" data-a="back"${busy ? " disabled" : ""}>Back</button><span class="obn${note ? " warn" : ""}" role="status">${esc(note)}</span>${skip ? '<button type="button" class="obb txt" data-a="skip">Skip for now</button>' : ""}<button type="button" class="obb pri" data-a="next"${ok && !busy ? "" : " disabled"}>${go}</button></div>`;
  const page = (title, lead, body, ...f) => `${bar()}<h2 tabindex="-1">${title}</h2><p class="oblead">${lead}</p><div class="obbody">${body}</div>${foot(...f)}`;
  const cvBox = () => {
    const has = form.text.trim(), msg = reading || cvErr;
    return (has && !reading ? `<div class="obgot"><span class="obic">${I(P.tick)}</span><div><b>${esc(form.cv?.file || "Your CV")}</b><span class="obn${cvErr ? " warn" : ""}" role="status">${esc(cvErr) || (form.cv ? "Ready to use" : "Added as text")}</span></div><button type="button" class="obb" data-a="cv" aria-label="Replace CV">Replace</button></div>`
      : `<button type="button" class="obdrop" data-a="cv" aria-label="Upload CV"${reading ? " disabled" : ""}><span class="obic">${I(P.up)}</span>Choose your CV<span class="obn${cvErr ? " warn" : ""}" role="status">${esc(msg) || "Word or PDF, or drop it here"}</span></button>`)
      + (has && form.cv && !paste ? "" : `<button type="button" class="oblnk" data-a="paste">${paste ? "Hide text" : has ? "Show text" : "Paste as text instead"}</button>`) + `${paste ? `<textarea id="obCv" rows="6" aria-label="CV as text" placeholder="CV as text or bullet points">${esc(form.text)}</textarea>` : ""}`;
  };
  const chip = (a, val, label, on) => `<button type="button" class="obchip" data-a="${a}" data-v="${esc(val)}" aria-pressed="${on}">${esc(label)}</button>`;
  const placeChips = () => {
    const own = s.places.filter((p) => p.s || !Q.POPULAR.includes(p.n));
    return [...own.map((p) => chip("place", p.s ? "s" + p.s : p.n, p.s ? Q.stateName(p.s) : p.n, true)), ...Q.POPULAR.map((n) => chip("place", n, n, s.places.some((p) => p.n === n)))].join("");
  };
  const kmText = (r) => (r ? r + " km" : "City only");
  const option = (k, t, p, n, m) => `<button type="button" class="plo" role="radio" data-a="plan" data-v="${k}" aria-checked="${plan === k}"><i></i><span><b>${t}</b><span class="obn">${n}</span></span><span class="plp"><b>${p}</b><span class="obn">${m}</span></span></button>`;
  const ok = consent(() => { note = ""; });
  const ASK = [null,
    () => page("Start with your CV", "We read your name and experience from it. It stays in your private area.", `<div id="obBox">${cvBox()}</div><div class="obtwo"><label class="obf">Name<input id="obName" autocomplete="name" value="${esc(form.name)}" placeholder="Full name"></label><label class="obf">City, optional<input id="obCity" autocomplete="address-level2" value="${esc(form.city)}" placeholder="e.g. Berlin"></label></div>`, form.name.trim() && !reading),
    () => page("What do you want to do", "Pick as many as you like. You can fine tune it later.", `<div class="obtiles">${Object.entries(Q.AREAS).map(([k, [n]]) => `<button type="button" class="obtile" data-a="area" data-v="${k}" aria-pressed="${s.areas.includes(k)}">${I(P[k])}<span>${n}</span></button>`).join("")}</div><div class="obgl">How do you want to start, optional</div><div class="obchips">${Object.entries(Q.ENTRY).map(([k, n]) => chip("entry", k, n, s.entry.includes(k))).join("")}</div>`, s.areas.length, !s.areas.length),
    () => page("Where do you want to work", "Leave it open to search all of Germany.", `<div class="obfind"><label>${I(P.search, 18)}<input id="obQ" type="text" autocomplete="off" placeholder="Search any city or state" aria-label="Search any city or state"></label><div class="obhits" id="obHits"></div></div><div class="obchips">${placeChips()}</div>`
      + (s.places.some((p) => !p.s) ? `<div class="obkm"><div><label for="obKm">Distance around each city</label><output id="obKo" for="obKm">${kmText(Q.radius(s))}</output></div><input type="range" id="obKm" min="0" max="${Q.KM.max}" step="${Q.KM.step}" value="${Q.radius(s)}" aria-valuetext="${kmText(Q.radius(s))}"></div>` : "")
      + (s.places.length ? `<button type="button" class="obsw" data-a="remote" aria-pressed="${s.remote}">Also show remote jobs<i></i></button>` : ""), true),
    () => page("What do you want from your job", "And how did you notice that? One or two sentences are enough. We use them for all your cover letters.", `<textarea id="obGoal" rows="6" maxlength="800" aria-label="What you want from your job and how you noticed it" placeholder="e.g. I want to plan events. At our school festival I noticed that I enjoy it most when many small parts have to fit together.">${esc(form.goal)}</textarea><p class="obn">You can change this in the settings at any time.</p>`, form.goal.trim(), !form.goal.trim()),
    () => page("How do you want to start", "You can start free and get the pass any time in the settings.", `<div role="radiogroup" aria-label="How do you want to start" class="pls">${option("free", "Free", "€0", "Find jobs, save them and keep track of every application", "no time limit")}${option("pass", "3-month pass", PRICE, "Everything in Free, plus 30 cover letters, interview preparation, assistant and Gmail", "once")}</div><div class="plx"></div>`, plan, false, plan === "pass" ? "Continue to payment" : plan ? "Continue free" : "Continue"),
  ];
  const look = () => { v.innerHTML = [hello, cvView, fieldView, mapView, goalView, planView, finish][step](); };
  function draw(fresh) {
    const full = step === 0 || step === 6, act = root.contains(document.activeElement) ? document.activeElement : null, key = act?.dataset.a, val = act?.dataset.v, id = act?.id, top = q.querySelector(".obbody")?.scrollTop ?? 0;
    box.classList.toggle("full", full); q.innerHTML = full ? "" : ASK[step](); if (step === 5 && plan === "pass") q.querySelector(".plx").append(ok.node, legal("Ends by itself, no subscription. ")); look();
    if (fresh) { if (full) v.lastElementChild.classList.add("obin"); else for (const n of q.children) if (n.className !== "obbar") n.classList.add("obin"); root.querySelector("h1,h2")?.focus({ preventScroll: true }); return; }
    const body = q.querySelector(".obbody"); if (body) body.scrollTop = top;
    if (id) document.getElementById(id)?.focus({ preventScroll: true });
    else if (key) [...root.querySelectorAll("[data-a]")].find((n) => n.dataset.a === key && n.dataset.v === val)?.focus({ preventScroll: true });
  }
  const go = (n) => { step = n; note = ""; draw(true); };

  // ---------- CV ----------
  async function take(file) {
    if (!file || reading) return;
    reading = "Reading " + file.name; cvErr = ""; draw();
    try {
      const r = await readCv(file); Object.assign(form, cvPatch(r)); paste = false;
      if (!form.name.trim()) form.name = r.name; if (!form.city.trim()) form.city = r.city;
      importFile("cv", file).catch((e) => console.warn("cv file", e)); // die Datei selbst, für die Bewerbungen
    } catch (e) { cvErr = e?.ui || "This file could not be read, try again"; if (/text/.test(cvErr)) paste = true; }
    reading = ""; if (step === 1) draw();
  }
  root.addEventListener("dragover", (e) => { e.preventDefault(); if (step === 1) q.querySelector(".obdrop")?.classList.add("over"); });
  root.addEventListener("dragleave", (e) => { if (!root.contains(e.relatedTarget)) q.querySelector(".obdrop")?.classList.remove("over"); });
  root.addEventListener("drop", (e) => { e.preventDefault(); q.querySelector(".obdrop")?.classList.remove("over"); if (step === 1) take(e.dataTransfer.files[0]); });

  // ---------- Orte ----------
  let hits = [];
  const suggest = () => {
    const w = q.querySelector("#obQ").value.trim(), out = q.querySelector("#obHits"); hits = w.length < 2 ? [] : Q.findPlaces(w);
    out.innerHTML = w.length < 2 ? "" : hits.map((l, i) => `<button type="button" data-a="hit" data-v="${i}"><span>${esc(l.map((p) => (p.s ? Q.stateName(p.s) : p.n)).join(", "))}</span><span class="obn">${l[0].s ? "State" : esc(Q.stateName(Q.spot(l[0].n)?.[3] ?? 0))}</span></button>`).join("") || '<p class="obn">We do not know this place. Try the nearest larger city in Germany.</p>';
  };

  /** Speichern und weiter. Ohne Bereich bleibt die Jobsuche offen, das Job radar fragt dann selbst danach. */
  async function store(next, done) {
    busy = true; note = ""; draw(); form.search = done && s.areas.length ? Q.toSearch(s, profile.search) : null;
    try { await save(form, done); busy = false; go(next); } catch { busy = false; note = "Could not save, try again"; draw(); }
  }
  /** Der Weg nach dem Beweggrund. Die Antworten sind schon gespeichert, wenn die Zahlung beginnt, ein Abbruch führt zurück zur Wahl. */
  async function pay() {
    if (!ok.box.checked) { ok.miss(); return; }
    busy = true; note = ""; draw();
    try { bought = await buyPass(); } catch (e) { note = e.message; }
    busy = false; if (bought) { store(6, true); reward(); } else draw();
  }
  const close = () => { for (const n of behind) n.inert = false; root.remove(); };
  const flip = (l, val) => { const i = l.indexOf(val); if (i < 0) l.push(val); else l.splice(i, 1); };
  const afterGoal = () => (offer() ? store(5, false) : store(6, true));
  const ACT = {
    out: () => signOut(), go: () => go(1), back: () => go(step === 4 && !s.areas.length ? 2 : step === 6 && !offer() ? 4 : step - 1), skip: () => { if (step === 4) { form.goal = ""; afterGoal(); return; } s.places = []; s.entry = []; go(4); },
    next: () => (step === 1 ? store(2, false) : step < 4 ? go(step + 1) : step === 4 ? afterGoal() : plan === "pass" ? pay() : store(6, true)), plan: (k) => { plan = k; note = ""; draw(); }, end: () => { close(); onEnd?.(); },
    cv: () => pick(".pdf,.docx", take), paste: () => { paste = !paste; draw(); if (paste) q.querySelector("#obCv").focus(); },
    area: (k) => { if (s.areas.includes(k)) { Q.dropArea(s, k); if (last === k) last = s.areas.at(-1); } else { Q.addArea(s, k); last = k; } draw(); }, entry: (k) => { flip(s.entry, k); draw(); },
    place: (n) => { const i = s.places.findIndex((p) => (p.s ? "s" + p.s : p.n) === n); if (i < 0) Q.addPlaces(s, [{ n, km: Q.KM.start }]); else s.places.splice(i, 1); draw(); }, remote: () => { s.remote = !s.remote; draw(); },
    hit: (i) => { Q.addPlaces(s, hits[+i]); draw(); q.querySelector("#obQ").focus({ preventScroll: true }); },
  };
  root.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b && !busy) ACT[b.dataset.a](b.dataset.v); });
  root.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "obName") { form.name = t.value; q.querySelector("[data-a=next]").disabled = !form.name.trim() || !!reading; look(); }
    else if (t.id === "obCity") { form.city = t.value; look(); }
    else if (t.id === "obCv") { form.text = t.value; look(); }
    else if (t.id === "obGoal") { form.goal = t.value; const has = !!t.value.trim(), sk = q.querySelector("[data-a=skip]"); q.querySelector("[data-a=next]").disabled = !has; if (sk) sk.hidden = has; look(); }
    else if (t.id === "obQ") suggest();
    else if (t.id === "obKm") { Q.setRadius(s, +t.value); q.querySelector("#obKo").textContent = kmText(+t.value); t.setAttribute("aria-valuetext", kmText(+t.value)); look(); }
  });
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
    e.preventDefault(); if (e.target.id === "obQ") q.querySelector("#obHits button")?.click(); else if (step === 1) q.querySelector("[data-a=next]").click();
  });

  // Stellen und Orte kommen später. Ohne sie bleibt alles bedienbar, nur die Zahlen fehlen
  allPlaces().then((l) => { if (!jobs) Q.setPlaces(l); if (step === 3) look(); });
  Promise.all([jobPool(), allPlaces()]).then(([p, l]) => { jobs = p.jobs ?? []; Q.setPlaces([...l, ...(p.geo ?? [])]); if (step > 1 && root.isConnected) look(); }).catch((e) => console.warn("jobs", e));
  draw(true);
}
