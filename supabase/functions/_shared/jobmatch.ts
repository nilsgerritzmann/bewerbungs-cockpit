// Bewertet gemeinsam gespeicherte Stellen für einen Nutzer, ohne KI. Reine Rechenlogik ohne Deno und Netz, damit die Tests sie laden können.
// Eingabe sind die Merkmale, die die Jobquelle mitliefert, und die Wünsche aus dem Profil. Ergebnis ist ein Score von 0 bis 100 mit Begründung.

export type Job = {
  id: string | number; title: string; company: string; cities?: string[] | null; topics?: string[] | null; skills?: string[] | null;
  education?: string[] | null; language?: string | null; level?: string | null; arrangement?: string | null; requirements?: string | null;
};
export type Track = "consulting" | "finance" | "tech" | "operations" | "marketing" | "sales" | "hr" | "engineering";
export type Prefs = {
  tracks: Track[]; cities?: string[]; degree?: "bachelor" | "master" | ""; languages?: string[]; skills?: string[]; trainee?: boolean;
};
export type Match = { score: number; track: Track | ""; pro: string[]; con: string[] };

const plain = (s: unknown) => String(s ?? "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Die Quelle mischt englische und deutsche Ortsnamen
const CITY: Record<string, string> = { munich: "muenchen", cologne: "koeln", dusseldorf: "duesseldorf", nuremberg: "nuernberg", hanover: "hannover", munster: "muenster", brunswick: "braunschweig" };
export const cityKey = (s: unknown) => { const p = plain(s).replace(/ (am main|a m|im breisgau|am rhein|main)$/, ""); return CITY[p] ?? p; };

// Titel, die unter Trainee laufen, für Hochschulabsolventen im Büro aber nicht gemeint sind
const OUT = /filial|kaufmann -frau|kaufmann frau|kauffrau|residenzleitung|pflege|einrichtungsleit|mechanic|mechatronik|servicetechnik|verkaeufer|area ?manager|shift manager|agenturpartner|finanzvertrieb|tierarzt|sozialarbeit|rooms division|fachinformatiker|kaeltetechnik|store manag|bauleit|ausbildung|werkstudent|praktik|intern(ship)?\b/;
// Titel nennt das Fach am zuverlässigsten. Die Reihenfolge entscheidet, wenn mehrere passen.
const TITLE: [Track, RegExp][] = [
  ["hr", /\bhr\b|human resources|people culture|recruit|talent acquisition|personal(wesen|entwicklung)/],
  ["marketing", /marketing|public relations|\bpr\b|media|content|copywrit|art direct|social media|kommunikation|creator/],
  ["sales", /vertrieb|sales|account manage|key account|business development/],
  ["consulting", /consult|beratung|advisory|strateg|transformation/],
  ["finance", /financ|finanz|controlling|treasury|audit|assurance|accounting|kredit|bank|risik|\btax\b|steuer|aktuar|kapitalmaerkte|revision|depot|deal|transaction/],
  ["operations", /logisti|supply chain|einkauf|procurement|operations|produktion|purchas|manufactur/],
  ["tech", /\bit\b|software|data|cloud|security|digital|\bai\b|\bki\b|\bsap\b|informati/],
  ["engineering", /engineer|elektro|technik|technisch|ingenieur|hochbau|energie/],
];
const TOPIC: Record<string, Track> = {
  Consulting: "consulting", "Finance & Accounting": "finance", Technology: "tech", Software: "tech", "Data & Analytics": "tech", Logistics: "operations", Manufacturing: "operations",
  Marketing: "marketing", "Creative & Media": "marketing", Sales: "sales", "Human Resources": "hr", Engineering: "engineering", Energy: "engineering", Construction: "engineering",
};
const LABEL: Record<Track, string> = { consulting: "Consulting", finance: "Finance", tech: "IT and data", operations: "Operations", marketing: "Marketing", sales: "Sales", hr: "HR", engineering: "Engineering" };

/** Fachrichtungen der Stelle: aus dem Titel (sicher) und aus den Themen der Quelle (ungefähr) */
export function tracksOf(j: Job): { title: Track[]; topic: Track[] } {
  const t = plain(j.title);
  const title = TITLE.filter(([, r]) => r.test(t)).map(([k]) => k);
  const topic = [...new Set((j.topics ?? []).map((x) => TOPIC[x]).filter(Boolean))];
  return { title, topic };
}

const isTrainee = (t: string) => /trainee|graduate|absolvent|berufseinstieg|berufseinsteiger/.test(t);

/** Verlangte Sprachen aus dem kurzen Anforderungstext und der Sprache der Anzeige */
function needs(j: Job): string[] {
  const r = plain(j.requirements), out = new Set<string>();
  for (const s of ["german", "english", "french", "spanish", "italian", "dutch"]) if (new RegExp(`\\b${s}\\b`).test(r)) out.add(s);
  if (j.language) out.add(plain(j.language));
  return [...out];
}

/** null heißt: Diese Stelle gar nicht zeigen. */
export function matchJob(j: Job, p: Prefs): Match | null {
  const t = plain(j.title);
  if (OUT.test(t) || (j.level && !/^0/.test(j.level))) return null;
  const pro: string[] = [], con: string[] = [];
  const langs = (p.languages ?? []).map(plain);
  if (langs.length) for (const l of needs(j)) if (!langs.includes(l)) { if (l === "german" || l === "english") return null; con.push(`Asks for ${l[0].toUpperCase()}${l.slice(1)}`); }

  // Die Ortserkennung der Quelle macht aus "Deutschland" manchmal das österreichische Deutschlandsberg
  const places = (j.cities ?? []).filter((c) => c !== "Deutschlandsberg");
  const own = tracksOf(j), want = (list: Track[]) => p.tracks.find((k) => list.includes(k));
  const byTitle = want(own.title), byTopic = want(own.topic);
  let score = 0, track: Track | "" = "";
  if (!p.tracks.length) { score += 25; track = own.title[0] ?? own.topic[0] ?? ""; }
  else if (byTitle) { score += 40; track = byTitle; pro.push(LABEL[byTitle]); }
  else if (byTopic) { score += own.title.length ? 12 : 26; track = byTopic; if (!own.title.length) pro.push(`Touches ${LABEL[byTopic]}`); else con.push(`Mainly ${LABEL[own.title[0]]}`); }
  else return null;

  // "Junior Consultant Media" passt zu Consulting, ist im Kern aber Marketing
  const other = own.title.find((k) => (["marketing", "hr", "engineering", "sales"] as Track[]).includes(k));
  if (byTitle && other && !p.tracks.includes(other)) { score -= 12; con.push(`Partly ${LABEL[other]}`); }

  const cities = places.map(cityKey), wish = (p.cities ?? []).map(cityKey).filter(Boolean);
  const hit = wish.length ? places.find((c) => wish.includes(cityKey(c))) : undefined;
  if (!wish.length) score += 12;
  else if (hit) { score += 25; pro.push(`In ${hit}`); }
  else if (/remote/i.test(j.arrangement ?? "")) { score += 15; pro.push("Remote possible"); }
  else if (!cities.length) { score += 10; con.push("Location not stated"); }
  else con.push(`Only in ${places.slice(0, 2).join(" and ")}`);

  if (isTrainee(t)) { score += p.trainee === false ? 6 : 12; pro.push("Programme for graduates"); }
  else if (/junior|associate/.test(t)) { score += p.trainee ? 7 : 10; pro.push("Entry level"); }

  const ed = (j.education ?? []).join(" ");
  if (!ed || !p.degree) score += 6;
  else if (/bachelor/.test(ed)) score += 10;
  else if (/postgraduate/.test(ed)) { if (p.degree === "master") score += 10; else con.push("Asks for a master's degree"); }
  else con.push("No degree needed");

  const mine = (p.skills ?? []).map(plain).filter(Boolean), theirs = (j.skills ?? []).map((s) => [s, plain(s)] as const);
  const same = theirs.filter(([, s]) => mine.some((m) => s === m || ` ${s} `.includes(` ${m} `)));
  score += Math.min(13, same.length * 5);
  if (same.length) pro.push(`Matches ${same.slice(0, 3).map(([s]) => s).join(", ")}`);
  return { score: Math.min(100, score), track, pro, con };
}

// Firmenname ohne Rechtsform, damit "EVEX Group" und "EVEX Group GmbH" als eine Firma zählen
const brand = (s: string) => plain(s).replace(/ (gmbh|ag|se|kg|kgaa|mbh|ltd|inc|plc|co kg|ev)\b.*$/, "");
const titleKey = (j: Job) => brand(j.company) + "|" + plain(String(j.title).replace(/\([^)]*\)/g, " ").replace(/\b20\d\d\b/g, " "));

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
  return [...best.values()].sort((a, b) => b.score - a.score || String(a.job.id).localeCompare(String(b.job.id))).filter((m) => {
    const k = brand(m.job.company), n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return n < perCompany;
  }).slice(0, limit);
}

/** Datensatz der Quelle (Fantastic.jobs über Apify) in das eigene Format. Namen von Ansprechpartnern bleiben bewusst weg. */
export function fromFeed(x: any): Job {
  return {
    id: x.id, title: String(x.title ?? "").trim(), company: String(x.organization ?? "").trim(), cities: x.cities_derived ?? [], topics: x.ai_taxonomies_a ?? [], skills: x.ai_key_skills ?? [],
    education: x.ai_education ?? [], language: x.ai_job_language ?? "", level: x.ai_experience_level ?? "", arrangement: x.ai_work_arrangement ?? "", requirements: x.ai_requirements_summary ?? "",
  };
}
