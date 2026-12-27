// Karten im Board in eine andere Phase ziehen. Maus: ziehen. Touch: gedrückt halten, dann ziehen, damit Wischen und Tippen frei bleiben.
import { googleOn } from './extras.js?v=1.3.205';
import { $, PH, PHN, toast, toastUndo, today } from '../core/util.js?v=1.3.205';
import { drop } from '../core/notify.js?v=1.3.205';
import { S } from '../core/state.js?v=1.3.205';
import { el } from '../core/ui.js?v=1.3.205';
import { MOB, RM, cardsOf, renderBoard } from './board.js?v=1.3.205';
import { renderAll } from './dashboard.js?v=1.3.205';
import { evAdd } from './detail.js?v=1.3.205';

/* Was sich beim Wechsel in eine Phase mit ändert, gleich wie bei den Knöpfen im Detailfenster */
const NEXT={merkliste:'',anschreiben:'Adapt and send cover letter',beworben:'Waiting for a reply',test:'Prepare the test',interviews:'Prepare the interview',angebot:'Review the offer',absage:''};
/* Ohne Gmail zählt der Schritt aus Applied heraus als Antwort der Firma (This week, Replies). Mit Gmail zählt die Mail. */
const REPLY=['test','interviews','angebot','absage'];
const EVENT={anschreiben:'Application started',beworben:'Applied',absage:'Rejection'};
const HOLD=350,SLOP=6,EDGE=56;

async function write(id,patch){
  const a=S.apps.get(id);if(!a)return false;const old={...a};
  Object.assign(a,patch);
  const i=cardsOf(a.phase).findIndex(x=>x.id===id);if(i>=0)S.active[a.phase]=i;
  renderAll();
  try{await S.db.doc('apps/'+id).update(patch);return true}
  catch(e){if(S.apps.has(id))S.apps.set(id,old);renderAll();toast(e.code==='quota_exceeded'?'Storage full':'Could not save');return false}
}
export async function moveApp(id,phase){
  const a=S.apps.get(id);if(!a||a.phase===phase||!PHN[phase])return;
  if(!S.db)return toast('Saving is not possible right now');
  const undo={phase:a.phase,next:a.next||'',nextDue:a.nextDue||'',lastMove:a.lastMove||'',appliedAt:a.appliedAt||'',events:a.events||[]};
  const patch={phase,next:NEXT[phase],nextDue:'',lastMove:today,events:evAdd(a,EVENT[phase]||'Phase: '+PHN[phase],a.phase==='beworben'&&REPLY.includes(phase)&&!googleOn('gmail'))};
  if(phase==='beworben'&&(!a.appliedAt||['merkliste','anschreiben'].includes(a.phase)))patch.appliedAt=today;
  if(await write(id,patch))toastUndo('Moved to '+PHN[phase],()=>write(id,undo),a.company);
}

/* Ein laufender Zug: S.bDrag. Solange er läuft, zeichnet renderBoard nicht neu, sonst verschwindet die gezogene Karte. */
function phaseAt(x,y){
  const t=document.elementFromPoint(x,y);if(!t)return null;
  const n=t.closest('[data-drop],[data-col]');return n?{k:n.dataset.drop||n.dataset.col,node:n}:null}
function place(){
  const d=S.bDrag;d.ghost.style.transform='translate('+(d.x-d.x0)+'px,'+(d.y-d.y0)+'px) rotate(1.5deg)';
  const h=phaseAt(d.x,d.y),node=h&&h.k!==d.from?h.node:null;
  if(node!==d.over){if(d.over)d.over.classList.remove('dropon');if(node)node.classList.add('dropon');d.over=node}
  d.to=node?h.k:null}
/* Am Rand mitscrollen: das Board waagerecht (iPad hoch), die Seite senkrecht */
function edgeScroll(){
  const d=S.bDrag;if(!d)return;
  const b=$('board'),r=b.getBoundingClientRect(),v=(p,lo,hi)=>p<lo+EDGE?-Math.min(1,(lo+EDGE-p)/EDGE):p>hi-EDGE?Math.min(1,(p-hi+EDGE)/EDGE):0;
  if(!MOB.matches){
    if(b.scrollWidth>b.clientWidth&&d.y>r.top&&d.y<r.bottom)b.scrollLeft+=Math.round(v(d.x,Math.max(0,r.left),Math.min(innerWidth,r.right))*12);
    const s=Math.round(v(d.y,0,innerHeight)*10);if(s)scrollBy(0,s);
    place()}
  d.raf=requestAnimationFrame(edgeScroll)}
function begin(src,x0,y0){
  const a=S.apps.get(idOf(src));if(!a||!S.db)return false;
  let g;const r=src.getBoundingClientRect();
  if(MOB.matches){g=el('div','dragghost dragchip',a.company)} // schmal und über dem Finger, sonst verdeckt die Karte die Ziele
  else{g=src.cloneNode(true);['data-open','data-pick'].forEach(n=>g.removeAttribute(n));g.tabIndex=-1;g.classList.add('dragghost');
    Object.assign(g.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'})}
  g.setAttribute('aria-hidden','true');
  document.body.append(g);
  if(MOB.matches)Object.assign(g.style,{left:Math.min(Math.max(12,x0-g.offsetWidth/2),innerWidth-g.offsetWidth-12)+'px',top:y0-g.offsetHeight-20+'px'});
  src.classList.add('dragsrc');document.documentElement.classList.add('dragon');
  let bar=null;
  if(MOB.matches){ // Am Handy stehen die Phasen untereinander und sind selten alle zu sehen, die Ziele liegen deshalb in einer Leiste am unteren Rand
    bar=el('div','dropbar');[...PH,['absage',PHN.absage]].forEach(([k,n])=>{if(k===a.phase)return;const t=el('div','dropt',n);t.dataset.drop=k;bar.append(t)});document.body.append(bar);document.querySelectorAll('.pgm').forEach(drop)} // Meldungen lägen sonst über den Zielen
  else{bar=el('div','dropt dropno',PHN.absage);bar.dataset.drop='absage';document.querySelector('.top').append(bar)} // Rejected hat keine Spalte, das Ziel liegt beim Ziehen über den Symbolen der oberen Leiste
  S.bDrag={id:a.id,from:a.phase,src,ghost:g,bar,x0,y0,x:x0,y:y0,over:null,to:null,late:false};
  addEventListener('keydown',onKey,true);place();S.bDrag.raf=requestAnimationFrame(edgeScroll);return true}
function finish(drop){
  const d=S.bDrag;if(!d)return;S.bDrag=null;
  cancelAnimationFrame(d.raf);removeEventListener('keydown',onKey,true);
  if(d.over)d.over.classList.remove('dropon');if(d.bar)d.bar.remove();
  document.documentElement.classList.remove('dragon');
  const to=drop?d.to:null;
  if(to)moveApp(d.id,to);else if(d.late)renderBoard();
  // Die Karte gleitet an ihren neuen Platz oder zurück
  const land=to?(to==='absage'&&!MOB.matches?$('filesBtn'):$('board').querySelector('[data-col="'+to+'"] .card')||$('board').querySelector('[data-open="'+d.id+'"]')||$('board').querySelector('[data-mtab="'+(['merkliste','absage'].includes(to)?to:'active')+'"]')):d.src.isConnected?d.src:null;
  const end=()=>{d.ghost.remove();d.src.classList.remove('dragsrc');if(land)land.classList.remove('dragsrc')};
  if(!land||RM.matches||!d.ghost.animate)return end();
  const r=land.getBoundingClientRect(),o=d.ghost,small=!land.matches('.card,.tab,.mrow');if(!small)land.classList.add('dragsrc');
  const x=r.left-parseFloat(o.style.left)+(small?(r.width-o.offsetWidth)/2:0),y=r.top-parseFloat(o.style.top)+(small?(r.height-o.offsetHeight)/2:0);
  const an=o.animate([{transform:o.style.transform,opacity:1},{transform:'translate('+x+'px,'+y+'px)'+(small?' scale(.2)':''),opacity:small?0:1}],{duration:180,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
  an.onfinish=an.oncancel=end}
function onKey(e){if(e.key!=='Escape')return;e.preventDefault();e.stopImmediatePropagation();finish(false)}
function idOf(n){return n.dataset.open||(cardsOf(n.dataset.pick)[Number(n.dataset.i)]||{}).id}
const grab=e=>e.target.closest('[data-open],[data-pick]');

/* Start: initDrag */
export function initDrag(){
const b=$('board');
b.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse'||e.button!==0||e.ctrlKey||S.bDrag)return;
  let src=grab(e);if(!src)return;const id=idOf(src),x0=e.clientX,y0=e.clientY;let on=false;
  const move=ev=>{
    if(!(ev.buttons&1)){stop();finish(false);return}
    if(!on){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<SLOP)return;
      if(!src.isConnected)src=[...b.querySelectorAll('[data-open],[data-pick]')].find(n=>idOf(n)===id); // zwischen Drücken und Ziehen neu gezeichnet
      if(!src||!begin(src,x0,y0)){stop();return}on=true}
    if(!S.bDrag)return;
    S.bDrag.x=ev.clientX;S.bDrag.y=ev.clientY;place()};
  const up=()=>{stop();if(!on)return;
    // Der Klick nach dem Loslassen soll nichts öffnen
    const eat=c=>{c.preventDefault();c.stopImmediatePropagation()};addEventListener('click',eat,{capture:true,once:true});setTimeout(()=>removeEventListener('click',eat,true),0);
    finish(true)};
  const cancel=()=>{stop();finish(false)};
  const stop=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',cancel)};
  addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',cancel)});

let hold=null,touched=false; // touched: dieser Finger hat gezogen, sein Loslassen ist kein Tippen
const drop0=()=>{if(hold)clearTimeout(hold.t);hold=null};
b.addEventListener('touchstart',e=>{
  drop0();if(e.touches.length!==1){finish(false);return}
  touched=false;const src=grab(e);if(!src)return;const t=e.touches[0],x=t.clientX,y=t.clientY;
  hold={x,y,t:setTimeout(()=>{hold=null;if(src.isConnected&&begin(src,x,y))touched=true},HOLD)}},{passive:true});
b.addEventListener('touchmove',e=>{
  const t=e.touches[0];
  if(hold&&Math.hypot(t.clientX-hold.x,t.clientY-hold.y)>8)drop0();
  if(!touched)return;if(e.cancelable)e.preventDefault();
  if(S.bDrag){S.bDrag.x=t.clientX;S.bDrag.y=t.clientY;place()}},{passive:false});
b.addEventListener('touchend',e=>{drop0();if(!touched)return;if(e.cancelable)e.preventDefault();if(!e.touches.length)touched=false;finish(true)});
b.addEventListener('touchcancel',()=>{drop0();touched=false;finish(false)});
b.addEventListener('contextmenu',e=>{if(hold||S.bDrag)e.preventDefault()});
}
