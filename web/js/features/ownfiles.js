// Dateien der Nutzer in unserem Speicher (Supabase Storage, Bucket files) mit denselben Werkzeugen wie früher Google Docs.
// Zu jeder Datei gibt es ein Dokument files/<id>: kind, name, mime, folder, path, size, modified. Anschreiben zusätzlich ai (Fassung der App), level (wie eng das PDF gesetzt ist).
// Jede neue Fassung bekommt einen neuen Pfad, sonst liefert der Zwischenspeicher von Supabase die alte.
// Dateien aus der Zeit mit Google Drive behalten ihre Drive-id und laufen weiter über den Server.
import { supabase } from '../db.js?v=1.3.169';
import { S } from '../core/state.js?v=1.3.169';
import { makePdf } from '../google.js?v=1.3.169';
import { accept, edit, fit, moved, openDocx, packDocx, pdfFonts, plainLines } from './docx.js?v=1.3.169';

export const PDF='application/pdf',DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document',MAX=5242880;
const MINE='own-mine',DAY=864e5,LEVELS=5;
export const isOwn=id=>String(id||'').startsWith('own-');
const err=(code,message,ui)=>Object.assign(new Error(message||code),{code,...(ui?{ui}:{})});
const nid=()=>'own-'+crypto.randomUUID(),iso=()=>new Date().toISOString();
export const b64=b=>{let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(s)};
export const unb64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
export const bytesOf=async x=>new Uint8Array(await x.arrayBuffer());

/* ---------- Speicher ---------- */
const box=()=>supabase.storage.from('files');
async function put(bytes,mime){
  const {data}=await supabase.auth.getSession(),uid=data.session&&data.session.user.id;if(!uid)throw err('not_signed_in');
  if(bytes.length>MAX)throw err('too_large','','The file is larger than 5 MB');
  const path=uid+'/'+crypto.randomUUID()+(mime===PDF?'.pdf':'.docx'),{error}=await box().upload(path,new Blob([bytes],{type:mime}),{contentType:mime});
  if(error)throw /row-level security|exceeded|quota/i.test(error.message)?err('full',error.message,'Your file space is full, delete old files first'):err('tool_error',error.message);
  return path}
async function get(path){const {data,error}=await box().download(path);if(error)throw err(/not.?found|400|404/i.test(error.message+' '+(error.status||error.statusCode||''))?'file_gone':'tool_error',error.message);return bytesOf(data)}
const drop=paths=>{const l=[...new Set(paths.filter(Boolean))];return l.length?box().remove(l).then(r=>{if(r.error)console.warn('files',r.error.message)},e=>console.warn('files',e)):Promise.resolve()};
const ref=id=>S.db.doc('files/'+id);
async function rec(id,code='file_gone'){const s=await ref(id).get(),r=s.exists?s.data():null;if(!r||r.gone)throw err(code);return r}
const save=async(id,r)=>{await ref(id).set(r);return r};
const view=(id,r)=>({id,name:r.name,url:'',mime:r.mime,modified:r.modified,folder:r.folder,rev:r.path,...(r.of?{of:r.of}:{}),...(r.ai?{ai:r.ai}:{})});
async function all(){const s=await S.db.collection('files').get();return s.docs.map(d=>[d.id,d.data()])}
const clean=n=>String(n||'').replace(/[/\\\u0000-\u001f]+/g,' ').trim().slice(0,180)||'File';
const withEnd=(n,mime)=>clean(n).replace(/\.(pdf|docx)$/i,'')+(mime===PDF?'.pdf':'.docx');
async function add(name,mime,bytes,folder,more={}){const id=nid(),r={kind:'file',name:withEnd(name,mime),mime,folder,path:await put(bytes,mime),size:bytes.length,modified:iso(),...more};await save(id,r);return[id,r]}
async function folderFor(name,list){
  const n=clean(name),hit=(list||await all()).find(([,r])=>r.kind==='folder'&&!r.gone&&r.name===n);if(hit)return{id:hit[0],name:n,url:''};
  const id=nid();await save(id,{kind:'folder',name:n,modified:iso()});return{id,name:n,url:''}}
async function mine(){const s=await ref(MINE).get();if(!s.exists||s.data().gone)await save(MINE,{kind:'folder',name:'My documents',modified:iso()});return MINE}

/* ---------- Word ---------- */
const NOWORD='This is not a Word file the app can read. Save it as docx in Word and try again';
async function word(bytes){let d;try{d=await openDocx(bytes)}catch(e){console.warn('docx',e);throw err('bad_file','',NOWORD)}const doc=accept(d.doc);if(doc!==d.doc)return{...d,doc,fixed:true};return d}
/* Neue Fassung eines Anschreibens. Die Fassung der App bleibt liegen, damit sich eigene Änderungen zurücknehmen lassen. */
async function newVersion(id,r,bytes,byApp){
  const path=await put(bytes,DOCX),next={...r,path,size:bytes.length,modified:iso(),level:0,ai:byApp?path:r.ai||r.path};
  await save(id,next);await drop([r.path,r.ai].filter(p=>p!==next.path&&p!==next.ai));return next}
/* So sieht die Datei aus, wenn der Nutzer sie öffnet: dieselben engeren Abstände wie im PDF */
async function finished(r){const b=await get(r.path);if(!r.level)return b;const d=await openDocx(b),[doc,styles]=fit(d.doc,d.styles,r.level);return packDocx(d,{doc,styles})}
/* PDF einer Word-Datei. Passt sie nicht auf eine Seite, gehen fünf engere Fassungen mit, der Server nimmt die erste passende. one: nur für Anschreiben. */
async function toPdf(bytes,one){
  const d=await word(bytes),parts=(doc,styles)=>pdfFonts({doc,styles,theme:d.theme}),first=parts(d.doc,d.styles),docx=b64(await packDocx(d,first.parts));
  let r=await makePdf({docx});
  if(one&&r.pages>1){const tries=[];for(let l=1;l<=LEVELS;l++){const [doc,styles]=fit(d.doc,d.styles,l),p=parts(doc,styles).parts;tries.push({'word/document.xml':p.doc,'word/styles.xml':p.styles})}r=await makePdf({docx,tries})}
  return{bytes:unb64(r.pdf),pages:r.pages,level:r.level||0,fonts:first.fonts}}
const made=new Map(); // Pfad der Fassung → PDF, spart die zweite Umwandlung nach der Seitenprüfung
async function pdfOf(id,r){let p=made.get(r.path);if(!p){p=toPdf(await get(r.path),true);made.set(r.path,p);p.catch(()=>made.delete(r.path));if(made.size>6)made.delete(made.keys().next().value)}
  const x=await p;/* inzwischen kann eine neue Fassung da sein */
  if((r.level||0)!==x.level){const now=await rec(id,'letter_gone');if(now.path===r.path)await save(id,{...now,level:x.level})}return x}

/* Einfache Vorlage für alle ohne eigenes Anschreiben. Die Platzhalter sind so gewählt, dass structure() den Aufbau erkennt. */
const TPL=import.meta.url.replace(/js\/features\/.*$/,'')+'files/letter.docx';
async function template({name,contact,city,lang}){
  const r=await fetch(TPL);if(!r.ok)throw err('tool_error');const d=await openDocx(await bytesOf(r)),en=lang==='en',p=n=>'['+(en?'Paragraph ':'Absatz ')+n+'] '+'… '.repeat(30).trim();
  const v={name,contact,address:'Musterfirma\vMusterweg 1\v12345 Musterort',place_date:(city?city+', ':'')+(en?'1 January 2026':'1. Januar 2026'),subject:en?'Application for the position':'Bewerbung als Mitarbeiter',greeting:en?'Dear Sir or Madam,':'Sehr geehrte Damen und Herren,',closing:en?'Kind regards':'Mit freundlichen Grüßen',p1:p(1),p2:p(2),p3:p(3),p4:p(4),p5:p(5)};
  return packDocx(d,{doc:edit(d.doc,plainLines(d.doc).map(l=>({n:l.n,text:l.text.replace(/{{(\w+)}}/g,(_,k)=>v[k]||'')})))})}

/* ---------- Werkzeuge ---------- */
const T={
  async import_file({kind,name,mime,file}){
    let b=await bytesOf(file),paras;if(kind==='letter'){const d=await word(b);if(d.fixed)b=await packDocx(d,{doc:d.doc});paras=plainLines(d.doc)}
    const [id,r]=await add(name,mime,b,await mine());return{...view(id,r),...(paras?{paras}:{})}},
  /* Ordner der Firma mit einer Kopie des Anschreibens. Der CV wird nicht kopiert, die Bewerbung zeigt auf dieselbe Datei. */
  async start({company,letterId,cvId,letterName,blank}){
    let b;if(blank)b=await template(blank);else{const r=await rec(letterId,'letter_gone');try{b=await get(r.path)}catch(e){throw e.code==='file_gone'?err('letter_gone'):e}}
    const cv=cvId?await rec(cvId).catch(e=>{if(e.code==='file_gone')return null;throw e}):null,folder=await folderFor(company),[id,l]=await add(letterName,DOCX,b,folder.id);
    return{folder,letter:view(id,l),cv:cv&&view(cvId,cv)}},
  async make_folders({companies}){const out=[];for(const c of companies){const f=await folderFor(c);out.push(f)}return{folders:out}},
  async read_letter({id}){const r=await rec(id,'letter_gone'),d=await word(await get(r.path));return{revision:r.path,paras:plainLines(d.doc)}},
  async write_letter({id,revision,edits,byApp=true}){
    const r=await rec(id,'letter_gone');if(revision&&revision!==r.path)throw err('changed');
    const d=await word(await get(r.path)),next=await newVersion(id,r,await packDocx(d,{doc:edit(d.doc,edits)}),byApp);return{revision:next.path,moved:n=>moved(edits,n)}},
  /* Die in Word bearbeitete Datei des Nutzers ersetzt den Text */
  async put_letter({id,file}){const r=await rec(id,'letter_gone'),b=await bytesOf(file);await word(b);await newVersion(id,r,b,false);return{ok:true}},
  async undo_letter({id}){const r=await rec(id,'letter_gone');if(r.ai&&r.ai!==r.path){await save(id,{...r,path:r.ai,modified:iso(),level:0});await drop([r.path])}return{ok:true}},
  async fit_letter({id}){const {pages,level,fonts}=await pdfOf(id,await rec(id,'letter_gone'));return{pages,level,fonts}},
  async make_pdf({id,pdfId}){
    const l=await rec(id,'letter_gone'),x=await pdfOf(id,l),old=pdfId&&isOwn(pdfId)?await rec(pdfId).catch(e=>{if(e.code==='file_gone')return null;throw e}):null,path=await put(x.bytes,PDF);
    const r={kind:'file',name:withEnd(l.name,PDF),mime:PDF,folder:l.folder,path,size:x.bytes.length,modified:iso(),of:l.path},n=old?pdfId:nid();await save(n,r);if(old)await drop([old.path]);
    return{...view(n,r),pages:x.pages}},
  async list_files(){
    const l=await all(),dead=l.filter(([,r])=>r.gone&&Date.now()-r.gone>DAY);for(const [id,r] of dead){await drop([r.path,r.ai]);await ref(id).delete().catch(()=>{})}
    const on=l.filter(([,r])=>!r.gone),dirs=on.filter(([,r])=>r.kind==='folder'),known=new Set(dirs.map(d=>d[0]));
    return{root:on.length?{id:'own-root',name:'Applications',url:''}:null,folders:dirs.map(([id,r])=>({id,name:r.name,url:'',mine:id===MINE})),files:on.filter(([,r])=>r.kind==='file').map(([id,r])=>view(id,{...r,folder:known.has(r.folder)?r.folder:'own-root'}))}},
  async read_file({id,as}){const r=await rec(id);if(as==='pdf'&&r.mime===DOCX)return{mime:PDF,bytes:(await toPdf(await get(r.path),false)).bytes};return{mime:r.mime,bytes:r.mime===DOCX?await finished(r):await get(r.path)}},
  async add_file({folder,replace,name,mime,file}){
    const b=await bytesOf(file);if(mime===DOCX)await word(b);
    if(!replace){await rec(folder,'folder_gone');const [id,r]=await add(name,mime,b,folder);return view(id,r)}
    const o=await rec(replace),r={kind:'file',name:withEnd(o.name,mime),mime,folder:o.folder,path:await put(b,mime),size:b.length,modified:iso()};await save(replace,r);await drop([o.path,o.ai]);return view(replace,r)},
  /* Erst nach einem Tag ganz weg, bis dahin geht Undo. Aufgeräumt wird beim nächsten Laden der Liste. */
  async trash_file({id}){const r=await rec(id);await save(id,{...r,gone:Date.now()});return{id}},
  async restore_file({id}){const s=await ref(id).get();if(!s.exists)throw err('file_gone');const {gone,...r}=s.data();await save(id,r);return view(id,r)}
};
/** Alle eigenen Dateien für den Export: [Pfad im Archiv, Inhalt]. Fehlt eine Datei, fehlt nur sie, missing zählt mit. */
export async function exportFiles(){
  const l=(await all()).filter(([,r])=>!r.gone),dir=new Map(l.filter(([,r])=>r.kind==='folder').map(([id,r])=>[id,r.name])),out=[],used=new Set();let missing=0;
  for(const [,r] of l){if(r.kind!=='file')continue;const p='files/'+(dir.get(r.folder)||'Other')+'/',m=r.name.match(/^(.*?)(\.\w+)?$/);let n=p+r.name;for(let i=2;used.has(n);i++)n=p+m[1]+' ('+i+')'+(m[2]||'');used.add(n);
    try{out.push([n,r.mime===DOCX?await finished(r):await get(r.path)])}catch(e){missing++;console.warn('export',e)}}
  return{files:out,missing}}
const drive=(tool,i)=>cockpit.google('Google Docs',tool,i);
/* Hat das Konto noch Ordner in Google Drive? */
export const usesDrive=()=>[...S.starts.values()].some(s=>s&&s.v===2&&s.folder&&s.folder.id&&!isOwn(s.folder.id));
async function lists(){
  const own=await T.list_files();if(!usesDrive())return own;
  let d;try{d=await drive('list_files')}catch(e){if(!own.root)throw e;return{...own,driveErr:e}}
  if(!own.root)return d;const top=d.root&&d.root.id;
  return{root:{...own.root,url:d.root?d.root.url:''},folders:[...own.folders,...d.folders],files:[...own.files,...d.files.map(f=>f.folder===top?{...f,folder:own.root.id}:f)]}}

/** Ein Aufruf für beide Orte. Neues entsteht immer bei uns, was in Drive liegt, bleibt dort. */
export async function fileTool(tool,i={}){
  if(tool==='list_files')return lists();
  if(tool==='import_file'||tool==='start'||tool==='make_folders')return T[tool](i);
  const own=isOwn(tool==='add_file'?i.replace||i.folder:i.id);if(own)return T[tool](i);
  if(i.file){const {file,...x}=i;i={...x,data:b64(await bytesOf(file))}}
  const r=await drive(tool,i);return tool==='read_file'&&r&&r.data!==undefined?{mime:r.mime,name:r.name,bytes:unb64(r.data)}:r}
/* Anschreiben oder CV aus Google Drive einmal zu uns holen. Gibt die neue Datei zurück. */
export async function adopt(id,kind){
  const r=await fileTool('read_file',{id,...(kind==='letter'?{as:'docx'}:{})});if(kind==='letter'&&r.mime!==DOCX||r.mime!==DOCX&&r.mime!==PDF)throw err('file_gone');
  return T.import_file({kind,name:r.name||(kind==='letter'?'Cover letter':'CV'),mime:r.mime,file:new Blob([r.bytes])})}
