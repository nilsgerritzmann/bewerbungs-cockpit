// Bewertet gemeinsam gespeicherte Stellen für einen Nutzer, ohne KI. Reine Rechenlogik ohne Deno und Netz, damit die Tests sie laden können.
// Eingabe sind die Merkmale, die die Jobquelle mitliefert, und die Wünsche aus dem Profil. Ergebnis ist ein Score von 0 bis 100 mit Begründung.

export type Job = {
  id: string | number; title: string; company: string; cities?: string[] | null; topics?: string[] | null; skills?: string[] | null;
  education?: string[] | null; language?: string | null; level?: string | null; arrangement?: string | null; requirements?: string | null;
};
export type Track = "consulting" | "finance" | "tech" | "operations" | "marketing" | "sales" | "hr" | "engineering";
/** Fachgebiete, für die man meist ein eigenes Studium braucht. Ohne passenden Hintergrund zählt eine solche Stelle deutlich weniger. */
export type Field = "environment" | "health" | "science" | "law" | "construction" | "agriculture";
export type Prefs = {
  tracks: Track[]; fields?: Field[]; cities?: string[]; degree?: "bachelor" | "master" | ""; languages?: string[]; skills?: string[]; trainee?: boolean;
};
export type Match = { score: number; track: Track | ""; pro: string[]; con: string[] };

const plain = (s: unknown) => String(s ?? "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Die Quelle mischt englische und deutsche Ortsnamen
const CITY: Record<string, string> = { munich: "muenchen", cologne: "koeln", dusseldorf: "duesseldorf", nuremberg: "nuernberg", hanover: "hannover", munster: "muenster", brunswick: "braunschweig" };
export const cityKey = (s: unknown) => { const p = plain(s).replace(/ (am main|a m|im breisgau|am rhein|main)$/, ""); return CITY[p] ?? p; };

// Titel, die unter Trainee laufen, für Hochschulabsolventen im Büro aber nicht gemeint sind
const OUT = /filial|kaufmann -frau|kaufmann frau|kauffrau|residenzleitung|pflege|einrichtungsleit|mechanic|mechatronik|servicetechnik|verkaeufer|area ?manager|shift manager|agenturpartner|finanzvertrieb|tierarzt|sozialarbeit|rooms division|fachinformatiker|kaeltetechnik|store manag|bauleit|ausbildung|auszubild|werkstudent|praktik|intern(ship)?\b|(industrie|buero|aussenhandels)kaufmann|fachwirt|objektbetreuer|zum operator|location management|management candidate/;
// Titel nennt das Fach am zuverlässigsten. Die Reihenfolge entscheidet, wenn mehrere passen.
const TITLE: [Track, RegExp][] = [
  ["hr", /\bhr\b|human resources|people culture|recruit|talent acquisition|personal(wesen|entwicklung)/],
  ["marketing", /marketing|public relations|\bpr\b|media|content|copywrit|art direct|social media|kommunikation|creator/],
  ["sales", /vertrieb|sales(?!force)|account manage|key account|business development/],
  ["consulting", /consult|\bberater|(?<!steuer)beratung|advisory/],
  ["finance", /financ|finanz|controll(ing|er)|buchhalt|treasury|audit|assurance|accounting|kredit|bank|risik|\btax\b|steuer|transfer pricing|aktuar|kapitalm(a|ae)rkt|revision|depot|deal|transaction|abrechnung/],
  ["operations", /logisti|supply chain|einkauf|procurement|(?<!security |it )operations|produktion|purchas|manufactur/],
  ["tech", /\bit\b|software|salesforce|microsoft dynamics|data|cloud|security|digital|\bai\b|\bki\b|\bsap\b|informati|(requirements|platform|quality) engineering/],
  ["engineering", /(?<!requirements |platform |quality |data |software )engineer|elektro|(?<!medizin)technik|technisch|ingenieur|hochbau|energie/],
];
// Schwache Wörter für Beratung zählen nur, wenn der Titel sonst kein Fach nennt: "Marketing Strategy" ist Marketing
const WEAK = /strateg|transformation|business analy|prozessmanagement/;
const TOPIC: Record<string, Track> = {
  Consulting: "consulting", "Finance & Accounting": "finance", Technology: "tech", Software: "tech", "Data & Analytics": "tech", Logistics: "operations", Manufacturing: "operations",
  Marketing: "marketing", "Creative & Media": "marketing", Sales: "sales", "Human Resources": "hr", Engineering: "engineering", Energy: "engineering", Construction: "engineering",
};
const PART: Record<Track, number> = { consulting: 0, marketing: 12, hr: 12, engineering: 12, sales: 12, tech: 7, operations: 5, finance: 4 };
const LABEL: Record<Track, string> = { consulting: "Consulting", finance: "Finance", tech: "IT and data", operations: "Operations", marketing: "Marketing", sales: "Sales", hr: "HR", engineering: "Engineering" };

const FIELD: [Field, RegExp, string, string][] = [
  ["environment", /umwelt|natura 2000|flora fauna|\behs\b|\bhse\b|safety services|klimaschutz/, "Environmental & Sustainability", "environmental topics"],
  ["health", /clinical|klinik|pharma|medizin|\bgmp\b/, "Healthcare", "healthcare"],
  ["science", /research development|\brd a\b|biotech|chemie|naturwissenschaft/, "Science & Research", "natural sciences"],
  ["law", /\blegal\b|recht\b|\blaw\b|juris/, "Legal", "law"],
  ["construction", /hochbau|tiefbau|immobilien|real estate|architekt\b/, "Construction", "construction"],
  ["agriculture", /agrar/, "Agriculture", "agriculture"],
];
// Sagen nichts über das Fach
const GENERIC = ["Management & Leadership", "Administrative", "Government & Public Sector", "Customer Service & Support", "Education"];
const topicsOf = (j: Job) => (j.topics ?? []).filter((x) => !GENERIC.includes(x)); // die Quelle nennt das wichtigste Thema zuerst

/** Fachrichtungen der Stelle: aus dem Titel (sicher) und aus den Themen der Quelle (ungefähr) */
export function tracksOf(j: Job): { title: Track[]; topic: Track[] } {
  const t = plain(j.title);
  const title = TITLE.filter(([, r]) => r.test(t)).map(([k]) => k);
  if (!title.length && WEAK.test(t)) title.push("consulting");
  const topic = [...new Set(topicsOf(j).map((x) => TOPIC[x]).filter(Boolean))];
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
  const byTitle = want(own.title), byTopic = want(own.topic.slice(0, 3)), at = (k: Track) => own.topic.indexOf(k);
  let score = 0, track: Track | "" = "";
  if (!p.tracks.length) { score += 25; track = own.title[0] ?? own.topic[0] ?? ""; }
  else if (byTitle) { // Titel und Hauptthema stimmen überein: sicher. Kommt das Fach in den Themen kaum vor, ist es nur ein Wort im Titel
    score += !own.topic.length ? 38 : at(byTitle) === 0 ? 45 : at(byTitle) > 0 && at(byTitle) < 3 ? 38 : 26;
    track = byTitle; pro.push(LABEL[byTitle]);
    if (own.title.filter((k) => p.tracks.includes(k)).length > 1) score += 4;
  } else if (byTopic && !own.title.length) { score += [32, 24, 10][at(byTopic)]; track = byTopic; pro.push(`Touches ${LABEL[byTopic]}`); }
  else if (byTopic) { score += [16, 10, 4][at(byTopic)]; track = byTopic; con.push(`Mainly ${LABEL[own.title[0]]}`); }
  else return null;
  if (track && p.tracks.length) score -= 3 * Math.min(2, Math.max(0, p.tracks.indexOf(track))); // die Wünsche stehen in der Reihenfolge der Wichtigkeit

  // "Junior Consultant Media" passt zu Consulting, ist im Kern aber Marketing
  const other = byTitle ? own.title.filter((k) => !p.tracks.includes(k) && PART[k]).sort((a, b) => PART[b] - PART[a])[0] : undefined;
  if (other) { score -= PART[other]; con.push(`Partly ${LABEL[other]}`); }

  // Umweltgutachten, Lebensmittelrecht oder Pharma heißen auch "Consultant", verlangen aber ein eigenes Studium
  const special = FIELD.find(([k, r]) => r.test(t) && !(k === "construction" && track === "engineering")), first = topicsOf(j)[0];
  const main = special ?? FIELD.find(([k, , topic]) => topic === first && !(k === "construction" && track === "engineering"));
  if (main && (p.fields ?? []).includes(main[0])) { score += 6; pro.push(`Matches your background in ${main[3]}`); }
  else if (main) { score -= special ? 28 : 14; con.push(`Centres on ${main[3]}`); }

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
  else { score -= 8; con.push("No degree needed"); }
  if (p.degree && /quereinst/.test(t)) { score -= 8; con.push("Also open to career changers"); }

  const mine = (p.skills ?? []).map(plain).filter(Boolean), theirs = (j.skills ?? []).map((s) => [s, plain(s)] as const);
  const same = theirs.filter(([, s]) => mine.some((m) => s === m || ` ${s} `.includes(` ${m} `)));
  score += Math.min(13, same.length * 5);
  if (same.length) pro.push(`Matches ${same.slice(0, 3).map(([s]) => s).join(", ")}`);
  return { score: Math.max(0, Math.min(100, score)), track, pro, con };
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
    const k = [brand(job.company), [...(job.cities ?? [])].sort().join(), tracksOf(job).title.join() || plain(job.title), (job.topics ?? [])[0] ?? ""].join("|"), l = plain(job.language), old = twins.get(k);
    if (old === undefined) twins.set(k, l);
    return !!(job.cities ?? []).length && !!old && !!l && old !== l;
  };
  const all = [...best.values()].sort((a, b) => b.score - a.score || String(a.job.id).localeCompare(String(b.job.id))).filter((m) => {
    if (twin(m)) return false;
    const k = brand(m.job.company), n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return n < perCompany;
  });
  // Die wichtigste Richtung bekommt mindestens ein Viertel der Plätze, sonst verdrängt eine häufige zweite Richtung sie ganz
  const top = all.slice(0, limit), first = p.tracks[0], miss = Math.ceil(limit / 4) - top.filter((m) => m.track === first).length;
  const extra = p.tracks.length > 1 && miss > 0 ? all.slice(limit).filter((m) => m.track === first && m.score >= 60).slice(0, miss) : [];
  return [...top.slice(0, limit - extra.length), ...extra];
}

/** Datensatz der Quelle (Fantastic.jobs über Apify) in das eigene Format. Namen von Ansprechpartnern bleiben bewusst weg. */
export function fromFeed(x: any): Job {
  return {
    id: x.id, title: String(x.title ?? "").trim(), company: String(x.organization ?? "").trim(), cities: x.cities_derived ?? [], topics: x.ai_taxonomies_a ?? [], skills: x.ai_key_skills ?? [],
    education: x.ai_education ?? [], language: x.ai_job_language ?? "", level: x.ai_experience_level ?? "", arrangement: x.ai_work_arrangement ?? "", requirements: x.ai_requirements_summary ?? "",
  };
}
