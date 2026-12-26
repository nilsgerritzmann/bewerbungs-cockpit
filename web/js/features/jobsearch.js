// Fenster "Job search": in vier Schritten auswählen statt frei schreiben, danach eine Übersicht zum Ändern.
// Die Regeln stehen in core/search.js. Gespeichert wird in meta/profile, search.pick, dazu dieselben Angaben als Text für die KI.
import { esc } from "../core/util.js?v=1.3.159";
import { jobPool } from "../google.js?v=1.3.159";
import * as Q from "../core/search.js?v=1.3.159";

const STEPS = ["Fields", "Places", "Not wanted", "Check"];
const TICK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
const CROSS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const jobsN = (n) => n + (n === 1 ? " job" : " jobs");
const toggle = (l, v) => { const i = l.indexOf(v); if (i >= 0) l.splice(i, 1); else l.push(v); };

/** search sind die gespeicherten Angaben, save schreibt sie. Mit start sind es die Fragen vor dem ersten Start des Job radars, start läuft nach dem Speichern. Liefert die Seite und ihre Fußzeile. */
export function jobSearch({ search, save, start: begin }) {
  const node = document.createElement("div"); node.className = "ptp stbody jsr";
  const foot = document.createElement("div"); foot.className = "pfoot jsf"; foot.hidden = true;
  let old = search ?? {}, s = Q.empty(), start = old.start ?? "", jobs = [], lead = "";
  let view = "load", single = false, ask = null, note = "", busy = false;

  const count = (f) => jobs.filter(f).length;
  const chip = (a, v, label, on, n, no) => `<button type="button" class="jsc${on ? (no ? " no" : " on") : ""}" data-a="${a}" data-v="${esc(v)}" aria-pressed="${!!on}">${esc(label)}${n === undefined ? "" : `<i>${n}</i>`}</button>`;
  const chips = (list) => `<div class="jscs">${list.join("")}</div>`;
  const group = (title, ...html) => `<section class="jsg"><h3 class="stgl">${title}</h3>${html.join("")}</section>`;
  const find = (ph) => `<div class="jsq"><input class="fld" id="jsQ" type="text" autocomplete="off" placeholder="${ph}" aria-label="${ph}"><div class="jss" id="jsS"></div></div>`;
  const head = (title, text) => `${begin && (!view || lead) ? '<p class="note stlead">Answer these questions first, then the job radar looks for jobs.</p>' : ""}${single ? "" : `<ol class="obsteps">${STEPS.map((n, i) => `<li class="${i === view ? "cur" : i < view ? "done" : ""}"${i === view ? ' aria-current="step"' : ""}><span class="obl">${n}</span></li>`).join("")}</ol>`}<div class="jsh1"><h3>${title}</h3><p class="note">${text}</p></div>`;
  const jobLine = (j) => { const near = j[3].filter((c) => s.places.some((p) => Q.inside(c, p))); return `<div class="stt">${esc(j[1])}</div><div class="note">${esc(j[2])}${j[3].length ? ", " + esc([...near, ...j[3].filter((c) => !near.includes(c))].slice(0, 2).join(" and ")) : ""}</div>`; };

  const fields = () => head("What do you want to do", lead || "Pick one or more areas.") + find("Search a job title, e.g. Maschinenbau or M&A")
    + `<div class="stlist">${Object.entries(Q.AREAS).map(([a, [name, list]]) => {
      const on = s.areas.includes(a), own = Q.ownFields(s, a);
      return `<div class="jsa${on ? " on" : ""}"><button type="button" class="strow" data-a="area" data-v="${a}" aria-pressed="${on}"><span class="jsx">${TICK}</span><span class="strt stt">${name}</span><span class="note">${count((j) => list.includes(j[4]))}</span></button>${on ? `<div class="jsu"><p class="note">${own.length ? "Only the fields you picked" : "All included. Tap a field if you only want some"}</p>${chips(list.filter((f) => !s.no.includes(f)).map((f) => chip("field", f, Q.LABEL[f], s.fields.includes(f), count((j) => j[4] === f))))}</div>` : ""}</div>`;
    }).join("")}</div>`
    + (s.words.length ? group("Your own words", chips(s.words.map((w) => chip("word", w, w, true, count((j) => j[1].toLowerCase().includes(w.toLowerCase()))))), '<p class="note">We look for these words in job titles.</p>') : "")
    + group("How do you want to start", chips(Object.entries(Q.ENTRY).map(([k, n]) => chip("entry", k, n, s.entry.includes(k), count((j) => j[5] === k)))), '<p class="note">Pick nothing if all are fine.</p>');

  /** Orte als Knöpfe mit Zahl, darunter was der Umkreis noch dazunimmt. Folgt dem Regler, während man zieht. */
  const picked = () => {
    const other = {};
    for (const j of jobs) for (const c of j[3]) if (!s.places.some((p) => p.n === c) && s.places.some((p) => Q.inside(c, p))) other[c] = (other[c] ?? 0) + 1;
    const o = Object.keys(other).sort((a, b) => other[b] - other[a]);
    return chips(s.places.map((p, i) => { const n = p.s ? Q.stateName(p.s) : p.n; return `<button type="button" class="jsc on" data-a="drop" data-v="${i}" aria-label="Remove ${esc(n)}">${esc(n)}<i>${count((j) => j[3].some((c) => Q.inside(c, p)))}</i>${CROSS}</button>`; }))
      + `<p class="note">${o.length ? "Also includes " + esc(o.slice(0, 4).join(", ")) + (o.length > 4 ? " and " + (o.length - 4) + " more" : "") : "No jobs in other places here right now"}</p>`;
  };
  const kmText = (r) => (r ? r + " km" : "City only");
  const slider = () => {
    const r = Q.radius(s), n = Q.KM.max / Q.KM.step; Q.setRadius(s, r);
    return `<div class="jsk"><div class="jskh"><label for="jsKm">Distance around each city</label><output id="jsKo" for="jsKm">${kmText(r)}</output></div><input type="range" id="jsKm" min="0" max="${Q.KM.max}" step="${Q.KM.step}" value="${r}" aria-valuetext="${kmText(r)}" style="--p:${r / Q.KM.max}"><div class="jskt" aria-hidden="true">${"<i></i>".repeat(n + 1)}</div></div>`;
  };
  const places = () => head("Where do you want to work", s.places.length ? "Add as many places as you like." : "Right now we search all of Germany. Add a place to narrow it down.") + find("Search a city, state or area")
    + (s.places.length ? `<section class="jsg" id="jsP">${picked()}</section>${s.places.some((p) => !p.s) ? slider() : ""}` : "")
    + group("Popular", chips(Q.POPULAR.filter((c) => !s.places.some((p) => p.n === c)).map((c) => chip("place", JSON.stringify([{ n: c, km: Q.KM.start }]), c, false, count((j) => j[3].includes(c))))))
    + (s.places.length ? chips([chip("remote", "1", "Also remote jobs", s.remote, count((j) => j[6]))]) : "");

  const not = () => {
    // Ganze Bereiche, die nicht gewählt sind, dazu die Fächer der gewählten Bereiche
    const areas = Object.keys(Q.AREAS).filter((a) => !s.areas.includes(a) && (Q.isArea(s, a) || !Q.AREAS[a][1].some((f) => s.no.includes(f))));
    const one = [...new Set([...s.no.filter((f) => !Q.isArea(s, Q.areaOf(f))), ...s.areas.flatMap((a) => Q.AREAS[a][1].filter((f) => !s.fields.includes(f)))])];
    return head("What do you not want", "We never show these jobs. You can skip this.")
      + chips([...one.map((f) => chip("no", f, Q.LABEL[f], s.no.includes(f), undefined, true)), ...areas.map((a) => chip("noarea", a, Q.AREAS[a][0], Q.isArea(s, a), undefined, true))])
      + (s.hide.length ? group("Companies", chips(s.hide.map((c) => chip("hide", c, c, true, undefined, true)))) : "")
      + `<label class="stf"><span class="stfl">Anything else that matters</span><textarea class="fld" id="jsW" rows="2" maxlength="1000" placeholder="e.g. kein Vertrieb, international team">${esc(s.wish)}</textarea></label><div id="jsR" role="status"></div>`
      + `<label class="stf"><span class="stfl">Available from</span><input class="fld" id="jsD" type="text" maxlength="60" placeholder="e.g. now, from 1 Apr" value="${esc(start)}"></label>`;
  };

  const around = () => {
    const c = s.places.filter((p) => !p.s), r = Math.max(0, ...c.map((p) => p.km));
    return [c.length ? (r ? `${r} km around ${c.length > 1 ? "each city" : "the city"}` : "City only") : "", s.places.length && s.remote ? "Remote jobs too" : ""].filter(Boolean).join(", ").replace(/, R/, ", r");
  };
  const rows = () => {
    const row = (name, text, step, hint) => `<div class="strow"><div class="strt"><div class="note">${name}</div><div class="jsv">${esc(text)}</div>${hint ? `<div class="note">${hint}</div>` : ""}</div><div class="stend"><button type="button" class="btn sm" data-a="edit" data-v="${step}" aria-label="Edit ${name.toLowerCase()}">Edit</button></div></div>`;
    return `<div class="stlist">${row("Fields", Q.wantNames(s).join(", ") || "Open for everything", 0)}${row("Start", s.entry.map((k) => Q.ENTRY[k]).join(", ") || "Trainee or direct entry", 0)}${row("Places", Q.placesShort(s.places) || "Anywhere in Germany", 1, around())}${row("Not wanted", [...Q.noNames(s), ...s.hide].join(", ") || "Nothing excluded", 2)}${row("Wishes", [s.wish, start ? "start " + start : ""].filter(Boolean).join(", ") || "None", 2, s.wish ? "Not a filter. We read it when we rate each job" : "")}</div>`;
  };
  const check = () => {
    const show = Q.found(jobs, s).slice(0, 5);
    return head("Did we get you right", lead || "This is what the search uses. Rate a few real jobs and it gets sharper.") + rows()
      + group("Would you apply here", show.length ? `<div class="stlist">${show.map((j) => {
        const id = String(j[0]), yes = s.like.includes(j[1]);
        return `<div class="jsa"><div class="strow"><div class="strt">${jobLine(j)}</div>${ask === id ? "" : `<div class="stend jsy"><button type="button" class="btn sm" data-a="ask" data-v="${id}" aria-label="No, ${esc(j[1])}">No</button><button type="button" class="btn sm${yes ? " pri" : ""}" data-a="like" data-v="${esc(j[1])}" aria-pressed="${yes}" aria-label="Yes, ${esc(j[1])}">Yes</button></div>`}</div>${ask === id ? `<div class="jsu"><p class="note">What does not fit</p>${chips([Q.LABEL[j[4]] ? chip("xfield", j[4], "No " + Q.LABEL[j[4]]) : "", chip("xfirm", j[2], "Not " + j[2]), chip("xjob", id, "Only this job")])}</div>` : ""}</div>`;
      }).join("")}</div>` : '<p class="note">Nothing fits right now. Add a field or a place.</p>');
  };
  const summary = () => `<p class="note stlead">Change it any time. The job radar follows when you open it next.</p>` + rows();
  const PAGES = [fields, places, not, check];

  const fitting = (n) => `<i></i>${jobsN(n)} ${n === 1 ? "fits" : "fit"}`;
  /** Beim Ziehen bleibt der Regler stehen, nur Zahlen und Orte daneben ändern sich */
  const slide = (i) => {
    const r = +i.value; Q.setRadius(s, r); i.style.setProperty("--p", r / Q.KM.max); i.setAttribute("aria-valuetext", kmText(r));
    node.querySelector("#jsKo").textContent = kmText(r); node.querySelector("#jsP").innerHTML = picked(); note = ""; foot.querySelector(".jsn").innerHTML = fitting(Q.found(jobs, s).length);
  };

  function draw(top) {
    const act = document.activeElement, key = node.contains(act) || foot.contains(act) ? act.dataset : null;
    if (view === "load") node.innerHTML = '<p class="note stlead" role="status">Loading your job search</p>';
    else if (view === "error") node.innerHTML = '<p class="note stlead" role="status">Could not load your job search. What you saved stays as it is.</p><button type="button" class="btn sm" data-a="again" style="align-self:flex-start">Try again</button>';
    else node.innerHTML = view === "sum" ? summary() : PAGES[view]();
    const n = Q.found(jobs, s).length, b = (a, t, pri) => `<button type="button" class="btn sm${pri ? " pri" : ""}" data-a="${a}"${busy ? " disabled" : ""}>${t}</button>`;
    foot.hidden = typeof view === "string" && view !== "sum";
    foot.innerHTML = `<span class="jsn" role="status">${note ? esc(note) : fitting(n)}</span><span class="sp"></span>` + (view === "sum" ? "" : single ? b("cancel", "Cancel") + b("save", "Save", true) : (view ? b("back", "Back") : "") + (view === 3 ? b("save", begin ? "Start job radar" : "Save", true) : b("next", "Next", true)));
    understood();
    if (top) { node.parentElement && (node.parentElement.scrollTop = 0); }
    else if (key?.a) [...node.querySelectorAll("[data-a]"), ...foot.querySelectorAll("[data-a]")].find((x) => x.dataset.a === key.a && x.dataset.v === key.v)?.focus({ preventScroll: true });
  }
  const understood = () => { const r = node.querySelector("#jsR"); if (!r) return; const u = Q.unwanted(s.wish); r.innerHTML = u.map((x) => `<p class="note">Understood, no ${esc(x.fields.length > 1 ? Q.AREAS[Q.areaOf(x.fields[0])][0] : Q.LABEL[x.fields[0]])}</p>`).join("") + (s.wish.trim() && u.length < s.wish.split(/[,;\n]/).filter((x) => x.trim()).length ? '<p class="note">We read the rest when we rate each job, it is not a filter</p>' : ""); };
  /** Ausschlüsse aus dem freien Feld werden echte Ausschlüsse, sobald man weitergeht */
  const settle = () => { if (view === 2) for (const u of Q.unwanted(s.wish)) Q.exclude(s, u.fields); };
  const suggest = () => {
    const i = node.querySelector("#jsQ"), box = node.querySelector("#jsS"), q = i.value.trim(); if (q.length < 2) { box.innerHTML = ""; return; }
    const row = (a, v, name, n) => `<button type="button" data-a="${a}" data-v="${esc(v)}"><span>${esc(name)}</span><span class="note">${jobsN(n)}</span></button>`;
    box.innerHTML = view === 0
      ? Q.findFields(q).map((x) => (x.a ? row("addarea", x.a, "All of " + Q.AREAS[x.a][0], count((j) => Q.AREAS[x.a][1].includes(j[4]))) : row("addfield", x.f, Q.LABEL[x.f], count((j) => j[4] === x.f)))).join("") + row("addword", q.slice(0, 40), `Search titles for “${q.slice(0, 40)}”`, count((j) => j[1].toLowerCase().includes(q.toLowerCase())))
      : Q.findPlaces(q).map((l) => row("place", JSON.stringify(l), l.map(Q.placeName).join(", "), count((j) => j[3].some((c) => l.some((p) => Q.inside(c, p)))))).join("") || '<p class="note">We do not know this place. Try the nearest larger city.</p>';
  };
  const store = async () => {
    settle(); busy = true; note = "Saving"; draw();
    const kept = old.before ?? (old.pick ? null : Object.fromEntries(["roles", "industries", "locations", "mode", "notes"].filter((k) => old[k]).map((k) => [k, old[k]])));
    const next = { ...Q.toText(s), start: start.trim(), pick: s, ...(kept && Object.keys(kept).length ? { before: kept } : {}) };
    try { await save(next); if (begin) return void begin(); old = structuredClone(next); s = structuredClone(s); view = "sum"; single = false; lead = ""; note = "Saved"; } catch { note = "Could not save, try again"; }
    busy = false; draw(view === "sum"); setTimeout(() => { if (note === "Saved") { note = ""; draw(); } }, 2500);
  };
  const ACT = {
    area: (v) => { lead = ""; if (s.areas.includes(v)) Q.dropArea(s, v); else Q.addArea(s, v); }, addarea: (v) => { lead = ""; Q.addArea(s, v); },
    field: (v) => { lead = ""; if (s.fields.includes(v)) toggle(s.fields, v); else Q.addField(s, v); }, addfield: (v) => { lead = ""; Q.addField(s, v); },
    addword: (v) => { if (!s.words.includes(v) && s.words.length < 10) s.words.push(v); }, word: (v) => toggle(s.words, v), entry: (v) => toggle(s.entry, v),
    place: (v) => Q.addPlaces(s, JSON.parse(v)), drop: (v) => s.places.splice(+v, 1), remote: () => { s.remote = !s.remote; },
    no: (v) => { if (s.no.includes(v)) toggle(s.no, v); else Q.exclude(s, [v]); }, noarea: (v) => { const l = Q.AREAS[v][1]; if (Q.isArea(s, v)) s.no = s.no.filter((f) => !l.includes(f)); else Q.exclude(s, l); }, hide: (v) => toggle(s.hide, v),
    ask: (v) => { ask = v; }, like: (v) => { toggle(s.like, v); s.like = s.like.slice(-10); },
    xfield: (v) => { Q.exclude(s, [v]); ask = null; }, xfirm: (v) => { s.hide.push(v); ask = null; }, xjob: (v) => { s.skip = [...s.skip, v].slice(-200); ask = null; },
    next: () => { settle(); view++; lead = ""; return true; }, back: () => { settle(); view--; lead = ""; ask = null; return true; },
    edit: (v) => { single = view === "sum"; view = +v; lead = ""; ask = null; note = ""; return true; }, cancel: () => { s = { ...Q.empty(), ...structuredClone(old.pick) }; start = old.start ?? ""; single = false; view = "sum"; note = ""; return true; },
  };
  const click = (e) => {
    const b = e.target.closest("[data-a]"); if (!b || busy) return;
    const { a, v } = b.dataset;
    if (begin && (a === "save" || (a === "next" && !view)) && !s.areas.length && !s.words.length) { note = "Pick at least one area"; if (view) { view = 0; lead = ""; } draw(true); return; }
    if (a === "save") return void store(); if (a === "again") return void load();
    if (note && note !== "Saved") note = "";
    draw(ACT[a](v) === true);
  };
  node.addEventListener("click", click); foot.addEventListener("click", click);
  node.addEventListener("input", (e) => { if (e.target.id === "jsQ") suggest(); if (e.target.id === "jsKm") slide(e.target); if (e.target.id === "jsW") { s.wish = e.target.value; understood(); } if (e.target.id === "jsD") start = e.target.value; });
  node.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "jsQ") { e.preventDefault(); node.querySelector("#jsS button")?.click(); } });

  async function load() {
    view = "load"; draw();
    let pool; try { pool = await jobPool(); } catch { view = "error"; draw(); return; }
    jobs = pool.jobs ?? []; Q.setPlaces(pool.geo);
    const wrote = ["roles", "industries", "locations", "mode", "notes"].some((k) => String(old[k] ?? "").trim());
    if (old.pick) { s = { ...Q.empty(), ...structuredClone(old.pick) }; view = "sum"; }
    else if (wrote) { s = Q.fromText(old); Q.setRadius(s, Q.radius(s)); lead = "We carried over what you wrote before. Have a look and save it."; view = 3; if (!s.areas.length && !s.words.length && pool.guess?.fields?.length) { const g = Q.fromFields(pool.guess.fields); s.areas = g.areas.filter((a) => !Q.isArea(s, a)); s.fields = g.fields.filter((f) => !s.no.includes(f)); } }
    else { s = Q.fromFields(pool.guess?.fields); view = 0; if (s.areas.length) lead = "Based on your CV. Change it as you like."; }
    draw(true);
  }
  return { node, foot, load };
}
