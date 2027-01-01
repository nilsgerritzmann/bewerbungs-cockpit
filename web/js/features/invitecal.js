// Erkannte Einladungen tragen Termin und Antwortfrist selbst in den Kalender ein, in Google oder ohne Google in den der App (owncal.js).
import { S } from '../core/state.js?v=1.3.219';
import { WEND, fmtD, iso, monday, today } from '../core/util.js?v=1.3.219';
import { mailCoMatch } from './mailquery.js?v=1.3.219';
import { anorm, evList } from './calendar.js?v=1.3.219';
import { calChanged, evId, locT, mcpCall } from './assistant.js?v=1.3.219';

const NAMES={interview:'Interview',assessment:'Assessment Center',test:'Test'};
/* Woran man erkennt, dass der Termin schon dasteht. Planungsblöcke wie "Bewerbung: Firma" zählen nicht. */
const SAME={date:/interview|gespraech|kennenlern|assessment|hiring|auswahl|test|runde|round/,frist:/deadline|frist|zusage|reply|antwort|confirm|bestaetig/};
const plus1=d=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+1);return iso(x)};
const isDay=d=>/^20\d\d-\d\d-\d\d$/.test(d||'')&&!isNaN(new Date(d+'T12:00:00'));

async function add(company,kind,day,title,start,dur){
  const r=await mcpCall('Google Calendar','list_events',{startTime:day+'T00:00:00',endTime:plus1(day)+'T00:00:00',orderBy:'startTime',pageSize:50});
  if(evList(r).some(e=>{const h=anorm(e.summary||'');return mailCoMatch(company,h)&&SAME[kind].test(h)}))return null;
  let a=day,b=plus1(day);
  if(start){const st=new Date(day+'T'+start);a=locT(st);b=locT(new Date(st.getTime()+(dur||60)*60e3))}
  const res=await mcpCall('Google Calendar','create_event',{summary:title.slice(0,120),startTime:a,endTime:b,notificationLevel:'NONE'});
  const id=evId(res&&(res.event||res));if(!id)return null;
  const ev={id,summary:title.slice(0,120),start:start?{dateTime:a}:{date:a},end:start?{dateTime:b}:{date:b}};
  const d0=new Date(day+'T00:00:00');
  if(d0>=monday&&d0<WEND){if(!S.events.some(x=>evId(x)===id))S.events.push(ev)}else if(S.dayCache)S.dayCache.delete(day);
  return{id,day,kind};
}
/**
 * termin mit datum, start, dauerMin, art, runde (invNorm in mail.js), frist als YYYY-MM-DD.
 * Gibt {made, text, failed} zurück. Vergangene Tage werden nicht eingetragen.
 */
export async function inviteToCalendar(company,termin,frist){
  const name=termin.runde||NAMES[termin.art]||'Invitation',want=[];
  if(isDay(termin.datum)&&termin.datum>=today)want.push(['date',termin.datum,company+' · '+name,termin.start,termin.dauerMin]);
  if(isDay(frist)&&frist>=today&&frist!==termin.datum)want.push(['frist',frist,company+' · Reply deadline']);
  const made=[];let failed=false;
  for(const w of want)try{const x=await add(company,...w);if(x)made.push(x)}catch(e){failed=true}
  if(made.length)calChanged();
  const text=failed?'Not added to the calendar':made.length?'In your calendar '+made.map(x=>(x.kind==='frist'?'deadline ':'')+fmtD(x.day)).join(' and '):'';
  return{made,text,failed};
}
export async function removeInvites(made){
  for(const x of made)try{await mcpCall('Google Calendar','delete_event',{eventId:x.id,notificationLevel:'NONE'});S.events=S.events.filter(e=>evId(e)!==x.id);if(S.dayCache)S.dayCache.delete(x.day)}catch(e){}
  calChanged();
}
