// Kleine Meldungen unten links: Fortschritt beim Schreiben, fertig, Fehler. Der Stand liegt in S.letterUi, coverletter.js pflegt ihn.
import { S } from '../core/state.js?v=1.3.151';
import { el } from '../core/ui.js?v=1.3.151';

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

const svg=p=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';
const OK=svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),BAD=svg('<path d="M12 6v7M12 17.5v.01"/>');
const PRE=['merkliste','anschreiben'];
const nodes=new Map();let box=null;
/* review(id) öffnet das fertige Anschreiben */
export function paintRuns(review){
  beat();
  if(!box){box=el('div','pgs');box.setAttribute('role','status');box.setAttribute('aria-label','Cover letters in progress');document.body.append(box)}
  for(const [id,u] of S.letterUi){
    const a=S.apps.get(id),kind=!a||!PRE.includes(a.phase)&&!u.run?'':u.run?'run':u.err&&!u.hide?'err':u.ready?'ready':'';
    let n=nodes.get(id);
    if(!kind){if(n){n.remove();nodes.delete(id)}continue}
    if(!n){n=el('div','pgn');nodes.set(id,n);box.append(n)}
    const key=[kind,a.company,u.run?u.run.text+countText(u.run):'',u.err,u.act&&u.act.label].join('|');if(n.dataset.key===key)continue;
    const same=kind==='run'&&n.dataset.kind==='run';n.dataset.key=key;n.dataset.kind=kind;
    if(same){n.querySelector('.pgt').textContent=a.company;n.querySelector('.pgs1').textContent=u.run.text;n.querySelector('.pgc').textContent=countText(u.run);move(n.querySelector('.pgb'));continue}
    n.textContent='';
    if(kind==='run'){const r=el('div','pgr'),t=el('div','pgx');t.append(el('div','pgt',a.company),el('div','note pgs1',u.run.text));r.append(t,el('span','note pgc',countText(u.run)));n.append(r,bar(id));continue}
    const r=el('div','pgr'),ic=el('span','pgi '+kind),t=el('div','pgx'),b=el('button','btn sm'+(kind==='ready'?' pri':'')),x=el('button','ib pgq');
    ic.innerHTML=kind==='ready'?OK:BAD;b.type=x.type='button';x.setAttribute('aria-label','Dismiss');x.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    t.append(el('div','pgt',kind==='ready'?'Cover letter ready':u.err),el('div','note',a.company));
    b.textContent=kind==='ready'?'Review':u.act.label;b.onclick=kind==='ready'?()=>review(id):async()=>{b.disabled=true;await u.act.fn();b.disabled=false};
    x.onclick=()=>{if(kind==='ready')u.ready=false;else u.hide=true;paintRuns(review)};
    r.append(ic,t,b,x);n.append(r)}
}
