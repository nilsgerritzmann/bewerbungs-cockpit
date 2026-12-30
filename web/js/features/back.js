// Zurück per Wischen: iPhone und iPad vom linken Rand, Android mit der Zurück-Geste, am Rechner mit dem Zurück des Browsers.
// Jede Ebene, aus der man zurück kann, bekommt einen Eintrag im Verlauf. Zurück drückt den Knopf, den man dort auch antippen würde.
import { $ } from '../core/util.js?v=1.3.213';
import { S } from '../core/state.js?v=1.3.213';
import { closeDetail, closePop } from '../core/ui.js?v=1.3.213';
import { MOB } from './board.js?v=1.3.213';
import { openPage, pageOf } from './mobile.js?v=1.3.213';
import { asToggle } from './assistant.js?v=1.3.213';

const shown=n=>!!n&&n.getClientRects().length>0;
const home=()=>S.appsInit&&!S.apps.size?'pipeline':'today';
/* Schritte zurück innerhalb eines Fensters. "Pipeline" schließt das Fenster nur und zählt nicht extra. */
const crumbs=r=>[...r.querySelectorAll('.phbc nav>button')].filter(b=>b.textContent.trim()!=='Pipeline');
const x=r=>r.querySelector('button[aria-label="Close"]');

/* Offene Ebenen von unten nach oben, je Eintrag die Aktion, die eine Ebene zurückgeht */
function layers(){
  const L=[];
  if(MOB.matches&&pageOf()!==home())L.push(()=>openPage(home()));
  const sc=$('scrim').classList;
  if(sc.contains('on')&&!sc.contains('bye')){
    const d=$('drawer');
    L.push(()=>{const b=x(d);if(b)b.click();else closeDetail()});
    crumbs(d).forEach(b=>L.push(()=>b.click()))}
  const st=$('stScrim');
  if(st&&!st.classList.contains('bye')){
    const d=$('stDrawer'),sb=d.querySelector('.stback');
    L.push(()=>x(d)?.click());
    if(!d.classList.contains('root')&&shown(sb))L.push(()=>sb.click());
    crumbs(d).forEach(b=>L.push(()=>b.click()))}
  if($('as')&&!$('as').hidden)L.push(()=>asToggle(false));
  for(const o of document.querySelectorAll('.spov,.msheet'))L.push(()=>x(o)?.click());
  if($('evPop'))L.push(closePop);
  return L}

let cur=0,waiting=false;
/* Verlauf an die offenen Ebenen angleichen */
function sync(){
  if(waiting)return;
  const want=layers().length;
  while(cur<want)history.pushState({fj:++cur},'');
  if(cur>want){waiting=true;history.go(want-cur)}}

function onPop(e){
  const to=e.state?.fj||0;
  if(waiting){waiting=false;cur=to;sync();return}
  if(to<cur){
    // die Geste hat die Seite schon weggeschoben, also ohne eigene Schließ-Animation
    const h=document.documentElement;h.classList.add('navback');setTimeout(()=>h.classList.remove('navback'),300);
    let n=cur-to;cur=to;
    while(n--){const L=layers();if(L.length<=to)break;L[L.length-1]()}}
  else cur=to;
  sync()}

export function initBack(){
  addEventListener('popstate',onPop);
  new MutationObserver(sync).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden']});
  MOB.addEventListener('change',sync);
  // nach einem Neuladen stehen alte Einträge im Verlauf
  const old=history.state?.fj;if(old){cur=old;sync()}
}
