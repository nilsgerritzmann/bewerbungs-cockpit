import { S } from './core/state.js?v=1.3.16';
import { $, iso, monday, now, pad, toast, today } from './core/util.js?v=1.3.16';
import { checkOnline, mapDoc, openRadar, radarAct, radarKeep, radarReview, radarSet, radarStatus, renderRadar, renderRadarBtn } from './features/radar.js?v=1.3.16';
import { evAdd, ndLearn, openDetail, renderDetail, renderStart } from './features/detail.js?v=1.3.16';
import { closeDetail, closePop, openPop } from './core/ui.js?v=1.3.16';
import { DIR, MOB, RM, openArchive, openNew, renderBoard, renderTop, ro } from './features/board.js?v=1.3.16';
import { fbAdd, fbFrom, learnSync, mailLast, mailScan, openSugg } from './features/mail.js?v=1.3.16';
import { addRound } from './features/prep.js?v=1.3.16';
import { grMigrateAll, openStories, stMigrate } from './features/stories.js?v=1.3.16';
import { WEND, renderAll, renderStats, renderSugg, renderToday, selDay } from './features/dashboard.js?v=1.3.16';
import { autoCheck, evList, evS, laneEv, moveEvent } from './features/calendar.js?v=1.3.16';
import { CUR, asSend, asToggle, calChanged, evId, locT, mcpCall, renderChat, renderVorg } from './features/assistant.js?v=1.3.16';
import { openMath } from './features/math.js?v=1.3.16';
import { getDb, getMcp } from './features/coverletter.js?v=1.3.16';
import { zKlass } from './features/zeit.js?v=1.3.16';
import { fillPending, jobAuto } from './features/job.js?v=1.3.16';
window.addEventListener('error',e=>{try{const t=document.getElementById('toast');if(t){t.textContent='Error: '+String(e.message||e.error||'').slice(0,160);t.style.display='block';setTimeout(()=>t.style.display='none',9000)}}catch(x){}});
window.addEventListener('unhandledrejection',e=>{try{const t=document.getElementById('toast');const r=e.reason||{};if(t){t.textContent='Error: '+String((r.code?r.code+' ':'')+(r.message||r)).slice(0,160);t.style.display='block';setTimeout(()=>t.style.display='none',9000)}}catch(x){}});
{

/* Day view: today by default, the arrows page through other days. Days outside the loaded week are fetched on demand. */
S.dayOff=0;S.dayCache=new Map();S.dayErr=new Map();S.dayLoading=new Set();
window.cockpit={};cockpit.dbP=new Promise(r=>{cockpit.resolveDb=r});cockpit.sample=null;
cockpit.google=async function(server,tool){throw Object.assign(new Error(server+' ist noch nicht verbunden'),{code:'server_not_connected'})};
S.hintsBusy=new Set();
Object.assign(S,{radar:[],radarErr:null,radarLoaded:false,radarAt:null,radarDone:new Set(),radarBusy:new Set(),radarF:'alle',radarOpen:false,radarWide:new Set()});
document.addEventListener('keydown',e=>{
  if(!S.radarOpen||S.radarView!=='review'||S.radarMode==='arch')return;
  const tg=e.target;if(tg&&(tg.tagName==='INPUT'||tg.tagName==='TEXTAREA'||tg.isContentEditable))return;
  const k={ArrowLeft:'hide',ArrowUp:'save',ArrowRight:'later'}[e.key];if(!k||e.metaKey||e.ctrlKey||e.altKey)return;
  e.preventDefault();radarAct(k);
});
$('drawer').addEventListener('click',e=>{
  if(!S.radarOpen)return;const t=e.target.closest('[data-rf],[data-rx],[data-rm],[data-rh],[data-rd],[data-ro],[data-rr],[data-rmode],[data-raf],[data-rrev],[data-rgo],[data-rback],[data-ract]');if(!t)return;
  if(t.dataset.rrev){radarReview();return}
  if(t.dataset.rgo){radarReview(t.dataset.rgo);return}
  if(t.dataset.rback){S.radarView='list';S.rq=null;renderRadar();return}
  if(t.dataset.ract){radarAct(t.dataset.ract);return}
  if(t.id==='rX')return;
  const get=v=>(S.radarAll||S.radar).find(r=>r.id===v);
  if(t.dataset.rr){const it=get(t.dataset.rr);if(!it)return;S.radarBusy.add(it.id);renderRadar();radarSet(it,'Neu').then(()=>{S.radarDone.delete(it.id);toast('Back in the radar')}).catch(()=>toast('Could not save')).finally(()=>{S.radarBusy.delete(it.id);renderRadar();renderRadarBtn()});return}
  if(t.dataset.rmode){S.radarMode=t.dataset.rmode;S.radarView='list';$('drawer').scrollTop=0;renderRadar();return}
  if(t.dataset.raf){S.radarAF=t.dataset.raf;renderRadar();return}
  if(t.dataset.rf){S.radarF=t.dataset.rf;renderRadar();return}
  if(t.dataset.rx){const k=t.dataset.rx;S.radarWide.has(k)?S.radarWide.delete(k):S.radarWide.add(k);t.classList.toggle('clamp');return}
  if(t.dataset.ro){openDetail(t.dataset.ro);return}
  const it=get(t.dataset.rm||t.dataset.rh||t.dataset.rd);if(!it)return;
  if(t.dataset.rm)radarKeep(it);
  else if(t.dataset.rh)radarStatus(it,'Nicht relevant','Hidden');
  else radarStatus(it,'In Job List','Done');
});
$('drawer').addEventListener('click',e=>{if(S.radarOpen&&e.target.closest('#rX'))closeDetail()});
$('drawer').addEventListener('click',e=>{if(S.radarOpen&&e.target.closest('#rChk'))checkOnline()});

$('board').addEventListener('click',e=>{
  const mt=e.target.closest('[data-mtab]');if(mt){S.mTab=mt.dataset.mtab;try{localStorage.setItem('cockpit-mtab',S.mTab)}catch(x){}renderBoard();return}
  const pk=e.target.closest('[data-pick]');if(pk){S.active[pk.dataset.pick]=Number(pk.dataset.i);renderBoard();return}
  const op=e.target.closest('[data-open]');if(op)openDetail(op.dataset.open)});let wAcc=0,wCol=null,wLast=0,wStep=0;
$('board').addEventListener('wheel',e=>{const c=e.target.closest('[data-col]');if(!c||e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
  const k=c.dataset.col,t=performance.now();
  const n=[...S.apps.values()].filter(a=>a.phase===k).length;if(n<2)return;e.preventDefault();
  if(k!==wCol||t-wLast>180)wAcc=0;wCol=k;wLast=t;
  wAcc+=e.deltaMode===1?e.deltaY*30:e.deltaMode===2?e.deltaY*400:e.deltaY;
  const STEP=60;if(Math.abs(wAcc)<STEP||t-wStep<90)return;
  const d=wAcc>0?1:-1;wAcc-=d*STEP;wStep=t;
  const cur=Math.min(Math.max(S.active[k]||0,0),n-1),nx=cur+d;if(nx<0||nx>=n){wAcc=0;return}
  S.active[k]=nx;DIR[k]=d;renderBoard()},{passive:false});
$('sugg').addEventListener('click',async e=>{
  const ok=e.target.closest('[data-sok]'),no=e.target.closest('[data-sno]');const id=(ok||no)?.dataset.sok||(ok||no)?.dataset.sno;if(!id||!S.db)return;
  const s=S.sugg.find(x=>x.id===id);
  let fb='';if(ok)ok.disabled=true;
  try{if(ok&&s&&!s.newApp&&s.appId&&S.apps.has(s.appId)){if(!s.fb&&/feedback/i.test([s.title,s.event,s.text,s.detail].join(' ')))toast('Saving feedback…');fb=await fbFrom(s)}
    if(ok&&s&&s.round&&s.appId&&S.apps.has(s.appId)){await addRound(s);if(fb)await S.db.doc('apps/'+s.appId).update({learnings:fbAdd(S.apps.get(s.appId),fb)})}else if(ok&&s){if(s.newApp){await S.db.doc('apps/'+s.newApp.id).set(s.newApp)}else if(s.appId&&S.apps.has(s.appId)){const a=S.apps.get(s.appId);const p={...(s.patch||{}),lastMove:today,events:evAdd(a,s.event||s.text,s.reply)};if(p.phase==='beworben'&&!a.appliedAt)p.appliedAt=today;if(fb)p.learnings=fbAdd(a,fb);await S.db.doc('apps/'+s.appId).update(p)}}
    await S.db.doc('suggestions/'+id).delete();{const tw=id.startsWith('mail-')?id.slice(5):'mail-'+id;if(S.sugg.some(x=>x.id===tw))await S.db.doc('suggestions/'+tw).delete()}if(!(ok&&s&&s.round))toast(ok?(fb?'Feedback saved to learnings':'Applied'):'Dismissed')}catch(err){if(ok)ok.disabled=false;toast('That did not work')}});

$('archBtn').onclick=openArchive;$('storyBtn').onclick=()=>openStories();$('radarBtn').onclick=openRadar;$('newBtn').onclick=openNew;
$('scrim').addEventListener('click',e=>{if(e.target.id==='scrim')closeDetail()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('scrim').classList.contains('on')&&!$('as').contains(e.target))closeDetail()});
try{MOB.addEventListener('change',()=>{renderBoard();renderToday()})}catch(e){}ro.observe($('lane'));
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
$('dPrev').onclick=()=>{S.dayOff-=S.wk?7:1;closePop();renderToday()};$('dNext').onclick=()=>{S.dayOff+=S.wk?7:1;closePop();renderToday()};$('dToday').onclick=()=>{S.dayOff=0;closePop();renderToday()};
/* Move the red now line every minute */
setInterval(()=>{if(document.hidden||S.drag)return;if((S.dayOff||0)===0)renderToday()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!S.drag&&(S.dayOff||0)===0)renderToday()});
/* Scroll or swipe over the day panel to page through days */
{let acc=0,lastT=0,stepT=0;document.querySelector('.today').addEventListener('wheel',e=>{if(e.ctrlKey)return;const hz=Math.abs(e.deltaX)>Math.abs(e.deltaY);const d0=hz?e.deltaX:e.deltaY;if(!d0)return;e.preventDefault();const t=performance.now();if(t-lastT>200)acc=0;lastT=t;acc+=e.deltaMode===1?d0*30:e.deltaMode===2?d0*400:d0;if(Math.abs(acc)<50||t-stepT<120)return;const d=acc>0?1:-1;acc=0;stepT=t;S.dayOff+=d*(S.wk?7:1);closePop();renderToday()},{passive:false})}

/* Today: erledigt und verschieben */
S.done=S.done||{};S.drag=null;S.justDrag=0;
/* Zeitmessung. Start und Pause pro Termin, Done beendet die Messung und speichert geplante und echte Dauer in meta/zeit.
   Kategorie ist der Titel vor dem Doppelpunkt, sonst ordnet Claude den Titel einmal zu (katMap).
   est = typische echte Dauer pro Kategorie, Median der letzten 10 Messungen ab 3, auf 15 min gerundet. Weiterbildung und Kopfrechnen sind feste Zeitblöcke ohne est. */
S.zeit={sess:{},log:[],est:{},katMap:{}};
setInterval(()=>{if(!document.hidden&&Object.values((S.zeit||{}).sess||{}).some(x=>x.start))renderToday()},60000);
document.addEventListener('pointerdown',ev=>{const p=$('evPop');if(p&&!p.contains(ev.target)&&!ev.target.closest('.blk'))closePop()},true);
document.addEventListener('keydown',ev=>{if(ev.key==='Escape')closePop()});
window.addEventListener('resize',closePop);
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
    catch(x){toast('Could not add the event')}}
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
/* Grundrechentrainer, aus dem Artifact "Grundrechentrainer" */
S.grSt=null;S.gr=null;S.mathOpen=false;
$('mathBtn').onclick=openMath;


/* Assistent */
Object.assign(S,{anSeen:new Set(),anInit:true,rules:[],chat:[],chatBusy:false,undo:new Map(),evCache:new Map()});
/* In Textfeldern setzt Enter eine angefangene Liste fort, Enter auf einem leeren Punkt beendet sie. Das Chatfeld bleibt beim Senden mit Enter. */
document.addEventListener('keydown',e=>{const ta=e.target;if(e.key!=='Enter'||e.shiftKey||e.altKey||e.metaKey||e.ctrlKey||e.isComposing||!ta||ta.tagName!=='TEXTAREA'||ta.id==='asI'||ta.selectionStart!==ta.selectionEnd)return;
  const v=ta.value,p=ta.selectionStart,ls=v.lastIndexOf('\n',p-1)+1,m=v.slice(ls,p).match(/^(\s*)([-*•]|\d+[.)])(\s+)(.*)$/);if(!m)return;e.preventDefault();
  if(!m[4].trim())ta.setRangeText('',ls,p,'end');else{const mk=/\d/.test(m[2])?(parseInt(m[2],10)+1)+m[2].slice(-1):m[2];ta.setRangeText('\n'+m[1]+mk+m[3],p,p,'end')}ta.dispatchEvent(new Event('input',{bubbles:true}))},true);
$('fab').onclick=()=>asToggle();
$('asX').onclick=()=>asToggle(false);
$('vorg').addEventListener('click',e=>{if(e.target.closest('[data-asopen]'))asToggle(true)});
$('asQ').addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(b)asSend(b.dataset.q)});
$('asF').onsubmit=e=>{e.preventDefault();if(S.chatBusy){if(CUR&&CUR.ctrl)CUR.ctrl.abort();return}const i=$('asI');const v=i.value;if(!v.trim())return;i.value='';i.style.height='';asSend(v)};
$('asI').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!S.chatBusy)$('asF').requestSubmit()}});
$('asI').addEventListener('input',e=>{const t=e.target;t.style.height='';t.style.height=Math.min(120,t.scrollHeight)+'px'});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('as').hidden&&(!$('scrim').classList.contains('on')||$('as').contains(e.target)))asToggle(false)});
(async()=>{
  const db=await getDb();if(!db)return;
  db.doc('meta/assistant').onSnapshot(s=>{S.rules=JSON.parse(JSON.stringify((s.data()||{}).rules||[]));renderVorg()},()=>{});
  db.doc('meta/grundrechnen').onSnapshot(s=>{if(S.gr)return;const d=s.data();if(d&&d.st)S.grSt=JSON.parse(JSON.stringify(d.st))},()=>{});
  db.doc('meta/zeit').onSnapshot(s=>{const d=JSON.parse(JSON.stringify(s.data()||{}));S.zeit={sess:d.sess||{},log:Array.isArray(d.log)?d.log:[],est:d.est||{},katMap:d.katMap||{}};renderToday();renderStats();setTimeout(()=>zKlass(),3000)},()=>{});
  db.doc('meta/done').onSnapshot(s=>{const d=s.data()||{};S.done=JSON.parse(JSON.stringify(d.ids||{}));S.doneAuto=JSON.parse(JSON.stringify(d.auto||{}));renderToday();renderStats()},()=>{});
  setTimeout(()=>autoCheck(true),4000);setInterval(()=>{if(!document.hidden)autoCheck()},300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(()=>autoCheck(),1500)});
  db.doc('meta/chat').onSnapshot(s=>{if(S.chatBusy)return;const msgs=(s.data()||{}).msgs||[];S.chat=JSON.parse(JSON.stringify(msgs));renderChat()},()=>{});
})();

renderAll();

(async()=>{
  const db=await getDb();
  if(!db){$('status').textContent='Data is not available. Please sign in.';S.dbReady=true;renderAll();return}
  S.db=db;setTimeout(()=>window.initProfile&&window.initProfile(),0);
  const timer=setTimeout(()=>{if(!S.dbReady)$('status').textContent='Data cannot be loaded right now. It appears once the connection is back.'},10000);
  db.collection('apps').onSnapshot(snap=>{const before=S.appsInit?new Set(S.apps.keys()):null;S.apps=new Map(snap.docs.map(d=>[d.id,{...JSON.parse(JSON.stringify(d.data()||{})),id:d.id}]));if(!snap.metadata.fromCache){if(before)snap.docs.forEach(d=>{if(!before.has(d.id))setTimeout(()=>jobAuto(d.id),1500)});S.appsInit=true;snap.docs.forEach(d=>{if((d.data()||{}).pending)setTimeout(()=>fillPending(d.id),800)})}if(!snap.metadata.fromCache){S.dbReady=true;clearTimeout(timer);$('status').textContent=''}else S.dbReady=true;renderAll();if(!snap.metadata.fromCache)setTimeout(async()=>{learnSync();await grMigrateAll();stMigrate()},800)},err=>{clearTimeout(timer);S.dbReady=true;$('status').textContent='Applications could not be loaded.';renderAll()});
  db.collection('starts').onSnapshot(snap=>{S.starts=new Map(snap.docs.map(d=>[d.id,JSON.parse(JSON.stringify(d.data()||{}))]));if(S.open)renderStart(S.apps.get(S.open)||{})},()=>{});
  db.collection('suggestions').onSnapshot(snap=>{S.sugg=snap.docs.map(d=>({...d.data(),id:d.id}));renderSugg()},()=>{});
  db.doc('meta/stories').onSnapshot(s=>{const d=s.data()||{};S.stories=JSON.parse(JSON.stringify(Array.isArray(d.items)?d.items:[]));S.storyMeta={migrated:JSON.parse(JSON.stringify(d.migrated||{}))};S.storiesReady=true;if(S.storyView)S.storyView();setTimeout(stMigrate,1200)},()=>{});
  db.doc('meta/learnings').onSnapshot(s=>{const d=s.data()||{};S.learn=JSON.parse(JSON.stringify(Array.isArray(d.items)?d.items:[]));S.learnDone=JSON.parse(JSON.stringify(Array.isArray(d.done)?d.done:[]));if(!(s.metadata&&s.metadata.fromCache)){S.learnReady=true;setTimeout(learnSync,2000)}if(S.open)ndLearn(S.apps.get(S.open))},()=>{});
  db.doc('meta/kopfrechnen').onSnapshot(s=>{const w=(s.data()||{}).week||{};S.daily={week:w,kopfrechnen:!!w[today]};renderTop();renderStats()},()=>{});
})();

(async()=>{
  const mcp=await getMcp();
  if(!mcp){S.calErr='Calendar is not available in this view.';renderToday();return}
  const end=new Date(now);end.setDate(end.getDate()+8);
  const st=iso(monday)+'T00:00:00',en=iso(end)+'T00:00:00';
  mcp.watchTool('Google Calendar','list_events',{startTime:st,endTime:en,orderBy:'startTime',pageSize:250},ev=>{
    if(ev.type==='data'){S.calErr=null;S.events=JSON.parse(JSON.stringify(evList(ev.result.payload)||[]));renderTop();renderToday();renderStats();if(!S.autoFirst){S.autoFirst=1;setTimeout(()=>autoCheck(true),800)}}
    else{const c=ev.error.code;if(['needs_reauth','server_not_connected','not_in_manifest','blocked_by_policy','approval_required'].includes(c)){S.events=[]}
      S.calErr=c==='needs_reauth'?'Reconnect Google in the settings (gear).':c==='server_not_connected'?'Google is not connected. Connect it in the settings (gear).':c==='not_in_manifest'||c==='approval_required'?'Calendar access is not enabled for the cockpit.':'Calendar is not reachable right now.';renderToday();renderStats()}},{refetchInterval:300000});
})();

(async()=>{
  const db=await getDb();
  if(!db){S.radarErr='The job radar is not available in this view. Open the cockpit in Claude.';S.radarLoaded=true;renderRadarBtn();renderRadar();return}
  db.collection('radar').onSnapshot(snap=>{
    S.radarAll=snap.docs.map(d=>mapDoc(d.id,JSON.parse(JSON.stringify(d.data()||{}))));S.radar=S.radarAll.filter(r=>r.status==='Neu'||r.status==='Interessant');
    S.radarErr=null;S.radarLoaded=true;S.radarAt=Date.now();renderRadarBtn();renderRadar();
  },()=>{S.radarErr='The job radar could not be loaded.';S.radarLoaded=true;renderRadarBtn();renderRadar()});
})();
S.mailCache=S.mailCache||new Map();
/* Die Anzeige hängt an der Bewerbung (apps/<id>.job), das Briefing und die Recherche lesen sie von dort. */
S.jobBusy=new Set();S.jobTried=new Set();
/* Neue Stelle per Link: Anzeige laden, Firma, Stelle, Ort und Kategorie auslesen, Eintrag befüllen (pending aus). */
S.fillBusy=new Set();S.fillTried=new Set();S.fillStuck=new Set();
S.fbBusy=new Set();
S.grMig=new Set();
S.stories=[];S.storyMeta={migrated:{}};S.storiesReady=false;S.storyView=null;
$('sugg').addEventListener('click',e=>{const pk=e.target.closest('[data-sgpick]'),sp=e.target.closest('[data-sgstep]');const op=e.target.closest('[data-sgid]');if(op&&!e.target.closest('button')){openSugg(op.dataset.sgid);return}
if(pk){S.sgI=Number(pk.dataset.sgpick);renderSugg()}else if(sp&&!sp.disabled){S.sgI=(S.sgI||0)+Number(sp.dataset.sgstep);renderSugg()}});
{let acc=0,last=0,stepT=0;$('sugg').addEventListener('wheel',e=>{const n=S.sugg.length;if(n<2||e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;const t=performance.now();if(t-last>180)acc=0;last=t;const cur=Math.min(Math.max(S.sgI||0,0),n-1);const dy=e.deltaMode===1?e.deltaY*30:e.deltaMode===2?e.deltaY*400:e.deltaY;const d0=dy>0?1:-1;if(cur+d0<0||cur+d0>=n)return;e.preventDefault();acc+=dy;if(Math.abs(acc)<60||t-stepT<90)return;const d=acc>0?1:-1;acc-=d*60;stepT=t;S.sgI=cur+d;renderSugg()},{passive:false})}
(function(){let t=0;const go=()=>{if(S.db&&S.dbReady&&S.apps.size)mailScan();else if(++t<40)setTimeout(go,500)};go();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-mailLast>600000)mailScan()})})();

(async()=>{const d=await window.claude?.use?.('desktop');try{const s=await d?.install?.state();if(s==='available'){const b=$('installBtn');b.style.display='';b.onclick=()=>d.install.request()}else if(s==='installed'&&d.install.open){const b=$('installBtn');b.style.display='';b.textContent='Open Mac app';b.onclick=()=>d.install.open()}}catch(e){}})();

(async()=>{
  const d=await window.claude?.use?.('desktop');if(!d)return;
  if(d.fs){S.desk=d;
    if(S.open)renderDetail();return}
})();
}
