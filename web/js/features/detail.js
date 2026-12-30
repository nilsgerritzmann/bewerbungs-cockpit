// Bewerbung im Detail. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { googleOn } from './extras.js?v=1.3.209';
import { phaseRow } from './mobile.js?v=1.3.209';
import { placeOf } from '../core/country.js?v=1.3.209';
import { quietWeek } from './board.js?v=1.3.209';
import { renderSteps } from './steps.js?v=1.3.209';
import { S } from '../core/state.js?v=1.3.209';
import { $, PHN, catN, days, esc, fmtD, host, initials, toast, toastUndo, today } from '../core/util.js?v=1.3.209';
import { closeDetail, el, scrimOn } from '../core/ui.js?v=1.3.209';
import { openBriefing, openPrep, prepSub } from './prep.js?v=1.3.209';
import { PLAN_CATS, openPlan } from './plan.js?v=1.3.209';
import { NF, eintraege, h4 } from './assistant.js?v=1.3.209';
import { drawJob, fillAgain } from './job.js?v=1.3.209';
import { radarSet } from './radar.js?v=1.3.209';
import { letterPanel, resumeLetters } from './coverletter.js?v=1.3.209';
import { moveApp } from './drag.js?v=1.3.209';
import { docCount, showDocs } from './files.js?v=1.3.209';
import { fillFailed, openManual } from './manual.js?v=1.3.209';
import { getDb } from '../core/bridge.js?v=1.3.209';


/* true, wenn gespeichert. Sonst steht die Meldung schon da. */
export async function save(id,patch){
  if(!S.db){toast('Saving is not possible right now');return false}
  try{await S.db.doc('apps/'+id).update(patch);return true}catch(e){toast(e.code==='quota_exceeded'?'Storage full':'Could not save');return false}
}
export function evAdd(a,title,reply){return[{date:today,title,reply:!!reply},...(a.events||[])].slice(0,40)}

/* Vorbereitung gibt es nur für Gesprächsrunden. Runden mit vorhandenen Vorbereitungsdaten bleiben erreichbar. */
export function isIv(r){const p=r&&r.prep;return /interview|gespr/i.test(String(r&&r.name||''))||!!(p&&(p.briefing||p.plan||(p.facts&&Object.keys(p.facts).length)))}
/* Kontakt: ein Textfeld in den Daten (Name, Rolle, Mail). Die Anzeige zerlegt ihn, bearbeitet wird der ganze Text. */
function contactParse(t){t=String(t||'').trim();const m=t.match(/[^\s,;<>()|]+@[^\s,;<>()|]+\.[^\s,;<>()|]+/);const mail=m?m[0]:'';const rest=t.replace(mail,'').split(/\s*[,;|]\s*/).map(x=>x.replace(/^[\s<(]+|[\s>)]+$/g,'')).filter(Boolean);let name=rest[0]||'';const pr=[];{const pm=name.match(/^(.*?)\s*\(([^)]*)\)?\s*$/);if(pm&&pm[1].trim()){name=pm[1].trim();if(pm[2].trim())pr.push(pm[2].trim())}}return{mail,name,role:[...pr,...rest.slice(1)].join(', ')}}
let ctEdit=null,redraw=false; // offenes Kontaktfeld (Stelle) und ob das Fenster gerade nur neu gezeichnet wird
function drawContact(a){
  const box=$('dCt');box.textContent='';let editing=ctEdit===a.id;
  const draw=()=>{box.textContent='';
    const hd=el('div','cth');hd.append(el('span','lbl','Contact'));
    const body=el('div','ctb');
    if(editing){const inp=el('input','fld');inp.id='ctIn';inp.value=a.contact||'';ctEdit=a.id;inp.placeholder='Name, role, email';inp.setAttribute('aria-label','Contact');let done=false;
      const fin=ok=>{if(done||redraw)return;done=true;ctEdit=null;const v=inp.value.trim();editing=false;if(ok&&v!==String(a.contact||'').trim())save(a.id,{contact:v});else draw()};
      inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();fin(true)}else if(e.key==='Escape'){e.preventDefault();fin(false)}};inp.onblur=()=>fin(true);body.append(inp);box.append(hd,body);inp.focus();return}
    const c=contactParse(a.contact);
    if(c.name||c.mail){const eb=el('button','ib ctedit','');eb.type='button';eb.title='Edit contact';eb.setAttribute('aria-label','Edit contact');eb.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';eb.onclick=()=>{editing=true;draw()};hd.append(eb);
      const row=el('div','ctp');row.append(el('span','bav',initials(c.name||c.mail.split('@')[0])));const tx=el('div','ctt');
      {const nm=el('div','ctn',c.name||c.mail);nm.title=c.name||c.mail;tx.append(nm)}if(c.role)tx.append(el('div','ctr',c.role));
      if(c.mail){const m=el('a','ctm',c.mail);m.href='mailto:'+c.mail;tx.append(m)}row.append(tx);body.append(row)}
    else{const ad=el('button','ctadd','+ Add contact');ad.type='button';ad.onclick=()=>{editing=true;draw()};body.append(ad)}
    box.append(hd,body);
    };
  draw()}
const ND_TRASH='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/></svg>';
/* Bewerbungs-Dialog: naechster Schritt oben, Phase und Link zur Anzeige im Kopf, Zaehler fuer die Runden. */
export function ndNextIdx(a){const rs=a.rounds||[];let i=rs.findIndex(r=>r&&r.state==='next');if(i<0)i=rs.findIndex(r=>r&&r.state!=='done');return i}
function ndHead(a){
  const ph=$('dPh');if(ph)ph.textContent=PHN[a.phase]||a.phase||'';
  const pl=$('dPost');if(pl)pl.textContent='';
  const rs=a.rounds||[],cn=$('rCnt');if(cn)cn.textContent=rs.length?rs.filter(r=>r&&r.state==='done').length+' of '+rs.length+' done':'';
}
function ndNext(a){
  const box=$('dNx');if(!box)return;const i=ndNextIdx(a),r=i>=0?a.rounds[i]:null;
  /* Vor dem Bewerben und beim Warten auf Antwort steht es schon in der Karte darunter. Ein eigener nächster Schritt bleibt. */
  if(!r&&(!a.next||['merkliste','anschreiben'].includes(a.phase)||a.phase==='beworben'&&a.next==='Waiting for a reply')){box.hidden=true;return}
  box.hidden=false;box.textContent='';
  const f=(r&&r.prep&&r.prep.facts)||{},dt=String(f.date||'');
  const left=el('div','nd-nl');left.append(el('span','nd-k','Next up'),el('span','nd-nt',r?(r.name||'Round'):a.next));
  const w=el('div','nd-nw');
  if(r&&dt){w.append(el('span','',prepSub(f,true,false)));
    if(dt.length>=10){const t0=new Date();t0.setHours(0,0,0,0);const n=Math.round((new Date(dt.slice(0,10))-t0)/864e5);const rel=n===0?'today':n===1?'tomorrow':n>1?'in '+n+' days':'';if(rel)w.append(el('span','nd-rel',rel))}}
  else if(r&&a.next&&a.next!==r.name)w.append(el('span','',a.next));
  if(w.childNodes.length)left.append(w);
  box.append(left);
  if(r&&isIv(r)){const hb=!!(r.prep&&r.prep.briefing),hp=!!(r.prep&&r.prep.plan&&r.prep.plan.topics);
    const b=el('button','btn pri',hb?'Open prep':'Prepare');b.type='button';b.onclick=()=>hp?openPlan(a.id,i):hb?openBriefing(a.id,i):openPrep(a.id,i);box.append(b)}
  // In Interviews ohne Runde gab es keinen Knopf, obwohl "Prepare the interview" dastand (Nils, 20.12.). Prepare legt dann Interview 1 an und öffnet das Formular.
  else if(!r&&a.phase==='interviews'&&!(a.rounds||[]).some(x=>x&&isIv(x))){
    const b=el('button','btn pri','Prepare');b.type='button';
    b.onclick=async()=>{b.disabled=true;const rs=[...(a.rounds||[]),{name:'Interview '+((a.rounds||[]).length+1),state:'next'}];if(!await save(a.id,{rounds:rs})){b.disabled=false;return}
      const cur=S.apps.get(a.id);if(cur&&!(cur.rounds||[])[rs.length-1])S.apps.set(a.id,{...cur,rounds:rs}); // sofort lokal, die Rückmeldung vom Server kommt später
      openPrep(a.id,rs.length-1)};box.append(b)}
}
/* Job card like the approved draft: title Job, posting link, then Description with the saved date and the Show button */
function ndJobFix(a){
  const b=$('dJob');if(!b||b.querySelector(':scope>.nd-jt'))return;
  const btn=b.querySelector('button');
  const leaves=[...b.querySelectorAll('*')].filter(n=>!n.children.length&&!n.closest('button'));
  const title=leaves.find(n=>/^(job )?description$/i.test(n.textContent.trim()));
  const note=leaves.find(n=>n!==title&&/^saved/i.test(n.textContent.trim()));
  if(!btn||!title)return;
  title.textContent='Description';
  const parts=[el('h2','nd-jt','Job')];
  if(a&&a.link&&/^https:\/\//.test(a.link)){
    const l=el('a','nd-jl');l.href=a.link;l.target='_blank';l.rel='noopener noreferrer';
    const t=el('span','nd-jlt');t.append(el('b','','Job posting'),el('span','note','via '+(host(a.link)||'')));
    l.append(t);l.insertAdjacentHTML('beforeend','<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>');parts.push(l)}
  const d=el('div','nd-jd'),dl=el('div','nd-jdl');dl.append(title);if(note)dl.append(note);d.append(dl,btn);parts.push(d);
  b.prepend(...parts);
}
function ndJobWatch(a){
  const b=$('dJob');if(!b)return;
  const run=()=>{ob.disconnect();try{ndJobFix(a)}catch(e){}ob.observe(b,{childList:true,subtree:true})};
  const ob=new MutationObserver(run);run();
}
/* Learnings in der Übersicht, gleicher Aufbau wie Rounds. Neueste zuerst. Die Themen kommen aus meta/learnings. */
const LN_SEC='<section class="psec"><div class="psh"><h3>Learnings</h3><span class="note" id="lnCnt"></span></div><div class="panel nd-card"><div class="nd-rl" id="lnList"></div><div class="nd-add"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><input id="lnNew" class="nd-in" maxlength="600" placeholder="Add learning" aria-label="New learning"><button class="btn sm" id="lnAdd" type="button">Add</button></div></div></section>';
export function ndLearn(a){
  const L=$('lnList');if(!L||!a)return;const es=eintraege(a,'learning');$('lnCnt').textContent=es.length||'';L.textContent='';
  es.slice().reverse().forEach(e=>{
    let t=e.text,src='';const m=t.match(/^Feedback(?: von ([^().]{2,60}?))? \(([^)]{3,30})\)\.\s*/);if(m){src=[m[1],m[2]].filter(Boolean).join(', ');t=t.slice(m[0].length)||t}
    const k=a.id+':'+h4(e.text),th=PLAN_CATS.filter(c=>(S.learn||[]).some(l=>l&&l.key===k&&l.cat===c[0])).map(c=>c[1]).join(', ');
    const row=el('div','nd-r nd-ln'),tx=el('div','nd-lt');tx.append(el('div','',t));const meta=[src,th].filter(Boolean).join(' · ');if(meta)tx.append(el('div','note',meta));
    const rm=el('button','nd-rm');rm.type='button';rm.innerHTML=ND_TRASH;rm.title='Remove learning';rm.setAttribute('aria-label','Remove learning');
    rm.onclick=()=>{const prev=a.learnings||'',id=a.id;save(id,{learnings:NF.learning.split(prev).filter(x=>x!==e.text).join('\n')});toastUndo('Learning removed',()=>save(id,{learnings:prev}))};
    row.append(tx,rm);L.append(row)});
}
/* Neue Daten zeichnen das Fenster jederzeit neu. Angefangener Text bleibt dabei stehen, auch der Cursor. clW merkt sich seinen Text selbst (coverletter.js). */
const TYPED=['rNew','lnNew','ctIn'];
const keepTyping=id=>{const same=$('drawer').dataset.app===id,f=document.activeElement,at=f&&(f.id==='clW'||TYPED.includes(f.id))&&[f.id,f.selectionStart,f.selectionEnd],tx=same?TYPED.map(k=>[k,$(k)?.value]).filter(x=>x[1]):[];
  return()=>{for(const[k,v]of tx)if($(k))$(k).value=v;const n=same&&at&&$(at[0]);if(n){if(n!==document.activeElement)n.focus({preventScroll:true});n.setSelectionRange(at[1],at[2])}}};
export function renderDetail(){
  const a=S.apps.get(S.open);const dr=$('drawer');if(!a){closeDetail();return}
  const typing=keepTyping(a.id);dr.classList.remove('pv');dr.classList.add('dtl');
  /* panel template: header (title, chips, … menu, close), tabs, body */
  /* Vor dem Bewerben zählt nur die Bewerbung selbst. Runden und Learnings erscheinen erst danach, außer es gibt schon welche. */
  const pre=['merkliste','anschreiben'].includes(a.phase),rounds=!pre||(a.rounds||[]).length>0,learn=!pre||!!String(a.learnings||'').trim();
  const nEv=(a.events||[]).length,nDoc=docCount(a),tab=S.dTab&&S.dTab.id===a.id?S.dTab.t:'ov';
  const menuOpen=dr.dataset.app===a.id&&$('dMenu')?.hidden===false; // offenes Menü bleibt beim Neuzeichnen offen
  const stOpen=dr.dataset.app===a.id&&$('stMenu')?.hidden===false;
  redraw=dr.dataset.app===a.id;dr.dataset.app=a.id;
  dr.innerHTML='<div class="dh"><div class="dht"><div class="nd-t"><h2 id="dT"></h2><span class="chip'+(a.prio==='A'?' info':'')+'">Priority '+esc(a.prio||'B')+'</span><span class="chip" id="dPh"></span></div><div class="note" id="dSub"></div><span id="dCat" hidden></span><div id="dPost"></div></div>'
  +'<div class="dha"><span class="pmw"><button class="ib" id="dMore" type="button" aria-label="More actions" aria-expanded="false">'+MORE+'</button><div class="pmenu" id="dMenu" hidden><button type="button" id="dEd">Edit job</button>'+(pre?'<button type="button" id="dAp">Mark as applied</button>':'')+(a.phase==='absage'?'<button type="button" id="dBack">Move back to '+(a.appliedAt?'Applied':'Saved')+'</button>':'')+'<button type="button" class="danger" id="dDel">Delete application</button></div></span><button class="ib" id="dX" type="button" aria-label="Close">✕</button></div></div>'
  +'<div id="mPh"></div><div class="ptabs" role="tablist"><button type="button" role="tab" data-dt="ov">Overview</button><button type="button" role="tab" data-dt="hist">History '+nEv+'</button><button type="button" role="tab" data-dt="docs">Documents '+nDoc+'</button></div>'
  +'<div class="ptp" data-tp="ov" style="display:flex;flex-direction:column;gap:24px"><section class="panel nd-card" id="dFail" hidden></section><section class="nd-next" id="dNx" hidden></section>'
  +'<section class="panel nd-card" id="stP" hidden></section>'
  +(a.phase==='absage'?LN_SEC:'')
  +'<section class="psec"'+(rounds?'':' hidden')+'><div class="psh"><h3>Rounds</h3><span class="note" id="rCnt"></span></div><div class="panel nd-card"><div class="nd-rl" id="rList"></div><div class="nd-add"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><input id="rNew" class="nd-in" placeholder="Add round" aria-label="Name of the new round"><button class="btn sm" id="rAdd" type="button">Add</button></div></div></section>'
  +(a.phase==='absage'?'':learn?LN_SEC:LN_SEC.replace('<section','<section hidden'))
  +'<div class="nd-g2"><section class="panel ctc nd-card" id="dCt"></section><section class="panel nd-card" id="dJob"></section></div></div>'
  +'<div class="ptp" data-tp="hist"><div class="panel nd-card"><div id="dEv"></div></div><div class="note" style="margin-top:12px">Added automatically as the job moves on.</div></div>'
  +'<div class="ptp" data-tp="docs"><div id="dDocs" class="fxdocs"></div></div>';
  redraw=false;
  const setTab=t=>{S.dTab={id:a.id,t};dr.querySelectorAll('[data-dt]').forEach(b=>{const on=b.dataset.dt===t;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on))});dr.querySelectorAll('.ptp').forEach(x=>x.hidden=x.dataset.tp!==t);if(t==='docs')showDocs(a)};
  dr.querySelectorAll('[data-dt]').forEach(b=>b.onclick=()=>setTab(b.dataset.dt));setTab(tab);
  {const mb=$('dMore'),mn=$('dMenu');if(menuOpen){mn.hidden=false;mb.setAttribute('aria-expanded','true')}mb.onclick=e=>{e.stopPropagation();mn.hidden=!mn.hidden;mb.setAttribute('aria-expanded',String(!mn.hidden))};
    mb.addEventListener('click',()=>{const m=$('stMenu');if(m){m.hidden=true;$('stMore').setAttribute('aria-expanded','false')}});
    dr.addEventListener('click',e=>{if(e.target.closest('.pmw'))return;mn.hidden=true;mb.setAttribute('aria-expanded','false');const m=$('stMenu');if(m){m.hidden=true;$('stMore').setAttribute('aria-expanded','false')}})}
  $('dT').textContent=a.company;$('dSub').textContent=[a.position,placeOf(a),catN(a.category)].filter(Boolean).join(' · ');$('dCat').textContent=a.category||'';
  drawContact(a);drawJob(a);ndHead(a);phaseRow(a);ndNext(a);
  const rl=$('rList');(a.rounds||[]).forEach((r,i)=>{const row=document.createElement('div');row.className='nd-r';
    const b=document.createElement('button');b.type='button';b.className='nd-dot'+(r.state==='done'?' d':r.state==='next'?' n':'');b.title='Status '+(r.state||'open')+', click to switch';b.setAttribute('aria-label',r.name+', status '+(r.state||'open'));
    b.onclick=()=>{const rs=a.rounds.map(x=>({...x}));const o=['open','next','done'];rs[i].state=o[(o.indexOf(rs[i].state||'open')+1)%3];save(a.id,{rounds:rs,lastMove:today})};
    const t=document.createElement('span');t.className='nd-rn';const dte=String(r.prep&&r.prep.facts&&r.prep.facts.date||'');t.append(el('span','',r.name||'Round'));if(dte)t.append(el('span','note',fmtD(dte)+(dte.length>10?', '+dte.slice(11,16):'')));row.append(b,t);
    if(r.state==='done'){const hb=!!(r.prep&&r.prep.briefing),hp=!!(r.prep&&r.prep.plan&&r.prep.plan.topics);if(hb||hp){const v=document.createElement('button');v.type='button';v.className='btn sm';v.textContent='Open prep';v.onclick=()=>hp?openPlan(a.id,i):openBriefing(a.id,i);row.append(v)}}
    else if(isIv(r)&&i!==ndNextIdx(a)){const hb=!!(r.prep&&r.prep.briefing),hp=!!(r.prep&&r.prep.plan&&r.prep.plan.topics);const v=document.createElement('button');v.type='button';v.className='btn sm';v.textContent=hb?'Open prep':'Prepare';v.onclick=()=>hp?openPlan(a.id,i):hb?openBriefing(a.id,i):openPrep(a.id,i);row.append(v)}
    const rm=document.createElement('button');rm.type='button';rm.className='nd-rm';rm.innerHTML=ND_TRASH;rm.title='Remove round';rm.setAttribute('aria-label','Remove '+r.name);
    rm.onclick=()=>{const prev=JSON.parse(JSON.stringify(a.rounds||[]));const rs=prev.filter((x,k)=>k!==i);const id=a.id;save(id,{rounds:rs});toastUndo(r.name+' removed',()=>save(id,{rounds:prev}))};row.append(rm);
    rl.append(row)});
  if(!(a.rounds||[]).length)rl.innerHTML='<span class="note">No rounds yet. Add them once you know the process.</span>';
  const ev=$('dEv');if((a.events||[]).length){const tl=document.createElement('div');tl.className='btl';(a.events||[]).forEach(e=>{const li=document.createElement('div');li.className='btli';const t=document.createElement('div');t.textContent=e.title;const w=document.createElement('div');w.className='note';w.textContent=fmtD(e.date);li.append(t,w);tl.append(li)});ev.append(tl)}
  if(!(a.events||[]).length)ev.innerHTML='<span class="note">Nothing yet. New mails show up here automatically.</span>';
  renderStart(a,stOpen);drawFail(a);typing();
  if(pre)$('dAp').onclick=()=>{closeDetail();moveApp(a.id,'beworben')};
  if(a.phase==='absage')$('dBack').onclick=()=>{closeDetail();moveApp(a.id,a.appliedAt?'beworben':'merkliste')};
  $('dEd').onclick=()=>openManual({id:a.id});if(a.pending&&!fillFailed(a))$('dEd').hidden=true; // wird gerade befüllt
  $('dX').onclick=closeDetail;
  {const b=$('dDel');const ic=b.innerHTML;let armed=false,tm;const rest=()=>{armed=false;b.innerHTML=ic};b.onclick=async()=>{
    if(!armed){armed=true;b.textContent='Click again to delete';tm=setTimeout(rest,4000);return}
    clearTimeout(tm);b.disabled=true;await removeApp(a)}}
  ndLearn(a);
  const add=async(f,patch)=>{const v=f.value;f.value='';if(!await save(a.id,patch)&&S.open===a.id){const n=$(f.id);if(n&&!n.value)n.value=v}};
  $('lnAdd').onclick=()=>{const v=NF.learning.norm($('lnNew').value);if(!v)return $('lnNew').focus();add($('lnNew'),{learnings:((a.learnings||'')+(a.learnings?'\n':'')+v).slice(-3000)})};
  $('lnNew').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('lnAdd').click()}};
  $('rAdd').onclick=()=>{const v=$('rNew').value.trim()||('Interview '+((a.rounds||[]).filter(r=>/interview|gespr/i.test(r.name||'')).length+1));add($('rNew'),{rounds:[...(a.rounds||[]),{name:v,state:'open'}]})};
  $('rNew').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('rAdd').click()}};
}
/* Anzeige per Link nicht lesbar: statt einer Sackgasse direkt das Ausfüllen von Hand anbieten */
function drawFail(a){const b=$('dFail');if(!b||!fillFailed(a))return;b.hidden=false;b.textContent='';
  const p=el('div','note','The app could not read this job ad. Open the link and copy the details over.');p.style.margin='4px 0 12px';
  const go=el('button','btn pri','Fill in manually');go.type='button';go.onclick=()=>openManual({id:a.id});b.append(el('h2','','Details are missing'),p,go);
  if(/^https?:\/\//i.test(String(a.link||''))){const re=el('button','btn','Try again');re.type='button';re.style.marginLeft='8px';re.onclick=async()=>{re.disabled=true;if(!await fillAgain(a.id))re.disabled=false};b.append(re)}}
async function removeApp(a){
  if(!S.db)return toast('Saving is not possible right now');
  try{
    await S.db.doc('apps/'+a.id).delete();
    const r=(S.radarAll||[]).find(x=>a.radarUrl&&(x.id===a.radarUrl||(x.notionUrl&&x.notionUrl===a.radarUrl)));
    if(r&&r.status==='In Job List'){try{await radarSet(r,'Nicht relevant')}catch(e){}}
    closeDetail();toast(r?'Removed. You find it in the job radar archive.':'Removed from the cockpit');
  }catch(e){toast('Could not remove')}
}
const MORE='<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
export function renderStart(a,stOpen){
  const el=$('stP');if(!el)return;
  const pre=['merkliste','anschreiben'].includes(a.phase),wait=a.phase==='beworben';
  if(!pre&&!wait){el.hidden=true;return}
  const menuOpen=stOpen||el.dataset.app===a.id&&$('stMenu')?.hidden===false; // offenes Menü bleibt beim Neuzeichnen offen
  el.dataset.app=a.id;
  const typing=keepTyping(a.id);el.hidden=false;el.textContent='';
  if(pre){letterPanel(a,el);typing();return}
  /* Sichtbar ist nur, was man hier wirklich tut. Weiterschieben ist selten und liegt im Drei-Punkte-Menü, am Handy am Phasenknopf oben. */
  const quiet=quietWeek(a),head=document.createElement('div');head.className='sthead';
  const h=document.createElement('h2');h.textContent=quiet?'Follow up?':'Waiting for a reply';
  const w=document.createElement('span');w.className='pmw';
  w.innerHTML='<button class="ib" id="stMore" type="button" aria-label="Move this job" aria-haspopup="true" aria-expanded="'+menuOpen+'">'+MORE+'</button><div class="pmenu" id="stMenu"'+(menuOpen?'':' hidden')+'></div>';
  head.append(h,w);el.append(head);
  const more=w.firstChild,menu=w.lastChild;
  more.onclick=e=>{e.stopPropagation();menu.hidden=!menu.hidden;more.setAttribute('aria-expanded',String(!menu.hidden));const top=$('dMenu');if(top){top.hidden=true;$('dMore').setAttribute('aria-expanded','false')}};
  const d=a.appliedAt?days(a.appliedAt):null;
  const text=quiet?'No reply for '+days(a.lastMove)+' days. Send a short, friendly mail.':d==null?'':d<=0?'Applied today.':'Applied '+d+(d===1?' day':' days')+' ago.';
  if(text){const p=document.createElement('div');p.className='note';p.textContent=text;el.append(p)}
  const mv=(box,lab,patch,ev,msg,cls)=>{const b=document.createElement('button');b.className=cls||'';b.type='button';b.textContent=lab;
    b.onclick=async()=>{b.disabled=true;if(await save(a.id,{lastMove:today,nextDue:'',...patch,events:evAdd(a,ev,!!patch.phase&&!googleOn('gmail'))}))toast(msg);else b.disabled=false};box.append(b)};
  if(quiet){const bar=document.createElement('div');bar.className='stact';mv(bar,'I followed up',{},'Followed up','Noted, the next reminder comes in a week','btn pri');el.append(bar)}
  mv(menu,'Move to Test',{phase:'test',next:'Prepare the test'},'Phase: Test','Moved to Test');
  mv(menu,'Move to Interviews',{phase:'interviews',next:'Prepare the interview'},'Phase: Interviews','Moved to Interviews');
  mv(menu,'Rejected',{phase:'absage',next:''},'Rejection','Moved to Rejected');
}
/* Vorbereitung einer Runde: Plan, Briefing oder das Formular, je nachdem, was es schon gibt */
export const openRound=(a,i)=>{const p=a.rounds[i].prep||{};return p.plan&&p.plan.topics?openPlan(a.id,i):p.briefing?openBriefing(a.id,i):openPrep(a.id,i)};
export function openDetail(id){ctEdit=null;S.radarOpen=false;S.mathOpen=false;if(S.gr){S.gr.close();S.gr=null}S.open=id;scrimOn();renderDetail();$('drawer').scrollTop=0;setTimeout(()=>$('drawer').focus({preventScroll:true}),0)}


/* Start: initDetail */
export function initDetail(){
(async()=>{
  const db=await getDb();if(!db)return;

  db.collection('starts').onSnapshot(snap=>{S.starts=new Map(snap.docs.map(d=>[d.id,JSON.parse(JSON.stringify(d.data()||{}))]));if(!S.startsReady){S.startsReady=true;resumeLetters()}renderSteps();if(S.open)renderStart(S.apps.get(S.open)||{})},()=>{});
})();
}
