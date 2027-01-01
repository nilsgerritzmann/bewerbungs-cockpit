// Kleine Meldungen unten links: Fortschritt beim Schreiben und bei Deep research, fertig, Fehler. Der Stand beim Schreiben liegt in S.letterUi, coverletter.js pflegt ihn.
import { S } from '../core/state.js?v=1.3.217';
import { drop, ICON, show } from '../core/notify.js?v=1.3.217';
import { el } from '../core/ui.js?v=1.3.217';

/* Anteil der Schritte an der Dauer. list im Lauf sagt, welche davon dran sind. */
export const STEPS={folder:['Creating the folder',12],write:['Writing the cover letter',64],fit:['Fitting it on one page',12],pdf:['Creating the PDF',12]};
export const newRun=list=>({list,i:0,text:STEPS[list[0]][0],part:0,at:Date.now(),max:0});
/* Zwischen zwei Meldungen wandert der Balken langsam weiter, erreicht das Ende des Schritts aber erst mit der nächsten */
export function percent(r,now=Date.now()){
  const w=r.list.map(k=>STEPS[k][1]),all=w.reduce((a,b)=>a+b,0),before=w.slice(0,r.i).reduce((a,b)=>a+b,0),creep=((r.to||1)-r.part)*.9*(1-Math.exp(-(now-r.at)/25000));
  return r.max=Math.max(r.max,Math.min(99,Math.round((before+w[r.i]*(r.part+creep))/all*100)))}
export const countText=r=>(r.i+1)+' of '+r.list.length;

/* Balken, der sich über den Takt unten selbst bewegt */
export function bar(id){const b=el('div','pgb'),i=el('i');b.dataset.run=id;b.setAttribute('role','progressbar');b.setAttribute('aria-label','Progress');b.setAttribute('aria-valuemin','0');b.setAttribute('aria-valuemax','100');b.append(i);move(b);return b}
function move(b){const u=S.letterUi.get(b.dataset.run);if(!u||!u.run)return;const p=percent(u.run);b.firstChild.style.width=p+'%';b.setAttribute('aria-valuenow',String(p))}
let tick=0;
function beat(){const on=[...S.letterUi.values()].some(u=>u.run);if(on&&!tick)tick=setInterval(()=>{document.querySelectorAll('.pgb').forEach(move);beat()},1000);else if(!on&&tick){clearInterval(tick);tick=0}}

const PRE=['merkliste','anschreiben'];
const nodes=new Map();
/* Deep research: dieselbe Karte. state() liefert beim Laufen Prozent und Schritt, finish macht daraus fertig oder Fehler */
const research=new Map();
export function dropResearch(key){const n=research.get(key);if(!n)return;clearInterval(n.timer);drop(n);research.delete(key)}
export function runResearch(key,company,state){
  dropResearch(key);
  const n=el('div','pgn'),r=el('div','pgr'),t=el('div','pgx'),step=el('div','note pgs1'),pc=el('span','note pgc'),b=el('div','pgb'),i=el('i');
  n.setAttribute('role','status');n.dataset.kind='research';
  b.setAttribute('role','progressbar');b.setAttribute('aria-label','Progress');b.setAttribute('aria-valuemin','0');b.setAttribute('aria-valuemax','100');b.append(i);
  t.append(el('div','pgt',company),step);r.append(t,pc);n.append(r,b);
  const tick=()=>{const s=state();step.textContent=s.step;pc.textContent=s.pct+' %';i.style.width=s.pct+'%';b.setAttribute('aria-valuenow',String(s.pct))};
  tick();n.timer=setInterval(tick,1000);research.set(key,n);show(n);
}
export function finishResearch(key,{ok,title,company,label,act}){
  const n=research.get(key);if(!n)return;clearInterval(n.timer);n.textContent='';n.dataset.kind=ok?'ready':'err';
  const r=el('div','pgr'),ic=el('span','pgi '+(ok?'ready':'err')),t=el('div','pgx'),b=el('button','btn sm'+(ok?' pri':''),label),x=el('button','ib pgq');
  ic.innerHTML=ok?ICON.ok:ICON.err;b.type=x.type='button';x.setAttribute('aria-label','Dismiss');x.innerHTML=ICON.x;
  t.append(el('div','pgt',title),el('div','note',company));
  b.onclick=()=>{dropResearch(key);act()};x.onclick=()=>dropResearch(key);r.append(ic,t,b,x);n.append(r);
}
/* review(id) öffnet das fertige Anschreiben */
export function paintRuns(review){
  beat();
  for(const [id,u] of S.letterUi){
    const a=S.apps.get(id),kind=!a||!PRE.includes(a.phase)&&!u.run?'':u.run?'run':u.err&&!u.hide?'err':u.ready?'ready':'';
    let n=nodes.get(id);
    if(!kind){if(n){drop(n);nodes.delete(id)}continue}
    if(!n){n=el('div','pgn');n.setAttribute('role','status');nodes.set(id,n);show(n)}
    const key=[kind,a.company,u.run?u.run.text+countText(u.run):'',u.err,u.act&&u.act.label].join('|');if(n.dataset.key===key)continue;
    const same=kind==='run'&&n.dataset.kind==='run';n.dataset.key=key;n.dataset.kind=kind;
    if(same){n.querySelector('.pgt').textContent=a.company;n.querySelector('.pgs1').textContent=u.run.text;n.querySelector('.pgc').textContent=countText(u.run);move(n.querySelector('.pgb'));continue}
    n.textContent='';
    if(kind==='run'){const r=el('div','pgr'),t=el('div','pgx');t.append(el('div','pgt',a.company),el('div','note pgs1',u.run.text));r.append(t,el('span','note pgc',countText(u.run)));n.append(r,bar(id));continue}
    const r=el('div','pgr'),ic=el('span','pgi '+kind),t=el('div','pgx'),b=el('button','btn sm'+(kind==='ready'?' pri':'')),x=el('button','ib pgq');
    ic.innerHTML=kind==='ready'?ICON.ok:ICON.err;b.type=x.type='button';x.setAttribute('aria-label','Dismiss');x.innerHTML=ICON.x;
    t.append(el('div','pgt',kind==='ready'?'Cover letter ready':u.err),el('div','note',a.company));
    b.textContent=kind==='ready'?'Review':u.act.label;b.onclick=kind==='ready'?()=>review(id):async()=>{b.disabled=true;await u.act.fn();b.disabled=false};
    x.onclick=()=>{if(kind==='ready')u.ready=false;else u.hide=true;paintRuns(review)};
    r.append(ic,t,b,x);n.append(r)}
}
