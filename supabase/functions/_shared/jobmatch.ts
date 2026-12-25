// Bewertet gemeinsam gespeicherte Stellen für einen Nutzer, ohne KI. Reine Rechenlogik ohne Deno und Netz, damit die Tests sie laden können.
// Eingabe sind die Merkmale, die die Jobquelle mitliefert, und die Wünsche aus dem Profil. Ergebnis ist ein Score von 0 bis 100 mit Begründung.

import { AREAS, areaOf, type Field, fieldOf, isTrainee, LABEL, topicField } from "./fields.ts";
import { cityKey, km, placeOf, plain } from "./geo.ts";
import { fits, placesIn, type PickedPlace, type Search, wanted } from "./searchrules.ts";

export type Job = {
  id: string | number; title: string; company: string; cities?: string[] | null; topics?: string[] | null; skills?: string[] | null;
  education?: string[] | null; language?: string | null; level?: string | null; arrangement?: string | null; requirements?: string | null;
};
export type Prefs = {
  tracks: Field[]; cities?: string[]; degree?: "bachelor" | "master" | ""; languages?: string[]; skills?: string[]; trainee?: boolean;
  /** Auswahl des Nutzers. Ist sie da, filtert sie hart und tracks folgt aus ihr. Ohne sie hat die KI Freitexte gelesen. */
  pick?: Search | null;
};
export type Match = { score: number; track: Field | "rot" | ""; pro: string[]; con: string[] };

// Titel, die unter Trainee laufen, für Hochschulabsolventen im Büro aber nicht gemeint sind
const OUT = /filial|kaufmann -frau|kaufmann frau|kauffrau|residenzleitung|pflege|einrichtungsleit|mechanic\b|mechanik|mechatronike|servicetechnik|verkaeufer|area ?manager|shift manager|agenturpartner|finanzvertrieb|tierarzt|rooms division|fachinformatiker|kaeltetechnik|store manag|ausbildung|auszubild|werkstudent|praktik|intern(ship)?\b|(industrie|buero|aussenhandels)kaufmann|fachwirt|objektbetreuer|zum operator|location management|management candidate/;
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

/** null heißt: Diese Stelle gar nicht zeigen. */
export function matchJob(j: Job, p: Prefs): Match | null {
  const t = plain(j.title);
  if (!suitable(j)) return null;
  const pro: string[] = [], con: string[] = [];
  const langs = (p.languages ?? []).map(plain);
  if (langs.length) for (const l of needs(j)) if (!langs.includes(l)) { if (l === "german" || l === "english") return null; con.push(`Asks for ${l[0].toUpperCase()}${l.slice(1)}`); }

  const places = realPlaces(j), { field, by } = fieldOf(j), pick = p.pick, tracks = pick ? wanted(pick) : p.tracks;
  const how = pick ? fits({ ...j, cities: places }, field, pick) : !tracks.length ? "open" : tracks.includes(field as Field) ? "field" : field === "rot" ? "rot" : "";
  if (!how) return null;
  let score = { field: by === "title" ? 45 : 34, word: 40, rot: 26, open: 25 }[how];
  if (how === "field") pro.push(LABEL[field as Field]);
  if (how === "word") pro.push("Your own words are in the title");
  if (how === "rot") pro.push("Rotation across areas");
  if (how === "field" && by === "title" && areaOf(field) !== "corp") { // Die Themen der Quelle bestätigen den Titel oder zeigen, dass der Kern ein anderer ist
    const about = (j.topics ?? []).map(topicField).filter((x): x is Field => !!x).slice(0, 3).map(areaOf), at = about.indexOf(areaOf(field));
    if (about.length && at < 0) { score -= 12; con.push(`Mostly about ${AREAS[about[0]!][0]}`); } else if (at > 0) score -= 4;
  }
  score -= 3 * Math.min(2, Math.max(0, areasOf(tracks).indexOf(areaOf(field)))); // die Bereiche stehen in der Reihenfolge der Wichtigkeit

  const wish: PickedPlace[] = pick ? pick.places : (p.cities ?? []).map((n) => ({ n, km: placeOf(n) ? 25 : 0 })), hit = placesIn(places, wish);
  if (!wish.length) score += 12;
  else if (hit.length) { score += 25; pro.push(near(hit, wish)); }
  else if (/remote/i.test(j.arrangement ?? "")) { score += 15; pro.push("Remote possible"); }
  else if (!places.length) { score += 10; con.push("Location not stated"); }
  else con.push(`Only in ${places.slice(0, 2).join(" and ")}`);

  if (isTrainee(j.title)) { score += p.trainee === false ? 6 : 12; pro.push("Programme for graduates"); }
  else if (/junior|associate/.test(t)) { score += p.trainee ? 7 : 10; pro.push("Entry level"); }

  const ed = (j.education ?? []).join(" ");
  if (!ed || !p.degree) score += 6;
  else if (/bachelor/.test(ed)) score += 10;
  else if (/postgraduate/.test(ed)) { if (p.degree === "master") score += 10; else con.push("Asks for a master's degree"); }
  else { score -= 8; con.push("No degree needed"); }
  if (p.degree && /quereinst/.test(t)) { score -= 8; con.push("Also open to career changers"); }

  const mine = (p.skills ?? []).map(plain).filter(Boolean), theirs = (j.skills ?? []).map((s) => [s, plain(s)] as const);
  const same = theirs.filter(([, s]) => mine.some((m) => s === m || ` ${s} `.includes(` ${m} `)));
  score += Math.min(13, same.length * 5);
  if (same.length) pro.push(`Matches ${same.slice(0, 3).map(([s]) => s).join(", ")}`);
  return { score: Math.max(0, Math.min(100, score)), track: field, pro, con };
}

// Firmenname ohne Rechtsform, damit "EVEX Group" und "EVEX Group GmbH" als eine Firma zählen
const brand = (s: string) => plain(s).replace(/ (gmbh|ag|se|kg|kgaa|mbh|ltd|inc|plc|co kg|ev)\b.*$/, "");
export const titleKey = (j: { title: string; company: string }) => brand(j.company) + "|" + plain(String(j.title).replace(/\([^)]*\)/g, " ").replace(/\b20\d\d\b/g, " "));

/** Beste Stellen zuerst, gleiche Anzeigen derselben Firma nur einmal (die mit dem besten Ort), höchstens perCompany je Firma. */
export function rank(jobs: Job[], p: Prefs, { limit = 20, min = 45, perCompany = 3 } = {}): (Match & { job: Job })[] {
  const best = new Map<string, Match & { job: Job }>();
  for (const job of jobs) {
    const m = matchJob(job, p);
    if (!m || m.score < min) continue;
    const k = titleKey(job), old = best.get(k);
    if (!old || m.score > old.score) best.set(k, { ...m, job });
  }
  const seen = new Map<string, number>();
  // Manche Firmen schalten dieselbe Stelle auf Deutsch und Englisch: gleiche Orte, gleiche Themen, andere Sprache
  const twins = new Map<string, string>();
  const twin = ({ job }: Match & { job: Job }) => {
    const k = [brand(job.company), [...(job.cities ?? [])].sort().join(), fieldOf(job).field || plain(job.title), (job.topics ?? [])[0] ?? ""].join("|"), l = plain(job.language), old = twins.get(k);
    if (old === undefined) twins.set(k, l);
    return !!(job.cities ?? []).length && !!old && !!l && old !== l;
  };
  const all = [...best.values()].sort((a, b) => b.score - a.score || String(a.job.id).localeCompare(String(b.job.id))).filter((m) => {
    if (twin(m)) return false;
    const k = brand(m.job.company), n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return n < perCompany;
  });
  // Jeder gewählte Bereich bekommt einen Mindestanteil, sonst verdrängt ein häufiger Bereich die anderen ganz
  const areas = areasOf(p.pick ? wanted(p.pick) : p.tracks), share = areas.length > 1 ? Math.max(1, Math.floor(limit / (2 * areas.length))) : 0, sure = new Set<Match>();
  for (const a of areas) for (const m of all.filter((m) => m.track && areaOf(m.track) === a && m.score >= 60).slice(0, share)) sure.add(m);
  // Rotationsprogramme passen immer ein wenig. Mehr als ein Viertel der Plätze bekommen sie nicht.
  let rot = 0;
  const rest = all.filter((m) => !sure.has(m) && (m.track !== "rot" || !areas.length || ++rot <= limit / 4)).slice(0, Math.max(0, limit - sure.size));
  for (const m of rest) sure.add(m);
  return all.filter((m) => sure.has(m)).slice(0, limit);
}

/** Datensatz der Quelle (Fantastic.jobs über Apify) in das eigene Format. Namen von Ansprechpartnern bleiben bewusst weg. */
export function fromFeed(x: any): Job {
  return {
    id: x.id, title: String(x.title ?? "").trim(), company: String(x.organization ?? "").trim(), cities: x.cities_derived ?? [], topics: x.ai_taxonomies_a ?? [], skills: x.ai_key_skills ?? [],
    education: x.ai_education ?? [], language: x.ai_job_language ?? "", level: x.ai_experience_level ?? "", arrangement: x.ai_work_arrangement ?? "", requirements: x.ai_requirements_summary ?? "",
  };
}
