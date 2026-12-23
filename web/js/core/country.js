// Land einer Stelle: Namen und Kürzel vereinheitlichen und aus dem Ort ablesen, ohne KI. Gespeichert und angezeigt wird der englische Name.
const CODES=('AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PR PS PT PY QA RO RS RU RW SA SC SD SE SG SI SK SL SM SN SO SR SV SY TD TG TH TJ TL TM TN TO TR TT TW TZ UA UG US UY UZ VE VN XK YE ZA ZM ZW').split(' ');
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
const names=l=>new Intl.DisplayNames([l],{type:'region'});
const NAME={},BY=new Map();
{const fix={CZ:'Czech Republic',TR:'Turkey',HK:'Hong Kong',MO:'Macao'},en=names('en');
  for(const c of CODES)NAME[c]=fix[c]||en.of(c);
  for(const l of ['de','fr','es','it','nl','en']){const n=names(l);for(const c of CODES)BY.set(norm(n.of(c)),NAME[c])}
  for(const c of CODES)BY.set(norm(NAME[c]),NAME[c]);
  for(const [c,l] of Object.entries({US:'usa|us|u s|u s a|united states of america|vereinigte staaten von amerika|america',GB:'uk|u k|great britain|england|scotland|wales|northern ireland|grossbritannien|schottland',DE:'brd|bundesrepublik deutschland|deutschlandweit|bundesweit|allemagne|germany wide',NL:'holland|the netherlands',CZ:'czechia|tschechien',CH:'swiss|schweiz suisse svizzera',CN:'pr china|mainland china',KR:'korea|republic of korea',AE:'uae|vae',IE:'republic of ireland',DK:'danmark',SE:'sverige',NO:'norge',FI:'suomi',PL:'polska',PT:'portugal',HU:'magyarorszag',TR:'turkiye'}))l.split('|').forEach(x=>BY.set(x,NAME[c]))}
const A3={DEU:'DE',AUT:'AT',CHE:'CH',GBR:'GB',FRA:'FR',ITA:'IT',ESP:'ES',NLD:'NL',BEL:'BE',LUX:'LU',POL:'PL',CZE:'CZ',DNK:'DK',SWE:'SE',NOR:'NO',FIN:'FI',IRL:'IE',PRT:'PT',LIE:'LI'};
export const COUNTRIES=[...new Set(Object.values(NAME))].sort((a,b)=>a.localeCompare(b,'en'));
/* Kürzel im freien Text nur aus dieser Liste. Andere stehen oft für Bundesstaaten oder Kantone (CA, IN, BW, BE). */
const FREE=new Set('DE AT CH NL FR GB UK IT ES PL CZ DK SE NO FI IE PT US LI HU RO TR GR JP CN AU'.split(' '));
/* Große Orte und deutsche Länder, für alles andere fragt die App einmal gebündelt die KI (features/country.js). */
const PLACES=new Map();
for(const [c,l] of Object.entries({
  DE:'berlin|hamburg|munich|munchen|muenchen|cologne|koln|koeln|frankfurt|frankfurt am main|frankfurt a m|frankfurt main|stuttgart|dusseldorf|duesseldorf|leipzig|dortmund|essen|bremen|dresden|hannover|hanover|nuremberg|nurnberg|nuernberg|duisburg|bochum|wuppertal|bielefeld|bonn|munster|muenster|mannheim|karlsruhe|augsburg|wiesbaden|monchengladbach|gelsenkirchen|aachen|braunschweig|kiel|chemnitz|magdeburg|krefeld|mainz|lubeck|rostock|kassel|potsdam|saarbrucken|osnabruck|oldenburg|leverkusen|heidelberg|darmstadt|regensburg|ingolstadt|wurzburg|wolfsburg|ulm|heilbronn|gottingen|erlangen|jena|erfurt|ludwigshafen|walldorf|herzogenaurach|bayern|bavaria|hessen|nordrhein westfalen|north rhine westphalia|nrw|baden wurttemberg|niedersachsen|lower saxony|sachsen|saxony|rheinland pfalz|thuringen|brandenburg|schleswig holstein|saarland|sachsen anhalt|mecklenburg vorpommern',
  AT:'vienna|wien|graz|linz|salzburg|innsbruck|klagenfurt',CH:'zurich|zuerich|basel|geneva|geneve|genf|bern|lausanne|lucerne|luzern|zug|winterthur|st gallen',
  NL:'amsterdam|rotterdam|the hague|den haag|utrecht|eindhoven',BE:'brussels|brussel|bruxelles|antwerp|antwerpen',FR:'paris|lyon|marseille|toulouse',GB:'london|edinburgh|glasgow',ES:'madrid|barcelona',IT:'rome|roma|milan|milano|mailand',PT:'lisbon|lisboa|lissabon|porto',IE:'dublin',DK:'copenhagen|kobenhavn|kopenhagen',SE:'stockholm|gothenburg|goteborg',NO:'oslo',FI:'helsinki',PL:'warsaw|warszawa|warschau|krakow|wroclaw',CZ:'prague|praha|prag',HU:'budapest',RO:'bucharest|bukarest',TR:'istanbul',AE:'dubai|abu dhabi',JP:'tokyo',CN:'shanghai|beijing',US:'new york|new york city|san francisco|chicago|boston|los angeles',CA:'toronto|montreal',AU:'sydney|melbourne',IN:'mumbai|bangalore|bengaluru'
}))l.split('|').forEach(x=>PLACES.set(x,NAME[c]));

/* Land aus einer verlässlichen Angabe (Feld der Anzeige, Eingabe, KI), auch mehrere. keep lässt Unbekanntes stehen, wie es eingetippt wurde. */
export function normCountry(v,keep){
  const one=x=>{const t=x.trim(),u=t.toUpperCase();return NAME[A3[u]||u]||BY.get(norm(t))||(keep?t:'')};
  const s=String(v||'').replace(/\s+/g,' ').trim().slice(0,120);
  const whole=one(s);if(whole&&!(keep&&whole===s))return whole;
  return[...new Set(s.split(/\s*[,;/|]\s*/).map(one).filter(Boolean))].slice(0,5).join(', ')}
/* Steht genau hier ein Land? Remote-Zusätze zählen nicht mit. */
const landOf=t=>{const x=String(t||'').trim();if(/^[A-Z]{2,3}$/.test(x)){const c=A3[x]||x;return x==='USA'||FREE.has(c)?normCountry(c):''}
  const n=norm(x).replace(/^(?:remote|hybrid|home ?office)(?: (?:in|within|innerhalb))? /,'');return n==='georgia'||n.length<4?'':BY.get(n)||''};
const POST=/^\d[\d -]{3,}$/;
const segs=loc=>String(loc||'').split(/\s*[;|]\s*/).filter(Boolean).map(s=>{
  const t=s.replace(/\(([^)]*)\)/g,(m,x)=>landOf(x)?', '+x:m).replace(/^([A-Z]{2})\s*-\s*(?=\p{L})/u,(m,c)=>landOf(c)?c+', ':m).split(/\s*,\s*|\s+[-–—]\s+/).filter(Boolean).map(x=>({x,land:landOf(x)}));
  if(t.some(y=>y.land===NAME.US))t.forEach(y=>{if(y.x==='DE')y.land=''}); // Wilmington, DE, US
  return t});
const cityOf=t=>PLACES.get(norm(t.x.replace(/^\d{4,5}\s+/,'')))||'';
/* Länder eines Abschnitts. Der bekannte Ortsname zählt nur, wenn nichts Unbekanntes dabeisteht, etwa London, Ontario. */
const landsOf=t=>{const L=t.map(y=>y.land).filter(Boolean);if(L.length)return L;
  const p=t.filter(y=>!POST.test(y.x)&&!/^(?:remote|hybrid)$/i.test(y.x)).map(cityOf);return p.length&&p.every(Boolean)?p:[]};
/* Land aus dem Ortsfeld, leer wenn es für einen der Orte nicht sicher ist */
export function countryFrom(loc){const L=segs(loc).map(landsOf);return L.length&&L.every(x=>x.length)?[...new Set(L.flat())].slice(0,5).join(', '):''}
/* country null oder fehlend heißt noch nicht bestimmt, leer heißt keine Angabe */
export const countryOf=a=>a.country??countryFrom(a.location);
/* Ort mit Land für die Anzeige, das Land steht nie doppelt da */
export function placeOf(a){
  const loc=String(a.location||'').trim(),C=countryOf(a);if(!C)return loc;
  const want=C.split(', '),many=want.length>1;let out=segs(loc).map(t=>{
    const own=many?[...new Set(landsOf(t))].filter(x=>want.includes(x)):[];
    return[...new Set([...t.filter(y=>!y.land&&!POST.test(y.x)).map(y=>y.x),...own])].join(', ')}).filter(Boolean).join('; ');
  const seen=' '+norm(out)+' ',rest=want.filter(x=>!seen.includes(' '+norm(x)+' ')).join(', ');
  return[out,rest].filter(Boolean).join(', ')}
