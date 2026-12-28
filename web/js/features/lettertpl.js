// Mehrere eigene Anschreiben als Vorlagen: Richtung vorschlagen, die passende zur Stelle wählen, andere Stellenart erkennen. Ohne KI, Oberfläche und Netz.
import { jobPlain } from './letter.js?v=1.3.205';

const one=x=>String(x??'').replace(/\s+/g,' ').trim();
/* Art der Stelle. Die Reihenfolge zählt für den Vorschlag, group für den Vergleich. */
const KINDS=[
  ['trainee','Trainee',/trainee|graduate (?:program|scheme)|(?:junior )?managers? program|nachwuchs(?:programm|führung|kräfte)|führungsnachwuchs|young professional.{0,12}program/i],
  ['intern','Internship',/praktik(?:um|ant)|\bintern(?:ship)?\b/i],
  ['student','Working student',/werkstudent|working student|studentische (?:hilfs|aushilfs)/i],
  ['dual','Dual study',/duales? studi/i],
  ['apprentice','Apprenticeship',/\bausbildung (?:als|zu[mr]?)\b|\bauszubildende|\bazubi|apprentice/i],
  ['thesis','Thesis',/(?:master|bachelor|abschluss)(?:arbeit|thesis)|\bthesis\b/i],
  ['consulting','Inhouse consulting',/in-?\s?house.{0,3}(?:consult|berat)|interne \p{L}*beratung/iu],
  ['consulting','Consulting',/consult(?:ing|ant)|(?:unternehmens|strategie|management)berat/i]];
export const kinds=t=>[...new Set(KINDS.filter(k=>k[2].test(String(t||''))).map(k=>k[0]))];
/* Eine Anzeige nennt ihre Art fast immer im Titel. Programme heißen oft anders, dann entscheidet der Text. */
export const jobKinds=a=>{const k=kinds(a.position);if(k.length)return k;const n=(jobPlain(a.job).match(/trainee|graduate program/gi)||[]).length;return n>1?['trainee']:[]};
/* Was der Brief über seine Stelle sagt: Betreff, sonst der Einstieg */
export const aboutOf=st=>one(st.subject&&st.subject.text||st.body[0].text).slice(0,200);
export const roleText=t=>one(one(t).replace(/^(?:betreff|subject|re)\s*:\s*/i,'').replace(/^(?:initiativ)?bewerbung\s+(?:(?:als|um|für|auf|zum|zur|im)\s+)*(?:(?:die|eine|einen|der|das|den)\s+)?(?:(?:stelle|position)\s+(?:als\s+)?)?/i,'').replace(/^(?:application|applying)\s+(?:for\s+)?(?:the\s+)?(?:(?:position|role)\s+(?:of|as)\s+)?/i,'').replace(/\s*[([][^)\]]*[)\]]/g,'').replace(/[,|].*$/,''));
export function dirOf(st){
  const s=st.subject?st.subject.text:'',k=KINDS.find(x=>x[2].test(s))||KINDS.find(x=>x[2].test(st.body[0].text));if(k)return k[1];
  const r=st.subject?roleText(s):'';return r?r.slice(0,40).trim():'General'}

const FILL=/^(?:bewerbung|stelle|position|general|application|junior|senior|manager|managerin|mitarbeiter|mitarbeiterin|project|projekt|gmbh|with|und|and|der|die|das|for|für|als|job)$/i;
const words=t=>[...new Set((String(t||'').toLowerCase().match(/\p{L}{3,}/gu)||[]).filter(w=>!FILL.test(w)).map(w=>w.slice(0,7)))];
export function score(t,a,lang){
  const mine=(t.dir||'')+' '+(t.about||''),k=kinds(mine),j=jobKinds(a),title=words(a.position),text=words(jobPlain(a.job).slice(0,4000)+' '+(a.category||'')),w=words(mine);
  const s=(j.some(x=>k.includes(x))?5:j.length&&k.length?-3:0)+w.filter(x=>title.includes(x)).length*2+Math.min(1.5,w.filter(x=>text.includes(x)).length*.5);
  return{s,lang:lang&&t.lang===lang?.4:0}}
/* Die passendste Vorlage. Bei Gleichstand die neuere, sie steht vorn. hit sagt, ob wirklich etwas passt. */
export function pickTpl(list,a,lang){
  let best=null;for(const t of list){const r=score(t,a,lang),v=r.s+r.lang;if(!best||v>best.v)best={t,v,hit:r.s>=1.5}}
  return best?{id:best.t.id,hit:best.hit}:null}
/* Sicher eine andere Art von Stelle, etwa Traineeprogramm statt Beratung. Alles Feinere entscheidet Gemini beim Schreiben. */
export const clash=(about,a)=>{const k=kinds(about),j=jobKinds(a);return!!k.length&&!!j.length&&!k.some(x=>j.includes(x))};
