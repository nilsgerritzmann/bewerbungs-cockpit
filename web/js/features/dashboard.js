// Dashboard: Heute, Woche, Statistik, Vorschläge. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { $, PHN, WEND, esc, iso, isoWk, monday, now, pad, tickNow, today } from '../core/util.js?v=1.3.168';
import { S } from '../core/state.js?v=1.3.168';
import { ASSISTANT_ON, mcpCall, renderVorg } from './assistant.js?v=1.3.168';
import { evList, evTime, kind } from './calendar.js?v=1.3.168';
import { MOB, RM, modeInfo, renderBoard, renderTop } from './board.js?v=1.3.168';
import { closePop, openPop } from '../core/ui.js?v=1.3.168';
import { renderRadar, renderRadarBtn } from './radar.js?v=1.3.168';
import { renderDay } from './mobile.js?v=1.3.168';
import { renderDetail } from './detail.js?v=1.3.168';
import { askGmail, gmailHint, googleOn } from './extras.js?v=1.3.168';

export function selDay(){const d=new Date(now);d.setHours(0,0,0,0);d.setDate(d.getDate()+(S.dayOff||0));return d}
export function dayEvents(t0){if(t0>=monday&&t0<WEND)return S.events;const ds=iso(t0);if(S.dayCache.has(ds))return S.dayCache.get(ds);loadDay(ds);return null}
async function loadDay(ds){if(S.dayLoading.has(ds))return;S.dayLoading.add(ds);
  try{const n=new Date(ds+'T00:00:00');n.setDate(n.getDate()+1);const r=await mcpCall('Google Calendar','list_events',{startTime:ds+'T00:00:00',endTime:iso(n)+'T00:00:00',orderBy:'startTime',pageSize:100});S.dayCache.set(ds,JSON.parse(JSON.stringify(evList(r)||[])));S.dayErr.delete(ds);if(r&&r.reauth)S.dayErr.set(ds,'Reconnect Google in the settings under Extras.')}
  catch(e){S.dayCache.set(ds,[]);S.dayErr.set(ds,'This day could not be loaded.')}
  S.dayLoading.delete(ds);renderToday()}
/* Tage, die nicht geladen werden konnten, bekommen beim Blättern und bei neuer Verbindung einen neuen Versuch */
const retryDays=()=>{for(const d of S.dayErr.keys())S.dayCache.delete(d);S.dayErr.clear()};
export const goDay=n=>{S.dayOff=n;retryDays();closePop();renderToday()};
/* Passt Titel plus Uhrzeit nicht in den Block, steht alles in einer Zeile mit … statt halb abgeschnitten. Der Tooltip zeigt den ganzen Namen. */
function fitBlk(el,e){if(el.scrollHeight<=el.clientHeight)return;el.classList.add('one');if(e&&e.summary&&!el.title.startsWith(e.summary))el.title=e.summary+' · '+el.title}
export function renderToday(){
  if((S.drag&&S.drag.moved)||S.mk)return;
  if(MOB.matches){renderDay();return}
  if(S.wk){renderWeek();return}
  const t0=selDay(),t1=new Date(t0);t1.setDate(t1.getDate()+1);const isT=iso(t0)===today;
  const src=dayEvents(t0);
  const evs=(src||[]).map(e=>({e,s:evTime(e,'start')||evTime(e,'startTime'),en:evTime(e,'end')||evTime(e,'endTime')})).filter(x=>x.s&&x.s>=t0&&x.s<t1);
  const hEnd=x=>x.en?(x.en>=t1?24:x.en.getHours()+x.en.getMinutes()/60):x.s.getHours()+x.s.getMinutes()/60+1;
  const H0=Math.min(10,...evs.map(x=>x.s.getHours())),H1=Math.min(24,Math.max(18,...evs.map(x=>Math.ceil(hEnd(x))))),lane=$('lane'),hrs=$('hrs');
  const hh=lane.clientHeight||380;const ph=hh/(H1-H0);S.tl={H0,H1,ph};
  hrs.innerHTML='';lane.innerHTML='';
  for(let h=H0;h<=H1;h++){const y=(h-H0)*ph;hrs.insertAdjacentHTML('beforeend','<div class="hl" style="top:'+(y-8)+'px">'+h+':00</div>');lane.insertAdjacentHTML('beforeend','<div class="hr" style="top:'+y+'px"></div>')}
  {const ds=iso(t0),ad=$('allDay');ad.textContent='';
    (src||[]).forEach(e=>{const sd=e.start&&e.start.date;if(!sd)return;const ed=(e.end&&e.end.date)||sd;if(!(ds===sd||(ds>sd&&ds<ed)))return;const b=document.createElement('button');b.type='button';b.className='k-'+kind(e.summary);b.textContent=e.summary||'All day';b.title=e.summary||'';b.onclick=()=>openPop(e,b);ad.append(b)});
    ad.hidden=!ad.childElementCount}
  evs.forEach(({e,s,en})=>{const a=Math.max(H0,s.getHours()+s.getMinutes()/60);const b=Math.min(H1,en?en.getHours()+en.getMinutes()/60:a+1);if(b<=H0||a>=H1)return;
    const id=e.id||e.eventId||'';const lock=(e.attendees||[]).length>1||!id;const el=document.createElement('div');el.className='blk k-'+kind(e.summary)+((S.done||{})[id]?' done':'')+(lock?'':' mv');el.dataset.ev=id;el.tabIndex=0;el.setAttribute('role','button');el.title=lock?'Click for options':'Click for options, drag to move';el.style.top=((a-H0)*ph+2)+'px';el.style.height=Math.max(18,(b-a)*ph-4)+'px';
    const bb=document.createElement('b');bb.style.fontWeight='600';bb.textContent=((S.done||{})[id]?'✓ ':'')+(e.summary||'Event');el.append(bb,' '+pad(s.getHours())+':'+pad(s.getMinutes()));lane.append(el);fitBlk(el,e)});
  if(isT){const nx=evs.find(x=>kind(x.e.summary)==='meet'&&hEnd(x)>new Date().getHours()+new Date().getMinutes()/60);const id=nx&&(nx.e.id||nx.e.eventId);if(id)[...lane.querySelectorAll('.blk')].find(b=>b.dataset.ev===id)?.classList.add('upnext')}
  const cn=new Date(),nh=cn.getHours()+cn.getMinutes()/60;if(isT&&nh>H0&&nh<H1)lane.insertAdjacentHTML('beforeend','<div class="now" style="top:'+((nh-H0)*ph)+'px"></div>');
  const off=Math.round((t0-new Date(today+'T00:00:00'))/864e5);
  const wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][t0.getDay()],dl=wd+' '+t0.getDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][t0.getMonth()];
  $('todayH').textContent=(off===0?'Today, ':'')+dl;
  $('dToday').disabled=off===0;
  $('todayNote').textContent=S.calErr||S.dayErr.get(iso(t0))||(src===null?'Loading this day…':isT?(evs.length?modeInfo()[1]:ASSISTANT_ON?'Nothing planned yet. Ask the assistant to plan your day.':'Nothing planned yet.'):evs.length?evs.length+' event'+(evs.length>1?'s':''):'Nothing planned.');
  if(off===1||off===-1)$('todayNote').textContent=(off===1?'Tomorrow · ':'Yesterday · ')+$('todayNote').textContent;
}

export function renderStats(){
  const all=[...S.apps.values()];const mon=iso(monday);
  const sent=all.filter(a=>a.appliedAt&&a.appliedAt>=mon).length;
  const replies=all.reduce((n,a)=>n+(a.events||[]).filter(e=>e.date>=mon&&e.reply).length,0);
  const learnH=S.events.filter(e=>kind(e.summary)==='learn').reduce((h,e)=>{const s=evTime(e,'start'),en=evTime(e,'end');return s&&en&&s>=monday&&(s<=now||(S.done||{})[e.id||e.eventId])?h+(en-s)/36e5:h},0);
  const learnPlan=S.events.filter(e=>kind(e.summary)==='learn').reduce((h,e)=>{const s=evTime(e,'start'),en=evTime(e,'end');const sun=new Date(monday);sun.setDate(sun.getDate()+7);return s&&en&&s>=monday&&s<sun?h+(en-s)/36e5:h},0);
  const wdays=Math.min(5,((now.getDay()+6)%7)+1);const kd=Object.keys(S.daily.week||{}).filter(k=>k>=mon&&S.daily.week[k]).length;
  const fmt=x=>(Math.round(x*10)/10).toLocaleString('en-GB');
  const st=[['Applications sent',String(sent),'Goal 4 per week',sent/4],['Replies',String(replies),googleOn('gmail')?'from Gmail':'from companies',Math.min(1,replies/5)],['Learning',fmt(learnH)+' h',learnPlan?'of '+fmt(learnPlan)+' h planned':'nothing planned yet',learnPlan?learnH/learnPlan:0],['Mental math',kd+' / '+wdays,kd>=wdays?'every day so far':'weekdays so far',kd/wdays]];
  $('stats').innerHTML=st.map(s=>'<div class="st"><div class="note" style="font-size:13px">'+s[0]+'</div><div class="v">'+esc(s[1])+'</div><div class="bar"><i style="width:'+Math.round(Math.min(1,s[3])*100)+'%"></i></div><div class="note" style="margin-top:6px">'+esc(s[2])+'</div></div>').join('');
  $('kw').textContent='Week '+isoWk(now)+' · Mon to today';
}

/* Week view, shown while the calendar is expanded: Monday to Sunday of the selected week, one column per day */
function renderWeek(){
  if((S.drag&&S.drag.moved)||S.mk)return;
  const sel=selDay();const ws=new Date(sel);ws.setDate(ws.getDate()-((ws.getDay()+6)%7));ws.setHours(0,0,0,0);
  const WN=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const ES=e=>evTime(e,'start')||evTime(e,'startTime'),EE=e=>evTime(e,'end')||evTime(e,'endTime');
  const cols=[];let loading=false,total=0;
  for(let k=0;k<7;k++){const d=new Date(ws);d.setDate(d.getDate()+k);const d1=new Date(d);d1.setDate(d1.getDate()+1);const src=dayEvents(d);if(src===null)loading=true;
    const evs=(src||[]).map(e=>({e,s:ES(e),en:EE(e)})).filter(x=>x.s&&x.s>=d&&x.s<d1);
    const ds=iso(d);const ad=(src||[]).filter(e=>{const sd=e.start&&e.start.date;if(!sd)return false;const ed=(e.end&&e.end.date)||sd;return ds===sd||(ds>sd&&ds<ed)});
    total+=evs.length;cols.push({d,d1,evs,ad})}
  const hEnd=x=>{const nx=new Date(x.s.getFullYear(),x.s.getMonth(),x.s.getDate()+1);return x.en?(x.en>=nx?24:x.en.getHours()+x.en.getMinutes()/60):x.s.getHours()+x.s.getMinutes()/60+1};
  const all=cols.flatMap(c=>c.evs);
  const H0=Math.min(8,...all.map(x=>x.s.getHours())),H1=Math.min(24,Math.max(18,...all.map(x=>Math.ceil(hEnd(x)))));
  const lane=$('lane'),hrs=$('hrs'),HH=46;const ph=Math.max(10,((lane.clientHeight||380)-HH)/(H1-H0));S.tl={H0,H1,ph};
  hrs.innerHTML='';lane.innerHTML='';
  for(let h=H0;h<=H1;h++){const y=HH+(h-H0)*ph;hrs.insertAdjacentHTML('beforeend','<div class="hl" style="top:'+(y-8)+'px">'+h+':00</div>');lane.insertAdjacentHTML('beforeend','<div class="hr" style="top:'+y+'px"></div>')}
  cols.forEach((c,k)=>{
    const isT=iso(c.d)===today;const col=document.createElement('div');col.className='wcol'+(isT?' td':'');col.style.left=(k*100/7)+'%';col.style.width=(100/7)+'%';
    const hd=document.createElement('div');hd.className='wh';const b=document.createElement('b');b.textContent=WN[k]+' '+c.d.getDate();hd.append(b);
    if(c.ad.length){const sp=document.createElement('span');sp.textContent=c.ad.map(e=>e.summary||'All day').join(', ');sp.title=sp.textContent;hd.append(sp)}
    col.append(hd);
    c.evs.forEach(({e,s,en})=>{const a=Math.max(H0,s.getHours()+s.getMinutes()/60);const b2=Math.min(H1,hEnd({s,en}));if(b2<=H0||a>=H1)return;
      const id=e.id||e.eventId||'';const el=document.createElement('div');el.className='blk k-'+kind(e.summary)+((S.done||{})[id]?' done':'');el.dataset.ev=id;el.tabIndex=0;el.setAttribute('role','button');el.title=(e.summary||'Event')+' (click for options)';
      el.style.top=(HH+(a-H0)*ph+2)+'px';el.style.height=Math.max(18,(b2-a)*ph-4)+'px';
      const bb=document.createElement('b');bb.style.fontWeight='600';bb.textContent=((S.done||{})[id]?'✓ ':'')+(e.summary||'Event');el.append(bb,' '+pad(s.getHours())+':'+pad(s.getMinutes()));col.append(el)});
    if(isT){const cn=new Date(),nh=cn.getHours()+cn.getMinutes()/60;if(nh>H0&&nh<H1){const nl=document.createElement('div');nl.className='now';nl.style.top=(HH+(nh-H0)*ph)+'px';nl.style.left='0';col.append(nl)}}
    lane.append(col);const own=c.evs.map(x=>x.e);col.querySelectorAll('.blk').forEach(el=>fitBlk(el,own.find(e=>(e.id||e.eventId||'')===el.dataset.ev)))});
  const we=new Date(ws);we.setDate(we.getDate()+6);
  $('todayH').textContent='Week '+isoWk(ws)+' · '+ws.getDate()+' '+MN[ws.getMonth()]+' to '+we.getDate()+' '+MN[we.getMonth()];
  $('dToday').disabled=iso(ws)===iso(monday);
  $('allDay').hidden=true;
  $('todayNote').textContent=S.calErr||(loading?'Loading this week…':total+' event'+(total===1?'':'s')+' this week. Click a block to see its notes.');
}
/* Ohne Gmail gibt es das Feld nicht, außer es liegt noch etwas darin oder der eine Hinweis steht an (extras.js) */
const SG_OFF={needs_reauth:'Reconnect Google in the settings under Extras to see replies from companies here.'};
export function renderSugg(){
  const el=$('sugg'),ask=!S.sugg.length&&askGmail();
  document.querySelector('.lay').classList.toggle('nosugg',!S.sugg.length&&!ask&&!googleOn('gmail'));
  document.querySelector('.pSugg h2').textContent=googleOn('gmail')?'Suggestions from Gmail':'Suggestions';
  if(ask){if(!el.querySelector('.sghint'))el.replaceChildren(gmailHint());return}
  if(!S.sugg.length){el.innerHTML='<div class="note" style="padding:6px 0">'+(SG_OFF[S.mailOff]||(googleOn('gmail')?'Nothing new. Gmail is checked when you open the app.':'Nothing new.'))+'</div>';return}
  const sgInfo=s=>{const p=s.patch||{};const co=s.company||(s.newApp&&s.newApp.company)||'';
    const ti=s.title||(s.newApp?'New job':p.phase?'Phase: '+(PHN[p.phase]||p.phase):p.rounds?'Interview round':p.next?'Next step':'Update');
    const ac=s.action||(s.newApp?'Add job':p.rounds?'Add round':p.phase?'Move to '+(PHN[p.phase]||p.phase):'Apply');
    return{title:co?ti+' · '+co:ti,detail:s.detail||s.text||s.event||'',act:ac}};
  const n=S.sugg.length,i=Math.min(Math.max(S.sgI||0,0),n-1);S.sgI=i;const t=S.sugg[i],q=sgInfo(t);
  let h='<div class="sgc" data-sgid="'+esc(t.id)+'" style="cursor:pointer" title="Click to read the mail"><div class="sgh"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><b>'+esc(q.title)+'</b></div><div class="sgd">'+esc(q.detail)+'</div><div class="sgb"><button type="button" class="sgy" data-sok="'+esc(t.id)+'">'+esc(q.act)+'</button><button type="button" class="sgx" data-sno="'+esc(t.id)+'" aria-label="Dismiss" title="Dismiss"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button></div></div>';
  if(n>1){const M=7,st=Math.max(0,Math.min(i-Math.floor(M/2),n-M)),en=Math.min(n,st+M);h+='<div class="sgdots" role="group" aria-label="Suggestions">';for(let k=st;k<en;k++){const edge=n>M&&((k===st&&st>0)||(k===en-1&&en<n));h+='<button type="button" class="sgdot'+(k===i?' on':'')+(edge?' sm':'')+'" data-sgpick="'+k+'" aria-label="Suggestion '+(k+1)+' of '+n+'"'+(k===i?' aria-current="true"':'')+'></button>'}h+='</div>'}
  el.innerHTML=h;
}

export function renderAll(){renderVorg();renderTop();renderBoard();renderStats();renderSugg();renderToday();renderRadarBtn();if(S.open)renderDetail();if(S.radarOpen)renderRadar()}


/* Start: initDashboard */
export function initDashboard(){

/* Day view: today by default, the arrows page through other days. Days outside the loaded week are fetched on demand. */
S.dayOff=0;S.dayCache=new Map();S.dayErr=new Map();S.dayLoading=new Set();
{const btn=$('calExp'),lay=document.querySelector('.lay'),cal=document.querySelector('.today');
  const IC=on=>'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(on?'M21 9h-6V3M3 15h6v6M15 9l7-7M2 22l7-7':'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7')+'"/></svg>';
  const set=on=>{S.wk=on;lay.classList.toggle('cx',on);$('dPrev').title=$('dPrev').ariaLabel=on?'Previous week':'Previous day';$('dNext').title=$('dNext').ariaLabel=on?'Next week':'Next day';btn.setAttribute('aria-expanded',String(on));const t=on?'Collapse calendar':'Expand calendar';btn.title=t;btn.setAttribute('aria-label',t);btn.innerHTML=IC(on);closePop();renderToday()};
  /* The calendar is the real element and grows to the left through a negative left margin, so its right edge and the buttons never move.
     The six columns underneath are pushed together like a deck of cards. The final layout (class cx) is only set once the motion is over. */
  const WIDE=matchMedia('(min-width:1301px)');
  const toggle=()=>{const on=!lay.classList.contains('cx');
    if(RM.matches||!WIDE.matches||MOB.matches||!cal.animate){set(on);return}
    if(S.cxBusy)return;S.cxBusy=true;closePop();
    const D=650,ease='cubic-bezier(.65,0,.35,1)',anims=[];
    const A=(el,kf,o)=>{const a=el.animate(kf,{fill:'both',easing:ease,...o});anims.push(a);return a};
    if(!on)lay.classList.remove('cx');
    const cols=[...document.querySelectorAll('#board .colm')];
    const lr=lay.getBoundingClientRect(),tr=cal.getBoundingClientRect(),X=tr.left-lr.left;
    const rs=cols.map(c=>c.getBoundingClientRect());
    btn.setAttribute('aria-expanded',String(on));const tt=on?'Collapse calendar':'Expand calendar';btn.title=tt;btn.setAttribute('aria-label',tt);btn.innerHTML=IC(on);
    cal.style.zIndex='70';
    const n=cols.length,mid=(n-1)/2,cxm=n?(Math.min(...rs.map(r=>r.left))+Math.max(...rs.map(r=>r.right)))/2:0;
    cols.forEach((c,i)=>{const r=rs[i];const dx=cxm-(r.left+r.width/2)+(i-mid)*14,dy=i%2?8:-8,rot=(i-mid)*4;
      const stack='translate('+dx+'px,'+dy+'px) rotate('+rot+'deg) scale(.9)',gone='translate('+dx+'px,'+(dy-24)+'px) rotate('+rot+'deg) scale(.78)';
      const kf=on?[{transform:'none',opacity:1},{transform:stack,opacity:1,offset:.62},{transform:gone,opacity:0}]:[{transform:gone,opacity:0},{transform:stack,opacity:1,offset:.38},{transform:'none',opacity:1}];
      A(c,kf,{duration:560,delay:(on?i:n-1-i)*25})});
    A(cal,[{marginLeft:on?'0px':(-X)+'px'},{marginLeft:on?(-X)+'px':'0px'}],{duration:D});
    const tl=cal.querySelector('.tl');
    if(tl)A(tl,[{opacity:1},{opacity:0,offset:.3},{opacity:0,offset:.5},{opacity:1}],{duration:D,easing:'linear'});
    setTimeout(()=>{S.wk=on;renderToday()},D*.4);
    Promise.all(anims.map(a=>a.finished)).catch(()=>{}).then(()=>{
      anims.forEach(a=>a.cancel());cal.style.zIndex='';
      set(on);S.cxBusy=false})};
  btn.onclick=toggle;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&lay.classList.contains('cx')&&!$('scrim').classList.contains('on')&&!$('evPop')&&$('as').hidden)toggle()})}
$('dPrev').onclick=()=>goDay(S.dayOff-(S.wk?7:1));$('dNext').onclick=()=>goDay(S.dayOff+(S.wk?7:1));$('dToday').onclick=()=>goDay(0);
window.addEventListener('online',()=>{retryDays();S.calFetch&&S.calFetch();renderToday()});
/* Move the red now line every minute */
let shown=today;
const minute=()=>{if(document.hidden||S.drag)return;tickNow();
  if(shown!==today){shown=today;S.dayCache.clear();S.dayErr.clear();S.daily.kopfrechnen=!!(S.daily.week||{})[today];S.calFetch&&S.calFetch();renderAll();return} // die App blieb über Nacht offen
  if((S.dayOff||0)===0)renderToday()};
setInterval(minute,60000);document.addEventListener('visibilitychange',minute);
/* Scroll or swipe over the day panel to page through days */
{let acc=0,lastT=0,stepT=0;document.querySelector('.today').addEventListener('wheel',e=>{if(e.ctrlKey)return;const hz=Math.abs(e.deltaX)>Math.abs(e.deltaY);const d0=hz?e.deltaX:e.deltaY;if(!d0)return;e.preventDefault();const t=performance.now();if(t-lastT>200)acc=0;lastT=t;acc+=e.deltaMode===1?d0*30:e.deltaMode===2?d0*400:d0;if(Math.abs(acc)<50||t-stepT<120)return;const d=acc>0?1:-1;acc=0;stepT=t;goDay(S.dayOff+d*(S.wk?7:1))},{passive:false})}
}
