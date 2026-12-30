// Bereiche und Fächer der Jobsuche. Jede Stelle gehört zu genau einem Fach (überschneidungsfrei), das Fach folgt der Tätigkeit, nicht der Branche.
// Dieselben Schlüssel und Namen stehen in web/js/core/search.js, ein Test vergleicht beide.
import { plain } from "./geo.ts";

export const AREAS = {
  cons: ["Consulting", ["cons", "itcons"]], fin: ["Finance", ["control", "audit", "bank", "deals"]], com: ["Sales and marketing", ["sales", "marketing", "creative"]],
  ops: ["Operations and supply chain", ["logi", "prod"]], eng: ["Engineering", ["mech", "elec", "build", "rnd"]], tech: ["IT and data", ["software", "itsys", "data"]],
  corp: ["Management and HR", ["strat", "pmx", "product", "hr"]], sci: ["Science and health", ["chem", "health", "env"]], law: ["Law and public affairs", ["law", "public", "edu"]],
} as const;
export const LABEL = {
  cons: "Strategy and management consulting", itcons: "IT and SAP consulting", control: "Controlling and accounting", audit: "Audit and tax", bank: "Banking, insurance and risk", deals: "M&A and transactions",
  sales: "Sales and customers", marketing: "Marketing and communications", creative: "Design, media and text", logi: "Purchasing and logistics", prod: "Production and quality",
  mech: "Mechanical and automation", elec: "Electrical and energy", build: "Construction and real estate", rnd: "Product development and R&D", software: "Software development", itsys: "IT systems and security", data: "Data and AI",
  strat: "Corporate strategy", pmx: "Project management", product: "Product management", hr: "HR", chem: "Natural sciences", health: "Pharma and health", env: "Environment, food and agriculture",
  law: "Law and compliance", public: "Policy and public affairs", edu: "Education and social work",
} as const;
export type Area = keyof typeof AREAS;
export type Field = keyof typeof LABEL;
export const FIELD_KEYS = Object.keys(LABEL) as Field[], AREA_KEYS = Object.keys(AREAS) as Area[];
export const areaOf = (f: string) => AREA_KEYS.find((a) => (AREAS[a][1] as readonly string[]).includes(f));

const CONSULT = /consult|\bberater|beratung|advisory/;
// Die Reihenfolge ist die Regel: Der erste Treffer im Titel gewinnt. Vorn stehen Sonderfälle und Fächer mit eindeutigen Wörtern, hinten allgemeine Wörter.
const TITLE: [Field, RegExp][] = [
  ["public", /public affairs|politik|\bpolicy\b|government affairs/], ["edu", /pädagog|bildungs|science education|sozialarbeit|\bteacher|dozent/],
  ["strat", /strategie (&|und) gesch|strategy (&|and) operations|inhouse(?!.*(\bit\b|consult))/],
  ["software", /softwareentwicklung(?!.*consult)|(software|java|android|ios|frontend|backend|full[ -]?stack|web|app|mobile|embedded|firmware|platform|devops|site reliability)[ -]?(engineer|entwickl|developer|ingenieur)|low-code|programmier/],
  ["itsys", /it security|cyber ?security (?!consult)|security operations|system ?administ/],
  ["sales", /key[- ]account|customer (support|success)|sales engineer|vertriebsingenieur/], ["marketing", /creator management|product marketing|growth/],
  ["bank", /kapitalmärkte|depotservice/], ["deals", /m&a|\bdeals?\b|transaction (services|management|advisory)|valuation|corporate finance|private equity|venture capital|investment banking/],
  ["audit", /audit(?!iv)|assurance(?!.*quality)|\btax\b|steuer(berat|recht|fach|wesen|n\b)|umsatzsteuer|financeplus|konzern-?revision|interne revision|wirtschaftsprüf|transfer pricing|family office/],
  ["law", /recht\b|\blegal\b|\blaw\b|jurist|\bcompliance\b|datenschutz|data protection/],
  ["env", /umwelt|flora|\behs\b|\bhse\b|sustainab|nachhalt|klimaschutz|\besg\b/], ["hr", /\bhr\b|human resources|recruit|personal(?!ised|ized)(wesen|entwickl|referent|management|bereich|abteilung|marketing|\b)|talent acquisition|people (&|and|partner|operations)/],
  ["itcons", /(?=.*(consult|\bberater|beratung|advisory))(?=.*(\bit\b|\bsap\b|salesforce|dynamics|software|cloud|cyber|security|\berp\b|digital|enterprise architect|requirements|technology|technical|\btech\b|data|\bai\b|\bki\b|implementation|servicenow|microsoft))/],
  ["bank", /bank|versicher|insur|risik|\brisk|kredit|aktuar|actuar|financial services|treasury|kapitalmarkt|finanzierung|asset management|investment|portfolio ?manag|\btrader|trading|fördermittel/],
  ["build", /hochbau|tiefbau|structural|real estate|architekt(ur|in|:in)?\b(?!.*(it|software|cloud|solution))|immobilien|reinstatement|bauleit|bauingenieur|bauwesen|bauprojekt|baubranche|civil engineer|tragwerk|gebäude|\btga\b|facility/],
  ["control", /abrechnung|control functions/],
  ["creative", /art director|art direction|(ux|ui|graphic|grafik|motion|visual|product|web|kommunikations)[ -]?design|\bdesigner|redaktion|redakteur|copywrit|journalis|\beditor|\btexter|lektor/],
  ["marketing", /marketing|\bmedia|kommunikation|communications|content|public relations|\bpr\b|\bbrand\b|\bseo\b|\bevents?\b|e-?commerce|\bcrm\b|campaign|kampagne/],
  ["sales", /sales(?!force)|vertrieb|account (manag|execut)|business development|commercial|außendienst|client (services|success)|kundenb|keyence|verkauf|category manag|pricing|customer|client|service (manager|koordinator)|kundenservice/],
  ["control", /controll(ing|er)|\bfinanc(e|ial)\b|finanz|accounting|accountant|buchhalt|rechnungswesen|reporting/],
  ["data", /\bdata\b(?! ?cent)|\bdaten|analytics|\bai\b|\bki\b|machine learning|deep learning|\bbi\b/],
  ["logi", /projekteinkauf|supply|logisti|einkauf|einkäufer|procure|purchas|\bscm\b|warehouse|disposition|disponent|merchandise|buyer|sourcing|beschaffung/],
  ["pmx", /projekt(?!ingenieur|ier)|project (?!engineer)|\bpmo\b|program(me)? manager/], ["product", /produkt ?manage|product ?(manage|owner)|- product\b/],
  ["prod", /produktion|production|fertigung|qualit|manufactur|industrial operations|trainee industrie|\blean\b|prozess(?!or)|process (engineer|manager|expert)|arbeitsvorbereitung|instandhaltung|(?<!people |it )operations/],
  ["elec", /elektro(?!nisch)|elektrisch|electr(ic|on)|energie|energy|fernwärme|netzanschluss|i&c|technik regional|hardware|halbleiter|semiconductor|\basic\b|\bfpga\b|photovolt|windkraft|\bpower\b(?! bi)/],
  ["software", /software|entwickler(?!.*(produkt|mechan))|developer|\bjava\b|frontend|backend|informatiker/],
  ["itsys", /\bit\b|\bsap\b|salesforce|cloud|cyber|security|digital|netzwerk|network|infrastructure|system engineer|solution/],
  ["chem", /biopharma|chemi|biolog|physik|naturwiss|\blabor|scientist|laboratory/], ["health", /pharma|clinical|klinik|medizin|medical|\bgmp\b|neuromod|regulatory|gesundheit|health/],
  ["mech", /mechani|mechatron|maschinenbau|automotive|fahrzeug|konstrukt|control and automation|automatisierung|automation|robot|thermo|aerospace|antrieb/],
  ["rnd", /research|(?<!geschäfts|unternehmens|personal)entwicklung(?!sprog)|r&d|rd&a|development engineer|forschung|versuch|\btest(ing)?\b/], ["mech", /engineer|ingenieur|\btechnik|technisch/],
  ["env", /lebensmittel|food|agrar|landwirtschaft/], ["strat", /strateg|geschäftsentwicklung|unternehmensentwicklung|transformation/],
  ["cons", /business analy|associate consultant|prokura/],
];
/** Hauptthema der Quelle, wenn der Titel kein Fach nennt */
const TOPIC: Record<string, Field> = {
  Engineering: "mech", Manufacturing: "prod", Energy: "elec", Healthcare: "health", "Science & Research": "rnd", Logistics: "logi", Sales: "sales", Marketing: "marketing", "Finance & Accounting": "control", "Human Resources": "hr",
  Legal: "law", Technology: "itsys", Software: "software", "Data & Analytics": "data", Construction: "build", "Creative & Media": "creative", Agriculture: "env", "Environmental & Sustainability": "env", Consulting: "cons",
};
export const topicField = (t: unknown): Field | undefined => TOPIC[String(t ?? "")];
// Fächer, die in einem Beratertitel nur das Thema der Beratung sind. Prüfung, Steuern, Bank, Umwelt oder Bau bleiben beim Fach
const THEME = new Set<Field>(["strat", "pmx", "mech", "sales", "control", "logi", "prod", "product", "rnd", "hr", "public"]), DIGITAL = new Set<Field>(["software", "itsys", "data"]);
const GRADUATE = /trainee|graduate|absolvent|berufseinstieg|traineeprogramm/;
export const isTrainee = (title: string) => /trainee|graduate|absolvent|berufseinstieg|berufseinsteiger/.test(plain(title));

// Verkauf von Geldanlagen und Vorsorge an Privatkunden heißt "Beratung", gehört aber zum Vertrieb
const RETAIL = /(finanz|vorsorge|vermögens)berat/;
/** Genau ein Fach je Stelle. "rot" ist ein Programm durch mehrere Abteilungen, "" heißt nicht erkannt. */
export function fieldOf(j: { title: string; topics?: string[] | null }): { field: Field | "rot" | ""; by: "title" | "topic" | "" } {
  const t = String(j.title ?? "").toLowerCase().replace(/\([mwdfxi/ *|,]+\)|\ball genders\b/g, " "), hit = TITLE.find(([, r]) => r.test(t))?.[0], consult = CONSULT.test(t);
  if (RETAIL.test(t)) return { field: "sales", by: "title" };
  if (hit) return { field: !consult ? hit : THEME.has(hit) ? "cons" : DIGITAL.has(hit) ? "itcons" : hit, by: "title" };
  if (consult) return { field: "cons", by: "title" };
  const general = /management|manager|führung|general|360/.test(t), top = topicField((j.topics ?? [])[0]);
  if (GRADUATE.test(t) && (general || !top)) return { field: "rot", by: "title" };
  return top && !general ? { field: top, by: "topic" } : { field: "", by: "" };
}
/** Praktikum am Titel. "intern / extern" heißt intern im deutschen Sinn, Schülerpraktika zählen nicht. */
export const isIntern = (title: string) => /praktik(um|a\b|ant)|praxissemester|\binternships?\b|\bintern\b(?!\s*[\/&+]\s*extern)/i.test(title) && !/sch(ü|ue)lerpraktik/i.test(title);
export type Entry = "trainee" | "direct" | "rot" | "intern";
export const ENTRY: Entry[] = ["trainee", "direct", "rot", "intern"];
export const entryKind = (title: string, field: string): Entry => isIntern(title) ? "intern" : field === "rot" ? "rot" : GRADUATE.test(plain(title)) ? "trainee" : "direct";
