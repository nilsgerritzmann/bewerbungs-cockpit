// Bewertet gemeinsam gespeicherte Stellen für einen Nutzer, ohne KI. Reine Rechenlogik ohne Deno und Netz, damit die Tests sie laden können.
// Eingabe sind die Merkmale, die die Jobquelle mitliefert, und die Wünsche aus dem Profil. Ergebnis ist ein Score von 0 bis 100 mit Begründung.

import { AREAS, areaOf, type Field, fieldOf, isIntern, isTrainee, LABEL, topicField } from "./fields.ts";
import { cityKey, km, placeOf, plain } from "./geo.ts";
import { found, foundStudies, weightOf } from "./terms.ts";
import { fits, placesIn, type PickedPlace, type Search, wanted } from "./searchrules.ts";

export type Job = {
  id: string | number; title: string; company: string; cities?: string[] | null; topics?: string[] | null; skills?: string[] | null;
  education?: string[] | null; language?: string | null; level?: string | null; arrangement?: string | null; requirements?: string | null;
  tasks?: string | null; posted?: string | null; until?: string | null;
};
export type Prefs = {
  tracks: Field[]; cities?: string[]; degree?: "bachelor" | "master" | ""; languages?: string[];
  /** Kenntnisse und Studienfächer aus dem CV, in den festen Begriffen aus terms.ts */
  terms?: string[]; studies?: string[];
  /** Auswahl des Nutzers. Ist sie da, filtert sie hart und tracks folgt aus ihr. Ohne sie hat die KI Freitexte gelesen. */
  pick?: Search | null;
};
export type Match = { score: number; track: Field | "rot" | ""; pro: string[]; con: string[] };

// Titel, die unter Trainee laufen, für Hochschulabsolventen im Büro aber nicht gemeint sind
const OUT = /filial|kaufmann -frau|kaufmann frau|kauffrau|residenzleitung|pflege|einrichtungsleit|mechanic\b|mechanik|mechatronike|servicetechnik|verkaeufer|area ?manager|shift manager|agenturpartner|finanzvertrieb|tierarzt|rooms division|fachinformatiker|kaeltetechnik|store manag|ausbildung|auszubild|werkstudent|schuelerpraktik|(industrie|buero|aussenhandels)kaufmann|fachwirt|objektbetreuer|zum operator|location management|management candidate|zusteller|postbote|kurier|\bfahrer|kraftfahr|lagerist|lagermitarbeit|lagerhelfer|kommissionier|monteur|elektroniker\b|elektriker|maschinenbedien|anlagenfuehrer|produktionsmitarbeit|produktionshelf|schweisser|schlosser|kassier|servicekraft|reinigungskraft|flugbegleit|cabin crew/;
/** Verlangte Sprachen aus dem kurzen Anforderungstext und der Sprache der Anzeige */
function needs(j: Job): string[] {
  const r = plain(j.requirements), out = new Set<string>();
  for (const s of ["german", "english", "french", "spanish", "italian", "dutch"]) if (new RegExp(`\\b${s}\\b`).test(r)) out.add(s);
  if (j.language) out.add(plain(j.language));
  return [...out];
}

// Die Ortserkennung der Quelle macht aus "Deutschland" manchmal das österreichische Deutschlandsberg. Ein ganzes Bundesland ist kein Ort, die Stelle gilt dann als ohne Ortsangabe
export const realPlaces = (j: Pick<Job, "cities">) => (j.cities ?? []).filter((c) => c !== "Deutschlandsberg" && !/^DE - |^(North Rhine-Westphalia|Baden-Württemberg|Rhineland-Palatinate|Lower Saxony|Bavaria|Bayern|Hesse|Hessen|Saxony|Saxony-Anhalt|Thuringia)$/.test(c));
const areasOf = (f: Field[]) => [...new Set(f.map(areaOf))];
/** Wunschort selbst oder der nächste Ort im Umkreis mit Entfernung */
function near(hit: string[], wish: PickedPlace[]): string {
  const same = hit.find((c) => wish.some((w) => "n" in w && cityKey(w.n) === cityKey(c)));
  if (same) return `In ${same}`;
  const far = hit.flatMap((c) => wish.flatMap((w) => { const a = placeOf(c), b = "n" in w && placeOf(w.n); return a && b ? [[c, w.n, Math.round(km(a, b))] as const] : []; })).sort((a, b) => a[2] - b[2])[0];
  return far ? `In ${far[0]}, ${far[2]} km from ${far[1]}` : `In ${hit[0]}`;
}
/** Titel und Stufen, die für Hochschulabsolventen nicht gemeint sind */
export const suitable = (j: Pick<Job, "title" | "level">) => !OUT.test(plain(j.title)) && !(j.level && !/^0/.test(j.level));

const both = (l: string[]) => l.join(", ").replace(/, ([^,]*)$/, " and $1");
type Asked = { terms: string[]; studies: string[] };
const asked = new WeakMap<Job, Asked>();
/** Was die Stelle verlangt, in festen Begriffen */
export function asks(j: Job): Asked {
  let a = asked.get(j);
  if (!a) asked.set(j, a = { terms: found([j.title, ...(j.skills ?? []), j.requirements, j.tasks].filter(Boolean).join("\n"), 14), studies: foundStudies(j.requirements) });
  return a;
}
/** Ab hier heißt eine Stelle "Strong match" und "Good match". Dieselben Grenzen stehen in web/js/features/radar.js. */
export const STRONG = 85, GOOD = 70;

/** null heißt: nicht zeigen. Das entscheidet nur die Auswahl des Nutzers. Der CV hebt oder senkt die Bewertung, blendet aber nichts aus.
 * Punkte: Fach 36, Ort 20, Kenntnisse 22, Studienfach 6, Einstieg 8, Abschluss 8. */
export function matchJob(j: Job, p: Prefs): Match | null {
  const t = plain(j.title);
  if (!suitable(j)) return null;
  const pro: string[] = [], con: string[] = [];
  const places = realPlaces(j), { field, by } = fieldOf(j), pick = p.pick, tracks = pick ? wanted(pick) : p.tracks;
  const how = pick ? fits({ ...j, cities: places }, field, pick) : !tracks.length ? "open" : tracks.includes(field as Field) ? "field" : field === "rot" ? "rot" : "";
  if (!how) return null;
  let score = { field: by === "title" ? 36 : 29, word: 33, rot: 24, open: 24 }[how];
  if (how === "field") pro.push(LABEL[field as Field]);
  if (how === "word") pro.push("Your own words are in the title");
  if (how === "rot") pro.push("Rotation across areas");
  if (how === "field" && by === "title" && areaOf(field) !== "corp") { // Die Themen der Quelle bestätigen den Titel oder zeigen, dass der Kern ein anderer ist
    const about = (j.topics ?? []).map(topicField).filter((x): x is Field => !!x).slice(0, 3).map(areaOf), at = about.indexOf(areaOf(field));
    if (about.length && at < 0) { score -= 10; con.push(`Mostly about ${AREAS[about[0]!][0]}`); } else if (at > 0) score -= 3;
  }
  score -= 2 * Math.min(2, Math.max(0, areasOf(tracks).indexOf(areaOf(field)))); // die Bereiche stehen in der Reihenfolge der Wichtigkeit

  if (field && pick?.like.some((x) => fieldOf({ title: x }).field === field)) score += 3; // "Would you apply here" mit Ja beantwortet

  // Kenntnisse: Wie viel von dem, was die Stelle verlangt, steht im CV
  const cv = p.terms ?? [], a = asks(j), same = a.terms.filter((x) => cv.includes(x)), sum = (l: string[]) => l.reduce((n, x) => n + weightOf(x), 0);
  if (!cv.length || !a.terms.length) score += 9; // nichts zu vergleichen
  else score += Math.round(22 * Math.min(1, sum(same) / Math.min(4, Math.max(2, sum(a.terms) * 0.6))));
  if (same.length) pro.push(`Your CV shows ${both([...same].sort((x, y) => weightOf(y) - weightOf(x)).slice(0, 3))}`);
  const study = p.studies ?? [];
  if (!study.length || !a.studies.length) score += 3;
  else if (a.studies.some((x) => study.includes(x))) { score += 6; pro.push("Your degree subject fits"); }

  const wish: PickedPlace[] = pick ? pick.places : (p.cities ?? []).map((n) => ({ n, km: placeOf(n) ? 25 : 0 })), hit = placesIn(places, wish);
  if (!wish.length) score += 19; // überall ist recht
  else if (hit.length) { score += 20; pro.push(near(hit, wish)); }
  else if (/remote/i.test(j.arrangement ?? "")) { score += 14; pro.push("Remote possible"); }
  else if (!places.length) { score += 8; con.push("Location not stated"); }
  else con.push(`Only in ${places.slice(0, 2).join(" and ")}`);

  if (isIntern(j.title)) { score += 5; pro.push("Internship"); }
  else if (isTrainee(j.title)) { score += 8; pro.push("Programme for graduates"); }
  else if (/junior|associate/.test(t)) { score += 7; pro.push("Entry level"); }
  else score += 3;

  const ed = (j.education ?? []).join(" ");
  if (!ed || !p.degree) score += 5;
  else if (/bachelor/.test(ed)) score += 8;
  else if (/postgraduate/.test(ed)) { if (p.degree === "master") score += 8; else { score -= 6; con.unshift("Asks for a master's degree"); } }
  else { score -= 8; con.push("No degree needed"); }
  if (p.degree && /quereinst/.test(t)) { score -= 8; con.push("Also open to career changers"); }

  const langs = (p.languages ?? []).map(plain);
  if (langs.length) for (const l of needs(j)) if (!langs.includes(l)) { score -= l === "german" || l === "english" ? 20 : 6; con.unshift(`Asks for ${l[0].toUpperCase()}${l.slice(1)}`); }
  const miss = a.terms.filter((x) => !cv.includes(x) && weightOf(x) === 1);
  if (cv.length && miss.length && con.length < 2) con.push(`Also asks for ${both(miss.slice(0, 2))}`);
  if (!cv.length) score = Math.min(score, STRONG - 1); // ohne CV wäre "Strong match" geraten
  return { score: Math.max(0, Math.min(100, score)), track: field, pro, con };
}

// Firmenname ohne Rechtsform, damit "EVEX Group" und "EVEX Group GmbH" als eine Firma zählen
const brand = (s: string) => plain(s).replace(/ (gmbh|ag|se|kg|kgaa|mbh|ltd|inc|plc|co kg|ev)\b.*$/, "");
export const titleKey = (j: { title: string; company: string }) => brand(j.company) + "|" + plain(String(j.title).replace(/\([^)]*\)/g, " ").replace(/\b20\d\d\b/g, " "));

const age = (iso: string | null | undefined, now: number) => (iso ? (now - Date.parse(iso)) / 864e5 : NaN);
/** Frische zählt nur für die Reihenfolge: neu geschaltet oder bald zu Ende */
export function freshness(j: Pick<Job, "posted" | "until">, now = Date.now()): number {
  const d = age(j.posted, now), left = -age(j.until, now);
  return (d <= 4 ? 4 : d <= 10 ? 2 : d > 45 ? -2 : 0) + (left >= 0 && left <= 10 ? 2 : 0);
}
/** Alle passenden Stellen, beste zuerst. Gleiche Anzeigen derselben Firma stehen nur einmal da (die mit dem besten Ort).
 * Ab der vierten Stelle einer Firma rutschen weitere nach hinten, damit keine Firma die Liste füllt. */
export function rank<T extends Job>(jobs: T[], p: Prefs, { limit = 500, now = Date.now() } = {}): (Match & { job: T })[] {
  const best = new Map<string, Match & { job: T }>();
  for (const job of jobs) {
    const m = matchJob(job, p);
    if (!m) continue;
    const k = titleKey(job), old = best.get(k);
    if (!old || m.score > old.score) best.set(k, { ...m, job });
  }
  // Manche Firmen schalten dieselbe Stelle auf Deutsch und Englisch: gleiche Orte, gleiche Themen, andere Sprache
  const twins = new Map<string, string>();
  const twin = ({ job }: { job: T }) => {
    const k = [brand(job.company), [...(job.cities ?? [])].sort().join(), fieldOf(job).field || plain(job.title), (job.topics ?? [])[0] ?? ""].join("|"), l = plain(job.language), old = twins.get(k);
    if (old === undefined) twins.set(k, l);
    return !!(job.cities ?? []).length && !!old && !!l && old !== l;
  };
  const seen = new Map<string, number>(), by = (a: { at: number; job: T }, b: { at: number; job: T }) => b.at - a.at || String(a.job.id).localeCompare(String(b.job.id));
  return [...best.values()].map((m) => ({ ...m, at: m.score + freshness(m.job, now) })).sort(by).filter((m) => !twin(m))
    .map((m) => { const k = brand(m.job.company), n = seen.get(k) ?? 0; seen.set(k, n + 1); return { ...m, at: m.at - 8 * Math.max(0, n - 2) }; }).sort(by).slice(0, limit).map(({ at: _, ...m }) => m as Match & { job: T });
}

/** Datensatz der Quelle (Fantastic.jobs über Apify) in das eigene Format. Namen von Ansprechpartnern bleiben bewusst weg. */
export function fromFeed(x: any): Job {
  return {
    id: x.id, title: String(x.title ?? "").trim(), company: String(x.organization ?? "").trim(), cities: x.cities_derived ?? [], topics: x.ai_taxonomies_a ?? [], skills: x.ai_key_skills ?? [],
    education: x.ai_education ?? [], language: x.ai_job_language ?? "", level: x.ai_experience_level ?? "", arrangement: x.ai_work_arrangement ?? "", requirements: x.ai_requirements_summary ?? "",
  };
}
