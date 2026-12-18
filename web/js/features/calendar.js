// Kalender: Termine, Zuordnung, Verschieben. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { S } from '../core/state.js?v=1.3.16';
import { esc, fmtD, iso, monday, pad, toast, today } from '../core/util.js?v=1.3.16';
import { evId, mcpCall } from './assistant.js?v=1.3.16';
import { setDone, zClone, zPut } from './zeit.js?v=1.3.16';
import { evAdd, save } from './detail.js?v=1.3.16';
import { WEND, renderStats, renderToday } from './dashboard.js?v=1.3.16';
import { renderTop } from './board.js?v=1.3.16';
import { getMcp } from './coverletter.js?v=1.3.16';


export function kind(sum){const s=(sum||'').toLowerCase();if(/pl-?300/.test(s))return'learn';if(/kopfrechn|mental math/.test(s))return'rout';if(/interview|gespräch|assessment|onlinetest|online test|telefonat|call|case/.test(s))return'meet';if(/weiterbild|lernen|power bi|sap|\bki\b|kurs|learning|course/.test(s))return'learn';if(/nachfass|follow/.test(s))return'follow';return'app'}
export function evTime(e,k){const v=e[k];if(!v)return null;if(typeof v==='string')return new Date(v);if(v.dateTime)return new Date(v.dateTime);if(v.date)return null;return null}
export function evList(p){if(!p)return[];if(Array.isArray(p))return p;return p.items||p.events||[]}
export const laneEv=id=>S.events.find(e=>(e.id||e.eventId)===id)||[...S.dayCache.values()].flat().find(e=>(e.id||e.eventId)===id);
const isoL=d=>iso(d)+'T'+pad(d.getHours())+':'+pad(d.getMinutes())+':00';
export const evS=e=>evTime(e,'start')||evTime(e,'startTime'),evE=e=>evTime(e,'end')||evTime(e,'endTime');
/* Auto-check: ticks today's blocks when the work is visibly done.
   "Nachfassen: X" when a mail to X went out today, "Bewerbung: X" when X was applied to today or a mail to X went out today.
   A block Nils unticked after an auto-tick stays open. */
export const anorm=t=>String(t||'').toLowerCase().replace(/[äöüß]/g,c=>({ä:'ae',ö:'oe',ü:'ue',ß:'ss'})[c]).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const COSTOP=new Set(['deutsche','deutschland','germany','gmbh','group','holding','international','services','service','und','the','company','konzern','markt','digital']);
export const coKeys=n=>anorm(n).replace(/['’]/g,'').split(/[^a-z0-9]+/).filter(w=>w.length>=3&&!COSTOP.has(w));
export function coMatch(name,hay){const ks=coKeys(name);return ks.length>0&&ks.some(k=>new RegExp('(^|[^a-z0-9])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^a-z0-9]|$)').test(hay))}
function appFor(name){const n=coKeys(name);let best=null;for(const a of S.apps.values()){if(['absage'].includes(a.phase))continue;if(coMatch(name,anorm(a.company+' '+(a.tab||'')))||n.length&&coKeys(a.company).some(k=>n.includes(k))){if(!best||a.lastMove>best.lastMove)best=a}}return best}
let autoBusy=false,autoLast=0;
export async function autoCheck(force){
  if(autoBusy||!S.db||!S.dbReady||!S.events.length)return;if(!force&&Date.now()-autoLast<240000)return;
  const nowT=new Date();
  const open=S.events.filter(e=>{const id=evId(e),s=evS(e);if(!id||!s||iso(s)!==today||(S.done||{})[id]||(S.doneAuto||{})[id])return false;return /^(nachfassen|bewerbung|follow up|application)\s*:/i.test(e.summary||'')});
  if(!open.length)return;
  autoBusy=true;autoLast=Date.now();
  try{
    let sent=null;
    const getSent=async()=>{if(sent)return sent;sent=[];try{const r=await mcpCall('Gmail','search_threads',{query:'in:sent after:'+today.replace(/-/g,'/'),pageSize:30,view:'THREAD_VIEW_MINIMAL'});
      for(const t of (r&&r.threads)||[])for(const m of t.messages||[]){if(!/sent/i.test((m.labelIds||[]).join(' '))&&m.labelIds&&m.labelIds.length)continue;if(m.date){const d=new Date(m.date);if(!isNaN(d)&&iso(d)!==today)continue}sent.push({to:[...(m.toRecipients||[]),...(m.ccRecipients||[])].join(' '),hay:anorm([...(m.toRecipients||[]),...(m.ccRecipients||[]),m.subject||''].join(' ')),subject:m.subject||''})}}catch(x){}return sent};
    for(const e of open){
      const m=/^[^:]+:\s*(.+)$/.exec(e.summary||'');if(!m)continue;const co=m[1].trim();const fu=/^(nachfassen|follow up)/i.test(e.summary);
      let why='';
      if(!fu){const a=appFor(co);if(a&&a.appliedAt===today)why='applied today'}
      if(!why){const hit=(await getSent()).find(x=>coMatch(co,x.hay));if(hit)why='mail to '+(hit.to.split(' ')[0]||co)}
      if(!why)continue;
      const ok=await setDone(e,true,true);if(!ok)continue;
      if(fu){const a=appFor(co);if(a&&!(a.events||[]).some(v=>v.date===today&&/follow/i.test(v.title)))await save(a.id,{lastMove:today,events:evAdd(a,'Followed up by mail')})}
      toast('✓ '+(e.summary||'')+' checked off automatically ('+why+')');
    }
  }finally{autoBusy=false}
}
/* Nach Verschieben oder Bearbeiten steht der Termin in der Liste seines neuen Tages. */
export function evRehome(e){const s=evS(e);if(!s)return;const ds=iso(s),d0=new Date(ds+'T00:00:00');
  for(const [k,v] of S.dayCache){const i=v.indexOf(e);if(i>=0&&k!==ds)v.splice(i,1)}
  if(d0>=monday&&d0<WEND){if(!S.events.includes(e))S.events.push(e)}
  else{const l=S.dayCache.get(ds);if(l&&!l.includes(e))l.push(e)}}
export async function editEvent(e,title,st,en){
  const id=e.id||e.eventId;const old={summary:e.summary,start:e.start,end:e.end,startTime:e.startTime,endTime:e.endTime};
  e.summary=title;e.start={dateTime:isoL(st)};e.end={dateTime:isoL(en)};delete e.startTime;delete e.endTime;evRehome(e);
  renderToday();renderTop();renderStats();
  try{const mcp=await getMcp();if(!mcp)throw new Error('mcp');
    await mcp.callTool('Google Calendar','update_event',{eventId:id,summary:title,startTime:isoL(st),endTime:isoL(en),notificationLevel:'NONE'});
    const x=S.zeit&&S.zeit.sess&&S.zeit.sess[id];if(x&&x.titel!==title){const z=zClone();z.sess[id].titel=title;zPut(z,true)}
    toast('Saved')}
  catch(x){for(const k in old){if(old[k]===undefined)delete e[k];else e[k]=old[k]}evRehome(e);renderToday();renderTop();renderStats();toast(x&&x.code==='needs_reauth'?'Reconnect Google Calendar':'Could not save the changes')}
}
export async function moveEvent(e,ns){
  const s=evS(e),en=evE(e);if(!s)return;
  const ne=new Date(ns.getTime()+(en?en-s:36e5));
  const old={start:e.start,end:e.end,startTime:e.startTime,endTime:e.endTime};
  e.start={dateTime:isoL(ns)};e.end={dateTime:isoL(ne)};delete e.startTime;delete e.endTime;
  renderToday();renderTop();renderStats();
  try{
    const mcp=await getMcp();if(!mcp)throw new Error('mcp');
    await mcp.callTool('Google Calendar','update_event',{eventId:e.id||e.eventId,startTime:isoL(ns),endTime:isoL(ne),notificationLevel:'NONE'});
    toast('Moved to '+(iso(ns)===today?'':fmtD(iso(ns))+' ')+pad(ns.getHours())+':'+pad(ns.getMinutes()));
  }catch(x){for(const k in old){if(old[k]===undefined)delete e[k];else e[k]=old[k]}renderToday();renderTop();renderStats();toast(x.code==='needs_reauth'?'Reconnect Google Calendar':'Could not move the event')}
}
function freeSlot(e){
  const s=evS(e),en=evE(e);if(!s)return null;const dur=en?en-s:36e5;const H0=Math.min(10,s.getHours()),H1=Math.max(18,Math.ceil(en?en.getHours()+en.getMinutes()/60:s.getHours()+1));
  const d=new Date(s);
  for(let i=0;i<10;i++){
    do{d.setDate(d.getDate()+1)}while(d.getDay()===0||d.getDay()===6);
    const day0=new Date(d);day0.setHours(0,0,0,0);const day1=new Date(day0);day1.setDate(day1.getDate()+1);
    const lo=new Date(day0);lo.setHours(H0);const hi=new Date(day0);hi.setHours(H1);
    const busy=S.events.filter(x=>x!==e).map(x=>[evS(x),evE(x)]).filter(([a,b])=>a&&b&&a<day1&&b>day0);
    const pref=new Date(day0);pref.setHours(s.getHours(),s.getMinutes(),0,0);const cands=[pref];
    for(let m=H0*60;m+dur/6e4<=H1*60;m+=15){const c=new Date(day0);c.setMinutes(m);cands.push(c)}
    for(const c of cands){const ce=new Date(c.getTime()+dur);if(c<lo||ce>hi)continue;if(!busy.some(([a,b])=>c<b&&ce>a))return c}
  }
  return null;
}
async function notToday(e){const c=freeSlot(e);if(!c)return toast('No free slot in the next days');await moveEvent(e,c)}
export async function deleteEvent(e){
  const id=e.id||e.eventId;const i=S.events.indexOf(e);S.events=S.events.filter(x=>x!==e);for(const [k,v] of S.dayCache)S.dayCache.set(k,v.filter(x=>x!==e));renderToday();renderTop();renderStats();
  try{const mcp=await getMcp();if(!mcp)throw new Error('mcp');await mcp.callTool('Google Calendar','delete_event',{eventId:id,notificationLevel:'NONE'});toast('Deleted')}
  catch(x){S.events.splice(Math.max(0,i),0,e);renderToday();renderTop();renderStats();toast('Could not delete the event')}
}
/* Event notes: Google Calendar descriptions are HTML. Only text, line breaks, bold, italic, lists and https links are kept. */
function linkify(t,out){const re=/https:\/\/[^\s<>"')]+/g;let i=0,m;while((m=re.exec(t))){if(m.index>i)out.append(t.slice(i,m.index));const a=document.createElement('a');a.href=m[0];a.target='_blank';a.rel='noopener noreferrer';a.textContent=m[0].length>48?m[0].slice(0,46)+'…':m[0];out.append(a);i=m.index+m[0].length}if(i<t.length)out.append(t.slice(i))}
export function descFrag(html){
  const src=String(html||'').trim();if(!src)return null;
  const doc=new DOMParser().parseFromString('<div>'+(/<[a-z][\s\S]*>/i.test(src)?src:esc(src).replace(/\n/g,'<br>'))+'</div>','text/html');
  const f=document.createDocumentFragment();
  const walk=(n,out)=>{for(const c of n.childNodes){
    if(c.nodeType===3){linkify(c.textContent,out);continue}
    if(c.nodeType!==1)continue;const tg=c.tagName;
    if(tg==='SCRIPT'||tg==='STYLE')continue;
    if(tg==='BR'){out.append(document.createElement('br'));continue}
    if(tg==='A'){const h=c.getAttribute('href')||'';if(/^https:\/\//i.test(h)){const a=document.createElement('a');a.href=h;a.target='_blank';a.rel='noopener noreferrer';a.textContent=c.textContent||h;out.append(a)}else linkify(c.textContent,out);continue}
    if(tg==='B'||tg==='STRONG'){const b=document.createElement('b');walk(c,b);out.append(b);continue}
    if(tg==='I'||tg==='EM'){const x=document.createElement('i');walk(c,x);out.append(x);continue}
    if(tg==='LI'){out.append('• ');walk(c,out);out.append(document.createElement('br'));continue}
    walk(c,out);if(tg==='P'||tg==='DIV')out.append(document.createElement('br'))}};
  walk(doc.body.firstChild,f);return f.childNodes.length?f:null}
