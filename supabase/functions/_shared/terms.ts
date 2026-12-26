// Feste Begriffe für Kenntnisse und Studienfächer. CV und Stellen werden auf dieselbe Liste gebracht, danach vergleicht das Skript nur noch Wörter.
// Den CV ordnet die KI einmal ein. In den Stellen findet found() die Begriffe über ihre Schreibweisen, im Probelauf bei 493 von 500 Stellen, deshalb braucht es dort keine KI.
import { plain } from "./geo.ts";

// Name, dann weitere Schreibweisen. Ein ~ davor heißt: sehr verbreitet, zählt halb.
const LIST = `
~Excel|MS Office|Microsoft Office|Office 365|Spreadsheet
~PowerPoint|Präsentation|Presentation
SAP|S/4HANA|SAP ERP|ABAP
ERP systems|ERP|Navision|Dynamics 365
Salesforce|CRM|HubSpot
DATEV
Power BI|Tableau|Qlik|Business Intelligence|Dashboard
SQL|Datenbank|Database|PostgreSQL|MySQL
Python
R|RStudio
VBA|Makro
Java|Spring Boot|Kotlin
JavaScript|TypeScript|React|Angular|Vue|Node.js
C#|.NET
C++|Embedded C
Web development|HTML|CSS|PHP|WordPress
Mobile development|Android|iOS|Swift|Flutter
Cloud|AWS|Azure|Google Cloud|GCP
DevOps|Docker|Kubernetes|CI/CD|Terraform
Linux|Unix
IT security|Cybersecurity|Information Security|ISO 27001|Informationssicherheit
Networks|Netzwerktechnik|Cisco|TCP/IP
Software testing|Test Automation|Softwaretest|QA Engineer
Requirements engineering|Anforderungsanalyse|Requirements Analysis|Anforderungsmanagement
~Agile|Scrum|Kanban|Jira|SAFe
Machine learning|Deep Learning|TensorFlow|PyTorch|Maschinelles Lernen
Generative AI|LLM|Prompt Engineering|Künstliche Intelligenz|Artificial Intelligence
Data analysis|Datenanalyse|Data Analytics|Datenauswertung
Data engineering|ETL|Data Warehouse|Databricks|Snowflake
Statistics|Statistik|SPSS|Stata|Ökonometrie|Econometrics
Financial modelling|Financial Modeling|Finanzmodell|DCF
Financial analysis|Finanzanalyse|Bilanzanalyse|Financial Statement Analysis|Jahresabschlussanalyse
Valuation|Unternehmensbewertung|Company Valuation
M&A|Mergers|Due Diligence|Transaktionen
Controlling|Budgeting|Forecasting|Kostenrechnung|Cost Accounting|FP&A|Budgetierung
Accounting|Buchhaltung|Rechnungswesen|Bookkeeping|Finanzbuchhaltung
IFRS|HGB|US GAAP|Konzernabschluss|Jahresabschluss
Reporting|Berichtswesen|KPI|Management Reporting
Audit|Wirtschaftsprüfung|Internal Audit|Revision
Tax|Steuerrecht|Steuern|Umsatzsteuer
Treasury|Liquiditätsplanung|Cash Management
Capital markets|Kapitalmarkt|Bloomberg|Wertpapier|Portfolio Management|Asset Management
Private equity|Venture Capital
Risk management|Risikomanagement|Risk Analysis|Basel III|MaRisk
Credit analysis|Kreditanalyse|Kreditrisiko|Credit Risk
Insurance|Versicherung|Solvency II|Underwriting
Actuarial methods|Aktuar|Versicherungsmathematik
Strategy|Strategieentwicklung|Business Strategy|Geschäftsstrategie
Market research|Marktforschung|Marktanalyse|Market Analysis|Wettbewerbsanalyse|Competitor Analysis
Business development|Geschäftsentwicklung
Consulting|Beratung|Unternehmensberatung|Client Projects
Process management|Prozessmanagement|Prozessoptimierung|Process Improvement|BPMN|Prozessanalyse
Change management|Transformation|Organisationsentwicklung
~Project management|Projektmanagement|Projektleitung|Projektsteuerung|PRINCE2|MS Project
Product management|Produktmanagement|Product Owner|Roadmap
Sales|Vertrieb|Verkauf|Akquise|Neukundengewinnung|Account Management|Key Account
Customer service|Kundenbetreuung|Kundenservice|Customer Success|Customer Support
Negotiation|Verhandlung|Vertragsverhandlung
Pricing|Preisgestaltung|Kalkulation
E-commerce|Onlineshop|Shopify|Amazon Marketplace
Online marketing|Digital Marketing|Performance Marketing|Google Ads|Meta Ads|Onlinemarketing
SEO|SEA|Suchmaschinenoptimierung
Social media|Community Management|Instagram|TikTok
Content creation|Content Marketing|Copywriting|Redaktion|Texterstellung|Editorial
Brand management|Markenführung|Branding
Web analytics|Google Analytics|A/B Testing|Webanalyse
PR and communications|Public Relations|Öffentlichkeitsarbeit|Unternehmenskommunikation|Corporate Communications|Pressearbeit
Event management|Veranstaltung|Eventplanung|Messeorganisation
Graphic design|Adobe Creative|Photoshop|InDesign|Illustrator|Canva|Grafikdesign
UX design|UI Design|Figma|Usability|User Research
Video production|Videoproduktion|Premiere Pro|After Effects|Videoschnitt|Photography
Purchasing|Einkauf|Procurement|Beschaffung|Strategic Sourcing
Supply chain|Lieferkette|SCM|Supply Chain Management
Logistics|Logistik|Transport|Spedition|Warehouse|Lagerlogistik
Demand planning|Bedarfsplanung|Disposition|Inventory Management|Bestandsmanagement
Production planning|Produktionsplanung|PPS|Fertigungssteuerung|Arbeitsvorbereitung
Lean management|Kaizen|5S|Lean Production|Six Sigma
Quality management|Qualitätsmanagement|ISO 9001|Qualitätssicherung|Quality Assurance|FMEA
Manufacturing technology|Fertigungstechnik|CNC|Zerspanung|Produktionstechnik|Additive Manufacturing
CAD|SolidWorks|CATIA|AutoCAD|Siemens NX|Creo|Inventor
Simulation|FEM|FEA|Ansys|CFD|Simulink
MATLAB
Mechanical design|Konstruktion|Maschinenbau|Mechanical Engineering
Materials science|Werkstofftechnik|Materialwissenschaft
Thermodynamics|Thermodynamik|Verfahrenstechnik|Process Engineering|Heat Transfer
Automotive engineering|Fahrzeugtechnik|Automotive|Powertrain
Aerospace engineering|Luft- und Raumfahrt|Aviation
Automation|Automatisierungstechnik|SPS|PLC|TIA Portal|Robotics|Robotik
Control engineering|Regelungstechnik|Control Systems
Electrical engineering|Elektrotechnik|Schaltungsdesign|Circuit Design|EPLAN
Electronics|Elektronik|PCB|FPGA|VHDL|Mikroelektronik
Semiconductors|Halbleiter
Embedded systems|Mikrocontroller|Microcontroller|Firmware
Power engineering|Energietechnik|Netzplanung|Hochspannung|Power Systems
Renewable energy|Erneuerbare Energien|Photovoltaik|Windenergie|Solar|Wasserstoff
Energy markets|Energiewirtschaft|Energiehandel|Energy Trading
Building services|TGA|HVAC|Gebäudetechnik|Versorgungstechnik
Construction management|Bauleitung|HOAI|VOB|Baumanagement|Ausschreibung
Structural engineering|Statik|Tragwerksplanung|Stahlbau
BIM|Revit|Building Information Modeling
Architecture|Architektur|Stadtplanung|Urban Planning
Real estate|Immobilien|Property Management|Asset Management Immobilien
Geodata|GIS|Vermessung|ArcGIS|QGIS
Research and development|Forschung|F&E|Produktentwicklung|Product Development
Laboratory work|Labor|Laborarbeit|Lab Work
Chemistry|Chemie|HPLC|Analytik|Analytical Chemistry
Biotechnology|Biotechnologie|Zellkultur|Cell Culture|PCR|Molekularbiologie
Physics|Physik|Optics|Optik|Photonics
Pharmaceuticals|Pharma|Pharmazie|Drug Development
GMP|GxP|Good Manufacturing Practice
Regulatory affairs|Zulassung|MDR|Medical Device Regulation
Clinical trials|Klinische Studien|Clinical Research|GCP Studien
Medical technology|Medizintechnik|Medical Devices
Healthcare|Gesundheitswesen|Krankenhaus|Hospital
Sustainability|Nachhaltigkeit|ESG|CSRD|CSR|Corporate Sustainability
Environmental management|Umweltmanagement|Umweltschutz|ISO 14001|Umweltplanung
Occupational safety|Arbeitssicherheit|Arbeitsschutz|EHS|HSE
Food technology|Lebensmitteltechnologie|HACCP|Lebensmittel
Agriculture|Landwirtschaft|Agrarwissenschaft
Recruiting|Talent Acquisition|Personalauswahl|Active Sourcing
HR management|Personalwesen|Human Resources|Personalentwicklung|HR Development|Personalmanagement
Payroll|Gehaltsabrechnung|Entgeltabrechnung|Lohnabrechnung
Labour law|Arbeitsrecht|Betriebsverfassung
Training and teaching|Schulung|Didaktik|Teaching|E-Learning|Unterricht|Workshop Facilitation
Contract law|Vertragsrecht|Vertragsmanagement|Contract Management|Zivilrecht
Corporate law|Gesellschaftsrecht|Handelsrecht
Compliance|Geldwäsche|AML|KYC
Data protection|Datenschutz|DSGVO|GDPR
Public administration|Öffentliche Verwaltung|Verwaltungsrecht|Haushaltsrecht
Policy analysis|Politikanalyse|Public Affairs|Public Policy
Grant management|Fördermittel|Drittmittel|Funding
Psychology|Psychologie|Diagnostik
Social work|Sozialarbeit|Sozialpädagogik|Beratungsgespräche
Tourism and hospitality|Tourismus|Hotellerie|Hospitality
Retail|Einzelhandel|Category Management|Merchandising
Team leadership|Teamleitung|Mitarbeiterführung|People Management
`.trim().split("\n").map((l) => { const [n, ...more] = l.replace(/^~/, "").split("|"); return { name: n, half: l[0] === "~", words: [n, ...more] }; });
export const TERMS = LIST.map((t) => t.name);
const HALF = new Set(LIST.filter((t) => t.half).map((t) => t.name));
export const weightOf = (t: string) => (HALF.has(t) ? 0.5 : 1);

const STUDY_LIST = `
business|betriebswirtschaft|business administration|wirtschaftswissenschaft|economics|volkswirtschaft|vwl|bwl|management|finance|accounting|marketing
industrial|wirtschaftsingenieur|industrial engineering
mechanical|maschinenbau|mechanical engineering|fahrzeugtechnik|mechatronik|produktionstechnik|luft- und raumfahrttechnik|verfahrenstechnik
electrical|elektrotechnik|electrical engineering|informationstechnik|energietechnik|automatisierungstechnik
construction|bauingenieur|civil engineering|architektur|architecture|gebäudetechnik|immobilienwirtschaft
computing|informatik|computer science|wirtschaftsinformatik|software engineering|information systems|data science
maths|mathematik|mathematics|statistik|physik|physics
science|chemie|chemistry|biologie|biology|biotechnologie|pharmazie|lebensmitteltechnologie
health|medizin|medicine|gesundheitsmanagement|medizintechnik|public health|pflegewissenschaft
environment|umwelt|environmental|geographie|agrarwissenschaft|nachhaltigkeitsmanagement|geowissenschaft
law|rechtswissenschaft|jura|wirtschaftsrecht|law
social|psychologie|psychology|soziologie|politikwissenschaft|political science|pädagogik|sozialwissenschaft|soziale arbeit
media|kommunikationswissenschaft|medien|journalismus|design|communication studies
humanities|germanistik|geschichte|philosophie|linguistics|kulturwissenschaft|sprachwissenschaft
`.trim().split("\n").map((l) => { const [k, ...words] = l.split("|"); return { k, words }; });
export const STUDIES = STUDY_LIST.map((s) => s.k);

// Kurze Begriffe wie R oder SPS zählen nur als ganzes, genau geschriebenes Wort. Längere deutsche Wörter dürfen in Zusammensetzungen stehen
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const matcher = (words: string[]) => {
  const short = words.filter((w) => w.length <= 4), long = words.filter((w) => w.length > 4);
  const a = short.length ? new RegExp(`(?<![\\p{L}\\d&+#/.-])(${short.map(esc).join("|")})(?![\\p{L}\\d&+#/-])`, "u") : null, b = long.length ? new RegExp(`(?<![\\p{L}\\d])(${long.map(esc).join("|")})`, "iu") : null;
  return (t: string) => !!(a?.test(t) || b?.test(t));
};
const FIND = LIST.map((t) => [t.name, matcher(t.words)] as const), FIND_STUDY = STUDY_LIST.map((s) => [s.k, matcher(s.words)] as const);
/** Begriffe, die im Text vorkommen */
export const found = (text: unknown, max = 40) => { const t = String(text ?? ""); return t ? FIND.filter(([, f]) => f(t)).map(([n]) => n).slice(0, max) : []; };
export const foundStudies = (text: unknown) => { const t = String(text ?? ""); return t ? FIND_STUDY.filter(([, f]) => f(t)).map(([k]) => k).slice(0, 4) : []; };

/** Nummern oder Namen aus der Antwort der KI, Unbekanntes fällt weg */
export const termsOf = (v: unknown, max: number) => [...new Set((Array.isArray(v) ? v : []).map((x) => (typeof x === "number" || /^\d+$/.test(String(x)) ? TERMS[Number(x) - 1] : TERMS.find((t) => plain(t) === plain(x)))).filter((t): t is string => !!t))].slice(0, max);
export const studiesOf = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((s) => STUDIES.includes(s)))].slice(0, 5);
export const termList = () => TERMS.map((t, i) => `${i + 1} ${t}`).join("; ");
