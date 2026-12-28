// Handy-Ansicht (bis 700 px): untere Leiste, Seiten Today, Pipeline und Practice, Auswahlblatt von unten.
// Radar und Files bleiben die Fenster vom Rechner und füllen am Handy die Seite über der Leiste. Aussehen in css/mobile.css.
import { calSheet } from './extras.js?v=1.3.204';
import { $, PH, PHN, days, esc, iso, monday, now, pad, today } from '../core/util.js?v=1.3.204';
import { S } from '../core/state.js?v=1.3.204';
import { ASSISTANT_ON, asToggle } from './assistant.js?v=1.3.204';
import { evTime, kind } from './calendar.js?v=1.3.204';
import { placeOf } from '../core/country.js?v=1.3.204';
import { MOB, cardsOf, quietWeek } from './board.js?v=1.3.204';
import { closeDetail, closePop, el, openPop } from '../core/ui.js?v=1.3.204';
import { dayEvents, goDay, selDay } from './dashboard.js?v=1.3.204';
import { moveApp } from './drag.js?v=1.3.204';
import { openStories } from './stories.js?v=1.3.204';

const PAGES={today:'Today',pipeline:'Pipeline',practice:'Practice'};
const svg=(d,s=18)=>'<svg width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
// iOS ignores user-scalable=no, so the pinch gesture is stopped here too (touch screens only, a Mac trackpad keeps zooming)
if(window.matchMedia('(pointer:coarse)').matches)for(const n of ['gesturestart','gesturechange'])document.addEventListener(n,e=>e.preventDefault(),{passive:false});
const IC={go:'<path d="m9 6 6 6-6 6"/>',back:'<path d="m15 6-6 6 6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',check:'<path d="m5 12 5 5L19 7"/>',plus:'<path d="M12 5v14M5 12h14"/>'};
const lab=(t,r)=>{const e=el('div','mlab');e.append(el('h2','',t),el('span','',r||''));return e};
const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],WN=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

/* ---------- Seiten und Leiste ---------- */
/* Ohne eine einzige Stelle startet das Handy in der Pipeline, dort steht der Hinweis für den ersten Schritt */
export const pageOf=()=>S.mPage||(S.appsInit&&!S.apps.size?'pipeline':'today');
const winOf=()=>{
  if($('stScrim'))return'other';
  const c=$('scrim').classList;if(!c.contains('on')||c.contains('bye'))return'';
  return S.radarOpen?'radar':$('drawer').matches('.fview[aria-label="Files"]')?'files':'other'};
export function syncNav(){
  const p=pageOf(),w=winOf(),b=document.body;
  if(b.dataset.page!==p)b.dataset.page=p;if(b.dataset.win!==w)b.dataset.win=w;
  const h=document.querySelector('.top h1'),t=MOB.matches?PAGES[p]:'Pipeline';if(h.textContent!==t)h.textContent=t;
  $('mnav').hidden=w==='other';
  $('mnav').querySelectorAll('[data-nav]').forEach(x=>{if(x.dataset.nav===(w||p))x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')})}
export function openPage(t){
  closePop();
  if(PAGES[t]){const same=!winOf()&&pageOf()===t;S.mPage=t;if(winOf())closeDetail();syncNav();scrollTo({top:0,behavior:same?'smooth':'auto'});return}
  if(winOf()===t){$('drawer').scrollTop=0;return}
  $({radar:'radarBtn',files:'filesBtn'}[t]).click()}

/* ---------- Auswahl von unten ---------- */
/* items: [Beschriftung, Aktion, gewählt] */
export function sheet(title,items){
  const before=document.activeElement,o=el('div','msheet'),b=el('div','msb'),h=el('div','msh'),x=el('button','ib'),l=el('div','mscard');
  b.setAttribute('role','dialog');b.setAttribute('aria-modal','true');b.setAttribute('aria-label',title);b.tabIndex=-1;
  x.type='button';x.setAttribute('aria-label','Close');h.append(el('h2','',title),x);b.append(h,l);o.append(b);
  const close=()=>{removeEventListener('keydown',key,true);o.remove();if(before&&before.isConnected)before.focus({preventScroll:true})};
  const key=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return}
    if(e.key!=='Tab')return;
    const f=[...b.querySelectorAll('button')],i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?f.length-1:1)+f.length)%f.length].focus()};
  items.forEach(([t,fn,on])=>{const r=el('button','mitem',t);r.type='button';if(on){r.setAttribute('aria-current','true');r.insertAdjacentHTML('beforeend',svg(IC.check))}r.onclick=()=>{close();if(!on)fn()};l.append(r)});
  x.onclick=close;o.addEventListener('click',e=>{if(e.target===o)close()});addEventListener('keydown',key,true);
  document.body.append(o);b.focus({preventScroll:true})}

/* ---------- Today ---------- */
const ES=e=>evTime(e,'start')||evTime(e,'startTime'),EE=e=>evTime(e,'end')||evTime(e,'endTime');
const hm=d=>pad(d.getHours())+':'+pad(d.getMinutes()),plus=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
/* Termine eines Tages: ganztägige zuerst, dann nach Uhrzeit. null, solange der Tag noch lädt */
function agenda(d){
  const src=dayEvents(d);if(!src)return null;
  const d1=plus(d,1),ds=iso(d);
  const all=src.filter(e=>{const s=e.start&&e.start.date;if(!s)return false;const n=(e.end&&e.end.date)||s;return ds===s||(ds>s&&ds<n)}).map(e=>({e}));
  return[...all,...src.map(e=>({e,s:ES(e),en:EE(e)})).filter(x=>x.s&&x.s>=d&&x.s<d1).sort((a,b)=>a.s-b.s)]}
export function renderDay(){
  const box=$('mDay');if(!box)return;
  const sel=selDay(),ws=plus(sel,-((sel.getDay()+6)%7)),we=plus(ws,6),off=S.dayOff||0;
  const go=goDay;
  box.textContent='';
  const head=el('div','mwk'),arrow=(ic,label,n)=>{const b=el('button','ib');b.type='button';b.setAttribute('aria-label',label);b.innerHTML=svg(ic,20);b.onclick=()=>go(off+n);return b};
  head.append(el('span','note',ws.getDate()+(ws.getMonth()===we.getMonth()?'':' '+MN[ws.getMonth()])+' to '+we.getDate()+' '+MN[we.getMonth()]));
  if(off){const t=el('button','btn sm','Back to today');t.type='button';t.onclick=()=>go(0);head.append(t)}
  const dots=el('button','ib');dots.type='button';dots.setAttribute('aria-label','Calendar options');dots.innerHTML=svg('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',20);dots.onclick=calSheet;
  head.append(arrow(IC.back,'Previous week',-7),arrow(IC.go,'Next week',7),dots);
  const strip=el('div','mdays');
  for(let k=0;k<7;k++){const d=plus(ws,k),b=el('button','',WN[k]),on=iso(d)===iso(sel),evs=agenda(d);b.type='button';b.append(el('b','',d.getDate()));
    b.setAttribute('aria-label',WN[k]+' '+d.getDate()+' '+MN[d.getMonth()]+(evs&&evs.length?', '+evs.length+(evs.length===1?' event':' events'):''));
    if(on)b.setAttribute('aria-pressed','true');if(iso(d)===today)b.classList.add('now');if(evs&&evs.length)b.append(el('i'));
    b.onclick=()=>go(Math.round((d-new Date(today+'T00:00:00'))/864e5));strip.append(b)}
  const evs=agenda(sel),err=S.calErr||S.dayErr.get(iso(sel)),card=el('div','mcard');
  box.append(head,strip,lab(off?WN[(sel.getDay()+6)%7]+' '+sel.getDate()+' '+MN[sel.getMonth()]:'Schedule',evs&&evs.length?evs.length+(evs.length===1?' event':' events'):''),card);
  if(err||!evs||!evs.length){card.append(el('div','mnone',err||(evs?'Nothing planned':'Loading this day')));return}
  let end=null;
  evs.forEach(({e,s,en})=>{
    if(s&&end&&s-end>=18e5)card.append(el('div','mfree','Free until '+hm(s)));
    const b=el('button','mev'+((S.done||{})[e.id||e.eventId]?' done':''));b.type='button';
    const tx=el('span','mtx');tx.append(el('b','',e.summary||'Event'));if(s&&en)tx.append(el('span','note','Until '+hm(en)));
    b.append(el('span','mtm',s?hm(s):'All day'),el('i','mbar k-'+kind(e.summary)),tx);b.onclick=()=>openPop(e,b);card.append(b);
    if(s){const x=en||new Date(+s+36e5);if(!end||x>end)end=x}})}

/* ---------- Pipeline ---------- */
const TABS=[['active','Active',['angebot','interviews','test','beworben','anschreiben']],['merkliste','Saved',['merkliste']],['absage','Rejected',['absage']]];
/* Standardtexte sagen nur, was die Phase ohnehin sagt. Eigene nächste Schritte bekommen eine Zeile. */
const STD=['','Adapt and send cover letter','Waiting for a reply','Prepare the test','Prepare the interview','Review the offer'];
const daysTo=s=>{const d=String(s||'').slice(0,10);return/^\d{4}-\d\d-\d\d$/.test(d)?Math.round((new Date(d)-new Date(today))/864e5):null};
const dueOf=a=>{const r=(a.rounds||[]).find(x=>x.state==='next'),n=daysTo(r&&r.prep&&r.prep.facts&&r.prep.facts.date)??daysTo(a.nextDue);return n!=null&&n>=0&&n<=21?n:null};
function rowEnd(a){
  if(a.postingOffline&&a.phase!=='absage')return['chip o','Offline'];
  if(['merkliste','absage'].includes(a.phase))return null;
  if(quietWeek(a)&&STD.includes(a.next||''))return['chip o','Follow up?'];
  const n=dueOf(a);if(n!=null)return['chip b',n===0?'Today':n===1?'Tomorrow':'in '+n+' days'];
  const d=days(a.lastMove);return d==null?null:[d>=14?'warn':'note',d===0?'Moved today':d+' d quiet']}
function row(a){
  const pend=a.pending&&!S.fillStuck.has(a.id),end=pend?null:rowEnd(a);
  const sub=pend?'Position title goes here':[a.position,a.phase==='merkliste'?placeOf(a):''].filter(Boolean).join(' · ');
  const more=pend?'':a.phase==='absage'?String(a.learnings||'').split('\n')[0]:STD.includes(a.next||'')?'':a.next;
  return'<button type="button" class="mrow'+(pend?' pend':'')+'"'+(pend?' aria-busy="true" title="Filling in the details"':'')+' data-open="'+esc(a.id)+'"><span class="pr p'+esc(a.prio||'B')+'" title="Priority '+esc(a.prio||'B')+'">'+esc(a.prio||'B')+'</span><span class="mtx"><span class="c">'+esc(pend?'Company name':a.company)+'</span><span class="p">'+esc(sub)+'</span>'+(more?'<span class="n">'+esc(more)+'</span>':'')+'</span>'+(end?'<span class="me '+end[0]+'">'+esc(end[1])+'</span>':'')+'</button>'}
const hit=(a,q)=>(a.company+' '+(a.position||'')+' '+(a.learnings||'')).toLowerCase().includes(q);
/* Für das Board: Reiter Active, Saved und Rejected, darunter eine Liste nach Phasen. Die Suche geht über alle Phasen. */
export function renderList(b){
  const cnt={};for(const a of S.apps.values())cnt[a.phase]=(cnt[a.phase]||0)+1;
  const n=ks=>ks.reduce((s,k)=>s+(cnt[k]||0),0);
  if(!TABS.some(t=>t[0]===S.mTab))S.mTab=n(TABS[0][2])||!n(['merkliste'])?'active':'merkliste';
  if(S.mTab==='absage'&&!n(['absage']))S.mTab='active';
  const q=S.mQ==null?null:S.mQ.trim().toLowerCase(),typing=document.activeElement===$('mQ')&&$('mQ')?$('mQ').selectionStart:null;
  const ks=q?TABS.flatMap(t=>t[2]):TABS.find(t=>t[0]===S.mTab)[2];
  const groups=ks.map(k=>[k,cardsOf(k).filter(a=>!q||hit(a,q))]).filter(g=>g[1].length);
  let h='<div class="mtabs"><div role="tablist" aria-label="Jobs">'+TABS.filter(t=>t[0]!=='absage'||n(t[2])).map(([k,name,p])=>'<button type="button" role="tab" data-mtab="'+k+'" aria-selected="'+(!q&&k===S.mTab)+'">'+name+' <span class="cnt">'+n(p)+'</span></button>').join('')+'</div><button type="button" class="ib" data-mfind aria-label="Search jobs" aria-expanded="'+(q!=null)+'">'+svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',20)+'</button></div>';
  if(q!=null)h+='<input id="mQ" class="fld" type="search" placeholder="Company or position" aria-label="Search company or position" autocomplete="off">';
  h+=groups.map(([k,l])=>(ks.length>1?'<div class="mlab"><h2>'+esc(PHN[k])+'</h2><span>'+l.length+'</span></div>':'')+'<div class="mcard" data-phase="'+k+'">'+l.map(row).join('')+'</div>').join('');
  if(!groups.length)h+='<div class="mcard"><div class="mnone">'+(q?'Nothing found':S.mTab==='active'?'No applications yet. Start one from your saved jobs.':'Nothing here yet')+'</div></div>';
  b.innerHTML=h;
  const i=$('mQ');if(i){i.value=S.mQ;i.oninput=()=>{S.mQ=i.value;renderList(b)};if(typing!=null){i.focus({preventScroll:true});i.setSelectionRange(typing,typing)}}
  b.querySelector('[data-mfind]').onclick=()=>{S.mQ=S.mQ==null?'':null;renderList(b);if($('mQ'))$('mQ').focus();else b.querySelector('[data-mfind]').focus()}}

/* ---------- Stelle: Phase zeigen und verschieben ---------- */
export function phaseRow(a){
  const box=$('mPh');if(!box)return;box.textContent='';if(a.pending&&!S.fillStuck.has(a.id))return;
  const at=PH.findIndex(p=>p[0]===a.phase),bar=el('div','mprog');bar.setAttribute('aria-hidden','true');PH.forEach((p,i)=>bar.append(el('i',i<=at?'d':'')));
  const b=el('button','mphb',PHN[a.phase]||a.phase);b.type='button';b.setAttribute('aria-label','Phase '+(PHN[a.phase]||a.phase)+', move');b.setAttribute('aria-haspopup','dialog');b.insertAdjacentHTML('beforeend',svg(IC.down));
  b.onclick=()=>sheet('Move to',[...PH,['absage',PHN.absage]].map(([k,n])=>[n,()=>moveApp(a.id,k),k===a.phase]));
  const l=el('div','mphl');l.append(b,el('span','note','Priority '+(a.prio||'B')));box.append(bar,l)}

/* ---------- Practice ---------- */
export function renderPractice(){
  const box=$('pracP');if(!box||!MOB.matches)return; // die Seite gibt es nur am Handy
  const q=$('mSQ')?$('mSQ').value:'',typing=!!$('mSQ')&&document.activeElement===$('mSQ');box.textContent='';
  const wk=S.daily.week||{},done=Object.keys(wk).filter(k=>k>=iso(monday)&&wk[k]).length,wd=Math.min(5,((now.getDay()+6)%7)+1);
  const m=el('div','mcard mmath'),mt=el('div','mmt');mt.append(el('b','','Mental math'),el('span','note',wk[today]?'Done today':done+' of '+wd+' weekdays'));
  const go=el('button','btn pri',wk[today]?'Practice again':'Start');go.type='button';go.onclick=()=>$('mathBtn').click();
  m.append(mt,el('div','note','Percentages, growth and other quick maths for tests and case interviews'),go);
  const L=S.stories||[],card=el('div','mcard'),list=el('div');
  box.append(m,lab('Interview stories',L.length?String(L.length):''));
  if(L.length>5){const i=el('input','fld');i.id='mSQ';i.type='search';i.placeholder='Search stories';i.setAttribute('aria-label','Search stories');i.value=q;i.oninput=()=>draw(i.value);box.append(i)}
  const draw=v=>{const s=v.trim().toLowerCase(),xs=L.filter(x=>!s||[x.titel,x.quelle,x.kontext,x.aktion,x.ergebnis,...(x.tags||[])].join(' ').toLowerCase().includes(s));list.textContent='';
    if(!xs.length)list.append(el('div','mnone',L.length?'Nothing found':S.storiesReady?'Add a story from work or studies and reuse it in every interview':'Loading stories'));
    xs.forEach(x=>{const r=el('button','mrow'),tx=el('span','mtx');r.type='button';tx.append(el('span','c',x.titel||'Untitled'),el('span','p',(x.tags||[]).join(' · ')||x.quelle||'No topic yet'));r.append(tx);if(x.status!=='ready')r.append(el('span','me note','Draft'));r.insertAdjacentHTML('beforeend',svg(IC.go));r.onclick=()=>openStories(x.id);list.append(r)})};
  draw(q);
  const add=el('button','mrow madd');add.type='button';add.innerHTML=svg(IC.plus,20);add.append(el('span','','Add a story'));add.onclick=()=>openStories(null,'new');
  card.append(list);if(S.storiesReady)card.append(add);box.append(card);if(typing)$('mSQ').focus({preventScroll:true})}

/* Start: initMobile */
export function initMobile(){
  $('mnav').addEventListener('click',e=>{const b=e.target.closest('[data-nav]');if(b)openPage(b.dataset.nav)});
  $('mAs').hidden=!ASSISTANT_ON;$('mAs').onclick=()=>asToggle(true);
  const seen=new MutationObserver(syncNav);
  seen.observe($('scrim'),{attributes:true,attributeFilter:['class']});seen.observe($('drawer'),{attributes:true,attributeFilter:['class','aria-label']});
  seen.observe(document.body,{childList:true}); // Settings bringt ein eigenes Fenster mit
  MOB.addEventListener('change',()=>{syncNav();renderPractice()});
  syncNav();renderPractice()}
