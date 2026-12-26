// Skill-Plan. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { host, https, toast } from '../core/util.js?v=1.3.162';
import { S } from '../core/state.js?v=1.3.162';
import { grSync, hasGr, openTopic } from './stories.js?v=1.3.162';
import { prepHead, prepOf, prepUpdate } from './prep.js?v=1.3.162';
import { drawerFocus, drawerOpen, el } from '../core/ui.js?v=1.3.162';

/* Interviewvorbereitung, Schritt 5: Skill-Plan. Reiner Code ohne Modell, gleiche Daten ergeben immer denselben Plan.
   Ergebnis: rounds[i].prep.plan = {builtAt, topics:[{cat,title,likely,start,added,clean:[{date}],asks,material,answer,feedback,log}]}. */
export const PLAN_CATS=[
  ['intro','Introduce yourself and CV'],['motivation','Motivation'],['behavioral','Behavioral questions'],['situational','Situational questions'],['technical','Technical questions'],
  ['case','Case and numbers'],['brainteaser','Brain teasers'],['cv','Critical CV points'],['strengths','Strengths and weaknesses'],['company','Company knowledge'],
  ['formal','Formal questions'],['ownq','Your questions']];
const PLAN_STD=['intro','ownq'];            /* Standardfragen, immer certain */
const PLAN_FIRM=['motivation','company','ownq']; /* firmenspezifisch, starten immer als Missing */
export const PLAN_RANK={'certain':0,'very likely':1,'likely':2,'unlikely':3};
export const planDay=d=>String(d||'').slice(0,10);
/* Status laufend aus den Daten, nie von Hand gesetzt. Ready braucht zwei saubere Antworten an zwei verschiedenen Tagen. */
export function planStatus(t){const days=new Set((t.clean||[]).map(c=>planDay(c.date)).filter(Boolean));if(days.size>=2)return'ready';
  if(days.size>=1||(t.log&&t.log.length)||t.start==='practising'||(t.answer||[]).some(x=>String(x.v||'').trim()))return'practising';return'missing'}
function planLikely(cat,qs,b){if(PLAN_STD.includes(cat))return'certain';qs=qs.map(q=>q?{...q,category:qKind(q)}:q);
  if(cat==='language'){const rn=((b.interview&&b.interview.roleNeeds)||[]).map(x=>x&&x.text||'').join(' ');return/deutsch|german/i.test(rn)&&/englisch|english/i.test(rn)?'likely':'unlikely'}
  const mine=qs.filter(q=>q&&q.category===cat);if(!mine.length)return'unlikely';
  const hosts=new Set();mine.forEach(q=>(q.srcs||[]).forEach(s=>{if(s&&s.url)hosts.add(host(s.url))}));
  return mine.some(q=>+q.level===1&&q.sure)||hosts.size>=2?'very likely':'likely'}
function planMaterial(cat,b){const I=b.interview||{},C=b.company||{},out=[];const add=(text,src)=>{if(text&&https(src))out.push({text:String(text),src,on:true})};
  const ok=a=>Array.isArray(a)?a.filter(x=>x&&!x.missing):[];
  if(cat==='motivation'){ok(I.lookFor).forEach(x=>add(x.text,x.src));ok(I.roleNeeds).forEach(x=>add(x.text,x.src))}
  else if(cat==='company'){ok(C.news).forEach(n=>add((n.title||'')+(n.date?' ('+n.date+')':''),n.url))}
  else if(cat==='technical'){ok(I.roleNeeds).forEach(x=>add(x.text,x.src))}
  return out}
/* Frageart einer Frage. Situations- und Schätzfragen werden am Text erkannt, auch in alten Briefings. */
const Q_BRAIN=/\b(how many|wie viele|estimate|schätz|guesstimate|brain ?teaser|denkaufgabe)\b/i;
const Q_SIT=/^\s*(what would you do|what do you do if|how would you (handle|deal|react|approach|solve)|if you (were|had|found|encounter)|imagine|suppose|you encounter|was würdest|wie würdest|stell dir vor)/i;
function qKind(q){const c=q&&q.category,tx=String(q&&q.text||'');if(Q_BRAIN.test(tx))return'brainteaser';
  if(['behavioral','strengths','case'].includes(c)&&Q_SIT.test(tx))return'situational';return c}
/* Ablauf aus dem Briefing als feste Blockfolge. null, wenn es keinen klaren Ablauf gibt. */
const STRUCT_MAP=[['brainteaser',/brain|denk|schätz|estimat|guess/i],['situational',/situat|hypothet|what would you/i],['behavioral',/behavio|verhalten|competenc|kompetenz|tell me about a time/i],
  ['case',/\bcase\b|fallstudie/i],['technical',/technical|fachlich|fachfrage/i]];
const STRUCT_TITLE={intro:'Introduction',behavioral:'Behavioral questions',situational:'Situational questions',brainteaser:'Brain teasers',case:'Case',technical:'Technical questions',ownq:'Your questions'};
function planStructure(b){const P=b&&b.process;if(!P||P.missing||!Array.isArray(P.stages))return null;const out=[];
  const push=(cat,st)=>{if(!out.some(x=>x.cat===cat))out.push({cat,minutes:+st.minutes||0,src:st.src||''})};
  P.stages.forEach(st=>{if(!st)return;const L=String(st.label||''),T=L+' '+String(st.text||'');
    if(/vorstell|introduc|welcome|opening|warm.?up|small talk|einstieg|kennenlern|about yourself|selbstpräsent/i.test(L)){push('intro',st);return}
    if(/eigene fragen|deine fragen|fragen von|your questions|reverse|questions for|questions? from (the |you|candidate)|candidate(['’]?s)? questions|questions to the|q ?& ?a|rückfragen|fragen des kandidaten|fragen an/i.test(L)){push('ownq',st);return}
    const ty=Array.isArray(st.types)?st.types.filter(y=>y&&y.name):[];
    if(ty.length){ty.forEach(y=>{const m=STRUCT_MAP.find(([,re])=>re.test(String(y.name)));if(m)push(m[0],st)});return}
    const m=STRUCT_MAP.find(([,re])=>re.test(T));if(m&&!/assessment|vor dieser runde/i.test(L))push(m[0],st)});
  const qn=out.filter(x=>!['intro','ownq'].includes(x.cat)).length;
  return out.length>=3&&qn>=1&&(out.some(x=>x.cat==='intro')||out.some(x=>x.cat==='ownq'))?out:null}
const STRUCT_INTO={motivation:'intro',cv:'intro',strengths:'behavioral'};
/* Sortierung der Themen. Im Ablauf-Modus nach dem Gespräch, sonst nach der festen Liste. */
export const planIdx=(P,t)=>P&&P.mode==='structure'&&typeof t.part==='number'?t.part:100+PLAN_CATS.findIndex(c=>c[0]===t.cat);
function planBuildStructure(pr,b,old,qs,otherPlans,S0){const removed=(pr.plan&&pr.plan.removed)||[];
  const kinds=new Set(qs.map(qKind));const blocks=S0.map(x=>({...x,fromStructure:true}));
  [['situational','behavioral'],['brainteaser',null]].forEach(([c,after])=>{if(kinds.has(c)&&!blocks.some(x=>x.cat===c)){const i=after?blocks.findIndex(x=>x.cat===after):-1;const nb={cat:c,minutes:0,src:'',fromStructure:false};
    const oi=blocks.findIndex(x=>x.cat==='ownq');blocks.splice(i>=0?i+1:(oi>=0?oi:blocks.length),0,nb)}});
  const bucket=c=>{const k=STRUCT_INTO[c]||c;return blocks.some(x=>x.cat===k)?k:null};
  const topics=[];
  blocks.forEach((bl,n)=>{const cat=bl.cat,o=old.find(t=>t.cat===cat);if(!o&&removed.includes(cat))return;const ed=!!(o&&(o.edited||hasGr(o)));
    const mine=qs.filter(q=>q&&bucket(qKind(q))===cat);
    const likely=ed?o.likely:PLAN_STD.includes(cat)?'certain':bl.fromStructure?'very likely':'likely';
    const asks=ed?(o.asks||[]):mine.map(q=>({text:q.text,src:(q.srcs&&q.srcs[0]&&q.srcs[0].url)||'',level:q.level,sure:!!q.sure}));
    const mat=[...planMaterial(cat,b),...(cat==='intro'?planMaterial('motivation',b):[])].map(m=>{const k=o&&(o.material||[]).find(x=>x.src===m.src&&x.text===m.text);return k?{...m,on:k.on!==false}:m});
    let start=o?o.start:'missing';if(!o&&!PLAN_FIRM.includes(cat)&&otherPlans.some(p=>p.cat===cat&&planStatus(p)==='ready'))start='practising';
    topics.push({cat,title:ed?o.title:STRUCT_TITLE[cat]||(PLAN_CATS.find(c=>c[0]===cat)||[cat,cat])[1],likely,start,part:n,minutes:bl.minutes,added:!!(o&&o.added),edited:ed,clean:o?o.clean||[]:[],asks,material:mat,answer:o?o.answer||[]:[],fb:o?o.fb||[]:[],log:o?o.log||[]:[],...(o&&hasGr(o)?{gruppen:JSON.parse(JSON.stringify(o.gruppen))}:{})})});
  /* Themen ausserhalb der Struktur bleiben nur mit Fortschritt oder wenn Nils sie angelegt oder bearbeitet hat */
  old.forEach(o=>{if(!o||topics.some(t=>t.cat===o.cat)||!PLAN_CATS.some(c=>c[0]===o.cat))return;
    const prog=(o.answer||[]).some(x=>x&&String(x.v||'').trim())||(o.clean||[]).length||(o.log||[]).length;
    if(prog||o.added||o.edited)topics.push({...o,likely:o.likely||'likely',asks:o.asks||[],part:100+topics.length})});
  topics.forEach(t=>{if(hasGr(t))grSync(t)});return{builtAt:new Date().toISOString(),mode:'structure',topics,removed}}
/* Baut oder aktualisiert den Plan. Fortschritt (clean, log, answer, feedback, Materialauswahl, added) bleibt bei jedem Neubau erhalten. */
function planBuild(round,otherPlans){const pr=(round&&round.prep)||{},b=pr.briefing;if(!b)return null;const old=(pr.plan&&pr.plan.topics)||[];
  const qs=(b.interview&&Array.isArray(b.interview.questions))?b.interview.questions:[];
  const S0=planStructure(b);if(S0)return planBuildStructure(pr,b,old,qs,otherPlans,S0);
  const topics=[];PLAN_CATS.forEach(([cat,title])=>{const o=old.find(t=>t.cat===cat);if(!o&&((pr.plan&&pr.plan.removed)||[]).includes(cat))return;const ed=!!(o&&(o.edited||hasGr(o)));const likely=ed?o.likely:planLikely(cat,qs,b);
    if(likely==='unlikely'&&!(o&&(o.added||o.edited)))return;
    const asks=ed?(o.asks||[]):qs.filter(q=>q&&qKind(q)===cat).map(q=>({text:q.text,src:(q.srcs&&q.srcs[0]&&q.srcs[0].url)||'',level:q.level,sure:!!q.sure}));
    const mat=planMaterial(cat,b).map(m=>{const k=o&&(o.material||[]).find(x=>x.src===m.src&&x.text===m.text);return k?{...m,on:k.on!==false}:m});
    let start=o?o.start:'missing';
    if(!o&&!PLAN_FIRM.includes(cat)&&otherPlans.some(p=>p.cat===cat&&planStatus(p)==='ready'))start='practising';
    topics.push({cat,title:ed?o.title:title,likely,start,added:!!(o&&o.added),edited:ed,clean:o?o.clean||[]:[],asks,material:mat,answer:o?o.answer||[]:[],fb:o?o.fb||[]:[],log:o?o.log||[]:[],...(o&&hasGr(o)?{gruppen:JSON.parse(JSON.stringify(o.gruppen))}:{})})});
  topics.forEach(t=>{if(hasGr(t))grSync(t)});return{builtAt:new Date().toISOString(),topics,removed:(pr.plan&&pr.plan.removed)||[]}}
function planOthers(appId,idx){const out=[];S.apps.forEach((a,id)=>{(a.rounds||[]).forEach((r,i)=>{if(id===appId&&i===idx)return;const p=r.prep&&r.prep.plan;if(p&&Array.isArray(p.topics))p.topics.forEach(t=>out.push(t))})});return out}
export async function planSave(appId,idx,plan){try{return await prepUpdate(appId,idx,p=>({...p,plan,status:'plan'}))}catch(e){toast('Could not save the plan');return false}}
export async function createPlan(appId,idx){const a=S.apps.get(appId);if(!a||!a.rounds||!a.rounds[idx])return;const plan=planBuild(a.rounds[idx],planOthers(appId,idx));
  if(!plan)return toast('No briefing yet');if(await planSave(appId,idx,plan))openPlan(appId,idx)}

export function openPlan(appId,idx){
  const a=S.apps.get(appId);if(!a||!a.rounds||!a.rounds[idx])return;const r=a.rounds[idx],ps=prepOf(r),P=ps.plan;if(!P)return createPlan(appId,idx);
  const dr=drawerOpen(true);
  const dh=prepHead(appId,idx,'plan');
  /* Board */
  const topics=P.topics.filter(t=>PLAN_CATS.some(c=>c[0]===t.cat)).map(t=>({...t,st:planStatus(t)}));
  const cols=[['missing','Missing','var(--red)'],['practising','Practising','var(--org)'],['ready','Ready','var(--grn)']];
  const board=el('div','pgrid');const upds=[];
  cols.forEach(([k,nm,col])=>{const list=topics.filter(t=>t.st===k).sort((p,q)=>P.mode==='structure'?planIdx(P,p)-planIdx(P,q):(PLAN_RANK[p.likely]-PLAN_RANK[q.likely])||(planIdx(P,p)-planIdx(P,q)));
    const c=el('section','pcol');const L=el('div','plist');const h=el('div','pch');h.append(el('span','tst '+k,nm),el('span','sp'),el('span','note',String(list.length)));c.append(h);
    list.forEach(t=>{const bt=el('button','pcard');bt.type='button';bt.append(el('b','',t.title));const meta=[t.likely,t.asks&&t.asks.length?t.asks.length+(t.asks.length===1?' question':' questions'):'',(t.clean||[]).length?(new Set(t.clean.map(c2=>planDay(c2.date))).size)+' clean':''].filter(Boolean).join(' · ');bt.append(el('span','note',meta));
      bt.onclick=()=>openTopic(appId,idx,t.cat);L.append(bt)});
    if(!list.length)L.append(el('span','note pempty','Nothing here'));c.append(L);
    /* Alle Karten zeigen. Wird es eng, scrollt die Spalte nativ mit scroll-snap, die Zeile darunter zählt die verdeckten Karten. */
    const cf=el('div','note pcf');c.append(cf);
    const upd=()=>{const mx=L.scrollHeight-L.clientHeight;if(mx<=3){cf.textContent='';return}const lim=L.scrollTop+L.clientHeight-6;const below=[...L.children].filter(ch=>ch.offsetTop>=lim).length;cf.textContent=below?'+ '+below+' more, scroll':''};upds.push(upd);
    L.addEventListener('scroll',upd,{passive:true});
    board.append(c)});
  /* Nicht erwartete Themen, Nils entscheidet */
  const have=new Set(P.topics.map(t=>t.cat));const rest=PLAN_CATS.filter(c=>!have.has(c[0]));let more=null;
  if(rest.length){more=el('details','pmore');more.append(el('summary','',rest.length+' topics not expected, add if you want'));const w=el('div');w.style.cssText='display:flex;flex-wrap:wrap;gap:6px;padding-top:8px';
    rest.forEach(([cat,title])=>{const b=el('button','btn',' + '+title);b.style.cssText='height:32px;font-size:13px;padding:0 10px';b.onclick=async()=>{const np={...P,topics:[...P.topics,{cat,title,likely:'unlikely',start:'missing',added:true,clean:[],asks:[],material:[],answer:[],feedback:[],log:[]}]};if(await planSave(appId,idx,np))openPlan(appId,idx)};w.append(b)});more.append(w)}
  const ready=topics.filter(t=>t.st==='ready').length,pr=topics.filter(t=>t.st==='practising').length,tot=topics.length;
  const foot=el('div');foot.style.cssText='display:flex;align-items:center;gap:12px;flex-wrap:wrap';
  const bar=el('span','pbar');const g=el('i');g.style.cssText='width:'+(tot?ready/tot*100:0)+'%;background:'+(tot&&ready===tot?'var(--grn)':'var(--blue)');bar.append(g);
  const rb=el('button','btn','Rebuild');rb.className='btn sm';rb.title='Updates questions and material from the briefing, keeps your progress';rb.onclick=()=>createPlan(appId,idx);
  foot.append(bar,el('b','',ready+' of '+tot+' ready'),rb);
  dr.append(dh,board);if(more)dr.append(more);dr.append(foot);requestAnimationFrame(()=>upds.forEach(f=>f()));drawerFocus();
}
