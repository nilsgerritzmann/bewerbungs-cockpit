// Interviewvorbereitung und Briefing. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { S } from '../core/state.js?v=1.3.191';
import { $, errText, fmtD, host, https, initials, pad, toast, toastUndo, today } from '../core/util.js?v=1.3.191';
import { PLAN_CATS, createPlan, openPlan, planStatus } from './plan.js?v=1.3.191';
import { grOut, hasGr, normAns, openOverview } from './stories.js?v=1.3.191';
import { anorm, coMatch, evList, evTime } from './calendar.js?v=1.3.191';
import { calChanged, evId, locT, mcpCall } from './assistant.js?v=1.3.191';
import { evAdd, renderDetail } from './detail.js?v=1.3.191';
import { invExtract, mailOf } from './mail.js?v=1.3.191';
import { closeDetail, drawerFocus, drawerOpen, el } from '../core/ui.js?v=1.3.191';
import { RS_PARTS, startResearch } from './research.js?v=1.3.191';
import { jobBody } from './job.js?v=1.3.191';
import { needPass, passMissing, passNote } from '../core/pass.js?v=1.3.191';

/* Kurzfassung einer Runde für den Assistenten. Das volle Briefing hat 30 bis 50 KB und sprengt die Antwort von bewerbung_lesen. */
export function prepBrief(r){const p=r&&r.prep,o={name:r&&r.name||'',state:r&&r.state||'open'};if(!p)return o;const f=p.facts||{};
  if(f.date)o.termin=f.date;if(f.format)o.format=f.format;if(f.durationMin)o.dauerMin=f.durationMin;if(f.language)o.sprache=f.language;
  const iv=(p.interviewers||[]).filter(i=>i&&i.name).map(i=>i.name+(i.role?' ('+i.role+')':''));if(iv.length)o.interviewer=iv;
  if(p.notes)o.eigeneNotiz=String(p.notes).slice(0,300);
  const B=p.briefing;o.briefing=B?'vorhanden, nur über die Oberfläche lesbar':'fehlt';
  if(B){const I=B.interviewer;if(I&&!I.missing&&I.name)o.interviewerKurz={name:I.name,titel:I.title||'',fokus:Array.isArray(I.focus)?I.focus.slice(0,5):[]};
    const F=B.interview&&B.interview.format;if(F){const g=v=>v&&!v.missing&&typeof v==='string'?v:'';o.gespraech={art:g(F.type),dauer:g(F.length),sprache:g(F.language)}}}
  const P=p.plan&&Array.isArray(p.plan.topics)?p.plan.topics:null;
  if(P){o.skillPlan=P.filter(t=>t&&t.likely!=='unlikely'&&PLAN_CATS.some(c=>c[0]===t.cat)).map(t=>({thema:t.title,kategorie:t.cat,wahrscheinlich:t.likely,status:planStatus(t),sauberAntworten:(t.clean||[]).length,antwortGeschrieben:!!(t.answer&&t.answer.some(a=>a&&String(a.v||'').trim()))}));
    o.skillPlanOffen=o.skillPlan.filter(t=>t.status==='missing').length}
  else o.skillPlan='noch nicht erstellt';
  return o}


/* Lesender Zugriff des Assistenten auf Antworten und Briefing einer Runde. Nichts davon schreibt. */
function briefingText(B,max){
  if(!B||typeof B!=='object')return'';const L=[];const g=v=>v&&!v.missing&&typeof v==='string'?v:'';const add=(h,x)=>{if(x)L.push(h+'\n'+x)};
  const C=B.company;
  if(C&&typeof C==='object'){const r=[];if(C.about)r.push(C.about);if(C.hq)r.push('Sitz '+C.hq);if(C.site)r.push('Standort '+C.site);
    if(C.employees&&!C.employees.missing&&C.employees.value)r.push('Mitarbeitende '+C.employees.value+(C.employees.year?' ('+C.employees.year+')':''));
    (Array.isArray(C.kpis)?C.kpis:[]).filter(k=>k&&!k.missing&&Array.isArray(k.values)).forEach(k=>r.push(k.label+' in '+(k.unit||'')+' '+k.values.map(v=>v.fy+' '+v.v).join(', ')));
    if(Array.isArray(C.mix)&&C.mix.length)r.push('Segmente '+C.mix.map(m=>m.name+' '+m.share+' Prozent').join(', '));
    (Array.isArray(C.news)?C.news:[]).filter(n=>n&&n.title).forEach(n=>r.push('News '+(n.date||'')+' '+n.title+(n.why?' ('+n.why+')':'')));
    add('FIRMA',r.join('\n'))}
  const I=B.interview;
  if(I&&typeof I==='object'){const r=[],F=I.format||{};
    [['type','Art'],['length','Dauer'],['language','Sprache']].forEach(([k,l])=>{const v=g(F[k]);if(v)r.push(l+' '+v)});
    if(F.case&&F.case.missing)r.push('Case '+(F.case.reason||'nicht belegt'));else if(g(F.case))r.push('Case '+F.case);
    (Array.isArray(I.lookFor)?I.lookFor:[]).forEach(x=>x&&x.text&&r.push('Worauf sie achten '+x.text));
    (Array.isArray(I.roleNeeds)?I.roleNeeds:[]).forEach(x=>x&&x.text&&r.push('Anforderung '+x.text));
    const qs=(Array.isArray(I.questions)?I.questions:[]).filter(q=>q&&q.text);if(qs.length)r.push('Fragen aus Berichten\n'+qs.map(q=>'['+(q.category||'')+(q.sure?'':', unsicher')+'] '+q.text).join('\n'));
    const sm=I.candidates&&Array.isArray(I.candidates.summary)?I.candidates.summary:[];sm.forEach(x=>r.push('Berichte '+x));
    add('INTERVIEW',r.join('\n'))}
  const PR=B.process;
  if(PR&&typeof PR==='object'&&!PR.missing){const r=[];if(typeof PR.overview==='string'&&PR.overview)r.push(PR.overview);const CKT={confirmed:'bestätigt',differs:'weicht ab',unverified:'ungeprüft'};
    const ln=(x,h)=>h+(x.minutes>0?' ('+x.minutes+' min)':'')+' '+(x.text||'')+' ['+(CKT[x.check&&x.check.status]||'ungeprüft')+(x.check&&x.check.status==='differs'&&x.check.note?', '+x.check.note:'')+']';
    if(Array.isArray(PR.facts))PR.facts.forEach(x=>x&&x.text&&r.push('Fakt '+x.text+' ['+({official:'Firma',reports:'Berichte',guide:'Vorbereitungsseite'}[x.kind]||'Quelle')+']'));
    if(Array.isArray(PR.stages))PR.stages.forEach((x,n)=>{if(!x)return;r.push('Schritt '+(n+1)+' '+ln(x,x.label));(Array.isArray(x.types)?x.types:[]).forEach(y=>y&&y.name&&r.push('  Frageart '+y.name+(y.example?', Beispiel '+y.example:'')+(y.tip?'. '+y.tip:'')))});
    if(Array.isArray(PR.criteria))PR.criteria.forEach(x=>x&&r.push('Kriterium '+ln(x,x.name)));
    if(Array.isArray(PR.method))PR.method.forEach(x=>x&&r.push('Methode '+x.name+' '+(x.text||'')));
    if(typeof PR.challenge==='string'&&PR.challenge)r.push('Kritische Einordnung '+PR.challenge);add('ABLAUF',r.join('\n'))}
  const V=B.interviewer;
  if(V&&!V.missing&&V.name){const r=[V.name+(V.title?', '+V.title:'')];if(V.explain)r.push(V.explain);if(Array.isArray(V.focus)&&V.focus.length)r.push('Fokus '+V.focus.join(', '));
    if(Array.isArray(V.path)&&V.path.length)r.push('Werdegang\n'+V.path.join('\n'));if(V.matchWhy)r.push('Zuordnung '+V.match+'. '+V.matchWhy);add('INTERVIEWER',r.join('\n'))}
  const s=L.join('\n\n');return max&&s.length>max?s.slice(0,max-1)+' (gekürzt)':s}
/* Fragetexte aller Gruppen eines Themas. Ihre Antworten stehen schon in gruppen, deshalb nicht noch einmal in antworten. */
const grQ=t=>new Set((t.gruppen||[]).flatMap(g=>(g&&g.fragen||[]).map(q=>q&&q.text)));
/* cat, k und v kommen aus normAns, also genau so, wie bewerbung_aendern mit antwort sie vergleicht und ersetzt. */
export function rundeDetail(a,idx,cat,briefing){
  const rs=a.rounds||[],r=rs[idx];if(!r)throw new Error('Runde '+idx+' gibt es nicht. Vorhanden sind 0 bis '+(rs.length-1));
  const p=r.prep,o={runde:idx,name:r.name||''};
  if(!p||(!p.plan&&!p.briefing)){o.hinweis='Zu dieser Runde gibt es keine Interviewvorbereitung. Meist ist eine andere Runde gemeint, siehe runden.';return o}
  const P=p.plan&&Array.isArray(p.plan.topics)?p.plan.topics:null;
  if(P){const ts=cat?P.filter(t=>t&&t.cat===cat):P.filter(t=>t&&PLAN_CATS.some(c=>c[0]===t.cat));
    if(cat&&!ts.length)throw new Error('Thema '+cat+' gibt es in dieser Runde nicht');
    o.themen=ts.map(t=>({cat:t.cat,titel:t.title,wahrscheinlich:t.likely,status:planStatus(t),...(hasGr(t)?{gruppen:grOut(t)}:{fragen:(t.asks||[]).map(q=>q&&q.text).filter(Boolean)}),antworten:normAns(t).filter(x=>x.v&&!(hasGr(t)&&grQ(t).has(x.k))).map(x=>({k:x.k,v:x.v}))}));if(ts.some(hasGr)){o.katalog=(S.stories||[]).map(s=>({id:s.id,titel:s.titel}));o.katalogHinweis='Nur id und titel. Alle Details einer Story liefert story_katalog_lesen mit storyId.'}}
  else o.themen='Skill-Plan noch nicht erstellt';
  const wantB=typeof briefing==='boolean'?briefing:!cat;
  if(wantB)o.briefing=p.briefing?briefingText(p.briefing,8000):'fehlt';
  return o}
/* Feste Gründe für Lücken im Briefing. Ältere Briefings haben sie auf Deutsch gespeichert, Gründe von der KI bleiben, wie sie sind. */
const WHY={'Keine Angabe mit Quelle gefunden':'Nothing found with a source',
  'Ablauf eines Gesprächs nicht belegbar':'No reliable account of one interview',
  'Produktmix ohne belastbare Quelle oder Summe nicht rund 100':'No reliable source for the product mix',
  'Seniorität nicht belegbar':'No source for the seniority',
  'Zu wenige Berichte für drei Punkte':'Too few reports for a summary',
  'Nach Nachlauf nicht gefunden':'Not found, even after a second search',
  'Kein Interviewer bekannt':'No interviewer known yet',
  'Kein Ort gespeichert':'No location saved',
  'Keine Meldung der letzten Monate gefunden':'No news from the last months',
  'Keine Angabe gefunden':'Nothing found',
  'Nicht belegbar':'No source found',
  'Keine Anzeige mit Link gespeichert':'No posting with a link saved',
  'Keine einzelnen Berichte gefunden':'No single reports found'};
export const gapWhy=t=>{t=String(t||'');return/^Teillauf fehlgeschlagen/.test(t)?'This part of the research did not work':WHY[t]||t};
export const prepOf=r=>r&&r.prep?r.prep:{status:'idle',facts:{date:'',format:'',durationMin:0,language:'',mailId:''},interviewers:[],notes:''};
/* Einziger Schreibweg für rounds[idx].prep. fn bekommt die aktuelle prep und gibt die neue zurück.
   Der lokale Stand wird sofort gesetzt, damit ein direkt folgendes Öffnen schon die neuen Daten sieht. Fehler werfen weiter. */
export async function prepUpdate(appId,idx,fn){const cur=S.apps.get(appId);if(!cur||!cur.rounds||!cur.rounds[idx])return false;
  const prev=cur.rounds,rs=prev.map(v=>({...v}));rs[idx]={...rs[idx],prep:fn(prepOf(rs[idx]))};cur.rounds=rs;
  try{await S.db.doc('apps/'+appId).update({rounds:rs})}catch(e){if(cur.rounds===rs)cur.rounds=prev;throw e}return true}
/* Unterzeile mit Termin, Format, Dauer und Sprache. wd mit Wochentag, rel mit Abstand in Tagen. */
export function prepSub(f,wd,rel){f=f||{};const dt=String(f.date||'');let d='',when='';
  if(dt)d=(wd&&dt.length>=10?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(dt.slice(0,10)).getDay()]+' ':'')+fmtD(dt)+(dt.length>10?', '+dt.slice(11,16):'');
  if(rel&&dt.length>=10){const t0=new Date();t0.setHours(0,0,0,0);const n=Math.round((new Date(dt.slice(0,10))-t0)/864e5);when=n===0?'today':n===1?'tomorrow':n>1?'in '+n+' days':''}
  return[d,f.format,f.durationMin?f.durationMin+' min':'',f.language,when].filter(Boolean).join(' · ')}
/* Sucht im Kalender einen Termin um dieselbe Zeit, der zur Firma oder zu einem Interview passt. So entsteht kein doppelter Eintrag, wenn die Einladung schon im Kalender steht. */
async function calTwin(a,start){
  const s=start.getTime(),from=new Date(s-3*3600e3),to=new Date(s+3*3600e3);
  let evs=[];try{evs=evList(await mcpCall('Google Calendar','list_events',{startTime:locT(from),endTime:locT(to),orderBy:'startTime',pageSize:20}))}catch(e){evs=S.events||[]}
  return evs.find(e=>{const t=evTime(e,'start')||evTime(e,'startTime');if(!t||Math.abs(t.getTime()-s)>45*60e3)return false;const h=anorm(e.summary||'');return coMatch(a.company,h)||/interview|gespraech|kennenlern|call|teams|zoom/.test(h)})||null;
}
export async function addRound(s){
  const a=S.apps.get(s.appId);if(!a)throw new Error('app');
  let x=s.round;
  if(!x){const c=await mailOf(s);x=c?await invExtract(c):null;if(!x)x={art:'interview',runde:'',datum:'',start:'',dauerMin:0,format:'',sprache:'',interviewer:[],terminOffen:true}}
  const rs=(a.rounds||[]).map(r=>({...r}));
  const nInt=rs.filter(r=>/interview|gespr/i.test(r.name||'')).length;
  const name=x.runde||('Interview '+(nInt+1));
  const date=x.datum&&x.start?x.datum+'T'+x.start:'';
  const prep={status:'idle',facts:{date,format:x.format,durationMin:x.dauerMin||0,language:x.sprache,mailId:s.msgId||'',threadId:s.threadId||''},interviewers:x.interviewer.map(i=>({name:i.name,role:i.rolle,linkedin:''})),notes:''};
  let idx=rs.findIndex(r=>r.state!=='done'&&!(r.prep&&r.prep.facts&&r.prep.facts.date)&&anorm(r.name)===anorm(name));
  if(idx>=0)rs[idx]={...rs[idx],state:'next',prep}; else{rs.push({name,state:'next',prep});idx=rs.length-1}
  const before={rounds:JSON.parse(JSON.stringify(a.rounds||[])),phase:a.phase,next:a.next||'',nextDue:a.nextDue||'',lastMove:a.lastMove||'',events:JSON.parse(JSON.stringify(a.events||[]))};
  const p={rounds:rs,lastMove:today,events:evAdd(a,s.event||('Invitation by mail · '+name),true),next:name+(date?' '+fmtD(date)+' '+x.start:' · pick a date'),nextDue:x.datum||a.nextDue||''};
  if(['merkliste','anschreiben','beworben','test'].includes(a.phase))p.phase='interviews';
  await S.db.doc('apps/'+a.id).update(p);
  let cal='',evIdNew='';
  if(date){
    const st=new Date(date),en=new Date(st.getTime()+(x.dauerMin||60)*60e3);
    try{const tw=await calTwin(a,st);
      if(tw)cal='already in your calendar';
      else{const r=await mcpCall('Google Calendar','create_event',{summary:(a.company+' · '+name).slice(0,120),startTime:locT(st),endTime:locT(en),notificationLevel:'NONE',description:[x.format,x.interviewer.map(i=>i.name).join(', ')].filter(Boolean).join(' · ').slice(0,500)||undefined});
        evIdNew=evId(r&&(r.event||r));if(evIdNew){S.events.push({id:evIdNew,summary:a.company+' · '+name,start:{dateTime:locT(st)},end:{dateTime:locT(en)}});calChanged();cal='added to your calendar'}}
    }catch(e){cal='not added to the calendar'}
  }
  toastUndo(name+' added'+(cal?', '+cal:''),async()=>{await S.db.doc('apps/'+a.id).update(before);if(evIdNew){try{await mcpCall('Google Calendar','delete_event',{eventId:evIdNew,notificationLevel:'NONE'});S.events=S.events.filter(e=>evId(e)!==evIdNew);calChanged()}catch(e){}}});
  return idx;
}
/* Prepare-Formular. Speichert jede Änderung nach 600 ms Pause in rounds[i].prep, flush sofort. */
/* Kopfzeile der Vorbereitungsansichten: zurück, Umschalter Briefing, Plan, Overview, optional Extras, schließen. */
function backBtn(to,fn){const b=el('button','ib','');b.type='button';b.title='Back to '+to;b.setAttribute('aria-label','Back to '+to);
  b.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 5l-7 7 7 7"/></svg>';b.onclick=fn;return b}
/* Kopf der Vorbereitung: Breadcrumb mit Schließen, dann drei Schritte mit Status */
function prepCrumb(appId,idx){const a=S.apps.get(appId),r=a.rounds[idx];const bc=el('div','phbc');const nav=el('nav');nav.setAttribute('aria-label','Breadcrumb');
  const cr=(t,fn)=>{const b=el('button','bcl',t);b.type='button';b.onclick=fn;return b};
  nav.append(cr('Pipeline',closeDetail),el('span','','›'),cr(a.company,()=>{S.open=appId;renderDetail()}),el('span','','›'),el('span','cur',r.name||'Round'));
  const x=el('button','phx','✕');x.type='button';x.setAttribute('aria-label','Close');x.onclick=closeDetail;bc.append(nav,x);return bc}
/* Breadcrumb für Unteransichten: Pipeline, Firma, weitere Stufen, aktuelle Seite, rechts Schließen */
export function crumbTrail(appId,mids,last){const a=S.apps.get(appId);const bc=el('div','phbc');const nav=el('nav');nav.setAttribute('aria-label','Breadcrumb');
  const cr=(t,fn)=>{const b=el('button','bcl',t);b.type='button';b.onclick=fn;return b};const sep=()=>el('span','','›');
  nav.append(cr('Pipeline',closeDetail),sep(),cr(a.company,()=>{S.open=appId;renderDetail()}));
  (mids||[]).forEach(([t,fn])=>nav.append(sep(),cr(t,fn)));nav.append(sep(),el('span','cur',last));
  const x=el('button','phx','✕');x.type='button';x.setAttribute('aria-label','Close');x.onclick=closeDetail;bc.append(nav,x);return bc}
function prepSteps(appId,idx,cur){const a=S.apps.get(appId),ps=prepOf(a.rounds[idx]);
  const P=ps.plan&&Array.isArray(ps.plan.topics)?ps.plan.topics.filter(t=>t&&PLAN_CATS.some(c=>c[0]===t.cat)):null;
  const defs=[['briefing','Briefing',ps.briefing?'Researched '+fmtD(ps.researchedAt||''):'Not researched yet',()=>openBriefing(appId,idx)],
    ['plan','Plan',P?P.filter(t=>planStatus(t)==='ready').length+' of '+P.length+' topics ready':'Not created yet',()=>P?openPlan(appId,idx):createPlan(appId,idx)],
    ['overview','Overview',P?P.reduce((n,t)=>n+normAns(t).filter(x=>x.v).length,0)+' answers written':'After the plan',()=>P?openOverview(appId,idx):createPlan(appId,idx)]];
  const ks=['briefing','plan','overview'];const row=el('div','phst');
  defs.forEach(([k,lb,sub,fn],n)=>{const b=el('button','phs'+(k===cur?' on':''),'');b.type='button';if(k===cur)b.setAttribute('aria-current','step');
    const num=el('span','n',String(n+1));const tx=el('span');tx.append(el('b','',lb),el('small','',sub));b.append(num,tx);
    b.onclick=()=>{if(k===cur)return;const d=$('drawer');d.style.setProperty('--sw',ks.indexOf(k)>ks.indexOf(cur)?'14px':'-14px');d.classList.add('sw');clearTimeout(S.swT);S.swT=setTimeout(()=>d.classList.remove('sw'),400);fn()};row.append(b)});
  return row}
export function prepHead(appId,idx,cur,editLink){
  const a=S.apps.get(appId),r=a.rounds[idx],ps=prepOf(r);const dh=el('div','dh ph');
  const hd=el('div');hd.style.cssText='flex:1 1 160px;min-width:0';const ttl=el('h2','',(r.name||'Round')+' · '+a.company);ttl.style.margin='0';
  const sub=prepSub(ps.facts,true,false)||a.position||'';const sb=el('div','note',sub);
  if(editLink){const ef=el('button','lnk','Edit facts');ef.type='button';ef.style.cssText='padding:0;min-height:0;height:auto;border:0;background:none;font:inherit;line-height:inherit;color:var(--blue);cursor:pointer';ef.onclick=()=>openPrep(appId,idx,'briefing');if(sub)sb.append(document.createTextNode(' · '));sb.append(ef)}
  hd.style.cssText='margin:6px 0 0';hd.append(ttl,sb);dh.append(prepCrumb(appId,idx),hd,prepSteps(appId,idx,cur));return dh}
function segPill(sg){const pl=document.createElement('i');pl.className='pill';sg.prepend(pl);const place=(l,w)=>{pl.style.width=w+'px';pl.style.transform='translateX('+l+'px)'};const f=S.segFrom;S.segFrom=null;
  if(f){pl.style.transition='none';place(f.l,f.w);sg.classList.add('sl')}
  requestAnimationFrame(()=>{if(!sg.isConnected)return;const on=sg.querySelector('button.on');if(!on)return;if(!f){pl.style.transition='none';place(on.offsetLeft,on.offsetWidth);pl.offsetWidth;pl.style.transition='';sg.classList.add('sl')}else{pl.offsetWidth;pl.style.transition='';place(on.offsetLeft,on.offsetWidth)}})}
function prepNav(appId,idx,cur,extra){
  const a=S.apps.get(appId),ps=prepOf(a.rounds[idx]),hasP=!!(ps.plan&&ps.plan.topics);
  const nav=el('div','noprint');nav.style.cssText='display:flex;gap:8px;margin-left:auto;align-items:center;flex:none';
  nav.append(backBtn('application',()=>{S.open=appId;renderDetail()}));
  if(ps.briefing&&hasP){const sg=el('div','seg');sg.setAttribute('role','group');
    [['briefing','Briefing',()=>openBriefing(appId,idx)],['plan','Plan',()=>openPlan(appId,idx)],['overview','Overview',()=>openOverview(appId,idx)]].forEach(([k,lb,fn])=>{const b=el('button',k===cur?'on':'',lb);b.type='button';if(k===cur)b.setAttribute('aria-current','true');b.onclick=()=>{if(k===cur)return;const o=sg.querySelector('button.on'),ks=['briefing','plan','overview'];S.segFrom=o?{l:o.offsetLeft,w:o.offsetWidth}:null;const d=$('drawer');d.style.setProperty('--sw',(ks.indexOf(k)>ks.indexOf(cur)?'14px':'-14px'));d.classList.add('sw');clearTimeout(S.swT);S.swT=setTimeout(()=>d.classList.remove('sw'),400);fn()};sg.append(b)});nav.append(sg);segPill(sg)}
  (extra||[]).forEach(e=>nav.append(e));
  const x=el('button','ib','✕');x.setAttribute('aria-label','Close');x.onclick=closeDetail;nav.append(x);return nav}
/* Glassdoor leitet Besucher aus Deutschland von .com auf .de um, behält aber den englischen Pfad. Das endet in "Seite nicht gefunden" (P&G, Nordson 20.12.).
   Deshalb Interview- und Bewertungsseiten gleich auf den deutschen Pfad umschreiben. */
export function gdDe(u){const m=String(u||'').match(/^https:\/\/(?:www\.)?glassdoor\.[a-z.]+\/(Interview|Reviews)\/([^?#]+)$/);if(!m)return u;
  const p=m[1]==='Interview'?'Vorstellungsgespräch/'+m[2].replace('-Interview-Questions-','-Fragen-im-Vorstellungsgespräch-'):'Bewertungen/'+m[2].replace('-Reviews-','-Bewertungen-');
  return 'https://www.glassdoor.de/'+p}
export function openPrep(appId,idx,from){
  const a=S.apps.get(appId);if(!a||!a.rounds||!a.rounds[idx])return;
  const dr=drawerOpen(true);
  const r=a.rounds[idx],rn=String(r.name||'Round'),pr=JSON.parse(JSON.stringify(prepOf(r)));pr.facts=pr.facts||{};pr.interviewers=pr.interviewers&&pr.interviewers.length?pr.interviewers:[{name:'',role:'',linkedin:''}];
  const dh=el('div','dh ph');const hd=el('div');hd.style.cssText='margin:6px 0 0;min-width:0';hd.append(el('h2','','Prepare '+rn.charAt(0).toLowerCase()+rn.slice(1)));hd.lastChild.style.margin='0';
  hd.append(el('div','note',[a.company,a.position].filter(Boolean).join(' · ')));
  dh.append(crumbTrail(appId,from==='briefing'?[[rn,()=>openBriefing(appId,idx)]]:[],'Prepare'),hd);
  const merged=p=>({...p,facts:{...p.facts,...pr.facts},interviewers:pr.interviewers.filter(i=>i.name||i.linkedin),notes:pr.notes||''});
  let svT=null;const flush=async()=>{clearTimeout(svT);try{await prepUpdate(appId,idx,merged);return true}catch(e){toast('Could not save');return false}};
  const save2=()=>{clearTimeout(svT);svT=setTimeout(flush,600)};
  const facts=el('section','panel pfacts');facts.style.cssText+=';background:var(--bg);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px';
  const cap=el('div','note',pr.facts.mailId?'From the invitation mail, edit if wrong':'Fill in what you know');cap.style.gridColumn='1/-1';facts.append(cap);
  const fld=(label,inp)=>{const l=el('label','note');l.style.cssText='display:flex;flex-direction:column;gap:4px';l.append(label,inp);facts.append(l);return inp};
  const inp=(type,val)=>{const i=el('input','fld');i.type=type;i.value=val||'';return i};
  const dt=String(pr.facts.date||'');const fD=fld('Date',inp('date',dt.slice(0,10)));
  const tw=el('div');tw.style.cssText='display:flex;gap:8px;align-items:center';const fS=inp('time',dt.slice(11,16)),fE=inp('time','');
  if(dt.length>=16&&pr.facts.durationMin){const e=new Date(new Date(dt).getTime()+pr.facts.durationMin*60e3);fE.value=pad(e.getHours())+':'+pad(e.getMinutes())}
  tw.append(fS,el('span','note','to'),fE);fld('Time',tw);
  const fF=fld('Format',inp('text',pr.facts.format));fF.placeholder='Teams, phone, on site';
  const fL=el('select','fld');const langs=['English','German','Spanish'];const cl=/deutsch|german/i.test(pr.facts.language||'')?'German':/span/i.test(pr.facts.language||'')?'Spanish':/engl/i.test(pr.facts.language||'')?'English':'';
  ['',...langs].forEach(v=>{const o=el('option','',v||'Not clear');o.value=v;if(v===cl)o.selected=true;fL.append(o)});fld('Language',fL);
  const upd=()=>{const d=fD.value,s=fS.value;pr.facts.date=d?d+(s?'T'+s:''):'';if(s&&fE.value){const m=(+fE.value.slice(0,2)*60+ +fE.value.slice(3))-(+s.slice(0,2)*60+ +s.slice(3));pr.facts.durationMin=m>0?m:0}
    pr.facts.format=fF.value.trim();pr.facts.language=fL.value;save2()};
  [fD,fS,fE,fF,fL].forEach(i=>i.addEventListener('change',upd));fF.addEventListener('input',upd);
  const ip=el('section','panel');ip.append(el('h2','','Interviewer'));const list=el('div');list.style.cssText='display:flex;flex-direction:column;gap:10px';ip.append(list);
  const drawIv=()=>{list.textContent='';pr.interviewers.forEach((iv,k)=>{const row=el('div','ivr');row.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr) auto;gap:8px;align-items:center';
    const n=inp('text',iv.name);n.placeholder='Name';n.setAttribute('aria-label','Interviewer name');const li=inp('url',iv.linkedin);li.placeholder='LinkedIn link, optional';li.setAttribute('aria-label','LinkedIn link');
    const ro=inp('text',iv.role||'');ro.placeholder='Role, optional';ro.setAttribute('aria-label','Interviewer role');ro.oninput=()=>{iv.role=ro.value.trim();save2()};
    n.oninput=()=>{iv.name=n.value.trim();save2()};li.oninput=()=>{const v=li.value.trim();li.style.borderColor=v&&!/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//i.test(v)?'var(--red)':'';iv.linkedin=/^https:\/\//.test(v)?v:'';save2()};
    const rm=el('button','ib');rm.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';rm.setAttribute('aria-label','Remove interviewer');rm.onclick=()=>{pr.interviewers.splice(k,1);if(!pr.interviewers.length)pr.interviewers.push({name:'',role:'',linkedin:''});drawIv();save2()};
    row.append(n,ro,li,rm);list.append(row)})};
  drawIv();const more=el('button','btn','+ Another interviewer');more.style.cssText='margin-top:8px;align-self:flex-start';more.onclick=()=>{pr.interviewers.push({name:'',role:'',linkedin:''});drawIv()};ip.append(more);
  ip.append(el('div','note','Without a link the research looks the person up by name and company. A role you enter counts as correct.'));ip.lastChild.style.marginTop='8px';
  const np=el('section','panel');const nl=el('label','lbl','Anything else you know, optional');nl.htmlFor='prNotes';const nt=el('textarea','fld');nt.id='prNotes';nt.style.minHeight='64px';nt.value=pr.notes||'';nt.placeholder='e.g. the recruiter said there will be a short case';nt.oninput=()=>{pr.notes=nt.value;save2()};np.append(nl,nt);
  const foot=el('div');foot.style.cssText='display:flex;justify-content:flex-end;gap:10px;align-items:center;flex-wrap:wrap';
  const running=!!(S.rs&&S.rs[appId+'#'+idx]);const ps=prepOf(r);const bf=ps.briefing;
  const prog=rsProgress(appId,idx,()=>{if(dr.isConnected&&dr.contains(prog))openPrep(appId,idx,from)});
  const st=el('span','note',running?'Research is running.':ps.status==='researching'?'The last research was interrupted.':bf?'Briefing from '+fmtD(ps.researchedAt||'')+' · '+((bf.interview&&Array.isArray(bf.interview.questions))?bf.interview.questions.length:0)+' questions'+(bf.log&&bf.log.gaps&&bf.log.gaps.length?' · '+bf.log.gaps.length+' gaps':''):ps.researchError&&ps.researchError!=='stopped'?'Last attempt failed, '+errText(ps.researchError):passNote(appId)||'Takes about 3 to 6 minutes. Keep the cockpit open.');
  st.style.cssText='flex:1 1 200px;min-width:0';
  const go=el('button','btn pri',running?'Research running…':bf||ps.status==='researching'?'Research again':'Start deep research');go.disabled=running;go.dataset.pass='';go.classList.toggle('lk',passMissing(appId));if(bf&&!running){const vb=el('button','btn','View briefing');vb.onclick=async()=>{upd();await flush();openBriefing(appId,idx)};foot.append(st,vb,go)}else foot.append(st,go);
  go.onclick=async()=>{upd();if(!await flush()||needPass('You need a pass to prepare for interviews',appId))return;
    go.disabled=true;go.textContent='Research running…';st.textContent='Research is running.';startResearch(appId,idx);prog.start()};
  // Kauf von hier aus: nur Knopf und Hinweis neu, sonst gingen ungespeicherte Eingaben verloren
  const paid=()=>{if(!go.isConnected){removeEventListener('pass',paid);return}const miss=passMissing(appId);go.classList.toggle('lk',miss);if(st.textContent==='Needs a pass'&&!miss)st.textContent='Takes about 3 to 6 minutes. Keep the cockpit open.'};addEventListener('pass',paid);
  dr.append(dh,prog,facts,ip,np,foot);if(running)prog.start();drawerFocus();
}
/* Fortschritt der Recherche im Fenster. Liest den laufenden Lauf aus S.rs, der Chat bleibt zu. */
function rsProgress(appId,idx,onEnd){
  const key=appId+'#'+idx,box=el('section','rsp');box.hidden=true;
  const top=el('div','rsph');const lab=el('b','','Deep research');const pc=el('span','note','0 %');top.append(lab,pc);
  const bar=el('div','rspbar');const fill=el('i');bar.append(fill);
  const steps=el('div','rspsteps');const sub=el('div','note');
  box.append(top,bar,steps,sub);let tm=null,shown=0;
  const NAMES=RS_PARTS;
  const tick=()=>{const lg=S.rs&&S.rs[key];
    if(!lg){clearInterval(tm);fill.style.width='100%';pc.textContent='100 %';box.classList.add('done');
      const p=prepOf((S.apps.get(appId).rounds||[])[idx]);lab.textContent=p.briefing&&p.status!=='researching'?'Briefing ready':'Research stopped';
      setTimeout(()=>onEnd&&onEnd(),900);return}
    const P=lg.parts||{},el2=(Date.now()-(lg.t0||Date.now()))/1000;
    const res=['interviewer','interview','process','company'],dn=res.filter(k=>P[k]==='done'||P[k]==='failed').length;
    let pct=dn*18+Math.min(17,el2/150*17)*(res.length-dn)/res.length;
    if(P.check==='running')pct=Math.max(pct,74)+Math.min(20,(el2%240)/12);
    pct=Math.min(97,Math.max(shown,pct));shown=pct;fill.style.width=pct.toFixed(1)+'%';pc.textContent=Math.round(pct)+' %';
    steps.replaceChildren(...NAMES.map(([k,l])=>{const v=P[k]||'waiting';const s=el('span','rsps '+v);s.append(el('i'),document.createTextNode(l));return s}));
    sub.textContent=lg.queries.length+' searches · '+lg.fetched.size+' pages read · '+Math.floor(el2/60)+':'+String(Math.floor(el2%60)).padStart(2,'0')};
  box.start=()=>{box.hidden=false;clearInterval(tm);setTimeout(tick,50);tm=setInterval(()=>{if(!box.isConnected){clearInterval(tm);return}tick()},500)};
  return box}

/* Interviewvorbereitung, Schritt 4: Briefing-Ansicht mit drei Reitern.
   Liest rounds[i].prep.briefing. Felder mit {missing:true} werden ehrlich als nicht gefunden gezeigt. */
export function openBriefing(appId,idx,tab0){
  const a=S.apps.get(appId);if(!a||!a.rounds||!a.rounds[idx])return;
  const r=a.rounds[idx],ps=prepOf(r),B=ps.briefing;if(!B)return openPrep(appId,idx);
  const dr=drawerOpen(true);
  const miss=v=>!v||(typeof v==='object'&&!Array.isArray(v)&&v.missing);
  const cut=(s,n)=>{s=String(s||'').trim();if(s.length<=n)return s;const k=s.lastIndexOf(' ',n);return s.slice(0,k>n*.6?k:n).replace(/[\s,;:]+$/,'')+'…'};
  const clean=s=>String(s==null?'':s).replace(/[\s,;:]+$/,'');
  const srcName=s=>{s=String(s||'').trim();if(!/^https?:\/\//i.test(s))return s||'Source';const h=host(s).split('.');let n=h.length>1?h[h.length-2]:h[0];if(['co','com','org','net'].includes(n)&&h.length>2)n=h[h.length-3];return n?n.charAt(0).toUpperCase()+n.slice(1):'Source'};
  const link=(u,tx,cls)=>{tx=clean(tx);if(!https(u))return el('span',cls||'note',tx||'');const l=el('a',cls||'',tx||host(u));l.href=gdDe(u);l.target='_blank';l.rel='noopener noreferrer';return l};
  const chip=(u,tx,extra)=>{const c=link(u,tx,'bch');if(extra)c.title=extra;return c};
  const srcLine=arr=>{const d=el('div','bsl');arr.forEach((s,i)=>{if(i)d.append(document.createTextNode(' · '));d.append(s)});return d};
  const gone=v=>{const d=el('div','bgone');d.append(el('span','tst draft','Not found'));if(v&&v.reason)d.append(el('div','note',gapWhy(v.reason)));return d};
  const h2=t=>{const h=el('h2','',t);h.style.cssText='margin:0 0 8px;font-size:15px';return h};
  const facts=rows=>{const g=el('div','bfacts');rows.forEach(([lab,val,src])=>{g.append(el('span','note',lab));const v=el('div','bfv');
      if(miss(val))v.append(gone(val));else v.append(el('span','',typeof val==='object'?JSON.stringify(val):String(val)));
      if(src&&https(src)){v.append(document.createTextNode(' '));v.append(chip(src))}g.append(v)});return g};
  const hrow=t=>{const r=el('div','bhr');const hh=el('h2','',t);hh.style.cssText='flex:1;margin:0;font-size:15px';r.append(hh);return r};
  /* Kartenstapel. Seitliches Wischen (Trackpad waagerecht) oder die Pfeile blättern eine Karte weiter. Senkrechtes Scrollen bleibt bei der Seite. Alle Karten liegen übereinander, die höchste bestimmt die Höhe, damit nichts rutscht. */
  const mkStack=(items,draw,hdr)=>{const n=items.length;let c=0;const wrap=el('div','bstack');const cell=el('div','bcell');wrap.append(el('div','bl2'),el('div','bl1'),cell);
    const cards=items.map(it=>{const cd=el('article','bcard');draw(cd,it);cell.append(cd);return cd});
    const pv=el('button','ib','‹'),nx=el('button','ib','›'),pos=el('span','note');pv.style.cssText=nx.style.cssText='width:32px;height:32px';pv.setAttribute('aria-label','Previous');nx.setAttribute('aria-label','Next');pos.style.cssText='min-width:36px;text-align:center';
    const l1=wrap.querySelector('.bl1'),l2=wrap.querySelector('.bl2');let first=true;
    const go=k=>{const p=c;c=Math.min(Math.max(k,0),n-1);const dir=c>=p?1:-1,anim=!first&&c!==p&&!matchMedia('(prefers-reduced-motion:reduce)').matches;first=false;
      cards.forEach((cd,i)=>{clearTimeout(cd._h);cd.setAttribute('aria-hidden',i===c?'false':'true');
        if(i===c){if(anim){cd.style.transition='none';cd.style.opacity='0';cd.style.transform='translateX('+dir*22+'px)';cd.style.visibility='visible';cd.offsetWidth;cd.style.transition='';}cd.style.visibility='visible';cd.style.opacity='1';cd.style.transform='none'}
        else if(anim&&i===p){cd.style.opacity='0';cd.style.transform='translateX('+(-dir*22)+'px)';cd.style.pointerEvents='none';cd._h=setTimeout(()=>{cd.style.visibility='hidden'},260)}
        else{cd.style.visibility='hidden';cd.style.opacity='0'}});
      if(l1)l1.style.opacity=c<n-1?'1':'0';if(l2)l2.style.opacity=c<n-2?'1':'0';
      pos.textContent=(c+1)+' / '+n;pv.disabled=c===0;nx.disabled=c===n-1};
    pv.onclick=()=>go(c-1);nx.onclick=()=>go(c+1);
    let acc=0,last=0,stepT=0;wrap.addEventListener('wheel',e=>{if(n<2||e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;const t=performance.now();if(t-last>180)acc=0;last=t;
      const dx=e.deltaMode===1?e.deltaX*30:e.deltaMode===2?e.deltaX*400:e.deltaX;e.preventDefault();acc+=dx;if(Math.abs(acc)<60||t-stepT<260)return;const d=acc>0?1:-1;acc=0;stepT=t;go(c+d)},{passive:false});
    if(hdr&&n>1)hdr.append(pv,pos,nx);if(n<2){wrap.style.marginRight='0';wrap.querySelectorAll('.bl1,.bl2').forEach(x=>x.remove())}go(0);return wrap};
  const stackSec=(title,items,draw,emptyV)=>{const s=el('section');const hr=hrow(title);s.append(hr);const ok=Array.isArray(items)?items.filter(x=>x&&!miss(x)):[];if(!ok.length)s.append(gone(emptyV));else s.append(mkStack(ok,draw,hr));return s};
  const dh=prepHead(appId,idx,'briefing',true);
  const tabs=el('div','btabs');tabs.setAttribute('role','tablist');const body=el('div','bbody');
  const defs=[['interview','Interview'],['person','Interviewer'],['firm','Company'],['job','Job description']];let cur=tab0||'interview';
  const btns={};defs.forEach(([id,lb])=>{const b=el('button','',lb);b.type='button';b.setAttribute('role','tab');b.onclick=()=>show(id);btns[id]=b;tabs.append(b)});

  /* Reiter Interview */
  const lab=(cd,t)=>{cd.append(el('span','blab',t))};
  const pInterview=()=>{const I=B.interview||{},w=el('div','bcol');
    const f=I.format||{};const s1=el('section');s1.append(hrow('Format'));s1.append(facts([['Length',f.length],['Type',f.type],['Case',f.case],['Language',f.language]]));w.append(s1);
    const PR=B.process,sp=el('section');sp.append(hrow('Process'));
    if(miss(PR)||!(Array.isArray(PR.stages)&&PR.stages.length)&&!(Array.isArray(PR.criteria)&&PR.criteria.length)&&!(Array.isArray(PR.facts)&&PR.facts.length))sp.append(gone(miss(PR)?PR:PR.stages));else{
      if(typeof PR.overview==='string'&&PR.overview)sp.append(el('div','',PR.overview));
      const CK={confirmed:'confirmed by reports',differs:'reports differ',unverified:'not checked against reports'};
      const prow=(head,txt,x,min)=>{const row=el('div','brow');const t=el('div','bt');const h=el('div','');const b=el('b','',head);h.append(b);if(min>0)h.append(document.createTextNode(' · '+min+' min'));t.append(h,el('div','',txt||''));
        const ck=x.check||{},parts=[];const st=el('span','note pchk '+(ck.status||'unverified'),CK[ck.status]||CK.unverified);parts.push(st);if(https(x.src))parts.push(chip(x.src));if(https(ck.url))parts.push(chip(ck.url,'report ↗'));t.append(srcLine(parts));
        if(ck.note&&ck.status==='differs')t.append(el('div','note',ck.note));row.append(t);return row};
      const grp=(title,arr,draw)=>{if(miss(arr)||!Array.isArray(arr)||!arr.length)return;const d=el('details','bgrp');d.open=true;d.append(el('summary','',title));arr.forEach(x=>x&&d.append(draw(x)));sp.append(d)};
      if(Array.isArray(PR.facts)&&PR.facts.length){const KD={official:'company',reports:'reports',guide:'prep site'};const ul=el('ul','pfacts');PR.facts.forEach(x=>{if(!x||!x.text)return;const li=el('li');li.append(el('span','',x.text+' '));const parts=[el('span','note',KD[x.kind]||'source')];if(https(x.src))parts.push(chip(x.src));li.append(srcLine(parts));ul.append(li)});sp.append(ul)}
      grp('One interview',PR.stages,x=>{const row=prow(x.label,x.text,x,+x.minutes||0);const ty=Array.isArray(x.types)?x.types.filter(y=>y&&y.name):[];
        if(ty.length){const ul=el('ul','ptypes');ty.forEach(y=>{const li=el('li');li.append(el('b','',y.name));if(y.example)li.append(el('div','',y.example));if(y.tip)li.append(el('div','note',y.tip));if(https(y.src))li.append(srcLine([chip(y.src)]));ul.append(li)});row.querySelector('.bt').append(ul)}return row});
      grp('What gets scored',PR.criteria,x=>prow(x.name,x.text,x,0));
      grp('Recommended answer method',PR.method,x=>{const row=el('div','brow');const t=el('div','bt');const b=el('b','',x.name||'');t.append(b,el('div','',x.text||''));if(https(x.src))t.append(srcLine([chip(x.src)]));row.append(t);return row});
      if(typeof PR.challenge==='string'&&PR.challenge){const c=el('div','pchal');c.append(el('b','','Where it does not fit'),el('div','',PR.challenge));sp.append(c)}}
    w.append(sp);
    const drawTx=(cd,it)=>{cd.append(el('div','',it.text||''));if(https(it.src))cd.append(srcLine([chip(it.src)]))};
    w.append(stackSec('What they look for',I.lookFor,drawTx,I.lookFor),stackSec('What the role needs',I.roleNeeds,drawTx,I.roleNeeds));
    const sq=el('section');const qs=Array.isArray(I.questions)?I.questions:[];sq.append(hrow('Most likely questions'+(qs.length?' ('+qs.length+')':'')));
    if(!qs.length)sq.append(gone(I.questions));
    const LV={1:'This role',2:'Other roles at the firm',3:'Same programme, other country',4:'Comparable firms'};
    const lvOf=q=>Math.min(4,Math.max(1,Math.round(+q.level)||2));
    [1,2,3,4].forEach(lv=>{const g=qs.filter(q=>lvOf(q)===lv);if(!g.length)return;const d=el('details','bgrp');d.open=lv<=2;const sm=el('summary','',LV[lv]+' ('+g.length+')');d.append(sm);
      g.forEach(q=>{const row=el('div','brow');const t=el('div','bt');t.append(el('div','',q.text||''));const ss=(Array.isArray(q.srcs)?q.srcs:[]).filter(s=>s&&https(s.url)).slice(0,3).map(s=>chip(s.url,cut(s.label||host(s.url),44),(s.date||'')+(s.old?' · older than 3 years':'')));
        const parts=[];if(!q.sure)parts.push(el('span','',"weak source"));ss.forEach(x=>parts.push(x));if(parts.length)t.append(srcLine(parts));row.append(t);d.append(row)});sq.append(d)});
    w.append(sq);
    const sc=el('section');const C=I.candidates;const hr=hrow('What candidates say');sc.append(hr);
    if(miss(C)){sc.append(gone(C))}else{
      if(Array.isArray(C.summary)&&C.summary.length){const ul=el('ul');ul.style.cssText='margin:0 0 12px;padding-left:18px;display:flex;flex-direction:column;gap:4px';C.summary.forEach(t=>ul.append(el('li','',t)));sc.append(ul)}
      const reps=Array.isArray(C.reports)?C.reports:[];
      if(reps.length){sc.append(mkStack(reps,(cd,p)=>{const m=el('span','note');const b=el('b','',srcName(p.src));b.style.color='var(--ink)';m.append(b,document.createTextNode(' · '+[p.role,p.country,p.date].filter(Boolean).join(' · ')));cd.append(m,el('div','',p.excerpt||''));if(https(p.url))cd.append(srcLine([chip(p.url,'Open report ↗')]))},hr))}
      else sc.append(gone(null))}
    w.append(sc);return w};

  /* Reiter Interviewer */
  const pPerson=()=>{const P=B.interviewer,w=el('div','bcol');
    if(miss(P)){w.append(gone(P));return w}
    const head=el('div');head.style.cssText='display:flex;align-items:center;gap:14px';
    const liUrl=[P.url,...(Array.isArray(P.srcs)?P.srcs.map(s=>s&&s.url):[]),...(ps.interviewers||[]).map(i=>i&&i.linkedin)].find(u=>https(u)&&/linkedin\.com\//i.test(u));
    const av=el(liUrl?'a':'span','bav',initials(P.name));
    if(liUrl){av.href=liUrl;av.target='_blank';av.rel='noopener noreferrer';av.title='Open LinkedIn profile';av.setAttribute('aria-label','Open LinkedIn profile')}
    const nm=el('div');const b=el('b','',P.name||'');b.style.fontSize='15px';const tl=el('span','',P.title||'');tl.style.cssText='display:block;color:var(--gryInk)';nm.append(b,tl);head.append(av,nm);w.append(head);
    
    if(P.explain){const e=el('p','',P.explain);e.style.cssText='margin:0;font-size:15px';w.append(e)}
    if(P.seniority>=1&&P.seniority<=5){const s=el('div','note');s.append(document.createTextNode('Seniority '));const dots=el('span','bdots');for(let i=1;i<=5;i++){const d=el('i');if(i<=P.seniority)d.className='on';dots.append(d)}s.append(dots);s.style.cssText='display:flex;gap:8px;align-items:center';w.append(s)}
    const sf=el('section');sf.append(hrow('Focus topics'));if(Array.isArray(P.focus)&&P.focus.length){const c=el('div','bchips');P.focus.forEach(t=>c.append(el('span','bpill',t)));sf.append(c)}else sf.append(gone(P.focus));w.append(sf);
    const sp=el('section');sp.append(hrow('Path'));if(Array.isArray(P.path)&&P.path.length){const raw=[];const before=[];
      const one=t=>{const m=String(t).match(/^(.*),\s*((?:(?:seit|since)\s+)?\d{4}(?:-\d{2})?.*)$/);return m?{t:m[1],d:m[2].replace(/ bis /,' to ').replace(/^seit /,'since ')}:{t:String(t),d:''}};
      P.path.forEach(t=>{const m=String(t).match(/^Davor\s+(.*)$/i);if(m){m[1].split(/,\s*und\s+/).reverse().forEach(x=>before.push(one(x)))}else raw.push(one(t))});
      const yr=it=>{const m=String(it.d||'').match(/(\d{4})/);return m?+m[1]:-1};const ord=[...raw,...before.slice().reverse()].sort((x,y)=>yr(y)-yr(x));const tl=el('div','btl');ord.forEach(it=>{const li=el('div','btli');li.append(el('div','',it.t));if(it.d)li.append(el('div','note',it.d));tl.append(li)});sp.append(tl)}else sp.append(gone(P.path));w.append(sp);
        if(P.match==='sicher'&&P.matchWhy){const d=el('details');d.style.fontSize='13px';const sm=el('summary','note','How sure is the match');sm.style.cursor='pointer';d.append(sm,el('p','note',P.matchWhy));w.append(d)}
    return w};

  /* Reiter Company */
  const mkSpark=k=>{const t=el('div','bspark');const vs=(Array.isArray(k.values)?k.values:[]).filter(v=>v&&typeof v.v==='number');
    const lb=el('div','bsl1',k.label||'');t.append(lb);const last=vs[vs.length-1];
    t.append(el('b','bsv',last?last.v.toLocaleString('en-GB',{maximumFractionDigits:2})+' '+(k.unit||''):''));
    if(vs.length<2){t.append(el('div','note','Fewer than two years found'))}else{
      const mn=Math.min(...vs.map(v=>v.v)),mx=Math.max(...vs.map(v=>v.v)),rg=(mx-mn)||1;const W=200,H=44;
      const pts=vs.map((v,i)=>[Math.round(i*W/(vs.length-1)*10)/10,Math.round((H-4-(v.v-mn)/rg*(H-8))*10)/10]);
      const NS='http://www.w3.org/2000/svg';const sv=document.createElementNS(NS,'svg');sv.setAttribute('viewBox','0 0 '+W+' '+H);sv.setAttribute('preserveAspectRatio','none');sv.setAttribute('role','img');sv.setAttribute('aria-label',(k.label||'')+', '+vs.map(v=>'FY'+v.fy+' '+v.v).join(', '));sv.style.cssText='width:100%;height:44px;overflow:visible';
      const pl=document.createElementNS(NS,'polyline');pl.setAttribute('points',pts.map(p=>p.join(',')).join(' '));pl.setAttribute('fill','none');pl.setAttribute('stroke','var(--blue)');pl.setAttribute('stroke-width','2');pl.setAttribute('stroke-linejoin','round');pl.setAttribute('stroke-linecap','round');pl.setAttribute('vector-effect','non-scaling-stroke');sv.append(pl);
      pts.forEach((p,i)=>{const c=document.createElementNS(NS,'circle');c.setAttribute('cx',p[0]);c.setAttribute('cy',p[1]);c.setAttribute('r','2.2');c.setAttribute('fill','var(--blue)');const ti=document.createElementNS(NS,'title');ti.textContent='FY'+vs[i].fy+': '+vs[i].v+' '+(k.unit||'');c.append(ti);sv.append(c)});t.append(sv);
      const ax=el('div');ax.style.cssText='display:flex;justify-content:space-between;font-size:13px;color:var(--mute)';ax.append(el('span','','FY'+String(vs[0].fy).slice(-2)),el('span','','FY'+String(last.fy).slice(-2)));t.append(ax);
      const g=Array.isArray(k.growth)?k.growth[k.growth.length-1]:null;if(typeof g==='number'&&k.unit!=='%')t.append(el('span','note',(g>0?'+':'')+g+' % vs prior year'))}
    const sw=el('div','bsrcrow');if(https(k.src))sw.append(chip(k.src));t.append(sw);return t};
  const COL=['#257de0','#f47230','#00b894','#f2a600','#ee7fac','#8e6bd6','#8a8a8a'];
  const pFirm=()=>{const F=B.company,w=el('div','bcol');
    if(miss(F)){w.append(gone(F));return w}
    if(F.about){const p=el('p','',F.about);p.style.margin='0';w.append(p)}
    const em=F.employees;w.append(facts([['Headquarters',F.hq],['Employees',miss(em)?em:(typeof em.value==='number'?em.value.toLocaleString('en-US'):String(em.value))+(em.year?' ('+em.year+')':''),miss(em)?'':em.src],['Your site',F.site]]));
    const sk=el('section');const ks=Array.isArray(F.kpis)?F.kpis.filter(k=>k&&!miss(k)):[];const fy=ks.flatMap(k=>(k.values||[]).map(v=>+v.fy)).filter(Boolean);
    sk.append(hrow('Financials'+(fy.length?', FY'+String(Math.min(...fy)).slice(-2)+' to FY'+String(Math.max(...fy)).slice(-2):'')));
    if(!ks.length)sk.append(gone(F.kpis));else{const gr=el('div','bgrid3');ks.forEach(k=>gr.append(mkSpark(k)));sk.append(gr)}w.append(sk);
    const sm=el('section');const mx=Array.isArray(F.mix)?F.mix.filter(m=>m&&typeof m.share==='number'):[];
    if(!mx.length){sm.append(hrow('Product mix'),gone(F.mix))}else{
      const wr=el('div');wr.style.cssText='display:flex;gap:20px;align-items:center;flex-wrap:wrap';
      const NS='http://www.w3.org/2000/svg';const sv=document.createElementNS(NS,'svg');sv.setAttribute('viewBox','0 0 120 120');sv.setAttribute('width','120');sv.setAttribute('height','120');sv.setAttribute('role','img');sv.setAttribute('aria-label','Product mix, '+mx.map(m=>m.name+' '+m.share+' percent').join(', '));
      const C2=2*Math.PI*44,tot=mx.reduce((s,m)=>s+m.share,0)||100;let acc=0;
      mx.forEach((m,i)=>{const len=C2*m.share/tot;const c=document.createElementNS(NS,'circle');c.setAttribute('cx','60');c.setAttribute('cy','60');c.setAttribute('r','44');c.setAttribute('fill','none');c.setAttribute('stroke',COL[i%COL.length]);c.setAttribute('stroke-width','22');const d=Math.max(len-1.5,0.5);c.setAttribute('stroke-dasharray',d.toFixed(1)+' '+(C2-d).toFixed(1));c.setAttribute('stroke-dashoffset',(-acc).toFixed(1));c.setAttribute('transform','rotate(-90 60 60)');const ti=document.createElementNS(NS,'title');ti.textContent=m.name+' '+m.share+' %';c.append(ti);sv.append(c);acc+=len});
      const lg=el('div');lg.style.cssText='flex:1;min-width:180px;display:flex;flex-direction:column;gap:4px';lg.append(hrow('Product mix, share of sales'));
      mx.forEach((m,i)=>{const row=el('div');row.style.cssText='display:flex;align-items:center;gap:8px';const sw=el('i');sw.style.cssText='width:10px;height:10px;border-radius:3px;flex:none;background:'+COL[i%COL.length];const n=el('span','',m.name);n.style.flex='1';row.append(sw,n,el('span','',m.share+' %'));lg.append(row)});
      if(https(F.mixSrc))lg.append(srcLine([chip(F.mixSrc)]));wr.append(sv,lg);sm.append(wr)}
    w.append(sm);
    const ns=Array.isArray(F.news)?F.news.filter(n=>n&&n.title):[];
    w.append(stackSec('Headlines',ns,(cd,it)=>{const m=el('span','note');const b=el('b','',srcName(it.src));b.style.color='var(--ink)';m.append(b,document.createTextNode(it.date?' · '+it.date:''));if(it.old)m.append(document.createTextNode(' · older than 3 years'));
      const t=el('b','',it.title);t.style.cssText='font-weight:600';const wy=el('span','',it.why||'');wy.style.cssText='color:var(--gryInk)';cd.append(m,t,wy);if(https(it.url))cd.append(srcLine([chip(it.url,'Open article ↗')]))},F.news));
    return w};

  const foot=el('div');foot.style.cssText='display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:space-between;border-top:1px solid var(--line);padding-top:12px';
  /* Reiter Job description, liest prep.briefing.job */
  const pJob=()=>jobBody(S.apps.get(appId),()=>{if(body.isConnected&&cur==='job')show('job')});
  const L=B.log||{};const note=el('span','note',['Researched '+fmtD(ps.researchedAt||'')+(L.sources?' · '+L.sources.filter(s=>s.used).length+' sources used':''),L.gaps&&L.gaps.length?L.gaps.length+' gaps':''].filter(Boolean).join(' · '));note.style.cssText='flex:1 1 200px;min-width:0';
  const hasP=!!(ps.plan&&ps.plan.topics);foot.append(note);if(!hasP){const sp=el('button','btn pri','Create skill plan');sp.onclick=()=>createPlan(appId,idx);foot.append(sp)}
  function show(id){cur=id;defs.forEach(([k])=>{btns[k].className=k===id?'on':'';btns[k].setAttribute('aria-selected',k===id?'true':'false')});body.textContent='';body.append(id==='interview'?pInterview():id==='person'?pPerson():id==='job'?pJob():pFirm());body.scrollTop=0}
  dr.append(dh,tabs,body,foot);show(cur);drawerFocus();
}
