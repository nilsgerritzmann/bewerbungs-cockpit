// Start application: Ordner im Google Drive des Nutzers, Kopien von Anschreiben und CV, Anpassung des Anschreibens, PDF. Textlogik in letter.js.
import { S } from '../core/state.js?v=1.3.97';
import { toast, today } from '../core/util.js?v=1.3.97';
import { el } from '../core/ui.js?v=1.3.97';
import { user } from '../core/user.js?v=1.3.97';
import { evAdd, renderStart, save } from './detail.js?v=1.3.97';
import { getSample } from '../core/bridge.js?v=1.3.97';
import { connectGoogle, googleStatus } from '../google.js?v=1.3.97';
import { D, loadDrive, outdated } from './drive.js?v=1.3.97';
import { countTab, menu, openViewer } from './files.js?v=1.3.97';
import { buildEdits, fileName, jobPlain, letterPrompt, parseAnswer, personIn, personOf, pickAddress, structure, toTarget } from './letter.js?v=1.3.97';

export const norm=x=>String(x||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document',PDF='application/pdf',MAX=9e6;
const docs=(tool,input)=>cockpit.google('Google Docs',tool,input);
const LIB=()=>S.db.doc('meta/letters');
async function library(){const s=await LIB().get(),d=s.exists?s.data():{};return{letters:Array.isArray(d.letters)?d.letters:[],cv:d.cv||null}}
const st=id=>{const s=S.starts.get(id);return s&&s.v===2&&s.letter?s:null}; // ohne letter gibt es nur den Ordner
const ui=id=>{if(!S.letterUi.has(id))S.letterUi.set(id,{stage:'',busy:'',err:'',vals:null});return S.letterUi.get(id)};
const paint=id=>{if(S.open===id){const a=S.apps.get(id);if(a)renderStart(a)}};

/* sofort lokal, die Rückmeldung vom Server kommt später */
export async function saveStart(id,patch,fresh){const next={...(fresh?{}:S.starts.get(id)||{}),...patch};await S.db.doc('starts/'+id).set(next);S.starts.set(id,next)}
const say=e=>{const c=e&&e.code;
  return c==='server_not_connected'||c==='needs_reauth'?'Google Docs is not connected. Connect it again and retry.'
    :c==='letter_gone'?'This file is no longer in your Google Drive. Pick another cover letter.'
    :c==='no_gemini_key'?'Add your Gemini key in the settings first.'
    :c==='rate_limited'?'Your free Gemini limit is used up for now. Try again later.'
    :c==='changed'?'The letter was edited while it was being written. Try again.'
    :/^gemini_5/.test(c)?'Gemini is not responding right now. Try again in a few minutes.'
    :'That did not work. Try again.'};
async function run(id,label,fn){const u=ui(id);if(u.busy)return;u.busy=label;u.err='';paint(id);
  try{await fn(u)}catch(e){console.warn('letter',e);u.err=e&&e.ui||say(e);if(e&&/^(server_not_connected|needs_reauth)$/.test(e.code))u.stage='connect'}
  u.busy='';paint(id)}
const uiErr=m=>Object.assign(new Error(m),{ui:m});

/* ---------- Schritte ---------- */
export const begin=id=>run(id,'Checking Google Docs',async u=>{
  const g=await googleStatus();if(!g.docs){u.stage='connect';return}
  u.lib=await library();u.stage=u.lib.letters.length?'form':'files'});
const b64=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=()=>no(uiErr('The file could not be read.'));r.readAsDataURL(f)});
const typeOf=f=>/\.docx$/i.test(f.name)||f.type===DOCX?DOCX:/\.pdf$/i.test(f.name)||f.type===PDF?PDF:'';
const addFiles=(id,letter,cv)=>run(id,'Uploading your files',async u=>{
  if(!letter&&!u.lib.letters.length)throw uiErr('Choose your cover letter first.');
  if(letter&&typeOf(letter)!==DOCX)throw uiErr('Your cover letter needs to be a Word file (docx).');
  if(cv&&!typeOf(cv))throw uiErr('Your CV needs to be a PDF or Word file.');
  if([letter,cv].some(f=>f&&f.size>MAX))throw uiErr('One of the files is larger than 9 MB.');
  const who=user.last||user.full,lib=u.lib;
  if(letter){const r=await docs('import_file',{kind:'letter',name:fileName(who,'','Cover letter',today),mime:DOCX,data:await b64(letter)});
    const s=structure(r.paras||[]);
    if(!s){docs('trash_file',{id:r.id}).catch(()=>{});throw uiErr('The app could not find a greeting, text and closing line in this file. Text boxes are a common reason. Try a simpler version of the letter.')}
    lib.letters=[{id:r.id,url:r.url,company:'',file:letter.name.slice(0,120),lang:s.lang,at:today},...lib.letters].slice(0,30);await LIB().set({letters:lib.letters,cv:lib.cv})}
  if(cv){const r=await docs('import_file',{kind:'cv',name:fileName(who,'','CV',today)+(typeOf(cv)===PDF?'.pdf':'.docx'),mime:typeOf(cv),data:await b64(cv)});
    lib.cv={id:r.id,url:r.url,file:cv.name.slice(0,120),at:today};await LIB().set({letters:lib.letters,cv:lib.cv})}
  u.stage='form';u.vals=u.fl=u.fc=null});

const start=id=>run(id,'Creating the folder and copies',async u=>{
  const a=S.apps.get(id),v=u.vals,src=u.lib.letters.find(l=>l.id===v.letter)||u.lib.letters[0],who=user.last||user.full;
  const addr=v.address.split('\n').map(x=>x.trim()).filter(Boolean);
  const r=await docs('start',{company:a.company,letterId:src.id,cvId:u.lib.cv&&u.lib.cv.id,letterName:fileName(who,a.company,'Cover letter',today),cvName:fileName(who,a.company,'CV',today)});
  await saveStart(id,{v:2,appId:id,company:a.company,status:'copied',at:today,src:src.id,folder:r.folder,letter:r.letter,cv:r.cv,lang:src.lang||'',why:v.why.trim(),address:addr,contact:v.contact.trim(),changes:[],warn:[],pdf:null},true);
  const p={lastMove:today,next:'Write the cover letter'};if(addr.length)p.address=addr;if(v.contact.trim()&&!a.contact)p.contact=v.contact.trim();
  if(a.phase==='merkliste'){p.phase='anschreiben';p.events=evAdd(a,'Application started')}
  p.docs=withDocs(a,[['CV',r.cv],['Folder',r.folder]]);
  await save(id,p);u.stage='';await write(id,u)});
const again=id=>run(id,'Writing the cover letter',u=>write(id,u));

/* Alte Einträge derselben Bewerbung ersetzen, von Hand hinzugefügte bleiben */
function withDocs(a,list){const add=list.filter(x=>x[1]&&x[1].url).map(([label,f])=>({label,url:f.url,note:f.name,auto:true}));const L=new Set(add.map(x=>x.label));return[...add,...(a.docs||[]).filter(d=>!(d.auto&&L.has(d.label)))]}

/* Anschrift über die Websuche des Servers, ohne KI. Ohne Treffer bleibt der Hinweis im Review. */
const findAddress=async a=>{try{const q=a.company+' '+(a.location||'');
  const r=await cockpit.google('Parallel Search','parallel_search',{objective:'Postal address (street, postcode, city) of the company '+q,queries:[a.company+' Impressum Anschrift',q+' Adresse'],maxResults:10,maxChars:14000});
  return pickAddress(r&&r.results,a.company,a.location)}catch(e){console.warn('address',e);return null}};

const TOOLONG='The letter is longer than one page, shorten it in Google Docs';
/* Ein Aufruf an Gemini. Erst wenn die Antwort geprüft ist, wird ins Dokument geschrieben. */
async function write(id,u){
  u.busy='Writing the cover letter';u.tried=true;paint(id);
  const a=S.apps.get(id),s=st(id),d=await docs('read_letter',{id:s.letter.id}),sx=structure(d.paras||[]);
  if(!sx)throw uiErr('The app could not find a greeting, text and closing line in the letter. Open it in Google Docs and check it.');
  const sample=await getSample();if(!sample)throw uiErr('Add your Gemini key in the settings first.');
  /* Steht im Feld kein Name, kennt ihn oft die gespeicherte Anzeige */
  const person=personOf(s.contact)?'':personIn(a.job,a.company);
  const o={name:user.full,profile:user.profil,company:a.company,position:a.position,location:a.location,contact:person||s.contact,contactFound:!!person,why:s.why,address:s.address,posting:a.job&&!a.job.missing?jobPlain(a.job):'',date:today,again:s.status!=='copied'};
  /* Neu schreiben: vom ursprünglichen Brief aus, sonst verliert der Text mit jedem Durchgang Einzelheiten */
  let base=null;if(o.again){const from=s.src||((await library()).letters.find(l=>l.file)||{}).id;
    if(from&&from!==s.letter.id)try{const b=structure((await docs('read_letter',{id:from})).paras||[]);if(b&&b.lang===sx.lang&&b.body.length===sx.body.length)base=b}catch(e){console.warn('source',e)}}
  if(base)o.srcBody=base.body.map(p=>p.text);
  const [r,found]=await Promise.all([sample(letterPrompt(base||sx,base?{...o,again:false}:o),{modelTier:'text',json:true}),s.address&&s.address.length?null:findAddress(a)]);o.found=found;
  let x;try{x=buildEdits(sx,base?toTarget(parseAnswer(r.text),base,sx):parseAnswer(r.text),o)}catch(e){throw uiErr('Gemini did not return a complete letter. Nothing was changed, try again.')}
  await docs('write_letter',{id:s.letter.id,revision:d.revision,edits:x.edits});
  await saveStart(id,{status:'review',changes:x.changes,warn:x.warn,...(x.address?{address:x.address}:{})});
  /* Immer eine Seite: Der Server entfernt leere Seiten und setzt den Brief bei Bedarf enger */
  u.busy='Fitting the letter on one page';paint(id);
  try{const f=await docs('fit_letter',{id:s.letter.id});if(f&&f.pages>1)await saveStart(id,{warn:[TOOLONG,...x.warn]})}catch(e){console.warn('one page',e);await saveStart(id,{warn:[...x.warn,'The app could not check the page count, make sure the letter fits on one page']})}
  /* Der Link kommt erst jetzt, vorher ist die Datei nur die Kopie des alten Briefs */
  await save(id,{next:'Review the cover letter',docs:withDocs(S.apps.get(id),[['Cover letter',s.letter],['CV',s.cv],['Folder',s.folder]]),...(x.address?{address:x.address}:{})});
  toast('Cover letter ready for review')}

/* Angaben nachtragen und den Brief neu schreiben, ohne neuen Ordner */
const redo=id=>run(id,'Writing the cover letter',async u=>{
  const v=u.redo,address=v.address.split('\n').map(x=>x.trim()).filter(Boolean);
  await saveStart(id,{why:v.why.trim(),contact:v.contact.trim(),address});u.stage='';u.redo=null;await write(id,u)});

export const makePdf=id=>run(id,'Creating the PDF',async()=>{
  const s=st(id),pdf=await docs('make_pdf',{id:s.letter.id,pdfId:s.pdf&&s.pdf.id});
  await saveStart(id,{status:'pdf',pdf:{...pdf,at:today}});
  /* Das geprüfte Anschreiben ist jetzt das aktuellste und dient der nächsten Bewerbung als Grundlage */
  const lib=await library(),a=S.apps.get(id);
  await LIB().set({cv:lib.cv,letters:[{id:s.letter.id,url:s.letter.url,company:a.company,file:'',lang:s.lang||'',at:today},...lib.letters.filter(l=>l.id!==s.letter.id)].slice(0,30)});
  await loadDrive(true);await save(id,{docs:withDocs(a,[['Cover letter PDF',pdf]]),...(['merkliste','anschreiben'].includes(a.phase)?{next:'Send the application'}:{})});toast(pdf.pages>1?'PDF saved, but it is longer than one page':'PDF saved in the folder')});

/* ---------- Ansicht ---------- */
const btn=(t,cls,fn)=>{const b=el('button','btn'+(cls?' '+cls:''),t);b.type='button';b.onclick=fn;return b};
const link=(t,url,cls)=>{const l=el('a','btn'+(cls?' '+cls:''),t);l.href=url;l.target='_blank';l.rel='noopener noreferrer';return l};
/* Höchstens drei Knöpfe (Nils, 23.12.2026), Seltenes steht im Menü neben der Überschrift. Den Ordner zeigt der Tab Documents. */
const head=(t,items)=>{const h=el('div','clhead');h.append(el('h2','',t),menu(items));return h};
/* Wurde der Brief nach dem PDF bearbeitet? Das weiß nur Google Drive, darum im Hintergrund nachsehen und nur bei einer Änderung neu zeichnen. */
const oldPdf=id=>{const s=st(id);return!!s&&s.status==='pdf'&&!!s.pdf&&outdated(id,D.data&&D.data.files.find(x=>x.id===s.pdf.id)||{})};
function look(id,ms){if(Date.now()-D.at<ms)return;const was=oldPdf(id),had=!!D.data;loadDrive().then(()=>{countTab(id);if(oldPdf(id)!==was||!!D.data!==had)paint(id)})}
const bar=(...k)=>{const b=el('div','clbar');b.append(...k.filter(Boolean));return b};
const field=(id,lab,node,hint)=>{node.id=id;const w=el('div'),l=el('label','lbl',lab);l.htmlFor=id;w.append(l,node);if(hint)w.append(el('div','note',hint));return w};
/* f: schon gewählte Datei, bleibt nach einer Fehlermeldung ausgewählt */
const file=(accept,f)=>{const i=el('input','fld clfile');i.type='file';i.accept=accept;if(f)try{const d=new DataTransfer();d.items.add(f);i.files=d.files}catch(e){}return i};

/* Zeichnet den Bereich in der Stelle. applied ist der vorhandene Knopf, mit dem man die Stelle weiterschiebt. */
export function letterPanel(a,box,applied){
  const id=a.id,u=ui(id),s=st(id);box.textContent='';
  const err=()=>{if(u.err){const e=el('div','note warn',u.err);e.setAttribute('role','alert');box.append(e)}};
  const note=t=>box.append(el('div','note',t));
  if(u.busy){box.append(el('h2','','Application'));const n=el('div','note clbusy',u.busy+'…');n.setAttribute('role','status');box.append(n);return}
  const back=btn('Cancel','',()=>{u.stage='';u.err='';paint(id)});
  if(u.stage==='connect'){box.append(el('h2','','Connect Google'));
    note('The folder, your cover letter and your CV live in your own Google Drive. The app only sees files it created there.');err();
    box.append(bar(btn('Connect Google','pri',async e=>{e.target.disabled=true;try{await connectGoogle()}catch(x){u.err='Could not open Google. Try again.';paint(id)}}),back));return}
  if(u.stage==='files'){const has=u.lib.letters.length;box.append(el('h2','',has?'Replace your files':'Add your documents'));
    note(has?'Upload a newer version of one or both files.':'Upload your latest cover letter and CV once. After that the app always starts from the newest one.');
    const l=file('.docx',u.fl),c=file('.pdf,.docx',u.fc);box.append(field('clL','Cover letter, Word file',l),field('clC','CV, PDF or Word file (optional)',c));err();
    box.append(bar(btn('Upload','pri',()=>{u.fl=l.files[0];u.fc=c.files[0];addFiles(id,u.fl,u.fc)}),has?btn('Back','',()=>{u.stage='form';u.err='';paint(id)}):back));return}
  if(u.stage==='redo'&&s){
    const v=u.redo=u.redo||{why:s.why||'',contact:s.contact||a.contact||personIn(a.job,a.company),address:(s.address||[]).join('\n')};
    box.append(el('h2','','Rewrite the cover letter'));note('This replaces the text in Google Docs, including your own edits.');
    const w=el('textarea','fld');w.rows=3;w.maxLength=800;w.value=v.why;w.placeholder='One honest sentence is enough';w.oninput=()=>{v.why=w.value};
    const co=el('input','fld');co.type='text';co.maxLength=200;co.value=v.contact;co.placeholder='Frau Weber or Ms Weber';co.oninput=()=>{v.contact=co.value};
    const ad=el('textarea','fld');ad.rows=3;ad.maxLength=400;ad.value=v.address;ad.placeholder='Company\nStreet and number\nPostcode and city';ad.oninput=()=>{v.address=ad.value};
    box.append(field('clW','Why this company (optional)',w),field('clK','Contact person (optional)',co),field('clA','Company address (optional)',ad,'If empty, the app searches for it'));err();
    box.append(bar(btn('Rewrite','pri',()=>redo(id)),btn('Cancel','',()=>{u.stage='';u.err='';u.redo=null;paint(id)})));return}
  if(u.stage==='form'){
    const v=u.vals=u.vals||{letter:u.lib.letters[0].id,address:(a.address||[]).join('\n'),contact:a.contact||personIn(a.job,a.company),why:''};
    box.append(el('h2','','Start application'));
    const sel=el('select','fld');u.lib.letters.forEach(l=>{const o=el('option','',(l.company||l.file||'Uploaded letter')+', '+(l.lang==='en'?'English':'German')+', '+new Date(l.at).toLocaleDateString('en-GB'));o.value=l.id;sel.append(o)});sel.value=v.letter;sel.onchange=()=>{v.letter=sel.value};
    const w=el('textarea','fld');w.rows=3;w.maxLength=800;w.value=v.why;w.placeholder='One honest sentence is enough';w.oninput=()=>{v.why=w.value};
    const ad=el('textarea','fld');ad.rows=3;ad.maxLength=400;ad.value=v.address;ad.placeholder='Company\nStreet and number\nPostcode and city';ad.oninput=()=>{v.address=ad.value};
    const co=el('input','fld');co.type='text';co.maxLength=200;co.value=v.contact;co.placeholder='Frau Weber or Ms Weber';co.oninput=()=>{v.contact=co.value};
    box.append(field('clS','Based on',sel),field('clW','Why this company (optional)',w),field('clK','Contact person (optional)',co),field('clA','Company address (optional)',ad,'If empty, the app takes it from the job ad or searches for it'));
    note('CV '+(u.lib.cv?u.lib.cv.file+', copied unchanged':'not added yet'));err();
    box.append(bar(btn('Create cover letter','pri',()=>start(id)),btn('Replace files','',()=>{u.stage='files';u.err='';paint(id)}),back));return}
  if(!s){box.append(el('h2','','Application'));note('The app creates a folder for '+a.company+' and adapts your latest cover letter to this job. Already sent it? Mark it as applied.');err();
    box.append(bar(btn('Start application','pri',()=>begin(id)),applied));return}
  if(s.status==='copied'){
    /* Seite während des Schreibens geschlossen: einmal von selbst weitermachen */
    if(!u.tried&&!u.err){u.tried=true;setTimeout(()=>again(id))}
    box.append(el('h2','','Cover letter'));note('Not adapted yet. The file in the folder is still a copy of your old letter.');err();
    box.append(bar(btn('Write cover letter','pri',()=>again(id)),applied));return}
  /* Review und PDF */
  const done=s.status==='pdf',old=done&&oldPdf(id),create=()=>makePdf(id),open=()=>openViewer(id,s.pdf.id);
  if(done)look(id,15000);
  /* Ohne Liste aus Google Drive ist unklar, ob das PDF aktuell ist, dann bleibt "Update PDF" im Menü */
  box.append(head('Cover letter',[old&&['Open PDF',open],done&&!old&&!D.data&&['Update PDF',create],['Rewrite',()=>{u.stage='redo';u.err='';paint(id)}]]));
  note(!done?'Read it and edit it in Google Docs. Then create the PDF.':s.pdf.pages>1?TOOLONG+' and update the PDF.':old?'You edited the letter after creating the PDF. Update it before you send it.':'The PDF is ready to send.');
  if((s.warn||[]).length&&!done){const w=el('div','clwarn');w.append(el('div','lbl','Check before you send it'));const ul=el('ul');s.warn.forEach(t=>ul.append(el('li','',t)));w.append(ul);box.append(w)}
  err();
  const edit=link('Edit',s.letter.url,done?'':'pri');edit.title='Opens Google Docs';
  box.append(done?bar(old?btn('Update PDF','pri',create):btn('Open PDF','pri',open),edit,applied):bar(edit,btn('Create PDF','',create),applied));
  if((s.changes||[]).length){const d=el('details','clch');d.open=!!u.open;d.ontoggle=()=>{u.open=d.open};d.append(el('summary','','What changed'));
    s.changes.forEach(c=>{const r=el('div','clrow');r.append(el('div','lbl',c.label));const g=el('div','clg'),b=el('div','clold'),n=el('div','clnew');b.append(el('span','note','Before'),el('div','',c.before||'Empty'));n.append(el('span','note','Now'),el('div','',c.after||'Removed'));g.append(b,n);r.append(g);d.append(r)});box.append(d)}
}

/* Start: initCoverletter */
export function initCoverletter(){S.letterUi=new Map();
  /* Zurück aus Google Docs: gleich prüfen, ob das PDF noch aktuell ist */
  const back=()=>{const id=S.open,s=id&&st(id);if(s&&s.status==='pdf'&&document.visibilityState==='visible'&&document.getElementById('stP'))look(id,3000)};
  document.addEventListener('visibilitychange',back);window.addEventListener('focus',back)}
