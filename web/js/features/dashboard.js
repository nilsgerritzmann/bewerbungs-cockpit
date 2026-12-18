// Dashboard: Heute, Woche, Statistik, Vorschläge. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { $, PHN, esc, iso, monday, now, pad, today } from '../core/util.js?v=1.3.16';
import { S } from '../core/state.js?v=1.3.16';
import { mcpCall, renderVorg } from './assistant.js?v=1.3.16';
import { evList, evTime, kind } from './calendar.js?v=1.3.16';
import { modeInfo, renderBoard, renderTop } from './board.js?v=1.3.16';
import { openPop } from '../core/ui.js?v=1.3.16';
import { renderZeit, zFmt, zIsRun, zMs } from './zeit.js?v=1.3.16';
import { renderRadar, renderRadarBtn } from './radar.js?v=1.3.16';
import { renderDetail } from './detail.js?v=1.3.16';

export const WEND=(()=>{const e=new Date(now);e.setDate(e.getDate()+8);e.setHours(0,0,0,0);return e})();
export function selDay(){const d=new Date(now);d.setHours(0,0,0,0);d.setDate(d.getDate()+(S.dayOff||0));return d}
function dayEvents(t0){if(t0>=monday&&t0<WEND)return S.events;const ds=iso(t0);if(S.dayCache.has(ds))return S.dayCache.get(ds);loadDay(ds);return null}
async function loadDay(ds){if(S.dayLoading.has(ds))return;S.dayLoading.add(ds);
  try{const n=new Date(ds+'T00:00:00');n.setDate(n.getDate()+1);const r=await mcpCall('Google Calendar','list_events',{startTime:ds+'T00:00:00',endTime:iso(n)+'T00:00:00',orderBy:'startTime',pageSize:100});S.dayCache.set(ds,JSON.parse(JSON.stringify(evList(r)||[])));S.dayErr.delete(ds)}
  catch(e){S.dayCache.set(ds,[]);S.dayErr.set(ds,'This day could not be loaded.')}
  S.dayLoading.delete(ds);renderToday()}
export function renderToday(){
  if((S.drag&&S.drag.moved)||S.mk)return;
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
    const id=e.id||e.eventId||'';const lock=(e.attendees||[]).length>1||!id;const el=document.createElement('div');el.className='blk k-'+kind(e.summary)+((S.done||{})[id]?' done':'')+(zIsRun(id)?' run':'')+(lock?'':' mv');el.dataset.ev=id;el.tabIndex=0;el.setAttribute('role','button');el.title=lock?'Click for options':'Click for options, drag to move';el.style.top=((a-H0)*ph+2)+'px';el.style.height=Math.max(18,(b-a)*ph-4)+'px';
    const bb=document.createElement('b');bb.style.fontWeight='600';bb.textContent=((S.done||{})[id]?'✓ ':zIsRun(id)?'● '+zFmt(zMs(S.zeit.sess[id]))+' · ':'')+(e.summary||'Event');el.append(bb,' '+pad(s.getHours())+':'+pad(s.getMinutes()));lane.append(el)});
  const cn=new Date(),nh=cn.getHours()+cn.getMinutes()/60;if(isT&&nh>H0&&nh<H1)lane.insertAdjacentHTML('beforeend','<div class="now" style="top:'+((nh-H0)*ph)+'px"></div>');
  const off=Math.round((t0-new Date(today+'T00:00:00'))/864e5);
  const wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][t0.getDay()],dl=wd+' '+t0.getDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][t0.getMonth()];
  $('todayH').textContent=(off===0?'Today, ':'')+dl;
  $('dToday').disabled=off===0;
  $('todayNote').textContent=S.calErr||S.dayErr.get(iso(t0))||(src===null?'Loading this day…':isT?(evs.length?modeInfo()[1]:'Nothing planned yet. The morning briefing fills the day at 9:40.'):evs.length?evs.length+' event'+(evs.length>1?'s':''):'Nothing planned.');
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
  const st=[['Applications sent',String(sent),'Goal 4 per week',sent/4],['Replies',String(replies),'from Gmail',Math.min(1,replies/5)],['Learning',fmt(learnH)+' h',learnPlan?'of '+fmt(learnPlan)+' h planned':'nothing planned yet',learnPlan?learnH/learnPlan:0],['Mental math',kd+' / '+wdays,kd>=wdays?'every day so far':'weekdays so far',kd/wdays]];
  $('stats').innerHTML=st.map(s=>'<div class="st"><div class="note" style="font-size:13px">'+s[0]+'</div><div class="v">'+esc(s[1])+'</div><div class="bar"><i style="width:'+Math.round(Math.min(1,s[3])*100)+'%"></i></div><div class="note" style="margin-top:6px">'+esc(s[2])+'</div></div>').join('');
  const kw=Math.ceil(((now-new Date(now.getFullYear(),0,1))/864e5+new Date(now.getFullYear(),0,1).getDay()+1)/7);
  $('kw').textContent='Week '+kw+' · Mon to today';
  renderZeit();
}

/* Week view, shown while the calendar is expanded: Monday to Sunday of the selected week, one column per day */
function renderWeek(){
  if((S.drag&&S.drag.moved)||S.mk)return;
  const sel=selDay();const ws=new Date(sel);ws.setDate(ws.getDate()-((ws.getDay()+6)%7));ws.setHours(0,0,0,0);
  const WN=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const ES=e=>evTime(e,'start')||evTime(e,'startTime'),EE=e=>evTime(e,'end')||evTime(e,'endTime');
  const isoWk=d=>{const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const n=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-n);return Math.ceil(((t-Date.UTC(t.getUTCFullYear(),0,1))/864e5+1)/7)};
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
      const id=e.id||e.eventId||'';const el=document.createElement('div');el.className='blk k-'+kind(e.summary)+((S.done||{})[id]?' done':'')+(zIsRun(id)?' run':'');el.dataset.ev=id;el.tabIndex=0;el.setAttribute('role','button');el.title=(e.summary||'Event')+' (click for options)';
      el.style.top=(HH+(a-H0)*ph+2)+'px';el.style.height=Math.max(18,(b2-a)*ph-4)+'px';
      const bb=document.createElement('b');bb.style.fontWeight='600';bb.textContent=((S.done||{})[id]?'✓ ':zIsRun(id)?'● '+zFmt(zMs(S.zeit.sess[id]))+' · ':'')+(e.summary||'Event');el.append(bb,' '+pad(s.getHours())+':'+pad(s.getMinutes()));col.append(el)});
    if(isT){const cn=new Date(),nh=cn.getHours()+cn.getMinutes()/60;if(nh>H0&&nh<H1){const nl=document.createElement('div');nl.className='now';nl.style.top=(HH+(nh-H0)*ph)+'px';nl.style.left='0';col.append(nl)}}
    lane.append(col)});
  const we=new Date(ws);we.setDate(we.getDate()+6);
  $('todayH').textContent='Week '+isoWk(ws)+' · '+ws.getDate()+' '+MN[ws.getMonth()]+' to '+we.getDate()+' '+MN[we.getMonth()];
  $('dToday').disabled=iso(ws)===iso(monday);
  $('allDay').hidden=true;
  $('todayNote').textContent=S.calErr||(loading?'Loading this week…':total+' event'+(total===1?'':'s')+' this week. Click a block to see its notes.');
}
export function renderSugg(){
  const el=$('sugg');
  if(!S.sugg.length){el.innerHTML='<div class="note" style="padding:6px 0">Nothing new. The briefing checks Gmail every morning.</div>';return}
  const sgInfo=s=>{const p=s.patch||{};const co=s.company||(s.newApp&&s.newApp.company)||'';
    const ti=s.title||(s.newApp?'New job':p.phase?'Phase: '+(PHN[p.phase]||p.phase):p.rounds?'Interview round':p.next?'Next step':'Update');
    const ac=s.action||(s.newApp?'Add job':p.rounds?'Add round':p.phase?'Move to '+(PHN[p.phase]||p.phase):'Apply');
    return{title:co?co+' · '+ti:ti,detail:s.detail||s.text||s.event||'',act:ac}};
  const n=S.sugg.length,i=Math.min(Math.max(S.sgI||0,0),n-1);S.sgI=i;const t=S.sugg[i],q=sgInfo(t);
  let h='<div class="sgc" data-sgid="'+esc(t.id)+'" style="cursor:pointer" title="Click to read the mail"><div class="sgh"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><b>'+esc(q.title)+'</b></div><div class="sgd">'+esc(q.detail)+'</div><div class="sgb"><button type="button" class="sgy" data-sok="'+esc(t.id)+'">'+esc(q.act)+'</button><button type="button" data-sno="'+esc(t.id)+'">Dismiss</button></div></div>';
  h+='<div class="sgt">';S.sugg.slice(i+1,i+4).forEach((s,j)=>{h+='<button type="button" class="tab" style="z-index:'+(50-j)+'" data-sgpick="'+(i+j+1)+'"><span class="dot" style="background:var(--blue)"></span><span class="t">'+esc(sgInfo(s).title)+'</span></button>'});
  h+='</div><div class="sgf"><span class="note">'+(i+1)+' of '+n+''+'</span>'+(n>1?'<span class="dnav"><button type="button" data-sgstep="-1" aria-label="Previous"'+(i?'':' disabled')+'>‹</button><button type="button" data-sgstep="1" aria-label="Next"'+(i<n-1?'':' disabled')+'>›</button></span>':'')+'</div>';
  el.innerHTML=h;
}

export function renderAll(){renderVorg();renderTop();renderBoard();renderStats();renderSugg();renderToday();renderRadarBtn();if(S.open)renderDetail();if(S.radarOpen)renderRadar()}
