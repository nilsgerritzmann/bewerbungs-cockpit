// Kalender: Termine, Zuordnung, Verschieben. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { anorm, anyOf, coKeys, coTerms, shortBrand } from './mailquery.js?v=1.3.161';
export { anorm, coKeys };
import { S } from '../core/state.js?v=1.3.161';
import { $, WEND, esc, fmtD, iso, monday, pad, tickNow, toast, today } from '../core/util.js?v=1.3.161';
import { calChanged, evId, locT, mcpCall } from './assistant.js?v=1.3.161';
import { setDone } from './done.js?v=1.3.161';
import { evAdd, save } from './detail.js?v=1.3.161';
import { renderStats, renderSugg, renderToday, selDay } from './dashboard.js?v=1.3.161';
import { renderTop } from './board.js?v=1.3.161';
import { getDb, getMcp } from '../core/bridge.js?v=1.3.161';
import { closePop, openPop } from '../core/ui.js?v=1.3.161';


export function kind(sum){const s=(sum||'').toLowerCase();if(/pl-?300/.test(s))return'learn';if(/kopfrechn|mental math/.test(s))return'rout';if(/interview|gespräch|assessment|onlinetest|online test|telefonat|call|case/.test(s))return'meet';if(/weiterbild|lernen|power bi|sap|\bki\b|kurs|learning|course/.test(s))return'learn';if(/nachfass|follow/.test(s))return'follow';return'app'}
export function evTime(e,k){const v=e[k];if(!v)return null;if(typeof v==='string')return new Date(v);if(v.dateTime)return new Date(v.dateTime);if(v.date)return null;return null}
export function evList(p){if(!p)return[];if(Array.isArray(p))return p;return p.items||p.events||[]}
export const laneEv=id=>S.events.find(e=>(e.id||e.eventId)===id)||[...S.dayCache.values()].flat().find(e=>(e.id||e.eventId)===id);
const isoL=d=>iso(d)+'T'+pad(d.getHours())+':'+pad(d.getMinutes())+':00';
export const evS=e=>evTime(e,'start')||evTime(e,'startTime'),evE=e=>evTime(e,'end')||evTime(e,'endTime');
/* Auto-check: ticks today's blocks when the work is visibly done.
   "Nachfassen: X" when a mail to X went out today, "Bewerbung: X" when X was applied to today or a mail to X went out today.
   A block Nils unticked after an auto-tick stays open. */
export function coMatch(name,hay){const ks=[...shortBrand(name).map(anorm),...coKeys(name)];return ks.length>0&&ks.some(k=>new RegExp('(^|[^a-z0-9])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^a-z0-9]|$)').test(hay))}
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
    const getSent=async()=>{if(sent)return sent;sent=[];try{const r=await mcpCall('Gmail','search_threads',{query:'in:sent after:'+today.replace(/-/g,'/')+' '+anyOf(open.flatMap(e=>coTerms((/:\s*(.+)$/.exec(e.summary||'')||[])[1],true)),['to','cc','subject']),pageSize:30,view:'THREAD_VIEW_MINIMAL'});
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
  const id=e.id||e.eventId,i=S.events.indexOf(e),was=[...S.dayCache].filter(([,v])=>v.includes(e)).map(([k])=>k);S.events=S.events.filter(x=>x!==e);for(const [k,v] of S.dayCache)S.dayCache.set(k,v.filter(x=>x!==e));renderToday();renderTop();renderStats();
  try{const mcp=await getMcp();if(!mcp)throw new Error('mcp');await mcp.callTool('Google Calendar','delete_event',{eventId:id,notificationLevel:'NONE'});toast('Deleted')}
  catch(x){if(i>=0)S.events.splice(i,0,e);for(const k of was)S.dayCache.get(k)?.push(e);renderToday();renderTop();renderStats();toast('Could not delete the event')}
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


/* Start: initCalendar */
export function initCalendar(){S.drag=null;S.justDrag=0;
{
  const LN=$('lane');
  LN.addEventListener('pointerdown',ev=>{
    const b=ev.target.closest('.blk.mv');if(!b||ev.pointerType!=='mouse'||ev.button!==0)return;
    const e=laneEv(b.dataset.ev);if(!e)return;
    S.drag={b,e,y0:ev.clientY,top0:parseFloat(b.style.top),moved:false,pid:ev.pointerId,dmin:0};
  });
  LN.addEventListener('pointermove',ev=>{
    const d=S.drag;if(!d)return;const dy=ev.clientY-d.y0;
    if(!d.moved&&Math.abs(dy)<5)return;
    if(!d.moved){d.moved=true;d.b.classList.add('drag');try{d.b.setPointerCapture(d.pid)}catch(x){}closePop()}
    const step=(S.tl?S.tl.ph:48)/4,k=Math.round(dy/step);
    d.dmin=k*15;d.b.style.top=(d.top0+k*step)+'px';
    const ns=new Date(evS(d.e).getTime()+d.dmin*6e4);if(d.b.lastChild)d.b.lastChild.textContent=' '+pad(ns.getHours())+':'+pad(ns.getMinutes());
  });
  LN.addEventListener('pointerup',()=>{
    const d=S.drag;S.drag=null;if(!d||!d.moved)return;S.justDrag=Date.now();d.b.classList.remove('drag');
    if(!d.dmin){renderToday();return}
    moveEvent(d.e,new Date(evS(d.e).getTime()+d.dmin*6e4));
  });
  LN.addEventListener('pointercancel',()=>{if(S.drag){const m=S.drag.moved;S.drag=null;if(m)renderToday()}});
  LN.addEventListener('click',ev=>{const b=ev.target.closest('.blk');if(!b||Date.now()-S.justDrag<400)return;const e=laneEv(b.dataset.ev);if(e)openPop(e,b)});
  LN.addEventListener('keydown',ev=>{if((ev.key==='Enter'||ev.key===' ')&&ev.target.classList&&ev.target.classList.contains('blk')){ev.preventDefault();const e=laneEv(ev.target.dataset.ev);if(e)openPop(e,ev.target)}});
}


/* Neuer Termin per Ziehen. Auf freier Fläche der Tages- oder Wochenansicht mit der Maus ziehen, loslassen, Titel eingeben.
   Raster 15 Minuten. Die Wochenansicht bleibt beim Ziehen in der Spalte, in der gestartet wurde. */
{
  const LN=$('lane'),hm=d=>pad(d.getHours())+':'+pad(d.getMinutes()),mm=m=>pad(Math.floor(m/60))+':'+pad(m%60);
  const pos=ev=>{const tl=S.tl;if(!tl)return null;const r=LN.getBoundingClientRect(),HH=S.wk?46:0,y=ev.clientY-r.top-HH;
    let col=0,day=selDay();
    if(S.wk){const ws=selDay();ws.setDate(ws.getDate()-((ws.getDay()+6)%7));col=Math.min(6,Math.max(0,Math.floor((ev.clientX-r.left)/(r.width/7))));day=new Date(ws);day.setDate(day.getDate()+col)}
    const m=Math.round((tl.H0*60+y/tl.ph*60)/15)*15;
    return{col,day,y,m:Math.min(tl.H1*60,Math.max(tl.H0*60,m))}};
  const draw=()=>{const k=S.mk,tl=S.tl;if(!k||!tl)return;const a=Math.min(k.m0,k.m1),b=Math.max(k.m0,k.m1),HH=S.wk?46:0;
    const par=S.wk?LN.querySelectorAll('.wcol')[k.col]:LN;if(!par)return;
    if(!k.g){k.g=document.createElement('div');k.g.className='blk ghost';k.g.append(document.createElement('b'))}
    if(k.g.parentNode!==par)par.append(k.g);
    k.g.style.top=(HH+(a-tl.H0*60)/60*tl.ph)+'px';k.g.style.height=Math.max(4,(b-a)/60*tl.ph)+'px';k.g.firstChild.textContent=mm(a)+' to '+mm(b)};
  async function save(title,st,en){
    try{const r=await mcpCall('Google Calendar','create_event',{summary:title.slice(0,120),startTime:locT(st),endTime:locT(en),notificationLevel:'NONE'});
      const id=evId(r&&(r.event||r));const ev={id,summary:title.slice(0,120),start:{dateTime:locT(st)},end:{dateTime:locT(en)}};
      const ds=iso(st),d0=new Date(ds+'T00:00:00'),list=(d0>=monday&&d0<WEND)?S.events:S.dayCache.get(ds);
      if(list&&!(id&&list.some(x=>evId(x)===id)))list.push(ev);
      calChanged();toast('Added · '+title)}
    catch(x){toast(['server_not_connected','service_off'].includes(x&&x.code)?'Connect Google Calendar in the settings to add events':x&&x.code==='needs_reauth'?'Reconnect Google Calendar':'Could not add the event')}}
  function pop(k){
    const a=Math.min(k.m0,k.m1),b=Math.max(k.m0,k.m1);const st=new Date(k.day),en=new Date(k.day);st.setHours(Math.floor(a/60),a%60,0,0);en.setHours(Math.floor(b/60),b%60,0,0);
    const p=document.createElement('div');p.className='evp';p.id='evPop';p.setAttribute('role','dialog');p.setAttribute('aria-label','New event');
    const w=document.createElement('div');w.className='when';w.textContent=st.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})+', '+hm(st)+' to '+(b>=1440?'24:00':hm(en));
    const row=document.createElement('div');row.style.cssText='display:flex;gap:8px;align-items:center;margin-top:10px';
    const inp=document.createElement('input');inp.type='text';inp.placeholder='Title';inp.maxLength=120;inp.setAttribute('aria-label','Title');inp.style.cssText='flex:1;min-width:0;height:40px;border:1px solid var(--line2);border-radius:8px;padding:0 10px;background:var(--bg);color:var(--ink);font:inherit;font-size:15px';
    const ok=document.createElement('button');ok.type='button';ok.className='btn big pri';ok.title='Add';ok.setAttribute('aria-label','Add');ok.style.cssText='width:44px;height:40px;margin:0;flex:none;padding:0';
    ok.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    const go=()=>{const title=inp.value.trim();if(!title){inp.focus();return}closePop();save(title,st,en)};
    ok.onclick=go;inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}};
    row.append(inp,ok);p.append(w,row);document.body.append(p);k.pop=true;
    const r=k.g.getBoundingClientRect(),W=p.offsetWidth,H=p.offsetHeight;
    const x=Math.min(window.innerWidth-W-8,Math.max(8,r.left));let y=r.bottom+6;if(y+H>window.innerHeight-8)y=Math.max(8,r.top-H-6);
    p.style.left=x+'px';p.style.top=y+'px';inp.focus()}
  LN.addEventListener('pointerdown',ev=>{
    if(ev.pointerType!=='mouse'||ev.button!==0||S.drag||ev.target.closest('.blk,.wh'))return;
    const p=pos(ev);if(!p||(S.wk&&p.y<0))return;
    ev.preventDefault();S.mk={col:p.col,day:p.day,m0:p.m,m1:p.m,y0:ev.clientY,moved:false};
    try{LN.setPointerCapture(ev.pointerId)}catch(x){}});
  LN.addEventListener('pointermove',ev=>{const k=S.mk;if(!k||k.pop)return;
    if(!k.moved&&Math.abs(ev.clientY-k.y0)<6)return;
    const p=pos(ev);if(!p)return;k.moved=true;k.m1=p.m;draw()});
  LN.addEventListener('pointerup',()=>{const k=S.mk;if(!k||k.pop)return;
    if(!k.moved||k.m0===k.m1){closePop();return}
    pop(k)});
  LN.addEventListener('pointercancel',()=>{if(S.mk&&!S.mk.pop)closePop()});
}
(async()=>{
  const db=await getDb();if(!db)return;

  setTimeout(()=>autoCheck(true),4000);setInterval(()=>{if(!document.hidden)autoCheck()},300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(()=>autoCheck(),1500)});
})();

(async()=>{
  const mcp=await getMcp();
  if(!mcp){S.calErr='Calendar is not available in this view.';renderToday();return}
  const range=()=>{tickNow();return{startTime:iso(monday)+'T00:00:00',endTime:iso(WEND)+'T00:00:00',orderBy:'startTime',pageSize:250}}; // bei jedem Abruf neu, die App bleibt oft über Nacht offen
  const w=mcp.watchTool('Google Calendar','list_events',range,ev=>{
    if(ev.type==='data'){S.calErr=null;S.goOff=false;S.events=JSON.parse(JSON.stringify(evList(ev.result.payload)||[]));renderTop();renderToday();renderStats();if(!S.autoFirst){S.autoFirst=1;setTimeout(()=>autoCheck(true),800)}}
    else{const c=ev.error.code;S.goOff=c==='server_not_connected';renderSugg();if(['service_off','needs_reauth','server_not_connected','not_in_manifest','blocked_by_policy','approval_required'].includes(c)){S.events=[]}
      S.calErr=c==='service_off'?'Calendar is switched off. Connect it in the settings (gear).':c==='needs_reauth'?'Reconnect Google in the settings (gear).':c==='server_not_connected'?'Google is not connected. Connect it in the settings (gear).':c==='not_in_manifest'||c==='approval_required'?'Calendar access is not enabled for the cockpit.':'Calendar is not reachable right now.';renderToday();renderStats()}},{refetchInterval:300000});S.calFetch=w.refresh;
})();
}
