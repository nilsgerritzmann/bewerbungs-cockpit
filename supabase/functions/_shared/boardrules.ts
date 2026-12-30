// Offene Stellen direkt aus den öffentlichen Schnittstellen der Bewerbungssysteme, ohne Kosten. Reine Regeln ohne Deno, damit die Tests sie laden können.
// Ein Board ist die Stellenliste einer Firma, geschrieben als "system:name", z. B. "smartrecruiters:BoschGroup". Gelesen wird nur, was die Systeme dafür dokumentiert veröffentlichen.
import { companyKey } from "./company.ts";
import { type Field, fieldOf, isIntern } from "./fields.ts";
import { urlKey } from "./radarrules.ts";

/** Stelle aus einer Liste. text fehlt, wenn das System ihn nur einzeln liefert, dann führt detail zur Anzeige. */
export type Posting = { id: string; title: string; company: string; url: string; places: string[]; posted: string | null; hint: string; entry?: boolean; remote?: boolean; text?: string; detail?: string; senior?: boolean };
type Get = (url: string) => Promise<any>; // liest JSON, bei Personio Text. Wirft bei Fehlern mit { status }

const arr = (x: any): any[] => Array.isArray(x) ? x : [];
const date = (v: unknown) => { const t = typeof v === "number" ? v : Date.parse(String(v ?? "").replace(" UTC", "Z").replace(/^(\d{4}-\d\d-\d\d) /, "$1T")); return isNaN(t) ? null : new Date(t).toISOString(); };
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", ndash: "-", mdash: "-", bull: "" };
const decode = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => { if (e[0] !== "#") return ENT[e] ?? " "; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; });
/** HTML, auch doppelt verschlüsselt, als Text mit Zeilen */
export const textOf = (h: unknown) => { let s = String(h ?? ""); if (/&lt;\/?\w/.test(s)) s = decode(s); return decode(s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|li|h\d|div|ul)>|<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " ")).replace(/[ \t\u00a0]+/g, " ").replace(/\s*\n\s*/g, "\n").trim(); };

/** Aus der Adresse einer Stelle das Board ableiten. So wächst die Liste mit jeder neuen Firma aus der bezahlten Suche. */
export function boardOf(url: unknown): string {
  try {
    const u = new URL(String(url)), h = u.hostname.toLowerCase(), p = decodeURIComponent(u.pathname).split("/").filter(Boolean)[0] ?? "", ok = /^[\w.-]{2,80}$/.test(p);
    let m;
    if (h === "jobs.smartrecruiters.com" && ok) return "smartrecruiters:" + p;
    if (/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/.test(h) && ok && p !== "embed") return "greenhouse:" + p.toLowerCase();
    if ((m = h.match(/^jobs(\.eu)?\.lever\.co$/)) && ok) return (m[1] ? "levereu:" : "lever:") + p.toLowerCase();
    if (h === "jobs.ashbyhq.com" && ok) return "ashby:" + p.toLowerCase();
    if ((m = h.match(/^([\w-]+)\.recruitee\.com$/))) return "recruitee:" + m[1];
    if ((m = h.match(/^([\w-]+)\.(softgarden\.io|career\.softgarden\.de)$/)) && !/^(www|app|api|certificate)$/.test(m[1])) return "softgarden:" + m[1];
    if (/^[\w-]+\.jobs\.personio\.(de|com)$/.test(h)) return "personio:" + h;
    if ((m = h.match(/^([\w-]+)\.teamtailor\.com$/)) && !/^(www|app|api|career|support|partner)$/.test(m[1])) return "teamtailor:" + m[1];
    if (/^[\w-]+\.dvinci(-hr\.com|\.de)$/.test(h) && !/^(www|static)\./.test(h)) return "dvinci:" + h;
  } catch { /* keine Adresse */ }
  return "";
}

const tag = (x: string, t: string) => { const m = x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? textOf(m[1].replace(/<!\[CDATA\[|\]\]>/g, "")) : ""; };
const READ: Record<string, (name: string, get: Get) => Promise<Posting[]>> = {
  async smartrecruiters(n, get) {
    const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(n)}/postings`, out: any[] = [];
    for (let o = 0, total = 1; o < total && o < 1500; o += 100) { const j = await get(`${base}?country=de&limit=100&offset=${o}`); total = Number(j.totalFound) || 0; out.push(...arr(j.content)); }
    return out.map((p) => ({ id: String(p.id), title: p.name, company: p.company?.name, url: `https://jobs.smartrecruiters.com/${encodeURIComponent(p.company?.identifier ?? n)}/${p.id}`, places: [`${p.location?.city ?? ""}, Germany`], posted: date(p.releasedDate),
      hint: [p.department?.label, p.function?.label].filter(Boolean).join(" "), entry: p.experienceLevel?.id === "entry_level" && !/part|temp/.test(p.typeOfEmployment?.id ?? ""), remote: !!p.location?.remote, detail: `${base}/${p.id}`, senior: /mid_senior|director|executive/.test(p.experienceLevel?.id ?? "") }));
  },
  // content=true liefert alle Texte in einem Abruf
  async greenhouse(n, get) {
    return arr((await get(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(n)}/jobs?content=true`)).jobs).map((p) => ({ id: String(p.id), title: p.title, company: p.company_name, url: p.absolute_url, places: String(p.location?.name ?? "").split(/[;|]/), posted: date(p.first_published ?? p.updated_at), hint: "", remote: /remote/i.test(p.location?.name ?? ""), text: textOf(p.content) }));
  },
  lever: (n, get) => lever("api.lever.co", n, get), levereu: (n, get) => lever("api.eu.lever.co", n, get),
  async ashby(n, get) {
    return arr((await get(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(n)}`)).jobs).filter((p) => p.isListed !== false).map((p) => ({ id: String(p.id), title: p.title, company: "", url: p.jobUrl,
      places: [{ location: p.location, address: p.address }, ...arr(p.secondaryLocations)].map((l: any) => [l.location, l.address?.postalAddress?.addressCountry ?? l.address?.addressCountry].filter(Boolean).join(", ")), posted: date(p.publishedAt), hint: [p.department, p.team].filter(Boolean).join(" "), remote: p.workplaceType === "Remote", text: String(p.descriptionPlain ?? "") }));
  },
  async recruitee(n, get) {
    return arr((await get(`https://${n}.recruitee.com/api/offers/`)).offers).filter((p) => !p.status || p.status === "published").map((p) => ({ id: String(p.id), title: p.title, company: p.company_name, url: p.careers_url,
      places: arr(p.locations).length ? arr(p.locations).map((l) => `${l.city ?? ""}, ${/^de$/i.test(l.country_code) ? "Germany" : l.country ?? l.country_code}`) : [String(p.location ?? "")], posted: date(p.published_at), hint: String(p.department ?? ""), entry: p.experience_code === "entry_level", remote: !!p.remote && !p.on_site && !p.hybrid, text: textOf(p.description) + "\nRequirements\n" + textOf(p.requirements) }));
  },
  // softgarden stellt diese Liste ausdrücklich für andere Systeme bereit (support.softgarden.de, "Maschinenlesbarer Job-Feed", gelesen 25.12.2026)
  async softgarden(n, get) {
    const j = await get(`https://${n}.career.softgarden.de/jobs.feed.json`);
    if (!Array.isArray(j?.dataFeedElement)) throw Object.assign(new Error("no feed"), { status: 404 });
    return j.dataFeedElement.map((e: any) => e?.item).filter((p: any) => p?.title && p.url).map((p: any) => ({ id: String(p.identifier?.value ?? urlKey(p.url)), title: p.title, company: p.hiringOrganization?.name ?? p.identifier?.name ?? "", url: p.url,
      places: [p.jobLocation].flat().map((l: any) => l?.address ?? {}).map((a: any) => `${a.addressLocality ?? ""}, ${/^(de|germany|deutschland)$/i.test(a.addressCountry?.name ?? a.addressCountry ?? "") ? "Germany" : a.addressCountry ?? ""}`), posted: date(p.datePosted), hint: "", remote: p.jobLocationType === "TELECOMMUTE", text: textOf(p.description) }));
  },
  async personio(host, get) {
    const xml = String(await get(`https://${host}/xml?language=de`));
    if (!/<workzag-jobs/.test(xml)) throw Object.assign(new Error("no feed"), { status: 404 });
    return [...xml.matchAll(/<position>([\s\S]*?)<\/position>/g)].map(([, x]) => {
      const head = x.replace(/<jobDescriptions>[\s\S]*?<\/jobDescriptions>/, "").replace(/<jobDescriptionCombined>[\s\S]*?<\/jobDescriptionCombined>/, ""), kind = tag(head, "employmentType");
      const text = [...x.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/g)].map(([, d]) => tag(d, "name") + "\n" + tag(d, "value")).join("\n");
      const places = [...head.matchAll(/<office>([\s\S]*?)<\/office>/g)].map(([, o]) => textOf(o.replace(/<!\[CDATA\[|\]\]>/g, "")));
      return { id: tag(head, "id"), title: tag(head, "name"), company: tag(head, "subcompany"), url: `https://${host}/job/${tag(head, "id")}`, places: places.map((o) => /\.de$/.test(host) && !FOREIGN.test(o) ? o + ", Germany" : o), posted: date(tag(head, "createdAt")),
        hint: [tag(head, "department"), tag(head, "occupationCategory").replace(/_/g, " ")].join(" "), entry: kind !== "intern" && (kind === "trainee" || tag(head, "seniority") === "entry-level" || tag(head, "yearsOfExperience") === "lt-1"), remote: places.length > 0 && places.every((o) => /remote/i.test(o)), text };
    });
  },
};
// Teamtailor und d.vinci veröffentlichen diese Listen für andere Systeme (support.teamtailor.com "RSS feed", d.vinci "Job Publication REST API", gelesen 27.12.2026)
READ.teamtailor = async (n, get) => {
  const out: Posting[] = [];
  for (let o = 0; o < 1000; o += 100) {
    const xml = String(await get(`https://${n}.teamtailor.com/jobs.rss?per_page=100&offset=${o}`));
    if (!/<rss\b/.test(xml)) throw Object.assign(new Error("no feed"), { status: 404 });
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => x);
    out.push(...items.map((x) => ({ id: tag(x, "guid") || urlKey(tag(x, "link")), title: tag(x, "title"), company: tag(x, "company_name"), url: tag(x, "link"),
      places: [...x.matchAll(/<tt:location>([\s\S]*?)<\/tt:location>/g)].map(([, l]) => `${tag(l, "tt:city")}, ${tag(l, "tt:country")}`), posted: date(tag(x, "pubDate")), hint: tag(x, "tt:department"),
      remote: /fully/i.test(tag(x, "remoteStatus")), text: tag(x, "description") })));
    if (items.length < 100) break;
  }
  return out;
};
READ.dvinci = async (host, get) => {
  const j = await get(`https://${host}/jobPublication/list.json`);
  if (!Array.isArray(j)) throw Object.assign(new Error("no feed"), { status: 404 });
  return j.map((p: any) => ({ id: String(p.id), title: p.position, company: p.jobOpening?.company?.name ?? p.company?.name ?? "", url: p.jobPublicationURL,
    places: (arr(p.jobOpening?.locations).length ? p.jobOpening.locations : String(p.jobOpening?.location ?? "").split(",").map((name) => ({ name: name.trim() }))).map((l: any) => { const c = l?.address?.country?.name ?? l?.country?.name ?? ""; return `${l?.address?.city || l?.name || ""}, ${/^(de|germany|deutschland)$/i.test(c) || (!c && /\.de$|dvinci/.test(host)) ? "Germany" : c}`; }),
    posted: date(p.startDate ?? p.jobOpening?.createdDate), hint: String(p.jobOpening?.department ?? p.jobOpening?.categories?.[0]?.name ?? ""), text: textOf([p.introduction, p.tasks && "<h2>Aufgaben</h2>" + p.tasks, p.profile && "<h2>Profil</h2>" + p.profile, p.weOffer].filter(Boolean).join("\n")) }));
};
async function lever(host: string, n: string, get: Get): Promise<Posting[]> {
  return arr(await get(`https://${host}/v0/postings/${encodeURIComponent(n)}?mode=json`)).map((p) => ({ id: String(p.id), title: p.text, company: "", url: p.hostedUrl, places: (arr(p.categories?.allLocations).length ? arr(p.categories.allLocations) : [p.categories?.location ?? ""]).map((l: string) => l + (p.country === "DE" ? ", Germany" : "")), posted: date(p.createdAt),
    hint: [p.categories?.department, p.categories?.team].filter(Boolean).join(" "), remote: p.workplaceType === "remote", text: [p.descriptionPlain, ...arr(p.lists).map((l: any) => l.text + "\n" + textOf(l.content))].join("\n") }));
}
export function readBoard(board: string, get: Get): Promise<Posting[]> {
  const i = board.indexOf(":"), f = READ[board.slice(0, i)];
  return f ? f(board.slice(i + 1), get) : Promise.reject(Object.assign(new Error("unknown system"), { status: 404 }));
}
/** Text einer einzeln gelesenen Anzeige (SmartRecruiters, Greenhouse) */
export const detailText = (j: any) => j?.jobAd ? ["jobDescription", "qualifications", "additionalInformation"].map((k) => { const s = j.jobAd.sections?.[k]; return s?.text ? (k === "qualifications" ? "Requirements" : s.title ?? "") + "\n" + textOf(s.text) : ""; }).filter(Boolean).join("\n") : textOf(j?.content);

// ---------- Auswahl und Merkmale ----------
const CITIES = "Berlin,Hamburg,München,Munich,Köln,Cologne,Frankfurt,Stuttgart,Düsseldorf,Dusseldorf,Leipzig,Dortmund,Essen,Bremen,Dresden,Hannover,Hanover,Nürnberg,Nuremberg,Duisburg,Bochum,Wuppertal,Bielefeld,Bonn,Münster,Mannheim,Karlsruhe,Augsburg,Wiesbaden,Mönchengladbach,Gelsenkirchen,Aachen,Braunschweig,Chemnitz,Kiel,Magdeburg,Freiburg,Lübeck,Erfurt,Mainz,Rostock,Kassel,Saarbrücken,Potsdam,Oldenburg,Osnabrück,Heidelberg,Darmstadt,Paderborn,Regensburg,Ingolstadt,Würzburg,Wolfsburg,Ulm,Heilbronn,Göttingen,Koblenz,Jena,Erlangen,Trier,Leverkusen,Walldorf,Eschborn,Garching,Unterföhring,Ismaning,Ottobrunn,Taufkirchen,Hürth,Neuss,Ratingen,Gütersloh,Friedrichshafen,Konstanz,Böblingen,Sindelfingen,Gerlingen,Ludwigsburg,Esslingen,Bayreuth,Bamberg,Passau,Herzogenaurach,Offenbach,Schwerin".split(",");
const cityRx = CITIES.map((c) => [c, new RegExp(`(^|[^\\p{L}])${c.replace("ü", "(ü|ue)").replace("ö", "(ö|oe)")}($|[^\\p{L}])`, "iu")] as const);
const FOREIGN = /\b(wien|vienna|graz|linz|salzburg|innsbruck|austria|österreich|zürich|zurich|bern|basel|genf|geneva|schweiz|switzerland|london|united kingdom|uk|paris|france|amsterdam|netherlands|madrid|barcelona|spain|spanien|mailand|milan|rome|italy|italien|lisbon|lissabon|porto|portugal|warsaw|warschau|krakow|wroclaw|poland|polen|prague|prag|brno|bucharest|bukarest|sofia|budapest|belgrade|zagreb|athens|istanbul|dubai|new york|usa|united states|boston|austin|san francisco|singapore|india|bangalore|tel aviv|copenhagen|kopenhagen|stockholm|oslo|helsinki|dublin|brussels|brüssel|luxembourg|luxemburg|tallinn|vilnius|riga|kyiv|tirana|cairo|europe|emea)\b/i;
/** Orte in Deutschland. null, wenn keiner davon in Deutschland liegt. */
export function germanCities(places: string[]): string[] | null {
  const out: string[] = []; let de = false;
  for (const raw of places) {
    const s = String(raw ?? ""), known = cityRx.filter(([, r]) => r.test(s)).map(([c]) => c), here = /germany|deutschland/i.test(s);
    if (!here && (!known.length || FOREIGN.test(s))) continue;
    de = true;
    if (known.length) { out.push(...known); continue; }
    const c = s.split(",")[0].replace(/\(.*?\)/g, "").trim();
    if (/^\p{Lu}[\p{L} .\/-]{2,40}$/u.test(c) && !/germany|deutschland|office|head|zentrale|standort|remote|hybrid|home|bundesweit|deutschlandweit|flexib|various|verschieden|mobil/i.test(c)) out.push(c);
  }
  return de ? [...new Set(out)].slice(0, 12) : null;
}
const START = /trainee|graduate|absolvent|berufseinst|direkteinst|(?<!quer)einsteiger|young (professional|engineer)|berufsanfänger|nachwuchs|early career|\bjunior|associate consultant|entry[ -]level/i;
const NOT = /werkstud|working student|sch(ü|ue)lerpraktik|ausbildung|auszubild|\bazubi|dual(es|er|en)? stud|\blead\b|head of|teamleit|abschlussarbeit|thesis|bachelorarbeit|masterarbeit|initiativ|talent ?pool|speculative|unsolicited|workshop|aushilf|minijob/i;
// Ohne Hinweis im Titel, etwa bei "Entwicklungsingenieur": Die Anzeige lädt Absolventen selbst ein
const WELCOME = /(auch|gerne?|oder|als|für) (\p{L}+ ){0,3}(berufseinsteiger|berufsanfänger|absolvent)|(berufseinsteiger|berufsanfänger|absolvent)[^.\n]{0,70} (willkommen|geeignet)|recent graduates?|(recent|fresh|new) graduate|graduates (are )?welcome|entry[ -]level (position|role)/iu;
// Die Anzeige verlangt wenig Erfahrung: "erste Berufserfahrung", "0 bis 2 Jahre"
const FIRST = /erste[nr]? (\p{L}+[ -]){0,2}(berufs|praxis|arbeits)?(erfahrung|praxis)|first (\p{L}+ ){0,2}(work |professional )?experience|initial (professional |work )?experience|(?<![\d.,])[01] ?(-|–|bis|to) ?[123] ?(jahre|years)/iu;
// Zahl der Jahre nur zusammen mit "Erfahrung", sonst zählte "seit 30 Jahren am Markt" mit
const N = "(?<![\\d.,])(?<![01] ?(?:-|–|bis|to) ?)([3-9]|1\\d|drei|vier|fünf|three|four|five)\\+?(?: ?(?:-|–|bis|to) ?\\d+)? ?(?:jahre[n]?|years?)";
const YEARS = new RegExp(`${N}[^.\\n]{0,40}(erfahrung|praxis|experience)|(erfahrung|experience)[^.\\n]{0,30}${N}|mehrjährig|langjährig|several years`, "i");
/** Kommt nach dem Titel überhaupt in Frage? Ausgeschlossen sind Werkstudent, Ausbildung, Leitung und Senior. */
export const possible = (p: Posting) => { const t = String(p.title ?? ""); return !!t && !NOT.test(t) && !(/senior/i.test(t) && !/junior/i.test(t)) && (!p.senior || START.test(t)); };
/** "sure" steht im Titel. "maybe" braucht keinen Titel wie Trainee oder Junior: Das System oder der Anzeigentext nennt den Einstieg. */
export function entryOf(p: Posting): "sure" | "maybe" | "" {
  if (!possible(p)) return "";
  if (START.test(p.title) || isIntern(p.title)) return "sure";
  const t = p.text ?? "";
  return p.entry || WELCOME.test(t) || (FIRST.test(t) && !YEARS.test(t)) ? "maybe" : "";
}
/** Firmen, die dieselben Stellen massenhaft für viele Orte schalten. Sie würden den Bestand fluten. */
export const SKIP = ["recruitee:kbmarketinggmbh1"];
const stem = (t: string) => cityRx.reduce((x, [, r]) => x.replace(r, " "), t.toLowerCase().replace(/\([^)]*\)/g, " ")).replace(/\b(in|bei|raum)\b/g, " ").replace(/[^\p{L}\d]+/gu, " ").trim();
/** Höchstens vier gleiche Titel je Firma, höchstens 100 Stellen. Die Reihenfolge entscheidet, wer bleibt. */
export function trim(list: Posting[]): Posting[] {
  const n = new Map<string, number>();
  return list.filter((p) => { const k = stem(p.title), c = n.get(k) ?? 0; n.set(k, c + 1); return c < 4; }).slice(0, 100);
}
// Thema in den Worten der bezahlten Quelle, damit beide Bestände gleich aussehen
const NAME: Record<Field, string> = {
  cons: "Consulting", itcons: "Consulting", control: "Finance & Accounting", audit: "Finance & Accounting", bank: "Finance & Accounting", deals: "Finance & Accounting", sales: "Sales", marketing: "Marketing", creative: "Creative & Media", logi: "Logistics", prod: "Manufacturing",
  mech: "Engineering", elec: "Energy", build: "Construction", rnd: "Science & Research", software: "Software", itsys: "Technology", data: "Data & Analytics", strat: "Management & Leadership", pmx: "Management & Leadership", product: "Management & Leadership", hr: "Human Resources",
  chem: "Science & Research", health: "Healthcare", env: "Environmental & Sustainability", law: "Legal", public: "Government & Public Sector", edu: "Education",
};
const SKILLS = ["Excel", "PowerPoint", "Power BI", "Tableau", "SQL", "Python", "SAP", "Salesforce", "HubSpot", "DATEV", "Jira", "Java", "JavaScript", "TypeScript", "Azure", "AWS", "Figma", "Photoshop", "Google Analytics", "SEO", "Controlling", "Projektmanagement", "Project management", "Scrum", "IFRS", "HGB", "Data analysis", "Machine learning"];
const STUDY = /studium|studienabschluss|hochschulabschluss|universit|bachelor|master'?s?\b|\bdegree\b|absolvent|graduate/i;
const section = (t: string, r: RegExp) => { const ls = t.split("\n"), i = ls.findIndex((l) => l.length < 90 && r.test(l)); return i < 0 ? "" : ls.slice(i + 1).join(" ").replace(/\S+@\S+|\+?\d[\d /()-]{7,}\d/g, "").replace(/\s+/g, " ").trim().slice(0, 400); };

/** Zeile für shared_jobs. null, wenn die Stelle nicht in Deutschland ist, kein Einstieg oder die Adresse nicht stimmt. Der volle Text wird nicht gespeichert. */
export function rowFrom(board: string, p: Posting, company: string, now: string) {
  const kind = entryOf(p), cities = germanCities(p.places), text = p.text ?? "";
  if (!kind || !cities || !p.id || !/^https:\/\//.test(p.url ?? "")) return null;
  if (kind === "maybe" && (!STUDY.test(text) || YEARS.test(text))) return null;
  const low = text.toLowerCase(), de = (low.match(/\b(und|die|der|mit|für|wir|du)\b/g) ?? []).length, en = (low.match(/\b(and|the|with|for|we|you|our)\b/g) ?? []).length, language = de + en < 10 ? "" : de > en ? "German" : "English";
  const asks = [/deutsch(kenntnis|e sprach)|deutsch und englisch|fließend\w* deutsch|verhandlungssicher\w* deutsch|deutsch (auf|in|fließend|mindestens|\(?[bc][12])|(fluent|business|native|excellent|good|strong)[\w -]{0,20} german|german (skills|language|proficiency|\(?[bc][12]|native|is required)/.test(low) && "German", /englischkenntnis|deutsch und englisch|fließend\w* englisch|englisch (auf|in|fließend|\(?[bc][12])|deutsch-? und englisch|(fluent|business|excellent|good|strong)[\w -]{0,20} english|english (skills|language|proficiency)/.test(low) && "English"].filter(Boolean).join(" and ");
  const need = section(text, /profil\b|mitbring|bringst|qualifi|anforderung|requirement|you bring|about you|your background|looking for|das hast du|überzeug/i), tasks = section(text, /aufgabe|erwartet|responsibilit|you.?ll do|what you will|your (role|mission|tasks)|deine rolle|was du (machst|tust)|tätigkeit/i);
  const topics = [...new Set([p.title, p.hint].map((s) => fieldOf({ title: s ?? "" }).field).filter((f): f is Field => !!f && f !== "rot").map((f) => NAME[f]))];
  const master = /\bmaster/i.test(text) && !/bachelor|studium|diplom/i.test(text), name = String(company || p.company || "").trim().slice(0, 200);
  if (!name) return null;
  return {
    source: "board:" + board, source_id: p.id, url: p.url, url_key: urlKey(p.url), company: name, company_key: companyKey(name), title: String(p.title).replace(/\s+/g, " ").trim().slice(0, 300), cities, country: "Germany", level: "0-2", language,
    facts: { topics, skills: SKILLS.filter((s) => new RegExp(`\\b${s}\\b`, "i").test(text)).slice(0, 10), education: master ? ["postgraduate degree"] : STUDY.test(text) ? ["bachelor degree"] : /ausbildung|apprenticeship/i.test(text) ? ["vocational"] : [], arrangement: p.remote ? "Remote" : "", requirements: [asks && `Languages: ${asks}.`, need].filter(Boolean).join(" "), tasks },
    posted_at: p.posted ?? now, valid_until: null, last_seen: now, gone_at: null,
  };
}
