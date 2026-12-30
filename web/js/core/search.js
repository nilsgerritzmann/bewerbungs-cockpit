// Jobsuche ohne Oberfläche: Bereiche und Fächer, Orte mit Umkreis, was zur Auswahl passt, und die Übernahme der alten Freitexte.
// Schlüssel, Namen und Filterregeln stehen genauso in supabase/functions/_shared (fields.ts, searchrules.ts), ein Test vergleicht beide.

/** Neun Bereiche, 28 Fächer. Jede Stelle gehört zu genau einem Fach. */
export const AREAS = {
  cons: ["Consulting", ["cons", "itcons"]], fin: ["Finance", ["control", "audit", "bank", "deals"]], com: ["Sales and marketing", ["sales", "marketing", "creative"]],
  ops: ["Operations and supply chain", ["logi", "prod"]], eng: ["Engineering", ["mech", "elec", "build", "rnd"]], tech: ["IT and data", ["software", "itsys", "data"]],
  corp: ["Management and HR", ["strat", "pmx", "product", "hr"]], sci: ["Science and health", ["chem", "health", "env"]], law: ["Law and public affairs", ["law", "public", "edu"]],
};
// Name und die Wörter, unter denen Leute das Fach suchen, deutsch und englisch
const F = {
  cons: ["Strategy and management consulting", "strategie strategy strategieberatung strategy consulting unternehmensberatung managementberatung management consulting business analyst mbb mckinsey bcg bain"],
  itcons: ["IT and SAP consulting", "it beratung it consulting it consultant sap salesforce digitalisierung digital consulting technology consulting erp"],
  control: ["Controlling and accounting", "controlling controller fp&a rechnungswesen buchhaltung accounting accountant financial analyst bilanzierung"],
  audit: ["Audit and tax", "wirtschaftsprüfung audit assurance steuerberatung steuern tax big 4 revision"],
  bank: ["Banking, insurance and risk", "bank banking banken versicherung versicherungen insurance risk risiko risikomanagement risk management kredit treasury financial services aktuar asset management trading"],
  deals: ["M&A and transactions", "m&a mergers acquisitions deal advisory transaction services private equity venture capital big 4 corporate finance investment banking unternehmensbewertung valuation"],
  sales: ["Sales and customers", "vertrieb sales account management account manager business development aussendienst außendienst kundenbetreuung customer success key account"],
  marketing: ["Marketing and communications", "marketing kommunikation communications pr public relations social media brand content e-commerce event"],
  creative: ["Design, media and text", "design grafik redaktion journalismus medien art copywriting ux ui"],
  logi: ["Purchasing and logistics", "logistik logistics supply chain management einkauf purchasing procurement beschaffung scm"],
  prod: ["Production and quality", "produktion production fertigung qualität quality manufacturing lean prozessmanagement process management wirtschaftsingenieur industrial engineering"],
  mech: ["Mechanical and automation", "maschinenbau mechanical fahrzeugtechnik automotive mechatronik automatisierung automation robotik robotics"],
  elec: ["Electrical and energy", "elektrotechnik electrical energie energy energietechnik erneuerbare renewables halbleiter hardware"],
  build: ["Construction and real estate", "bauingenieur bauingenieurwesen architektur hochbau tiefbau bauleitung immobilien real estate construction civil engineering"],
  rnd: ["Product development and R&D", "forschung entwicklung forschung und entwicklung r&d research produktentwicklung konstruktion"],
  software: ["Software development", "software entwickler softwareentwicklung developer programmierung programming web app frontend backend"],
  itsys: ["IT systems and security", "cloud security cyber cybersecurity netzwerk administration it security infrastruktur"],
  data: ["Data and AI", "data analytics daten datenanalyse ki ai data analyst machine learning data science data scientist business intelligence"],
  strat: ["Corporate strategy", "unternehmensstrategie corporate strategy unternehmensentwicklung corporate development inhouse consulting inhouse beratung"],
  pmx: ["Project management", "projektmanagement project management projektleitung projektmanager project manager pmo"],
  product: ["Product management", "produktmanagement product management product manager produktmanager product owner"],
  hr: ["HR", "personal personalwesen human resources recruiting people"],
  chem: ["Natural sciences", "chemie biologie physik labor biotech life sciences naturwissenschaften chemistry biology physics"],
  health: ["Pharma and health", "pharma medizin gesundheit gesundheitswesen healthcare medizintechnik medtech klinik clinical"],
  env: ["Environment, food and agriculture", "umwelt nachhaltigkeit sustainability esg klima lebensmittel food agrar landwirtschaft"],
  law: ["Law and compliance", "jura recht legal compliance datenschutz wirtschaftsrecht"],
  public: ["Policy and public affairs", "politik policy public affairs verbände öffentlicher sektor ngo"],
  edu: ["Education and social work", "bildung pädagogik soziales sozialarbeit education training"],
};
export const LABEL = Object.fromEntries(Object.entries(F).map(([k, v]) => [k, v[0]]));
// Wörter, die einen ganzen Bereich meinen
const WHOLE = { cons: "consulting consultant beratung berater", fin: "finance finanzen finanzwesen", eng: "engineering engineer ingenieur ingenieurwesen technik", tech: "it informatik computer science", ops: "operations", sci: "science naturwissenschaft" };
export const ENTRY = { trainee: "Trainee programme", direct: "Direct entry", rot: "Rotation across areas", intern: "Internship" };
export const STATES = { 1: ["Baden-Württemberg", "bw"], 2: ["Bavaria", "bayern by"], 11: ["Brandenburg", ""], 5: ["Hesse", "hessen"], 12: ["Mecklenburg-Vorpommern", "ostsee"], 6: ["Lower Saxony", "niedersachsen"], 7: ["North Rhine-Westphalia", "nrw nordrhein-westfalen nordrhein westfalen"], 8: ["Rhineland-Palatinate", "rheinland-pfalz rheinland pfalz rlp"],
  9: ["Saarland", ""], 13: ["Saxony", "sachsen"], 14: ["Saxony-Anhalt", "sachsen-anhalt"], 10: ["Schleswig-Holstein", ""], 15: ["Thuringia", "thüringen"], 3: ["Bremen state", ""], 4: ["Hamburg state", ""], 16: ["Berlin state", ""] };
const CITY = { Munich: "münchen muenchen", Cologne: "köln koeln", Nuremberg: "nürnberg nuernberg", Hanover: "hannover", Frankfurt: "ffm frankfurt am main", "Düsseldorf": "duesseldorf dusseldorf", Berlin: "bln", Hamburg: "hh" };
// Umgangsnamen für Gegenden, übersetzt in etwas Genaues
const SAY = [["rhein-main rhein main rheinmain rhine-main", "Frankfurt", 50], ["ruhrgebiet ruhrpott ruhr area", "Essen", 50], ["raum stuttgart großraum stuttgart region stuttgart", "Stuttgart", 50], ["raum münchen großraum münchen oberbayern", "Munich", 50], ["raum köln rheinland", "Cologne", 50], ["raum hamburg", "Hamburg", 50], ["raum berlin", "Berlin", 50], ["rhein-neckar rhein neckar", "Mannheim", 50],
  ["süddeutschland southern germany", [1, 2]], ["norddeutschland northern germany", [3, 4, 6, 10, 12]], ["ostdeutschland eastern germany", [11, 12, 13, 14, 15, 16]]];
export const POPULAR = ["Munich", "Hamburg", "Frankfurt", "Berlin", "Stuttgart", "Düsseldorf", "Cologne", "Leipzig"], KM = { step: 10, max: 100, start: 30 };

const low = (s) => String(s ?? "").toLowerCase().trim(), padded = (s) => " " + low(s) + " ";
export const areaOf = (f) => Object.keys(AREAS).find((a) => AREAS[a][1].includes(f));
export const empty = () => ({ areas: [], fields: [], words: [], entry: [], places: [], remote: true, no: [], hide: [], skip: [], like: [], wish: "" });

// ---------- Auswahl ----------
export const ownFields = (s, a) => AREAS[a][1].filter((f) => s.fields.includes(f));
/** Ein Bereich zählt ganz, bis einzelne Fächer darin gewählt sind */
export const wanted = (s) => s.areas.flatMap((a) => { const own = ownFields(s, a); return (own.length ? own : AREAS[a][1]).filter((f) => !s.no.includes(f)); });
const without = (l, x) => l.filter((y) => !x.includes(y));
export function addField(s, f) { const a = areaOf(f); if (!s.areas.includes(a)) s.areas.push(a); if (!s.fields.includes(f)) s.fields.push(f); s.no = without(s.no, [f]); }
export function addArea(s, a) { if (!s.areas.includes(a)) s.areas.push(a); s.fields = without(s.fields, AREAS[a][1]); s.no = without(s.no, AREAS[a][1]); }
export function dropArea(s, a) { s.areas = without(s.areas, [a]); s.fields = without(s.fields, AREAS[a][1]); }
/** Ausschließen nimmt das Fach auch aus der Auswahl. Bleibt vom Bereich nichts übrig, fällt er ganz weg. */
export function exclude(s, fields) {
  for (const f of fields) { if (!s.no.includes(f)) s.no.push(f); s.fields = without(s.fields, [f]); }
  for (const a of [...s.areas]) if (AREAS[a][1].every((f) => s.no.includes(f))) dropArea(s, a);
}
export const isArea = (s, a) => AREAS[a][1].every((f) => s.no.includes(f));
/** Namen der ausgeschlossenen Fächer, ganze Bereiche als ein Name */
export const noNames = (s) => Object.keys(AREAS).flatMap((a) => (isArea(s, a) ? [AREAS[a][0]] : AREAS[a][1].filter((f) => s.no.includes(f)).map((f) => LABEL[f])));
export const wantNames = (s) => [...s.areas.map((a) => { const own = ownFields(s, a); return own.length ? own.map((f) => LABEL[f]).join(", ") : AREAS[a][0]; }), ...s.words];

// ---------- Orte ----------
let at = new Map(); // Name zu [name, lat, lon, Bundesland], kommt vom Server
export const setPlaces = (geo) => { at = new Map(); for (const g of geo ?? []) if (!at.has(g[0])) at.set(g[0], g); };
export const spot = (name) => at.get(name);
/** Bundesland des nächsten bekannten Orts, für die Karte */
export function stateAt(lat, lon) { let best = Infinity, s = 0; const c = Math.cos(lat * Math.PI / 180); for (const g of at.values()) { const d = (g[1] - lat) ** 2 + ((g[2] - lon) * c) ** 2; if (d < best) { best = d; s = g[3]; } } return s; }
// Umlaute wie geschrieben, ohne Punkte oder ausgeschrieben: "Künzelsau", "Kunzelsau", "Kuenzelsau"
const bare = (t) => low(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss"), spelled = (t) => bare(low(t).replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue"));
const named = (n, q, exact) => [low(n), bare(n), spelled(n)].some((x) => (exact ? x === q : x.startsWith(q)));
const km = (a, b) => { const q = Math.PI / 180, x = (b[2] - a[2]) * q * Math.cos((a[1] + b[1]) / 2 * q), y = (b[1] - a[1]) * q; return Math.hypot(x, y) * 6371; };
export const inside = (city, p) => { const g = at.get(city); return p.s ? g?.[3] === p.s : city === p.n || (!!g && at.has(p.n) && km(at.get(p.n), g) <= p.km); };
export const stateName = (s) => STATES[s][0].replace(/ state$/, "");
export const placeName = (p) => (p.s ? stateName(p.s) : p.n + (p.km ? " and " + p.km + " km around" : ""));
/** Ein Umkreis gilt für alle Städte, Bundesländer haben keinen. Ältere Angaben je Stadt: der größte zählt, aufgerundet auf die Schritte des Reglers. */
export const radius = (s) => { const l = s.places.filter((p) => !p.s).map((p) => p.km); return l.length ? Math.min(KM.max, Math.ceil(Math.max(...l) / KM.step) * KM.step) : KM.start; };
export const setRadius = (s, r) => { for (const p of s.places) if (!p.s) p.km = r; };
/** Orte für die Übersicht: höchstens vier Namen, der Umkreis steht getrennt und nur einmal da */
export const placesShort = (list) => { const n = list.map((p) => (p.s ? stateName(p.s) : p.n)); return n.length > 4 ? n.slice(0, 3).join(", ") + " and " + (n.length - 3) + " more" : n.join(", "); };
const samePlace = (a, b) => (a.s ? a.s === b.s : a.n === b.n);
export const addPlaces = (s, list) => { const r = s.places.some((p) => !p.s) ? radius(s) : null; for (const p of list) if (!s.places.some((x) => samePlace(x, p))) s.places.push(p); setRadius(s, r ?? radius(s)); };
const starts = (words, q) => padded(words).includes(" " + q);
/** Vorschläge zu einer Eingabe. Jeder Vorschlag ist eine Liste von Orten, weil "Süddeutschland" zwei Länder sind. */
export function findPlaces(text, exact = false) {
  const q = low(text); if (q.length < 2) return [];
  const hit = (words) => (exact ? padded(words).includes(" " + q + " ") : starts(words, q));
  const say = SAY.filter((x) => hit(x[0])).map((x) => (Array.isArray(x[1]) ? x[1].map((s) => ({ s })) : [{ n: x[1], km: x[2] }]));
  const states = Object.keys(STATES).map(Number).filter((k) => !/ state$/.test(STATES[k][0]) && hit(STATES[k][0] + " " + STATES[k][1])).map((s) => [{ s }]);
  const cities = [...at.keys()].filter((n) => named(n, q, exact) || hit(CITY[n] ?? "")).slice(0, 5).map((n) => [{ n, km: KM.start }]);
  return [...say.filter((l) => l[0].s || !cities.some((c) => c[0].n === l[0].n)), ...states, ...cities].slice(0, 6);
}

// ---------- Freitext verstehen ----------
/** Fächer zu einem Suchwort: ganze Bereiche zuerst, dann einzelne Fächer. [{ a }] oder [{ f }] */
export function findFields(text) {
  const q = low(text); if (q.length < 2) return [];
  const a = Object.keys(AREAS).filter((k) => starts(AREAS[k][0] + " " + (WHOLE[k] ?? ""), q)).map((k) => ({ a: k }));
  const f = Object.keys(F).filter((k) => starts(F[k][0] + " " + F[k][1], q.length > 9 ? q.slice(0, 9) : q)).map((k) => ({ f: k }));
  return [...a.slice(0, 2), ...f].slice(0, 5);
}
const NOISE = /\b(trainees?|traineeprogramm\w*|traineestellen?|graduates?|junior|programm?e?s?|absolvent\w*|berufseinsteiger\w*|berufseinstieg|einsteiger|entry level|jobs?|stellen?|positionen?|rollen?|roles?|bereich|im|in der|in|als|for|as|pure|rein\w*|bitte|gerne?|m\/w\/d)\b/g;
/** Eine Angabe wie "Trainee Controlling" als Fächer. Leer, wenn die App sie nicht kennt. */
export function fieldsOf(phrase) {
  const q = low(phrase).replace(NOISE, " ").replace(/\s+/g, " ").trim(); if (!q) return [];
  const exact = Object.keys(WHOLE).find((a) => padded(WHOLE[a]).includes(" " + q + " ")) ?? Object.keys(AREAS).find((a) => low(AREAS[a][0]) === q);
  if (exact) return AREAS[exact][1];
  const has = (w) => Object.keys(F).find((f) => low(F[f][0]) === w || padded(F[f][1]).includes(" " + w + " ")), whole = has(q);
  if (whole) return [whole];
  const word = q.split(" ").filter((w) => w.length > 3 && !/^(manage(r|ment)|services|business)$/.test(w)).map(has).find(Boolean);
  return word ? [word] : [];
}
const NEG = /(^|\s)(keine?n?|nicht|ohne|no|not|without)(?=\s)/i;
const pieces = (t) => String(t ?? "").split(/[,;\n]|\.\s|\s(?:und|and|oder|or)\s/).map((x) => x.trim()).filter(Boolean);
/** Was im freien Feld als Ausschluss gemeint ist: "kein Vertrieb" */
export const unwanted = (text) => pieces(text).filter((x) => NEG.test(x)).map((x) => ({ text: x, fields: fieldsOf(x.replace(NEG, " ")) })).filter((x) => x.fields.length);

// ---------- Alte Freitexte übernehmen ----------
/** Angaben aus den früheren Feldern als Auswahl. Was die App nicht zuordnen kann, bleibt als Wort oder Wunsch stehen, nichts geht verloren. */
export function fromText(old) {
  const s = empty(), wish = [], t = (k) => String(old?.[k] ?? "").trim();
  for (const x of pieces(t("roles").replace(/\s\/\s|\//g, ","))) {
    const f = fieldsOf(x), a = f.length > 1 && areaOf(f[0]);
    if (a) addArea(s, a); else if (f.length) { if (!s.areas.includes(areaOf(f[0])) || ownFields(s, areaOf(f[0])).length) addField(s, f[0]); }
    else { const w = x.toLowerCase().replace(NOISE, " ").replace(/\s+/g, " ").trim(); if (w && x.length <= 40) { if (!s.words.includes(x)) s.words.push(x); } else if (w) wish.push(x); }
  }
  if (/trainee|graduate/i.test(t("roles"))) wish.push("trainee programmes preferred");
  for (const x of pieces(t("locations").replace(/\s\/\s|\//g, ","))) {
    const name = x.replace(/\b(raum|remote|germany|deutschland|deutschlandweit|bundesweit|überall|anywhere|ganz|in|or|oder|und|and|um|area)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (!name) continue;
    const hit = findPlaces(x, true)[0] ?? findPlaces(name, true)[0];
    if (hit) addPlaces(s, hit); else wish.push("place " + x);
  }
  if (t("industries")) wish.push("industries and companies " + t("industries"));
  if (t("mode")) wish.push({ "vor Ort": "on site", hybrid: "hybrid work", remote: "remote work" }[t("mode")] ?? t("mode"));
  if (t("notes")) wish.push(t("notes"));
  s.wish = wish.join(", ").slice(0, 1000);
  for (const u of unwanted(t("notes"))) exclude(s, u.fields);
  return s;
}
/** Dieselben Angaben als Text, für die KI (Anschreiben, Assistent) und für die Haupt-App, solange sie noch die alten Felder hat */
export function toText(s) {
  return {
    roles: [...wantNames(s), ...s.entry.map((e) => ENTRY[e])].join(", "), industries: "", mode: "",
    locations: [...s.places.map(placeName), ...(s.places.length && s.remote ? ["remote"] : [])].join(", "),
    notes: [...noNames(s).map((n) => "no " + n), ...s.hide.map((c) => "not " + c), s.wish.trim()].filter(Boolean).join(", "),
  };
}

/** So liegt die Auswahl in meta/profile, search: als Text, als pick und mit einer Kopie der früheren Freitexte */
export function toSearch(s, old = {}, start = old.start ?? "") {
  const kept = old.before ?? (old.pick ? null : Object.fromEntries(["roles", "industries", "locations", "mode", "notes"].filter((k) => old[k]).map((k) => [k, old[k]])));
  return { ...toText(s), start: start.trim(), pick: s, ...(kept && Object.keys(kept).length ? { before: kept } : {}) };
}

// ---------- Stellen ----------
// Stelle in Kurzform vom Server: [id, Titel, Firma, Orte, Fach, Einstieg, remote]
export const fits = (j, s) => {
  if (s.skip.includes(String(j[0])) || s.hide.includes(j[2]) || s.no.includes(j[4])) return "";
  if (s.entry.length && !s.entry.includes(j[5])) return "";
  if (s.places.length && j[3].length && !j[3].some((c) => s.places.some((p) => inside(c, p))) && !(s.remote && j[6])) return "";
  if (!s.areas.length && !s.words.length) return "open";
  if (wanted(s).includes(j[4])) return "field";
  if (s.words.some((w) => low(j[1]).includes(low(w)))) return "word";
  return j[4] === "rot" && s.areas.length ? "rot" : "";
};
/** Passende Stellen. Die Bereiche wechseln sich ab, damit keiner die anderen verdrängt, Rotation kommt zuletzt. */
export function found(jobs, s) {
  const n = {}, here = (j) => (s.places.length && j[3].some((c) => s.places.some((p) => inside(c, p))) ? 0 : 1);
  return jobs.map((j) => ({ j, how: fits(j, s) })).filter((x) => x.how).sort((a, b) => here(a.j) - here(b.j))
    .map((x) => { const k = x.how === "field" ? areaOf(x.j[4]) : x.how; n[k] = (n[k] ?? 0) + 1; return { j: x.j, at: n[k] + (x.how === "rot" ? 1e6 : 0) }; }).sort((a, b) => a.at - b.at).map((x) => x.j);
}
