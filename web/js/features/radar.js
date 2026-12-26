// Job-Radar und Online-Check. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { S } from '../core/state.js?v=1.3.169';
import { $, PHN, esc, fmtD, toast, today } from '../core/util.js?v=1.3.169';
import { norm } from './coverletter.js?v=1.3.169';
import { blankState, closeDetail, scrimOn } from '../core/ui.js?v=1.3.169';
import { MOB } from './board.js?v=1.3.169';
import { sheet } from './mobile.js?v=1.3.169';
import { anorm } from './calendar.js?v=1.3.169';
import { mcpCall } from './assistant.js?v=1.3.169';
import { renderAll } from './dashboard.js?v=1.3.169';
import { openDetail } from './detail.js?v=1.3.169';
import { getDb } from '../core/bridge.js?v=1.3.169';
import { fillRadar, listRadar, readBoards } from '../google.js?v=1.3.169';
import { openSettings } from '../settings.js?v=1.3.169';


/* Job-Radar: Die Liste kommt fertig sortiert vom Server (Funktion radar) und wird nicht gespeichert. In der Sammlung radar stehen nur die Stellen, die der Nutzer gespeichert oder ausgeblendet hat, dazu ältere Vorschläge.
   S.radarDocs sind die gespeicherten, S.radarLive die vom Server (null, solange er nicht geantwortet hat), S.radar ist beides zusammen, beste zuerst. */
export const mapDoc=(id,d)=>({id,stelle:d.stelle||'',firma:d.firma||'',ort:d.ort||'',score:Number(d.score)||0,kat:d.kategorie||'Sonstiges',status:d.status||'Neu',link:d.link||'',ein:d.einschaetzung||'',found:d.gefundenAm||'',quelle:d.quelle||'',vertrag:d.vertrag||'',details:d.details||'',notionUrl:d.notionUrl||'',statusBy:d.statusBy||'',cv:d.cv||''});
/* Stufen statt einer Zahl. Die Grenzen stehen auch in jobmatch.ts (STRONG, GOOD). */
const TIERS=[[85,'Strong match','s'],[70,'Good match','g'],[0,'Worth a look','l']];
const tierOf=s=>TIERS.find(t=>s>=t[0])||TIERS[2];
const pill=s=>{const t=tierOf(s);return'<span class="rtier '+t[2]+'">'+t[1]+'</span>'};
const isOpen=r=>r.status==='Neu'||r.status==='Interessant';
function compose(){
  const docs=S.radarDocs||[],live=S.radarLive;S.radarAll=docs.map(([id,d])=>mapDoc(id,d));
  let L=S.radarAll.filter(isOpen);const by=(x,y)=>y.score-x.score||String(y.found).localeCompare(String(x.found));
  if(live){const st=new Map(S.radarAll.map(r=>[r.id,r]));
    const news=live.filter(x=>!st.has(x.id)||isOpen(st.get(x.id))).map(x=>mapDoc(x.id,x)),has=new Set(news.map(r=>r.id));
    /* ein alter Vorschlag des Servers, den er nicht mehr nennt, passt nicht mehr oder ist nicht mehr online */
    L=[...news,...L.filter(r=>!has.has(r.id)&&(r.status==='Interessant'||!r.id.startsWith('job-')))];const at=new Map(news.map((r,i)=>[r.id,i]));
    /* in jeder Stufe gilt die Reihenfolge des Servers (Bewertung, Frische, Abwechslung), Einträge von früher kommen danach */
    L.sort((x,y)=>tierOf(y.score)[0]-tierOf(x.score)[0]||(at.get(x.id)??1e6)-(at.get(y.id)??1e6)||by(x,y))}
  else L.sort(by);
  S.radar=L}
export const radarAppId=it=>'radar-'+String(it.id).replace(/[^a-z0-9]/gi,'').slice(-10);
const RKAT={'Traineeprogramm':'Trainee','Inhouse Consulting':'Inhouse Consulting','Finance Consulting':'Consulting','Controlling / FP&A':'Sonstige','Sonstiges':'Sonstige'};
const RF=[['alle','All'],['Traineeprogramm','Trainee'],['Controlling / FP&A','Finance'],['Inhouse Consulting','Inhouse'],['Finance Consulting','Consulting'],['Sonstiges','Other']];
export const shortCo=s=>{const x=String(s||'').replace(/\s*\([^)]*\)/g,'').replace(/\b(GmbH\s*&\s*Co\.?\s*KGaA|GmbH\s*&\s*Co\.?\s*KG|AG\s*&\s*Co\.?\s*KG|GmbH|AG|SE|KGaA|KG|mbH|Inc\.?|Ltd\.?|B\.V\.|N\.V\.)(?=[\s,]|$)/g,'').replace(/[\s,&]+$/,'').replace(/\s+/g,' ').trim();return x||String(s||'').trim()};
export const cleanPos=s=>String(s||'').replace(/\s*\((?:[mwdfxi]\s*\/\s*){1,3}[mwdfxi]\)|\s*\((?:gn|all genders)\)/gi,'').replace(/\s+/g,' ').trim();
export function inCockpit(it){
  const base=u=>String(u||'').split('?')[0].replace(/\/$/,'');const l=base(it.link);
  const c=norm(shortCo(it.firma)).slice(0,6),p=norm(cleanPos(it.stelle));
  for(const a of S.apps.values()){
    if(a.radarUrl&&(a.radarUrl===it.id||(it.notionUrl&&a.radarUrl===it.notionUrl)))return a;
    if(l&&a.link&&base(a.link)===l)return a;
    const ac=norm(a.company);if(c.length>=3&&ac&&ac.startsWith(c.slice(0,Math.min(c.length,ac.length)))&&p&&norm(cleanPos(a.position))===p)return a}
  return null;
}
export function radarOpenList(){return S.radar.filter(r=>r.id&&!S.radarDone.has(r.id))}
const seenDay=()=>{try{return localStorage.getItem('cockpit-radar-seen')||''}catch(e){return''}};
/* Die Zahl am Knopf zählt alle offenen Stellen, die noch nicht gespeichert oder ausgeblendet sind (Nils, 26.12.) */
export function renderRadarBtn(){
  const b=$('radarBtn');if(!b)return;
  const n=radarOpenList().filter(r=>r.status==='Neu'&&!inCockpit(r)).length;
  const rb=$('radarN');const show=S.radarLoaded&&n&&answered();rb.textContent=n>99?'99+':n;rb.hidden=!show;const t='Job radar'+(show?', '+n+' open':'');b.title=t;b.setAttribute('aria-label',t);
  const m=$('mRadarN');m.textContent=rb.textContent;m.hidden=!show;
}
/* Holt die Liste. Ob dafür gesucht wird, entscheidet der Server, die Bewertung macht dort ein Skript. */
let filling=null;
let boards=false; // Firmenlisten einmal je Besuch
export function radarFill(){
  return filling=filling||(async()=>{
    S.radarFill='run';renderRadar();
    try{const x=await fillRadar();S.radarFill=x.state==='profile'?'profile':'ok';take(x);if(x.added)await S.radarLoad();if(!boards&&x.state==='ok'){boards=true;readBoards()}}
    catch(e){S.radarFill=e.code==='shared_off'?'off':'error'}
    filling=null;renderRadar();renderRadarBtn()})()}
const take=x=>{if(Array.isArray(x.jobs)){S.radarLive=x.jobs;compose()}};
/* Nach dem Start still im Hintergrund, damit die Zahl am Knopf stimmt. Sucht nichts und kostet nichts. */
let asked=false;
function peek(){
  if(asked||!answered()||!S.db)return;asked=true;
  setTimeout(async()=>{try{const x=await listRadar();if(!S.radarFill){take(x);renderRadarBtn();renderRadar()}}catch(e){}},1500)}
/* Leere Liste: sagt, was als Nächstes passiert. [Titel, Satz, Knopf] */
function radarEmpty(){
  const b=(t,f)=>{const x=document.createElement('button');x.type='button';x.className='btn pri';x.textContent=t;x.onclick=f;return x};
  return{run:['Looking for jobs','We compare new jobs with your CV. This can take a minute'],
    profile:['Tell us what you look for','Answer a few questions and we suggest matching jobs',b('Open job search',()=>{closeDetail();openSettings('jobs',{ask:showRadar})})],
    off:['No suggestions yet','The search for new jobs is not switched on yet'],
    error:['Could not load new jobs','Please try again in a moment',b('Try again',radarFill)]}[S.radarFill]
    ||(S.radarDone.size||(S.radarAll||[]).length?['All reviewed','New jobs come in about twice a week']:['No matching jobs right now','New jobs come in about twice a week. More areas or places bring more jobs',b('Open job search',()=>{closeDetail();openSettings('jobs')})])}
/* Erst die Fragen aus "Job search", dann die Stellen. Ohne gespeicherte Auswahl öffnet sich das Radar nicht. */
const answered=()=>!!S.profile?.search?.pick;
const whenProfile=()=>S.profile===undefined?toast('Could not load your profile, try again in a moment'):openRadar();
export function openRadar(){
  if(S.profile===undefined){addEventListener('profile',whenProfile,{once:true});return}
  if(answered())showRadar();else openSettings('jobs',{ask:showRadar})}
function showRadar(){S.open=null;S.mathOpen=false;if(S.gr){S.gr.close();S.gr=null}S.radarOpen=true;S.radarView='list';S.radarMode='open';S.rMax=PAGE;S.rq=null;S.rDrag=S.rFly=false;if(MOB.matches)startCards();
  if(S.radarPrev==null){try{S.radarPrev=seenDay();localStorage.setItem('cockpit-radar-seen',today)}catch(e){S.radarPrev=''}}scrimOn();renderRadar();renderRadarBtn();setTimeout(()=>$('drawer').focus({preventScroll:true}),0);radarFill()}
/* Archive: only what was sorted out and is not in the cockpit. Saved jobs (In Job List) live on the bookmark list, duplicates are technical copies. */
function radarReason(r){
  if(inCockpit(r))return null;
  if(S.radarDone.has(r.id)&&(r.status==='Neu'||r.status==='Interessant'))return 'hidden';
  if(r.status==='Offline')return 'offline';
  if(r.status==='Nicht relevant')return(!r.statusBy&&r.score<50)?'low':'hidden';
  return null;
}
const RAF=[['hidden','Hidden by you'],['offline','No longer online'],['low','Low match']];
/* Job radar: list (default) and review mode (swipe: left hide, up save, right later) */
function radarIsNew(r){return !!(S.radarPrev&&r.found&&r.found>S.radarPrev)}
function radarSplit(t){const s=String(t||'').trim();const m=s.split(/\s[−–-]\s(?=[A-ZÄÖÜa-zäöü„"(0-9])/);
  if(s.startsWith('+')&&m.length>1)return[m[0].replace(/^\+\s*/,''),m.slice(1).join(' − ')];
  return[s.replace(/^\+\s*/,''),''];}
const PAGE=50;
function radarFiltered(){return radarOpenList().filter(r=>S.radarF==='alle'||r.kat===S.radarF)}
function radarPool(){return radarFiltered().filter(r=>!inCockpit(r)).map(r=>r.id)}
export const IEXT='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
const RICO={dots:'<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  chk:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>',
  hide:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/></svg>',
  plus:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  x:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'};
export function renderRadar(){
  if(!S.radarOpen)return;if(S.rDrag||S.rFly){S.rPend=true;return}
  const dr=$('drawer');const arch=S.radarMode==='arch';const rev=!arch&&S.radarView==='review';
  if(rev)return renderReview(dr);
  const all=radarOpenList();
  const chkT=S.chk?S.chk:'Check if postings are still online'+(chkLast()?', last check '+chkLast():'');
  const chkB='<button type="button" class="rib'+(S.chk?' run':'')+'" id="rChk" title="'+esc(chkT)+'" aria-label="'+esc(chkT)+'"'+(S.chk?' disabled':'')+'>'+RICO.chk+'</button>'+(S.chk?'<span class="rchk">'+esc(S.chk.replace('Checking ',''))+'</span>':'');
  const closeB='<button type="button" class="rib" id="rX" aria-label="Close">'+RICO.x+'</button>';
  if(arch){
    const archAll=(S.radarAll||[]).map(r=>[r,radarReason(r)]).filter(x=>x[1]);
    const af=S.radarAF||'hidden';const q=anorm(S.radarQ||'').trim();
    const list=archAll.filter(([r,w])=>w===af&&(!q||q.split(/\s+/).every(t=>anorm(r.firma+' '+r.stelle+' '+r.ort).includes(t)))).map(x=>x[0]).sort((x,y)=>String(y.found).localeCompare(String(x.found))||y.score-x.score);
    dr.innerHTML='<div class="dh ph"><div class="phbc"><nav><button type="button" class="rback" data-rmode="open">Job radar</button><span aria-hidden="true">›</span><span style="color:var(--ink)">Archive</span></nav>'+closeB+'</div><div class="dht"><h2>Archive</h2><div class="note">'+archAll.length+' hidden or saved</div></div></div><div class="rtabs">'+RAF.map(([k,n])=>{const c=archAll.filter(x=>x[1]===k).length;return(c||af===k)?'<button type="button" data-raf="'+k+'" class="'+(af===k?'on':'')+'">'+esc(n)+' <span>'+c+'</span></button>':''}).join('')+'</div>'
      +'<input id="rQ" class="fld" type="search" placeholder="Search company, title or city" autocomplete="off" aria-label="Search the archive" style="height:40px">'
      +'<div class="rlist">'+(list.length?list.slice(0,50).map(r=>'<div class="rrow'+(S.radarBusy.has(r.id)?' busy':'')+'"><div class="rtx"><div class="rt">'+esc(cleanPos(r.stelle)||'Untitled')+'</div><div class="rm">'+esc([shortCo(r.firma),r.ort,r.found?fmtD(r.found):'',radarReason(r)==='low'?'':tierOf(r.score)[1]].filter(Boolean).join(' · '))+'</div></div><button type="button" class="btn sm" data-rr="'+esc(r.id)+'">Restore</button></div>').join(''):'<div class="empty" style="min-height:120px">'+(q?'Nothing found.':'Nothing here.')+'</div>')+'</div>'
      +(list.length>50?'<div class="note">The newest 50 are shown.</div>':'');
    const qi=$('rQ');qi.value=S.radarQ||'';qi.oninput=()=>{S.radarQ=qi.value;renderRadar();const n=$('rQ');if(n){n.focus();n.setSelectionRange(n.value.length,n.value.length)}};
    return;
  }
  const list=radarFiltered();const left=radarPool().length;
  let h='<div class="dh rhd"><h2 style="flex:1">Job radar</h2>'+(left?'<button type="button" class="rrev" data-rrev="1">Review '+left+'</button>':'')+chkB+closeB+'</div>';
  if(S.radarErr)h+='<div class="note">'+esc(S.radarErr)+'</div>';
  h+='<div class="rtabs">'+RF.map(([k,n])=>{const c=k==='alle'?all.length:all.filter(r=>r.kat===k).length;return(k==='alle'||(c&&(c<all.length||S.radarF===k)))?'<button type="button" data-rf="'+esc(k)+'" class="'+(S.radarF===k?'on':'')+'">'+esc(n)+' <span>'+c+'</span></button>':''}).join('')+'<span style="flex:1"></span><button type="button" data-rmode="arch">Archive</button></div>';
  if(!S.radarLoaded)h+='<div class="note">Loading…</div>';
  else if(!list.length)h+=S.radarErr?'<div class="empty" style="min-height:120px">No data right now.</div>':'';
  else h+=(S.radarFill==='run'?'<div class="note" role="status">Looking for new jobs</div>':'')+TIERS.map(([min,name])=>{const all=list.filter(r=>tierOf(r.score)[0]===min),part=list.slice(0,S.rMax).filter(r=>tierOf(r.score)[0]===min);return part.length?'<section class="rgrp"><h3>'+name+' <span>'+all.length+'</span></h3><div class="rlist">'+part.map(r=>{const ex=inCockpit(r),why=r.cv;
    const meta=[shortCo(r.firma),r.ort].filter(Boolean).join(' · ');
    const acts=ex?'<button type="button" class="rstate" data-ro="'+esc(ex.id)+'" title="'+esc(PHN[ex.phase]||ex.phase)+' · open">✓ Saved</button>'
      :'<button type="button" class="rib" data-rh="'+esc(r.id)+'" aria-label="Hide" title="Hide">'+RICO.hide+'</button><button type="button" class="btn sm" data-rm="'+esc(r.id)+'">Save</button>';
    return '<div class="rrow'+(S.radarBusy.has(r.id)?' busy':'')+'"><button type="button" class="rmain" data-rgo="'+esc(r.id)+'"'+(ex?' disabled':'')+'><span class="rtx"><span class="rt"><span class="rtt">'+esc(cleanPos(r.stelle)||'Untitled')+'</span>'+(radarIsNew(r)&&!ex?'<i class="rnew" title="New since your last visit"></i>':'')+'</span><span class="rm">'+esc(meta)+'</span>'+(why?'<span class="rm rwhy">'+esc(why)+'</span>':'')+'</span></button><div class="racts">'+acts+'</div></div>'}).join('')+'</div></section>':''}).join('')+(list.length>S.rMax?'<button type="button" class="btn rmore" data-rmore="1">Show more</button>':'');
  dr.innerHTML=h;
  if(S.radarLoaded&&!list.length&&!S.radarErr)dr.append(blankState('radar',...radarEmpty()));
}
function radarCardHTML(it,k){
  if(!it)return'';const[pro,con]=radarSplit(it.ein);
  const chips=[it.ort,(RF.find(x=>x[0]===it.kat)||[])[1],it.quelle,it.vertrag,it.found?'found '+fmtD(it.found):''].filter(Boolean);
  return'<div class="rcard rk'+(k?'':' rtop swipe')+'" style="--i:'+k+'" data-id="'+esc(it.id)+'"'+(k?' aria-hidden="true"':' id="rCard"')+'><span class="rbadge"></span>'
    +'<div><div class="rtop1">'+pill(it.score)+'</div><div class="rco">'+esc(shortCo(it.firma))+(radarIsNew(it)?' <i class="rnew"></i>':'')+'</div><div class="rtitle">'+esc(cleanPos(it.stelle)||'Untitled')+'</div></div>'
    +'<div class="rchips">'+chips.map(c=>'<span>'+esc(c)+'</span>').join('')+'</div>'
    +(pro||con?'<div class="rpc'+(con?'':' one')+'"><div><div class="rlab g">Fits</div><div>'+esc(pro)+'</div></div>'+(con?'<div><div class="rlab o">Watch out</div><div>'+esc(con)+'</div></div>':'')+'</div>':'')
    +(/^https:\/\//.test(it.link)?'<a href="'+esc(it.link)+'" target="_blank" rel="noopener" class="btn rpost"'+(k?' tabindex="-1"':'')+'>Open posting '+IEXT+'</a>':'')+'</div>'}
/* Am Handy startet der Radar mit den Karten. Was in dieser Runde schon entschieden wurde, kommt nicht zurück, auch wenn das Speichern noch läuft. */
function startCards(){S.rSeen=new Set();S.rq=[];S.rRs=1;S.rActs=0;S.rLater=new Set();S.radarView='review'}
const mobHead=n=>'<div class="dh rhd"><h2 style="flex:1">Radar</h2><span class="note">'+n+'</span><button type="button" class="rib" data-rmenu="1" aria-label="More actions" aria-haspopup="dialog">'+RICO.dots+'</button></div>';
function radarMenu(){
  const list=()=>{S.radarView='list';S.rq=null;renderRadar()};
  sheet('Radar',[...(S.rq&&S.rq.length>1?[['Decide later',()=>radarAct('later')]]:[]),['Show as list',list],['Archive',()=>{S.radarMode='arch';list()}],...(radarOpenList().length&&!S.chk?[['Check if postings are still online',()=>{list();checkOnline()}]]:[])])}
function radarHead(){
  const n=document.querySelector('.rhd .note'),b=document.querySelector('.rbar i');if(!n||!b)return;
  const acts=S.rActs||0,left=S.rq.length,total=acts+left||1,later=(S.rLater||new Set()).size;
  n.textContent=left?left+' left'+(later?' · '+later+' later':''):'Done';b.style.width=Math.round(acts/total*100)+'%'}
/* advance the deck in place: the next card is already rendered underneath, so nothing is rebuilt */
function radarAdvance(){
  const st=$('rStage');const old=$('rCard');
  if(!st||!old||!S.rq.length){renderRadar();return}
  old.remove();
  const cards=[...st.querySelectorAll('.rk')].sort((a,b)=>+a.style.getPropertyValue('--i')-+b.style.getPropertyValue('--i'));
  const want=S.rq.slice(0,3);
  if(cards.map(c=>c.dataset.id).join()!==want.slice(0,cards.length).join()){renderRadar();return}
  st.classList.remove('dragging','gl','gr');st.style.setProperty('--p','0');
  cards.forEach((c,k)=>c.style.setProperty('--i',k));
  const top=cards[0];if(top){top.classList.add('rtop','swipe');top.id='rCard';top.removeAttribute('aria-hidden');const a=top.querySelector('a');a&&a.removeAttribute('tabindex')}
  if(want.length>cards.length){const id=want[cards.length];const t=document.createElement('div');t.innerHTML=radarCardHTML(S.radar.find(r=>r.id===id),cards.length);const el=t.firstChild;if(el){el.classList.add('new');st.insertBefore(el,st.querySelector('.rk'))}}
  radarHead();bindSwipe();
}
function renderReview(dr){
  const open=new Set(radarOpenList().filter(r=>!inCockpit(r)).map(r=>r.id));
  S.rq=(S.rq||[]).filter(id=>open.has(id));
  const mob=MOB.matches;if(mob&&!S.rq.length){const p=radarPool().filter(id=>!S.rSeen||!S.rSeen.has(id));if(p.length){S.rq=p;S.rActs=0}}
  const id=S.rq[0];const it=id&&(S.radar.find(r=>r.id===id));
  const cur=$('rStage');if(it&&cur&&dr.contains(cur)&&[...cur.querySelectorAll('.rk')].map(c=>c.dataset.id).sort().join()===S.rq.slice(0,3).sort().join()&&$('rCard')&&$('rCard').dataset.id===id){radarHead();return}
  const acts=S.rActs||0,left=S.rq.length,total=acts+left||1,later=(S.rLater||new Set()).size;
  if(mob&&!it){dr.innerHTML=mobHead('');dr.append(S.radarErr?blankState('radar','No data right now',S.radarErr):S.radarLoaded?blankState('radar',...radarEmpty()):blankState('radar','Loading',''));return}
  let h=(mob?mobHead(left+' left'+(later?' · '+later+' later':'')):'<div class="dh rhd"><button type="button" class="rback" data-rback="1">'+RICO.back+'All jobs</button><span style="flex:1"></span><span class="note" style="font-variant-numeric:tabular-nums">'+(it?left+' left'+(later?' · '+later+' later':''):'Done')+'</span><button type="button" class="rib" id="rX" aria-label="Close">'+RICO.x+'</button></div>')
    +'<div class="rbar"><i style="width:'+Math.round(acts/total*100)+'%"></i></div>';
  if(!it){h+='<div class="rcard rdone"><div class="rok">✓</div><b>All jobs reviewed</b><div class="note">'+(S.radarFill==='run'?'Looking for new jobs':S.radarFill==='ok'?'New jobs come in about twice a week':'You can close the radar now')+'</div><button type="button" class="btn pri" data-rback="1" style="margin-top:8px">Back to all jobs</button></div>';dr.innerHTML=h;return}
  h+='<div class="rstage" id="rStage"><span class="rhint l">← Hide</span><span class="rhint r">Later →</span>'+S.rq.slice(0,3).map((q,k)=>radarCardHTML(S.radar.find(r=>r.id===q),k)).reverse().join('')+'</div><div class="ract3"><button type="button" class="btn" data-ract="hide">'+(mob?'Hide':'← Hide')+'</button><button type="button" class="btn pri" data-ract="save">'+(mob?'Save':'↑ Save to list')+'</button>'+(mob?'':'<button type="button" class="btn" data-ract="later">Later →</button>')+'</div>'
    +(mob?'':'<div class="note" style="text-align:center">Drag or swipe the card, or use the arrow keys. Left hides, up saves, right comes back later.</div>');
  dr.innerHTML=h;bindSwipe();
}
export function radarReview(startId){
  const pool=radarPool();let q=pool;
  if(startId){const at=pool.indexOf(startId);q=at<0?[startId,...pool]:[...pool.slice(at),...pool.slice(0,at)]}
  S.rq=q;S.rSeen=new Set();S.rqTotal=q.length;S.rRs=1;S.rActs=0;S.rLater=new Set();S.radarView='review';$('drawer').scrollTop=0;renderRadar();
}
export function radarAct(kind,v){
  if(S.rFly||!S.rq||!S.rq.length)return;
  const id=S.rq[0];const it=S.radar.find(r=>r.id===id);if(!it)return;
  const card=$('rCard'),stage=$('rStage');
  S.rFly=true;S.rDrag=false;if(kind!=='later'&&S.rSeen)S.rSeen.add(id);
  const fin=()=>{S.rFly=false;S.rPos=[0,0];S.rq=S.rq.filter(x=>x!==id);S.rActs=(S.rActs||0)+1;S.rLater=S.rLater||new Set();if(kind==='later'){S.rq.push(id);S.rLater.add(id)}else S.rLater.delete(id);S.rPend=false;radarAdvance();if(!S.rq.length)radarFill()};
  if(kind==='hide'){S.radarDone.add(it.id);radarSet(it,'Nicht relevant').then(renderRadarBtn).catch(()=>{S.radarDone.delete(it.id);toast('Could not hide '+shortCo(it.firma))})}
  else if(kind==='save'){radarKeep(it)}
  if(!card||!stage)return fin();
  /* release phase: the card keeps the speed it had when let go and accelerates off the stage */
  stage.classList.add('dragging');card.style.transition='none';
  const W=stage.offsetWidth||600,H=stage.offsetHeight||450,D={hide:[-1,0],later:[1,0],save:[0,-1]}[kind];
  let [x,y]=S.rPos||[0,0],vx=v?v[0]:0,vy=v?v[1]:0,last=0,t0=0;
  if(D[0]){vx=D[0]*Math.max(1.2,D[0]*vx);vy*=.5}else{vy=-Math.max(1.2,-vy);vx*=.5}
  const step=t=>{
    if(!last)last=t0=t-16;const dt=Math.min(32,t-last);last=t;
    vx+=D[0]*.008*dt;vy+=D[1]*.008*dt;x+=vx*dt;y+=vy*dt;
    const pr=D[0]?Math.abs(x)/(W*.95):-y/(H*1.05);
    card.style.transform='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0) rotate('+((S.rRs||1)*Math.max(-30,Math.min(30,x/16))).toFixed(2)+'deg)';
    card.style.opacity=Math.max(0,1-Math.max(0,pr-.55)/.45).toFixed(2);
    stage.style.setProperty('--p',Math.min(1,.4+pr).toFixed(2));
    if(pr>=1||t-t0>700)fin();else requestAnimationFrame(step)};
  requestAnimationFrame(step);
}
function bindSwipe(){
  const c=$('rCard'),st=$('rStage');if(!c||!st)return;const B=c.querySelector('.rbadge');
  if(S.rAC)S.rAC.abort();const AC=S.rAC=new AbortController(),sig={signal:AC.signal};
  let dx=0,dy=0,p0=null,smp=[],spr=0;
  const W=()=>c.offsetWidth||560;
  const dirOf=(vx=0,vy=0)=>{
    const far=Math.min(150,W()*.3),fl=.55;
    if(-dy>Math.abs(dx)){return(-dy>far||(-vy>fl&&-dy>40))?'save':''}
    if(dx<0)return(-dx>far||(-vx>fl&&-dx>40))?'hide':'';
    if(dx>0)return(dx>far||(vx>fl&&dx>40))?'later':'';return''};
  const paint=()=>{const ty=dy<0?dy:dy*.25;c.style.transform='translate3d('+dx.toFixed(1)+'px,'+ty.toFixed(1)+'px,0) rotate('+(S.rRs*Math.max(-22,Math.min(22,dx/16))).toFixed(2)+'deg)';S.rPos=[dx,ty];
    const d=dirOf();B.textContent={save:'SAVE TO LIST',hide:'HIDE',later:'LATER'}[d]||'';B.className='rbadge'+(d?' '+d:'');
    c.classList.toggle('d-save',d==='save');c.classList.toggle('d-hide',d==='hide');c.classList.toggle('d-later',d==='later');
    st.style.setProperty('--p',Math.min(1,Math.hypot(dx,Math.min(dy,0))/200).toFixed(2));st.classList.toggle('gl',dx<-20);st.classList.toggle('gr',dx>20)};
  const start=()=>{cancelAnimationFrame(spr);S.rDrag=true;st.classList.add('dragging');c.classList.add('lift');c.style.transition='none'};
  /* spring back, seeded with the release speed */
  const back=(vx=0,vy=0)=>{
    let x=dx,y=dy<0?dy:dy*.25,last=0;B.className='rbadge';c.classList.remove('d-save','d-hide','d-later');st.classList.remove('gl','gr');
    const k=.00025,cd=.032,step=t=>{
      if(!last)last=t-16;const dt=Math.min(32,t-last);last=t;
      vx+=(-k*x-cd*vx)*dt;vy+=(-k*y-cd*vy)*dt;x+=vx*dt;y+=vy*dt;
      c.style.transform='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0) rotate('+(S.rRs*Math.max(-22,Math.min(22,x/16))).toFixed(2)+'deg)';st.style.setProperty('--p',Math.min(1,Math.hypot(x,Math.min(y,0))/200).toFixed(2));
      if(Math.abs(x)+Math.abs(y)<.4&&Math.abs(vx)+Math.abs(vy)<.02){c.style.transform='';c.classList.remove('lift');st.style.setProperty('--p','0');st.classList.remove('dragging');S.rDrag=false;S.rPos=[0,0];
        if(S.rPend){S.rPend=false;if(!S.rFly)renderRadar()}}
      else spr=requestAnimationFrame(step)};
    dx=dy=0;spr=requestAnimationFrame(step)};
  const release=(vx,vy)=>{const d=dirOf(vx,vy);if(d)radarAct(d,[vx,vy]);else back(vx,vy)};
  const vel=()=>{const n=performance.now();smp=smp.filter(s=>n-s[0]<90);if(smp.length<2)return[0,0];const a=smp[0],b=smp[smp.length-1],t=Math.max(16,b[0]-a[0]);return[(b[1]-a[1])/t,(b[2]-a[2])/t]};
  /* pointer: the card is glued to the finger, no easing while dragging */
  c.addEventListener('pointerdown',e=>{if(e.button||S.rFly||e.target.closest('a'))return;p0=[e.clientX-dx,e.clientY-dy];{const r=c.getBoundingClientRect();S.rRs=e.clientY>r.top+r.height*.55?-1:1}smp=[[performance.now(),e.clientX,e.clientY]];start();try{c.setPointerCapture(e.pointerId)}catch(x){}},sig);
  c.addEventListener('pointermove',e=>{if(!p0)return;dx=e.clientX-p0[0];dy=e.clientY-p0[1];smp.push([performance.now(),e.clientX,e.clientY]);paint()},sig);
  const up=()=>{if(!p0)return;p0=null;const v=vel();release(v[0],v[1])};
  c.addEventListener('pointerup',up,sig);c.addEventListener('pointercancel',up,sig);
  /* two-finger trackpad swipe. Browsers have no "fingers lifted" event, so (like the wheel-gestures library)
     we treat the start of the momentum tail (deltas shrinking) or a short pause as the release,
     then swallow the rest of the momentum so it cannot move the next card */
  let w=null,wt=null,tx=0,ty=0,raf=0;
  const follow=()=>{raf=0;if(!S.rDrag||!w)return;dx+=(tx-dx)*.45;dy+=(ty-dy)*.45;paint();if(Math.abs(tx-dx)+Math.abs(ty-dy)>.3)raf=requestAnimationFrame(follow)};
  const wEnd=()=>{if(!w)return;const g=w;w=null;clearTimeout(wt);cancelAnimationFrame(raf);raf=0;dx=tx;dy=ty;paint();{const n=performance.now();S.rWL={t:n,t0:n,m:g.prev,up:0,sg:-g.sg}};
    const sp=g.sg*g.pk/16*.7;release(g.ax==='x'?sp:0,g.ax==='x'?0:sp)};
  st.addEventListener('wheel',e=>{
    const n=performance.now();
    /* swallow the momentum tail until the trackpad has been quiet for 200 ms, also on the next card */
    const L=S.rWL;
    if(L&&n-L.t<200){
      /* momentum only ever slows down; a new swipe speeds up or changes direction, so it unlocks at once */
      const m=Math.abs(e.deltaX)+Math.abs(e.deltaY),sg=Math.sign(e.deltaX||e.deltaY);
      L.up=m>L.m+1?L.up+1:0;
      if(L.up>=2||(sg&&L.sg&&sg!==L.sg)||n-L.t0>1500)S.rWL=null;
      else{L.t=n;L.m=m;e.preventDefault();return}
    }
    if(S.rFly||p0)return;
    const h=Math.abs(e.deltaX)>Math.abs(e.deltaY);
    if(!w){
      if(!h&&(e.deltaMode!==0||e.deltaY<=0||e.deltaY>40))return;   /* a mouse wheel never moves the card */
      w={ax:h?'x':'y',pk:0,dec:0,prev:0,sg:0};tx=dx;ty=dy;S.rRs=1;start();
    }
    e.preventDefault();
    const d=w.ax==='x'?e.deltaX:e.deltaY,m=Math.abs(d);
    if(w.ax==='x')tx-=d;else ty=Math.min(0,ty-d);
    if(m>0)w.sg=d>0?-1:1;
    if(!raf)raf=requestAnimationFrame(follow);
    w.dec=(m<w.prev||m===0)?w.dec+1:0;w.prev=m;w.pk=Math.max(w.pk,m);
    if(w.pk>6&&w.dec>=3&&m<w.pk*.6)return wEnd();
    clearTimeout(wt);wt=setTimeout(wEnd,70)},{passive:false,signal:AC.signal});
}
/* Eine Stelle vom Server bekommt erst mit der Entscheidung einen eigenen Eintrag, samt Bewertung. So lässt sich später zählen, welche Stufe gespeichert wird. */
async function radarPatch(id,patch){
  if(!S.db)throw new Error('db');
  const ref=S.db.doc('radar/'+id),x=(S.radarDocs||[]).some(d=>d[0]===id)?null:(S.radarLive||[]).find(j=>j.id===id);
  if(!x)return ref.update(patch);
  const{id:_,...d}=x;await ref.set({...d,...patch})}
export const radarSet=(it,status)=>radarPatch(it.id,{status,statusBy:'nils',statusAt:today});
/* Aus dem Archiv zurück: der Server hat die Stelle in seiner letzten Antwort ausgelassen */
async function radarBack(it){
  await radarSet(it,'Neu');S.radarDone.delete(it.id);
  if(S.radarLive&&!S.radarLive.some(j=>j.id===it.id)){const d=S.radarDocs.find(d=>d[0]===it.id);if(d)S.radarLive=[{id:it.id,...d[1],status:'Neu'},...S.radarLive]}
  await S.radarLoad()}
export async function radarKeep(it){
  if(!S.db)return toast('Saving is not possible right now');
  S.radarBusy.add(it.id);renderRadar();
  try{
    const id=radarAppId(it);const co=shortCo(it.firma);
    await S.db.doc('apps/'+id).set({id,company:co,tab:co,legalName:it.firma||'',position:cleanPos(it.stelle),location:it.ort||'',link:/^https:\/\//.test(it.link)?it.link:'',category:RKAT[it.kat]||'Sonstige',prio:it.score>=85?'A':it.score>=70?'B':'C',phase:'merkliste',next:'',nextDue:'',contact:'',notes:it.ein?'Job radar, '+tierOf(it.score)[1].toLowerCase()+'\n'+it.ein:'',learnings:'',lastMove:today,createdAt:today,events:[{date:today,title:'Saved from job radar',reply:false}],rounds:[],docs:[],radarUrl:it.id,score:it.score});
    S.radarDone.add(it.id);
    try{await radarSet(it,'In Job List');toast('Saved to list')}catch(e){toast('Saved to list, the radar could not be updated')}
  }catch(e){toast(e.code==='quota_exceeded'?'Storage full':'Could not save')}
  S.radarBusy.delete(it.id);renderRadar();renderRadarBtn();
}
export async function radarStatus(it,status,msg){
  S.radarBusy.add(it.id);renderRadar();
  try{await radarSet(it,status);S.radarDone.add(it.id);toast(msg)}catch(e){toast('Could not save')}
  S.radarBusy.delete(it.id);renderRadar();renderRadarBtn();
}
/* Check online: fetches the open postings (the first 50 of the radar and the list) and archives the ones that are gone */
const CHK_OFF=['no longer accepting applications','not accepting applications','no longer available','job is no longer','position has been filled','job has expired','job posting has expired','this job has been removed','nimmt keine bewerbungen mehr','keine bewerbungen mehr angenommen','nicht mehr verfügbar','nicht mehr online','nicht mehr aktiv','bereits besetzt','stelle ist besetzt','anzeige ist abgelaufen','stellenanzeige ist abgelaufen','stellenangebot ist abgelaufen','bewerbungsportal geschlossen','bewerbungsphase ist beendet','bewerbungsphase beendet','bewerbungsfrist ist abgelaufen','seite nicht gefunden','page not found'];
function chkLast(){let d='';try{d=localStorage.getItem('cockpit-chk')||''}catch(e){}return d?(d===today?'today':fmtD(d)):''}
/* Entscheidung ohne KI aus dem Prüfmodus der Funktion google: Status, Ablaufdatum der Anzeige, Hinweistexte, Weiterleitung weg von der Anzeige. */
const jobKey=u=>{try{const x=new URL(u);const ids=[...x.pathname.split('/'),...x.searchParams.values()].filter(v=>/\d{3,}/.test(v));return ids.length?ids[ids.length-1]:''}catch(e){return''}};
export function chkVerdict(x){
  if(!x)return '?';
  if(x.status===404||x.status===410)return 'off';
  if(!x.status||x.status>=400)return '?';
  if(x.valid_through){const d=new Date(x.valid_through);if(!isNaN(d)&&d<new Date(today))return 'off'}
  const t=(String(x.title||'')+'\n'+String(x.text||'')).toLowerCase();
  if(CHK_OFF.some(k=>t.includes(k)))return 'off';
  if(x.redirected&&x.final_url){const id=jobKey(x.url);if(id&&!String(x.final_url).includes(id))return 'off'}
  if(/linkedin\.com\/jobs\/view/.test(x.url)&&!/linkedin jobs|\d+ applicants|bewerbungen|bewerber/.test(t))return '?';
  if(t.length<300)return '?';
  return 'on'}
export async function checkOnline(){
  if(S.chk)return;if(!S.db){toast('Sign in to check');return}
  const ok=u=>/^https:\/\//.test(u||'');const key=u=>String(u).split('#')[0];
  const T=new Map();const add=(u,o)=>{const k=key(u);if(!T.has(k))T.set(k,[]);T.get(k).push(o)};
  for(const r of radarOpenList().slice(0,PAGE))if(ok(r.link)&&!inCockpit(r))add(r.link,{r});
  for(const a of S.apps.values())if((a.phase==='merkliste'||a.phase==='anschreiben')&&ok(a.link))add(a.link,{a});
  const urls=[...T.keys()];if(!urls.length){toast('Nothing to check');return}
  let done=0,off=0,unk=0,err='';const offN=[];
  const prog=()=>{S.chk='Checking '+done+'/'+urls.length;if(S.radarOpen&&S.radarView!=='review')renderRadar()};prog();
  const chunks=[];for(let i=0;i<urls.length;i+=10)chunks.push(urls.slice(i,i+10));
  /* Prüfmodus der Funktion google: liest jede Seite direkt, ohne Gemini */
  const one=async c=>{const res={};
    try{const r=await mcpCall('Parallel Search','web_fetch',{urls:c,raw:'check'});
      for(const x of (r&&r.checks)||[])res[key(x.url)]=chkVerdict(x);
    }catch(e){if(!err)err=String(e.message||e).slice(0,140)}
    for(const u of c){const v=res[u]||'?';if(v==='?')unk++;
      for(const o of T.get(u)){
        try{
          if(o.r&&v==='off'){await radarPatch(o.r.id,{status:'Offline',online:false,statusBy:'check',statusAt:today});S.radarDone.add(o.r.id);off++;offN.push(shortCo(o.r.firma))}
          if(o.a){const a=o.a;
            if(v==='off'&&!a.postingOffline){await S.db.doc('apps/'+a.id).update({postingOffline:today,events:[...(a.events||[]),{date:today,title:'Posting no longer online',reply:false}]});off++;offN.push(a.company)}
            else if(v==='on'&&a.postingOffline)await S.db.doc('apps/'+a.id).update({postingOffline:''})}
        }catch(e){}}
      done++;prog()}};
  const q=[...chunks];await Promise.all([0,1].map(async()=>{while(q.length)await one(q.shift())}));
  S.chk=null;if(unk<urls.length){try{localStorage.setItem('cockpit-chk',today)}catch(e){}}
  renderAll();renderRadarBtn();
  if(err&&unk===urls.length){toast('Check failed. '+err);return}
  toast(off?off+' gone: '+[...new Set(offN)].slice(0,4).join(', ')+(offN.length>4?' …':'')+(unk?' · '+unk+' not reachable':''):'All '+(urls.length-unk)+' postings still online'+(unk?' · '+unk+' not reachable':''));
}


/* Start: initRadar */
export function initRadar(){
Object.assign(S,{radar:[],radarDocs:[],radarLive:null,rMax:PAGE,radarErr:null,radarLoaded:false,radarAt:null,radarDone:new Set(),radarBusy:new Set(),radarF:'alle',radarOpen:false,radarWide:new Set()});
document.addEventListener('keydown',e=>{
  if(!S.radarOpen||S.radarView!=='review'||S.radarMode==='arch')return;
  const tg=e.target;if(tg&&(tg.tagName==='INPUT'||tg.tagName==='TEXTAREA'||tg.isContentEditable))return;
  const k={ArrowLeft:'hide',ArrowUp:'save',ArrowRight:'later'}[e.key];if(!k||e.metaKey||e.ctrlKey||e.altKey)return;
  e.preventDefault();radarAct(k);
});
$('drawer').addEventListener('click',e=>{
  if(!S.radarOpen)return;const t=e.target.closest('[data-rf],[data-rx],[data-rm],[data-rh],[data-rd],[data-ro],[data-rr],[data-rmode],[data-raf],[data-rrev],[data-rgo],[data-rback],[data-ract],[data-rmenu],[data-rmore]');if(!t)return;
  if(t.dataset.rmore){S.rMax+=PAGE;renderRadar();return}
  if(t.dataset.rmenu){radarMenu();return}
  if(t.dataset.rrev){radarReview();return}
  if(t.dataset.rgo){radarReview(t.dataset.rgo);return}
  if(t.dataset.rback){S.radarView='list';S.rq=null;renderRadar();return}
  if(t.dataset.ract){radarAct(t.dataset.ract);return}
  if(t.id==='rX')return;
  const get=v=>S.radar.find(r=>r.id===v)||(S.radarAll||[]).find(r=>r.id===v); // neue Stellen vom Server stehen nur in S.radar, Archivierte nur in S.radarAll
  if(t.dataset.rr){const it=get(t.dataset.rr);if(!it)return;S.radarBusy.add(it.id);renderRadar();radarBack(it).then(()=>toast('Back in the radar')).catch(()=>toast('Could not save')).finally(()=>{S.radarBusy.delete(it.id);renderRadar();renderRadarBtn()});return}
  if(t.dataset.rmode){S.radarMode=t.dataset.rmode;S.radarView='list';$('drawer').scrollTop=0;renderRadar();return}
  if(t.dataset.raf){S.radarAF=t.dataset.raf;renderRadar();return}
  if(t.dataset.rf){S.rMax=PAGE;S.radarF=t.dataset.rf;renderRadar();return}
  if(t.dataset.rx){const k=t.dataset.rx;S.radarWide.has(k)?S.radarWide.delete(k):S.radarWide.add(k);t.classList.toggle('clamp');return}
  if(t.dataset.ro){openDetail(t.dataset.ro);return}
  const it=get(t.dataset.rm||t.dataset.rh||t.dataset.rd);if(!it)return;
  if(t.dataset.rm)radarKeep(it);
  else if(t.dataset.rh)radarStatus(it,'Nicht relevant','Hidden');
  else radarStatus(it,'In Job List','Done');
});
$('drawer').addEventListener('click',e=>{if(S.radarOpen&&e.target.closest('#rX'))closeDetail()});
$('drawer').addEventListener('click',e=>{if(S.radarOpen&&e.target.closest('#rChk'))checkOnline()});$('radarBtn').onclick=openRadar;addEventListener('profile',()=>{renderRadarBtn();peek()});

(async()=>{
  const db=await getDb();
  if(!db){S.radarErr='The job radar is not available right now. Sign in again.';S.radarLoaded=true;renderRadarBtn();renderRadar();return}
  const show=snap=>{
    S.radarDocs=snap.docs.map(d=>[d.id,JSON.parse(JSON.stringify(d.data()||{}))]);compose();
    S.radarErr=null;S.radarLoaded=true;S.radarAt=Date.now();renderRadarBtn();renderRadar();
  };
  S.radarLoad=async()=>show(await db.collection('radar').get()); // nach dem Füllen sofort zeigen, die Live-Meldung kann ausbleiben
  db.collection('radar').onSnapshot(show,()=>{S.radarErr='The job radar could not be loaded.';S.radarLoaded=true;renderRadarBtn();renderRadar()});
})();
}
