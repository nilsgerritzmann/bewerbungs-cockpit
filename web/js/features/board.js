// Board: Pipeline, Kopfzeile, Archiv, Neue Stelle. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { $, PH, PHN, days, esc, now, toast, today } from '../core/util.js?v=1.3.138';
import { placeOf } from '../core/country.js?v=1.3.138';
import { S } from '../core/state.js?v=1.3.138';
import { evTime, kind } from './calendar.js?v=1.3.138';
import { blankState, closeDetail, el, scrimOn } from '../core/ui.js?v=1.3.138';
import { openDetail } from './detail.js?v=1.3.138';
import { fillPending } from './job.js?v=1.3.138';
import { renderToday } from './dashboard.js?v=1.3.138';
import { openManual } from './manual.js?v=1.3.138';


export function modeInfo(){
  const in7=new Date(now);in7.setDate(in7.getDate()+7);
  const meets=S.events.filter(e=>{const st=evTime(e,'start')||evTime(e,'startTime');return st&&st>=now&&st<=in7&&kind(e.summary)==='meet'}).length;
  const dues=[...S.apps.values()].filter(a=>['test','interviews'].includes(a.phase)&&a.nextDue&&days(a.nextDue)<=0&&days(a.nextDue)>-8).length;
  const n=meets+dues;
  if(n>=3)return['Mode intense',n+' appointments in 7 days, learning paused','var(--orgBg)','var(--orgInk)'];
  if(n>=1)return['Mode normal',n+' appointment'+(n>1?'s':'')+' in 7 days','var(--blueBg)','var(--blueInk)'];
  return['Mode calm','No interviews or tests in 7 days, time for learning','var(--grnBg)','var(--grnInk)'];
}

export function renderTop(){
  const all=[...S.apps.values()];
  const act=all.filter(a=>!['merkliste','absage'].includes(a.phase)).length;
  const merk=all.filter(a=>a.phase==='merkliste').length;
  const m=modeInfo();
  $('sum').textContent=act+' active · '+merk+' saved';
  const md=$('mode');md.textContent=m[0];md.title=m[1];md.style.background=m[2];md.style.color=m[3];
  const dn=!!(S.daily.week||{})[today];$('pracOk').hidden=$('mathOk').hidden=!dn;
  {const t='Practice'+(dn?', mental math done today':'');$('pracBtn').title=t;$('pracBtn').setAttribute('aria-label',t)}
  {const an=all.filter(a=>a.phase==='absage').length,ab=$('archBtn');ab.textContent=an+' rejected';ab.hidden=!an;if(an)$('sum').textContent+=' ·'}
}

/* Noch keine einzige Stelle: statt leerer Spalten ein Hinweis mit Zeichnung. Der Hauptknopf bleibt oben in der Leiste. */
function blankBoard(b){
  const add=el('button','btn','Add your first job');add.type='button';add.onclick=()=>$('newBtn').click();
  b.textContent='';b.append(blankState('job','Looks empty here','Paste the link to a job posting and it shows up here',add))}

/* Eine Woche ohne Antwort auf die Bewerbung: Zeit zum Nachfassen. Ein eigener nächster Schritt des Nutzers bleibt stehen. */
export const quietWeek=a=>a.phase==='beworben'&&!a.pending&&(days(a.lastMove)??0)>=7;
const nextOf=a=>quietWeek(a)&&(!a.next||a.next==='Waiting for a reply')?'Follow up?':a.next;

/* Karten einer Phase in der Reihenfolge des Stapels */
export const cardsOf=k=>[...S.apps.values()].filter(a=>a.phase===k).sort((x,y)=>(x.prio||'B').localeCompare(y.prio||'B')||(days(y.lastMove)??0)-(days(x.lastMove)??0));

export const MOB=matchMedia('(max-width: 700px)');
const MORD=['interviews','test','anschreiben','beworben','merkliste','angebot'];
const waitText=()=>S.dataErr?'Not loaded yet':'Loading…';
function renderBoardMobile(){
  const b=$('board');for(const k in DIR)delete DIR[k];
  if(!S.dbReady){b.innerHTML='<div class="empty" style="min-height:120px">'+waitText()+'</div>';return}
  const all=[...S.apps.values()];const cnt=k=>all.filter(a=>a.phase===k).length;
  if(S.appsInit&&!all.length)return blankBoard(b);
  if(!S.mTab){try{S.mTab=localStorage.getItem('cockpit-mtab')||''}catch(e){}}
  if(!S.mTab||!PHN[S.mTab]||(!cnt(S.mTab)&&S.mTab!=='merkliste'))S.mTab=MORD.find(k=>cnt(k))||'merkliste';
  const k=S.mTab;
  const cards=cardsOf(k);
  let h='<div class="mtabs" role="tablist" aria-label="Phases">'+[...PH,...(cnt('absage')?[['absage',PHN.absage]]:[])].map(([key,n])=>'<button type="button" role="tab" data-mtab="'+key+'" aria-selected="'+(key===k)+'">'+esc(n)+' <span class="cnt">'+cnt(key)+'</span></button>').join('')+'</div><div class="mlist">';
  if(!cards.length)h+='<div class="empty" style="min-height:100px">Nothing here yet</div>';
  if(k==='absage')h+='<button type="button" class="btn" data-arch>Search rejections</button>';
  cards.forEach(a=>{const d=days(a.lastMove);const warn=!['merkliste','absage'].includes(k)&&d!=null&&d>=14;
    const val=k==='merkliste'?placeOf(a):k==='absage'?(a.learnings||'No learnings noted yet'):(nextOf(a)||'No next step');
    const stale=k==='absage'?'':a.postingOffline?'offline':k==='merkliste'?'':(d==null?'':d===0?'moved today':d+' d quiet');
    h+='<button type="button" class="mrow'+(a.pending&&!S.fillStuck.has(a.id)?' pend':'')+'"'+(a.pending&&!S.fillStuck.has(a.id)?' aria-busy="true" title="Filling in the details"':'')+' data-open="'+esc(a.id)+'"><span class="c">'+esc(a.pending&&!S.fillStuck.has(a.id)?'Company name':a.company)+'</span><span class="pr p'+esc(a.prio||'B')+'">'+esc(a.prio||'B')+'</span><span class="p">'+esc(a.pending&&!S.fillStuck.has(a.id)?'Position title goes here':(a.position||''))+'</span>'+((val||stale)?'<span class="n"><span>'+esc(val)+'</span><span class="'+(warn||(a.postingOffline&&k!=='absage')?'warn':'note')+'" style="flex:none">'+esc(stale)+'</span></span>':'')+'</button>'});
  b.innerHTML=h+'</div>';
  const sel=b.querySelector('[aria-selected=true]'),tb=b.querySelector('.mtabs');if(sel&&tb)tb.scrollLeft=Math.max(0,sel.offsetLeft-tb.offsetLeft-tb.clientWidth/2+sel.offsetWidth/2);
}
export function renderBoard(){
  if(S.bDrag){S.bDrag.late=true;return} // während eine Karte gezogen wird, danach neu zeichnen
  if(MOB.matches){renderBoardMobile();return}
  const b=$('board');
  if(!S.dbReady){b.innerHTML=PH.map(([k,n])=>'<div class="colm'+(k==='merkliste'?' merk':'')+'"><div class="ch"><b>'+n+'</b></div><div class="empty">'+waitText()+'</div></div>').join('');return}
  if(S.appsInit&&!S.apps.size){for(const k in DIR)delete DIR[k];return blankBoard(b)}
  const olds={};for(const k in DIR){const oc=b.querySelector('[data-col="'+k+'"] .card');if(oc)olds[k]={el:oc,x:oc.offsetLeft,y:oc.offsetTop,w:oc.offsetWidth,h:oc.offsetHeight}}
  b.innerHTML=PH.map(([k,name])=>{
    const cards=cardsOf(k);
    const n=cards.length;
    const cls='colm'+(k==='merkliste'?' merk':'');
    if(!n)return '<div class="'+cls+'" data-col="'+k+'"><div class="ch"><b>'+name+' <span class="cnt">0</span></b></div><div class="empty">Nothing here yet</div></div>';
    const i=Math.min(Math.max(S.active[k]||0,0),n-1);S.active[k]=i;
    const ord=cards.slice(i);const t=ord[0];
    const d=days(t.lastMove);const warn=k!=='merkliste'&&d!=null&&d>=14;
    const rounds=(t.rounds||[]).length?'<div class="rds">'+t.rounds.map(r=>'<span class="'+(r.state==='done'?'d':r.state==='next'?'n':'')+'" title="'+esc(r.name)+'"></span>').join('')+'</div>':'';
    const label=k==='merkliste'?'Location':'Next step';const val=k==='merkliste'?(placeOf(t)||'–'):(nextOf(t)||'–');
    const stale=t.postingOffline?'posting offline':k==='merkliste'?'saved':(d==null?'':d===0?'moved today':d===1?'1 day quiet':d+' days quiet');const warnT=warn||!!t.postingOffline;
    let h='<div class="'+cls+'" data-col="'+k+'"><div class="ch"><b>'+name+' <span class="cnt">'+n+'</span></b></div>';
    h+='<button class="card'+(t.pending&&!S.fillStuck.has(t.id)?' pend':'')+'"'+(t.pending&&!S.fillStuck.has(t.id)?' aria-busy="true" title="Filling in the details"':'')+' data-open="'+esc(t.id)+'"><span style="display:flex;justify-content:space-between;gap:6px;align-items:flex-start"><span class="nm">'+esc(t.pending&&!S.fillStuck.has(t.id)?'Company name':t.company)+'</span><span class="pr p'+esc(t.prio||'B')+'">'+esc(t.prio||'B')+'</span></span><span class="ps">'+esc(t.pending&&!S.fillStuck.has(t.id)?'Position title goes here':t.position)+'</span>'+rounds+'<span class="nx"><small>'+label+'</small><span class="clamp">'+esc(val)+'</span></span><span class="ft"><span class="'+(warnT?'warn':'')+'">'+esc(stale)+'</span><svg class="ftgo" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span></button>';
    ord.slice(1,5).forEach((a,j)=>{const dd=days(a.lastMove);const w=k!=='merkliste'&&dd!=null&&dd>=14;
      h+='<button class="tab" style="z-index:'+(50-j)+'" data-pick="'+k+'" data-i="'+(i+j+1)+'" title="'+esc(a.tab||a.company)+'"><span class="dot" style="background:'+(a.prio==='A'?'var(--blue)':a.prio==='C'?'#D9DDE8':'var(--mute)')+'"></span><span class="t">'+esc(a.tab||a.company)+'</span>'+(a.postingOffline?'<span class="warn" style="font-size:13px">offline</span>':w?'<span class="warn" style="font-size:13px">'+dd+' d</span>':'')+'</button>'});
    if(n-i>5)h+='<div class="edge"></div>';
    h+='</div>';
    return h}).join('');
  for(const k in DIR){animCol(k,DIR[k],olds[k]);delete DIR[k]}
}
export const RM=matchMedia('(prefers-reduced-motion: reduce)');
function animCol(k,d,old){
  if(RM.matches)return;
  const col=$('board').querySelector('[data-col="'+k+'"]');if(!col)return;
  const card=col.querySelector('.card');const ease='cubic-bezier(.22,1,.36,1)';
  if(old&&card&&old.el.animate){const g=old.el;g.removeAttribute('data-open');g.setAttribute('aria-hidden','true');g.tabIndex=-1;
    Object.assign(g.style,{position:'absolute',left:old.x+'px',top:old.y+'px',width:old.w+'px',height:old.h+'px',margin:'0',pointerEvents:'none',zIndex:'59',transition:'none'});
    col.appendChild(g);
    g.animate([{transform:'none',opacity:1},{transform:'translateY('+(-d*14)+'px)',opacity:0}],{duration:200,easing:'ease-out',fill:'forwards'}).onfinish=()=>g.remove()}
  if(card)card.animate([{transform:'translateY('+(d*14)+'px)',opacity:0},{transform:'none',opacity:1}],{duration:220,easing:'ease-out'});
}


export function openArchive(){
  S.open=null;S.radarOpen=false;S.mathOpen=false;if(S.gr){S.gr.close();S.gr=null}const dr=$('drawer');scrimOn();
  const arch=[...S.apps.values()].filter(a=>a.phase==='absage');
  const nL=arch.filter(a=>a.learnings).length,f=S.aF||'all',q=(S.aQ||'').toLowerCase();
  dr.innerHTML='<div class="dh"><div class="dht"><h2>Rejections</h2><div class="note">'+arch.length+' rejection'+(arch.length===1?'':'s')+' · '+nL+' with learnings</div></div><div class="dha"><button class="ib" id="aX" aria-label="Close">✕</button></div></div>'
    +'<div class="ptabs" role="tablist"><button type="button" data-af="all" class="'+(f==='all'?'on':'')+'">All '+arch.length+'</button><button type="button" data-af="learn" class="'+(f==='learn'?'on':'')+'">With learnings '+nL+'</button></div>'
    +'<div class="psec"><input id="aQ" class="fld psearch" type="search" placeholder="Search company or position" aria-label="Search rejections" autocomplete="off"><div id="aL" class="ilist"></div></div>';
  dr.querySelectorAll('[data-af]').forEach(b=>b.onclick=()=>{S.aF=b.dataset.af;openArchive()});
  {const qi=$('aQ');qi.value=S.aQ||'';qi.oninput=()=>{S.aQ=qi.value;openArchive();const n=$('aQ');n.focus();n.setSelectionRange(n.value.length,n.value.length)}}
  const L=$('aL'),shown=arch.filter(a=>(f==='all'||a.learnings)&&(!q||(a.company+' '+(a.position||'')).toLowerCase().includes(q)));
  if(!shown.length)L.innerHTML='<div class="note" style="padding:16px">'+(arch.length?'Nothing found.':'No rejections yet.')+'</div>';
  shown.forEach(a=>{const b=document.createElement('button');b.type='button';b.className='irow';const t=document.createElement('div');t.style.fontWeight='600';t.textContent=a.company+' · '+(a.position||'');const l=document.createElement('div');l.className='note';l.textContent=a.learnings||'No learnings noted yet';const tx=document.createElement('span');tx.className='irtx';t.className='irt';tx.append(t,l);b.append(tx);b.insertAdjacentHTML('beforeend','<svg class="irgo" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>');b.onclick=()=>openDetail(a.id);L.append(b)});
  $('aX').onclick=closeDetail;
}
export function openNew(){
  S.open=null;S.radarOpen=false;S.mathOpen=false;if(S.gr){S.gr.close();S.gr=null}const dr=$('drawer');scrimOn();
  dr.classList.add('psm');
  dr.innerHTML='<div class="dh"><div class="dht"><h2>Save a new job</h2></div><div class="dha"><button class="ib" id="nX" aria-label="Close">✕</button></div></div><form id="nF"><div style="display:flex;flex-direction:column;gap:8px"><label class="lbl" for="nL">Link to the job posting</label><input id="nL" class="fld" type="url" placeholder="https://" required><div class="note warn" id="nE"></div></div><button class="btn pri nsave">Save to list</button><div class="nalt">No link? <button type="button" class="lnk" id="nM">Enter manually</button></div></form>';
  $('nM').onclick=()=>openManual({link:$('nL').value.trim()});
  $('nX').onclick=closeDetail;setTimeout(()=>$('nL')?.focus(),0);
  $('nF').onsubmit=async e=>{e.preventDefault();const u=$('nL').value.trim();let host='';try{const x=new URL(u);if(x.protocol!=='https:'&&x.protocol!=='http:')throw 0;host=x.hostname.replace(/^www\./,'')}catch(err){$('nE').textContent='That is not a valid link';return}if(!S.db){$('nE').textContent='Saving is not possible right now';return}
    const id='neu-'+Date.now().toString(36);
    try{await S.db.doc('apps/'+id).set({id,company:host,tab:host,position:'Being filled in',location:'',link:u,category:'Trainee',prio:'B',phase:'merkliste',pending:true,next:'',lastMove:today,createdAt:today,events:[],rounds:[],docs:[]});closeDetail();toast('Saved to list, filling in the details');setTimeout(()=>fillPending(id),1200)}catch(err){$('nE').textContent='Could not save'}};
}
export const DIR={};
export const ro=new ResizeObserver(()=>renderToday());


/* Blättern im Kartenstapel einer Phase, d = 1 weiter, -1 zurück */
function colPos(k){const n=[...S.apps.values()].filter(a=>a.phase===k).length;return[Math.min(Math.max(S.active[k]||0,0),n-1),n]}
function canStep(k,d){const[c,n]=colPos(k);return c+d>=0&&c+d<n}
function stepCol(k,d){if(!canStep(k,d))return false;S.active[k]=colPos(k)[0]+d;DIR[k]=d;renderBoard();return true}

/* Practice-Menü in der oberen Leiste: Stories und Mental math. Die beiden Einträge öffnen ihre Fenster selbst (stories.js, math.js). */
function initPractice(){
  const w=$('pracW'),b=$('pracBtn'),m=$('pracMenu'),items=[...m.querySelectorAll('button')];
  const set=(on,back)=>{m.hidden=!on;b.setAttribute('aria-expanded',String(on));if(on)items[0].focus({preventScroll:true});else if(back)b.focus({preventScroll:true})};
  b.onclick=()=>set(m.hidden);
  m.addEventListener('click',()=>set(false));
  document.addEventListener('pointerdown',e=>{if(!m.hidden&&!w.contains(e.target))set(false)});
  w.addEventListener('focusout',e=>{if(!m.hidden&&e.relatedTarget&&!w.contains(e.relatedTarget))set(false)});
  w.addEventListener('keydown',e=>{if(m.hidden)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();set(false,true);return} // nur das Menü schließen, sonst nichts
    const n=items.length,i=items.indexOf(document.activeElement),to={ArrowDown:(i+1)%n,ArrowUp:(i<1?n:i)-1,Home:0,End:n-1}[e.key];
    if(to!=null){e.preventDefault();items[to].focus()}})}

/* Start: initBoard */
export function initBoard(){

$('board').addEventListener('click',e=>{
  const mt=e.target.closest('[data-mtab]');if(mt){S.mTab=mt.dataset.mtab;if(S.mTab!=='absage')try{localStorage.setItem('cockpit-mtab',S.mTab)}catch(x){}renderBoard();return}
  if(e.target.closest('[data-arch]')){openArchive();return}
  const pk=e.target.closest('[data-pick]');if(pk){S.active[pk.dataset.pick]=Number(pk.dataset.i);renderBoard();return}
  const op=e.target.closest('[data-open]');if(op)openDetail(op.dataset.open)});let wAcc=0,wCol=null,wLast=0,wStep=0;
$('board').addEventListener('wheel',e=>{const c=e.target.closest('[data-col]');if(!c||e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
  const k=c.dataset.col,t=performance.now();
  const n=[...S.apps.values()].filter(a=>a.phase===k).length;if(n<2)return;e.preventDefault();
  if(k!==wCol||t-wLast>180)wAcc=0;wCol=k;wLast=t;
  wAcc+=e.deltaMode===1?e.deltaY*30:e.deltaMode===2?e.deltaY*400:e.deltaY;
  const STEP=60;if(Math.abs(wAcc)<STEP||t-wStep<90)return;
  const d=wAcc>0?1:-1;wAcc-=d*STEP;wStep=t;
  if(!stepCol(k,d))wAcc=0},{passive:false});
/* Touch (iPad): senkrecht wischen blättert in der Spalte. Am Ende des Stapels scrollt die Seite, waagerecht das Board.
   renderBoard ersetzt die berührte Karte, deshalb hängen move und end am Ziel selbst und nicht am Board. */
$('board').addEventListener('touchstart',e=>{
  if(MOB.matches||e.touches.length!==1)return;
  const c=e.target.closest('[data-col]');if(!c)return;
  const k=c.dataset.col,el=e.target,x0=e.touches[0].clientX;let y=e.touches[0].clientY,own=false;
  const move=ev=>{
    if(ev.touches.length!==1||S.bDrag){end();return} // gedrückt gehalten: jetzt wird gezogen (drag.js)
    const t=ev.touches[0],dy=y-t.clientY;
    if(!own){
      if(!dy&&t.clientX===x0)return;
      if(!ev.cancelable||Math.abs(dy)<=Math.abs(t.clientX-x0)||!canStep(k,dy>0?1:-1)){end();return}
      own=true}
    if(ev.cancelable)ev.preventDefault();
    const STEP=50;if(Math.abs(dy)<STEP)return;
    const d=dy>0?1:-1;y=stepCol(k,d)?y-d*STEP:t.clientY};
  const end=()=>{el.removeEventListener('touchmove',move);el.removeEventListener('touchend',end);el.removeEventListener('touchcancel',end)};
  el.addEventListener('touchmove',move,{passive:false});el.addEventListener('touchend',end);el.addEventListener('touchcancel',end)},{passive:true});

initPractice();$('archBtn').onclick=openArchive;$('newBtn').onclick=openNew;
try{MOB.addEventListener('change',()=>{renderBoard();renderToday()})}catch(e){}ro.observe($('lane'));
}
