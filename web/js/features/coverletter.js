// Start application: Ordner der Bewerbung, Kopie des Anschreibens oder unsere Vorlage, Anpassung an die Stelle, PDF. Die Dateien liegen bei uns (ownfiles.js), ältere Bewerbungen in Google Drive. Alles in einem Lauf, der ohne offenes Fenster weitergeht.
// Textlogik in letter.js, Fortschritt in progress.js, Leseansicht in files.js, eigene Dateien in basefiles.js.
import { S } from '../core/state.js?v=1.3.205';
import { toast, today } from '../core/util.js?v=1.3.205';
import { closeDetail, dialog, el } from '../core/ui.js?v=1.3.205';
import { user } from '../core/user.js?v=1.3.205';
import { evAdd, renderStart, save } from './detail.js?v=1.3.205';
import { getSample, tagged } from '../core/bridge.js?v=1.3.205';
import { used } from '../track.js?v=1.3.205';
import { supabase } from '../db.js?v=1.3.205';
import { connectGoogle } from '../google.js?v=1.3.205';
import { LIB, NOCV, TEMPLATE, fileRow, fromText, isTpl, library, takeOver, templates, tplSelect, usable, withDirs } from './basefiles.js?v=1.3.205';
import { D, isAuth, loadDrive, when } from './drive.js?v=1.3.205';
import { fileTool as docs, isOwn } from './ownfiles.js?v=1.3.205';
import { moveApp } from './drag.js?v=1.3.205';
import { renderAll } from './dashboard.js?v=1.3.205';
import { renderSteps } from './steps.js?v=1.3.205';
import { openViewer } from './files.js?v=1.3.205';
import { bar, countText, newRun, paintRuns, STEPS } from './progress.js?v=1.3.205';
import { compose } from './letteragent.js?v=1.3.205';
import { adapt, canAdapt } from './letteradapt.js?v=1.3.205';
import { aboutOf, clash, pickTpl } from './lettertpl.js?v=1.3.205';
import { companyWeb, cvText } from './letterfacts.js?v=1.3.205';
import { buildEdits, fileName, jobPlain, letterPrompt, parseAnswer, personIn, personOf, pickAddress, postingLang, structure, toTarget } from './letter.js?v=1.3.205';

export const norm=x=>String(x||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const PRE=['merkliste','anschreiben'];
const st=id=>{const s=S.starts.get(id);return s&&s.v===2&&s.letter?s:null}; // ohne letter gibt es nur den Ordner
/* run: laufende Schritte, err und act: letzter Fehler mit Knopf, ready: Meldung "fertig", upd: PDF wird erneuert, why: Text im Feld, tpl: selbst gewählte Vorlage */
export const ui=id=>{if(!S.letterUi.has(id))S.letterUi.set(id,{run:null,err:'',act:null,ready:false,hide:false,upd:false,updErr:null,why:'',tpl:''});return S.letterUi.get(id)};
export const openReview=id=>{ui(id).ready=false;paintRuns(openReview);openViewer(id,'letter')};
const paint=id=>{if(S.open===id){const a=S.apps.get(id);if(a)renderStart(a)}paintRuns(openReview);renderSteps()};

/* sofort lokal, die Rückmeldung vom Server kommt später */
export async function saveStart(id,patch,fresh){const next={...(fresh?{}:S.starts.get(id)||{}),...patch};await S.db.doc('starts/'+id).set(next);S.starts.set(id,next)}
async function saveApp(id,patch){const a=S.apps.get(id);if(a){S.apps.set(id,{...a,...patch});renderAll()}await save(id,patch)}
const uiErr=m=>Object.assign(new Error(m),{ui:m}),coded=code=>Object.assign(new Error(code),{code});

/* ---------- Lauf ---------- */
/* Nächster Abschnitt des Laufs (folder, write, fit, pdf) */
function phase(id,k){const r=ui(id).run;if(!r)return;const i=r.list.indexOf(k);if(i<0)return;Object.assign(r,{i,part:0,to:1,text:STEPS[k][0],at:Date.now()});paint(id)}
/* Zwischenstand innerhalb des Abschnitts, beliebig oft: Text und Anteil von 0 bis 1. to ist der Anteil, mit dem der nächste Zwischenstand beginnt. */
export function step(id,text,part=0,to=1){const r=ui(id).run;if(!r)return;Object.assign(r,{text,part,to,at:Date.now()});paint(id)}

/* Der Grund in einem Satz und der eine Knopf, der weiterhilft */
function reason(id,e,opts){
  const c=e&&e.code,retry=['Try again',()=>go(id,opts)];
  const [err,[label,fn]]=isAuth(e)?['Google is not connected',['Connect',()=>connect(id)]]
    :c==='letter_gone'?['This cover letter was deleted',['Start again',()=>go(id,{fresh:true})]]
    :c==='pdf_limit'?['The daily limit for PDFs is reached, try again tomorrow',retry]
    :c==='pdf_off'||c==='pdf_failed'?['The PDF could not be created',retry]
    :c==='no_gemini_key'?['AI is not available right now',retry]
    :c==='ai_limit'||c==='ai_locked'?[e.message,retry]
    :c==='rate_limited'?['The Gemini limit is reached for now',retry]
    :c==='changed'?['The letter was edited while it was being written',retry]
    :/^gemini_5/.test(c)?['Gemini is not responding',retry]
    :[e&&e.ui||'That did not work',retry];
  return{err,act:{label,fn}}}
async function connect(id){
  try{sessionStorage.setItem('letterStart',JSON.stringify({id,why:ui(id).why,tpl:ui(id).tpl}))}catch(e){}
  try{await connectGoogle(['docs'],true)}catch(e){toast('Could not open Google. Try again')}}

/* Merkt in diesem Tab, was er selbst schreibt. Nach dem Neuladen geht es dann sofort weiter, ein anderes Gerät wartet ab. */
const mine=(id,on)=>{try{if(on===undefined)return sessionStorage.getItem('letterRun:'+id)==='1';on?sessionStorage.setItem('letterRun:'+id,'1'):sessionStorage.removeItem('letterRun:'+id)}catch(e){return false}};
const LEASE=240000,elsewhere=(id,s)=>s.status==='copied'&&!!s.busyAt&&!mine(id)&&Date.now()-s.busyAt<LEASE;

/* Alles, was noch fehlt, in einem Durchgang. fresh: neuer Ordnerstand, rewrite: Text neu schreiben, wish: was sich ändern soll. */
export async function go(id,opts={}){
  const u=ui(id);if(u.run)return;
  let s=opts.fresh?null:st(id);const list=!s?['folder','write','fit','pdf']:opts.rewrite||s.status==='copied'?['write','fit','pdf']:['pdf'];
  Object.assign(u,{run:newRun(list),err:'',act:null,ready:false,hide:false,updErr:null});paint(id);
  try{
    if(!s){await makeCopies(id);opts={...opts,fresh:false};s=st(id)}
    if(list.includes('write')){mine(id,true);if(s.status==='copied')await saveStart(id,{busyAt:Date.now()});phase(id,'write');await write(id,opts.rewrite&&opts.wish);opts={}}
    phase(id,'pdf');await pdfNow(id);u.ready=true}
  catch(e){console.warn('letter',e);Object.assign(u,reason(id,e,opts));const x=st(id);if(x&&x.busyAt)saveStart(id,{busyAt:0}).catch(()=>{})}
  mine(id,false);u.run=null;paint(id);if(D.view)D.view()}

/* Welche Vorlage zur Stelle passt. mine: der Nutzer hat selbst gewählt. */
async function bestTpl(id,lib){
  const list=templates(lib),u=ui(id);if(list.some(t=>t.id===u.tpl))return{id:u.tpl,mine:true};
  if(list.length<2)return{id:list.length?list[0].id:''};const a=S.apps.get(id),full=templates(await withDirs(lib));return pickTpl(full,a,postingLang(a.job))}
const hasCv=()=>!!String((S.profile||{}).text||'').trim();
/* Kopfzeile unserer Vorlage: was die App sicher weiß. Straße und Telefon ergänzt der Nutzer in der Leseansicht einmal. */
async function myHead(){let mail='';try{mail=(await supabase.auth.getSession()).data.session.user.email||''}catch(e){}return{name:user.full,city:user.city,contact:[user.city,mail].filter(Boolean).join(', ')||user.full}}
async function makeCopies(id){
  const a=S.apps.get(id),who=user.last||user.full,lib=await usable(),why=ui(id).why.trim();let r=null,src=null,cv=lib.cv;
  if(cv&&!isOwn(cv.id))try{cv=await takeOver('cv',cv)}catch(e){console.warn('cv',e);cv=null}
  const name=fileName(who,a.company,'Cover letter',today),begin=x=>docs('start',{company:a.company,cvId:cv&&cv.id,letterName:name,...x});
  /* Grundlage ist die gewählte oder passendste Vorlage. Ist sie gelöscht, gilt das nächste Anschreiben, ohne eines unsere Vorlage. */
  const want=(await bestTpl(id,lib)).id,order=[...lib.letters.filter(l=>l.id===want),...lib.letters.filter(l=>l.id!==want)];
  for(let l of order.slice(0,5)){try{if(!isOwn(l.id))l=await takeOver('letter',l);r=await begin({letterId:l.id});src=l;break}catch(e){if(!/^(letter|file)_gone$/.test(e.code))throw e}}
  if(!r){if(!hasCv())throw uiErr('Add your CV first, the letter builds on it');src={id:'',lang:postingLang(a.job)};r=await begin({blank:{...await myHead(),lang:src.lang}})}
  await saveStart(id,{v:2,appId:id,company:a.company,status:'copied',busyAt:Date.now(),at:today,src:src.id,blank:!src.id,folder:r.folder,letter:r.letter,cv:r.cv,lang:src.lang||'',why,address:Array.isArray(a.address)?a.address:[],contact:a.contact||'',changes:[],warn:[],pdf:null},true);
  const p={...(PRE.includes(a.phase)?{lastMove:today,next:'Writing the cover letter'}:{}),docs:withDocs(a,isOwn(r.folder.id)?[]:[['CV',r.cv],['Folder',r.folder]])};
  if(a.phase==='merkliste'){p.phase='anschreiben';p.events=evAdd(a,'Application started');if(S.mTab==='merkliste')S.mTab='active'} // am Handy folgt die Liste der Stelle
  await saveApp(id,p)}

/* Alte Einträge derselben Bewerbung ersetzen, von Hand hinzugefügte bleiben */
function withDocs(a,list){const add=list.filter(x=>x[1]&&x[1].url).map(([label,f])=>({label,url:f.url,note:f.name,auto:true}));const L=new Set(add.map(x=>x.label));return[...add,...(a.docs||[]).filter(d=>!(d.auto&&L.has(d.label)))]}

/* Anschrift über die Websuche des Servers, ohne KI. Ohne Treffer bleibt der Hinweis im Review. */
const findAddress=async a=>{try{const q=a.company+' '+(a.location||'');
  const r=await cockpit.google('Parallel Search','parallel_search',{objective:'Postal address (street, postcode, city) of the company '+q,queries:[a.company+' Impressum Anschrift',q+' Adresse'],maxResults:10,maxChars:14000});
  return pickAddress(r&&r.results,a.company,a.location)}catch(e){console.warn('address',e);return null}};

const TOOLONG='The letter is longer than one page, shorten the text';
/* Material sammeln, schreiben lassen, prüfen. Erst wenn die Antwort geprüft ist, wird ins Dokument geschrieben. */
async function write(id,wish){
  const a=S.apps.get(id),s=st(id),d=await docs('read_letter',{id:s.letter.id}),sx=structure(d.paras||[]);
  if(!sx)throw uiErr('The app could not read this letter');
  const sample=tagged(await getSample(),{kind:'letter',job:id});if(!sample)throw coded('no_gemini_key');
  /* Steht im Feld kein Name, kennt ihn oft die gespeicherte Anzeige */
  const person=personOf(s.contact)?'':personIn(a.job,a.company);
  const o={name:user.full,profile:user.profil,goal:String((S.profile||{}).goal||'').trim(),company:a.company,position:a.position,location:a.location,contact:person||s.contact,contactFound:!!person,why:s.why,address:s.address,posting:a.job&&!a.job.missing?jobPlain(a.job):'',date:today,again:s.status!=='copied',wish,blank:!!s.blank&&!wish};
  if(o.blank&&!hasCv())throw uiErr('Add your CV first, the letter builds on it');
  /* Neu schreiben ohne Wunsch: vom ursprünglichen Brief aus, sonst verliert der Text mit jedem Durchgang Einzelheiten. Ein Wunsch meint den jetzigen Text. */
  let base=null;if(o.again&&!wish&&!o.blank){const from=s.src||((await library()).letters.find(l=>l.file)||{}).id;
    if(from&&from!==s.letter.id)try{const b=structure((await docs('read_letter',{id:from})).paras||[]);if(b&&b.lang===sx.lang&&b.body.length===sx.body.length)base=b}catch(e){console.warn('source',e)}}
  const src=base||sx,lib=await library(),up=lib.letters.find(l=>l.id===s.src&&isTpl(l))||lib.letters.find(l=>isTpl(l)&&(!l.lang||l.lang===sx.lang));
  /* Der hochgeladene Brief ist die Quelle für Fakten. Kopien davon verlieren mit jeder Bewerbung Einzelheiten. */
  const orig=async()=>{if(o.blank||!up||up.id===s.src||up.id===s.letter.id)return'';try{const b=structure((await docs('read_letter',{id:up.id})).paras||[]);return b?b.body.map(p=>p.text).join('\n'):''}catch(e){console.warn('original',e);return''}};
  if(!wish)step(id,'Reading your CV and the company website',0,.05);
  const [cv,web,original,found]=await Promise.all([cvText(s.cv||lib.cv),wish?[]:companyWeb(a),wish?'':orig(),wish||s.address&&s.address.length?null:findAddress(a)]);
  Object.assign(o,{cv,web,original,found,srcBody:o.blank?[]:src.body.map(p=>p.text),clash:!o.blank&&clash(aboutOf(src),a)});
  /* Ein Wunsch ändert gezielt eine Stelle, dafür reicht ein Aufruf. Sonst schreibt der Agent in mehreren Schritten. */
  const po=base?{...o,again:false}:o,job={sample,st:src,o:po,step:async(t,part,to)=>{step(id,t,part,to);if(s.status==='copied')await saveStart(id,{busyAt:Date.now()}).catch(()=>{})}};
  /* Mit eigenem Brief bleiben dessen Sätze stehen, nur was an der alten Stelle hängt, wird getauscht. Klappt das nicht, schreibt der Agent. */
  const kept=!wish&&!o.blank&&canAdapt(src)?await adapt(job):null;
  const r=wish?{ans:parseAnswer((await sample(letterPrompt(src,po),{modelTier:'text',json:true,raw:true})).text),notes:[]}
    :kept&&kept.ans?kept:await compose(job);
  if(r.log)console.info('letter agent',r.log);
  let x;try{x=buildEdits(sx,base?toTarget(r.ans,base,sx):r.ans,o)}catch(e){throw uiErr('Gemini did not finish the letter')}
  x.warn=[...(o.blank?['Add your street and phone number to your contact details']:[]),...r.notes,...x.warn];
  await docs('write_letter',{id:s.letter.id,revision:d.revision,edits:x.edits});
  /* Ein Wunsch ändert nur den Text, Hinweise zum Kopf des Briefs gelten weiter */
  if(wish)x.warn=[...(s.warn||[]).filter(t=>/address|contact (person|details)|subject line|reference line|similar font/i.test(t)),...x.warn];
  await saveStart(id,{status:'review',busyAt:0,got:'',changes:x.changes,warn:x.warn,...(x.address?{address:x.address}:{})});
  /* Immer eine Seite: Der Server entfernt leere Seiten und setzt den Brief bei Bedarf enger */
  phase(id,'fit');
  try{const f=await docs('fit_letter',{id:s.letter.id});if(f&&f.fonts&&f.fonts.length&&!wish)x.warn.push('The PDF shows '+f.fonts.slice(0,2).join(' and ')+' in a similar font, the Word file keeps it');await saveStart(id,{warn:f&&f.pages>1?[TOOLONG,...x.warn]:x.warn})}catch(e){console.warn('one page',e);await saveStart(id,{warn:[...x.warn,'The app could not check the page count, make sure the letter fits on one page']})}
  /* Der Link kommt erst jetzt, vorher ist die Datei nur die Kopie des alten Briefs */
  await saveApp(id,{...(PRE.includes(a.phase)?{next:'Review the cover letter'}:{}),docs:withDocs(S.apps.get(id),isOwn(s.letter.id)?[]:[['Cover letter',s.letter],['CV',s.cv],['Folder',s.folder]]),...(x.address?{address:x.address}:{})})}

/* PDF aus dem jetzigen Stand, ein vorhandenes wird ersetzt */
async function pdfNow(id){
  const s=st(id),pdf=await docs('make_pdf',{id:s.letter.id,pdfId:s.pdf&&s.pdf.id}),warn=(s.warn||[]).filter(t=>t!==TOOLONG);
  used('PDF created');
  await saveStart(id,{status:'pdf',pdf:{...pdf,at:today},warn:pdf.pages>1?[TOOLONG,...warn]:warn});
  await loadDrive(true);if(!isOwn(pdf.id))await saveApp(id,{docs:withDocs(S.apps.get(id),[['Cover letter PDF',pdf]])})}
/* Heruntergeladen: Das geprüfte Anschreiben dient der nächsten Bewerbung als Grundlage, offen ist nur noch das Verschicken */
export async function markGot(id){
  const s=st(id),a=S.apps.get(id);if(!s||!a||!PRE.includes(a.phase))return;
  try{await saveStart(id,{got:today});await saveApp(id,{next:'Send the application'});const lib=await library();
    await LIB().set({cv:lib.cv,letters:[{id:s.letter.id,url:s.letter.url,company:a.company,file:'',lang:s.lang||'',at:today},...lib.letters.filter(l=>l.id!==s.letter.id)].slice(0,30)})}catch(e){console.warn('got',e)}}
/* Nach Änderungen am Text oder wenn das PDF fehlt. Läuft still, die Leseansicht zeigt den Stand. */
export async function refreshPdf(id){
  const u=ui(id);if(u.run)return;if(u.upd)return u.upd;
  let done;u.upd=new Promise(r=>{done=r});u.updErr=null;if(D.view)D.view();
  try{await pdfNow(id)}catch(e){console.warn('pdf',e);u.updErr=e}
  u.upd=false;done();if(D.view)D.view()}

/* ---------- Start, Neu schreiben ---------- */
export function begin(id){if(ui(id).run)return;if(S.open===id)closeDetail();return go(id)}
const btn=(t,cls,fn)=>{const b=el('button','btn'+(cls?' '+cls:''),t);b.type='button';b.onclick=fn;return b};

export async function openRewrite(id){
  const s=st(id),u=ui(id);let list=[];try{list=templates(await withDirs(await usable()))}catch(e){console.warn('library',e)}
  const now=list.some(t=>t.id===s.src)?s.src:'';let tpl=now;
  const w=el('textarea','fld'),f=el('label','stf');w.rows=4;w.maxLength=800;w.placeholder='For example shorter, or more about my internship';f.append(el('span','stfl','What should change'),w);
  const {body}=dialog('Rewrite the cover letter',(S.apps.get(id)||{}).company||'',btn('Cancel','',()=>openViewer(id,'letter')),btn('Rewrite','pri',()=>{const wish=w.value.trim();closeDetail();if(tpl!==now)restart(id,tpl);else go(id,{rewrite:true,wish})}));
  /* Eine andere Vorlage heißt neu anfangen, ein Wunsch zum jetzigen Text passt dann nicht */
  if(list.length>1||list.length&&!now){const l=el('label','stf'),sel=tplSelect(now?list:[{id:'',dir:'Current letter'},...list],now,v=>{tpl=v;f.hidden=tpl!==now});l.append(el('span','stfl','Template'),sel);body.append(l)}
  body.append(f,el('p','note stlead','Replaces the text of the letter, including your own edits'));setTimeout(()=>w.focus(),30)}

/* Von einer anderen Vorlage neu. Der bisherige Brief geht erst weg, wenn der neue fertig ist. */
async function restart(id,tpl){
  const s=st(id),u=ui(id),old=[s.letter.id,s.pdf&&s.pdf.id].filter(isOwn);Object.assign(u,{tpl,why:s.why||''});await go(id,{fresh:true});
  if(!u.err&&st(id).letter.id!==s.letter.id){for(const x of old)await docs('trash_file',{id:x}).catch(e=>console.warn('old letter',e));loadDrive(true)}}

/* ---------- Karte in der Stelle ---------- */
export function letterPanel(a,box){
  const id=a.id,u=ui(id),s=st(id);box.textContent='';
  const line=(h,note,...k)=>{const r=el('div','clline'),t=el('div','cltx'),b=el('div','clbar');t.append(el('h2','',h),typeof note==='string'?el('div','note',note):note);b.append(...k);r.append(t,b);box.append(r)};
  if(u.run){const r=el('div','clline'),t=el('div','cltx'),n=el('div','note',u.run.text);n.setAttribute('role','status');t.append(el('h2','','Application'),n);r.append(t,el('span','note',countText(u.run)));box.append(r,bar(id));return}
  if(u.err){const n=el('div','note warn',u.err);n.setAttribute('role','alert');line('Application',n,btn(u.act.label,'pri',async e=>{const b=e.target;b.disabled=true;await u.act.fn();b.disabled=false}));return}
  if(!s){
    const w=el('textarea','fld'),l=el('label','lbl','Why this company (optional)'),f=el('div'),b=btn('Start application','pri',()=>begin(id)),r=el('div','clbar'),files=el('div','clfiles');
    w.id='clW';l.htmlFor='clW';w.rows=2;w.maxLength=800;w.value=u.why;w.placeholder='One honest sentence is enough';w.oninput=()=>{u.why=w.value};
    /* Worauf der Brief aufbaut: das eigene Anschreiben oder unsere Vorlage. Der CV fehlt nur, solange es noch keinen gibt. */
    const draw=()=>{files.textContent='';const lib=S.lib,own=lib&&lib.letters.length;b.disabled=!lib||!own&&!hasCv();if(!lib)return;
      const list=templates(lib);
      if(list.length<2)files.append(fileRow('letter',lib,TEMPLATE,draw));
      else{const r=el('div','strow'),t=el('div','strt'),e=el('div','stend'),n=el('div','note','Looking for the best match');t.append(el('div','stt','Template'),n);r.append(t,e);files.append(r);
        bestTpl(id,lib).then(async b=>{const full=templates(await withDirs(lib));lib.letters=lib.letters.map(l=>full.find(x=>x.id===l.id)||l);const say=(v,x)=>{n.textContent=(x.mine?'Your choice':x.hit?'Fits this job best':'None is close to this job, so more of the text will change')+', '+fromText(full.find(y=>y.id===v))};
          say(b.id,b);e.replaceChildren(tplSelect(full,b.id,v=>{u.tpl=v;say(v,{mine:true})}))},x=>console.warn('template',x))}
      if(!lib.cv)files.append(fileRow('cv',lib,hasCv()?{...NOCV,note:'Word or PDF file, to send along with the letter'}:NOCV,draw))};
    draw();usable().then(x=>{S.lib=x;if(files.isConnected)draw()},e=>{console.warn('library',e);S.lib=S.lib||{letters:[],cv:null};if(files.isConnected)draw()});
    f.append(l,w);r.append(b);box.append(el('h2','','Application'),f,files,r);return}
  if(s.status==='copied'){
    if(elsewhere(id,s)){line('Application','Writing the cover letter in another window');return}
    line('Application','The cover letter is not finished yet',btn('Continue','pri',()=>go(id)));return}
  if(s.got){line('Did you send it?','You downloaded your documents. Mark the job as applied once they are sent',btn('Review','',()=>openReview(id)),btn('Yes, applied','pri',e=>{e.target.disabled=true;closeDetail();moveApp(id,'beworben')}));return}
  const f=D.data&&s.pdf&&D.data.files.find(x=>x.id===s.pdf.id);
  line('Cover letter ready',f?when(f.modified):'Read it, then download and apply',btn('Review','pri',()=>openReview(id)))}

/* ---------- Start ---------- */
/* Seite während des Schreibens geschlossen: beim nächsten Öffnen von selbst weitermachen. Schreibt gerade ein anderes Gerät, erst nach dessen Frist. */
export function resumeLetters(){
  if(!S.appsInit||!S.profile||!S.startsReady)return setTimeout(resumeLetters,1000);
  for(const [id,s] of S.starts){const a=S.apps.get(id);if(!st(id)||s.status!=='copied'||!s.busyAt||!a||!PRE.includes(a.phase))continue;
    const next=()=>{const x=st(id);if(!x||x.status!=='copied'||!x.busyAt||ui(id).run)return;if(elsewhere(id,x))setTimeout(next,Math.max(1000,LEASE-(Date.now()-x.busyAt)+500));else go(id)};next()}
  /* Zurück von der Google-Anmeldung: dort weiter, wo der Start stehen blieb */
  let back=null;try{back=JSON.parse(sessionStorage.getItem('letterStart'));sessionStorage.removeItem('letterStart')}catch(e){}
  if(back&&S.apps.has(back.id)&&!document.querySelector('.scrim.on')){const u=ui(back.id);u.why=back.why||'';u.tpl=back.tpl||'';if(st(back.id))go(back.id)}}

/* Start: initCoverletter */
export function initCoverletter(){S.letterUi=new Map()}
