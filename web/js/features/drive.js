// Dateien der Bewerbungen: Liste und Inhalte laden, benennen, ändern. Wo sie liegen (bei uns oder in Google Drive), regelt ownfiles.js. Die Ansichten stehen in files.js.
import { S } from '../core/state.js?v=1.3.194';
import { pad, toast, today } from '../core/util.js?v=1.3.194';
import { DOCX, MAX, PDF, fileTool as call, isOwn } from './ownfiles.js?v=1.3.194';
export { DOCX, MAX, PDF, isOwn };
export const GDOC='application/vnd.google-apps.document';
const AUTH=/^(server_not_connected|needs_reauth)$/;

/* data: {root,folders,files}. view ist die gerade offene Ansicht, sie wird nach jedem Laden neu gezeichnet. */
export const D={data:null,at:0,err:null,view:null};
let busy=null,seq=0;
export const isAuth=e=>!!e&&AUTH.test(e.code);
export function loadDrive(force){
  if(busy&&!force)return busy;const n=++seq;
  const p=busy=call('list_files').then(r=>{if(n!==seq)return busy;D.data=r&&Array.isArray(r.files)?r:{root:null,folders:[],files:[]};D.err=r&&r.driveErr||null},
    e=>{if(n!==seq)return busy;console.warn('drive',e);D.err=e;if(isAuth(e))D.data=null}).then(()=>{if(n!==seq)return;busy=null;D.at=Date.now();if(D.view)D.view()});
  return p}
/* Ist die Liste für diese Bewerbung da? Alte Ordner in Google Drive fehlen, solange die Verbindung fehlt. */
export const listed=id=>{const s=startOf(id);return !!D.data&&!(D.err&&s&&!isOwn(s.folder.id))};
/* Beim Öffnen: vorhandene Liste sofort zeigen und im Hintergrund auffrischen */
export const freshen=(ms=15000)=>{if(!D.data||Date.now()-D.at>ms)loadDrive()};

/* Inhalte bleiben nur im Speicher dieser Seite, höchstens acht Dateien. as 'pdf': Word-Dateien bei uns zum Lesen umwandeln. */
const mem=new Map();
export function readFile(f,as){
  const k=f.id+'|'+f.modified+'|'+(f.rev||'')+(as||'');if(mem.has(k))return mem.get(k);
  const p=call('read_file',{id:f.id,...(as?{as}:{})});
  mem.set(k,p);p.catch(()=>mem.delete(k));if(mem.size>8)mem.delete(mem.keys().next().value);return p}
export const forget=id=>{for(const k of mem.keys())if(k.startsWith(id+'|'))mem.delete(k)};

/* ---------- Namen und Zuordnung ---------- */
export const kindOf=f=>f.mime===GDOC?'doc':f.mime===PDF?'pdf':'word';
export const KIND={doc:'Google Docs',pdf:'PDF',word:'Word'};
/* Nur der Ordner angelegt (status folder): letter ist dann leer */
export const startOf=id=>{const s=S.starts.get(id);return s&&s.v===2&&s.folder?(s.letter?s:{...s,letter:{}}):null};
/* Laufende Bewerbungen ab Applied ohne Ordner. Vorher legt "Start application" den Ordner selbst an. */
const SENT=['beworben','test','interviews','angebot'];
export const noFolder=()=>S.startsReady?[...S.apps].filter(([id,a])=>SENT.includes(a.phase)&&String(a.company||'').trim()&&!startOf(id)).map(([id])=>id):[];
const isCv=f=>/(^|[^a-z])(cv|lebenslauf|resume|résumé)([^a-z]|$)/i.test(f.name),isLetter=f=>/cover letter|anschreiben/i.test(f.name);
const owner=id=>{for(const s of S.starts.values())if(s&&s.v===2)for(const k of['letter','cv','pdf'])if(s[k]&&s[k].id===id)return k;return''};
export function titleOf(f){const o=owner(f.id);return o==='cv'||(!o&&isCv(f))?'CV':o||isLetter(f)?'Cover letter':f.name.replace(/\.(pdf|docx)$/i,'')}
/* Im Explorer stehen Entwurf und PDF ohne Überschriften untereinander, daher ein genauerer Name */
export const longTitle=(f,mine)=>{const t=titleOf(f);return t==='Cover letter'&&kindOf(f)!=='pdf'?t+(mine?' template':' draft'):t};
/* Dateien einer Bewerbung. Zwei Stellen bei derselben Firma teilen sich den Ordner, fremde Dateien bleiben dann draußen. */
export function filesOf(id){
  const s=startOf(id);if(!s||!D.data)return[];const own=new Set(['letter','cv','pdf'].map(k=>s[k]&&s[k].id).filter(Boolean));
  const rank=f=>[s.pdf,s.cv].findIndex(x=>x&&x.id===f.id);
  return D.data.files.filter(f=>own.has(f.id)||(f.folder===s.folder.id&&!owner(f.id))).sort((a,b)=>((rank(a)+3)%3)-((rank(b)+3)%3)||a.name.localeCompare(b.name))}
export const appOfFolder=d=>{let best=null;S.starts.forEach((s,id)=>{if(s&&s.v===2&&s.folder&&s.folder.id===d.id&&S.apps.has(id)&&(!best||String(s.at)>String(best.s.at)))best={s,id}});return best?S.apps.get(best.id):null};
/* Entwurf nach dem PDF geändert? Fünf Sekunden Spielraum, weil Google beide Zeiten selbst setzt. */
export function outdated(id,f){const s=startOf(id);if(!s||!s.pdf||s.pdf.id!==f.id||!D.data)return false;const l=D.data.files.find(x=>x.id===s.letter.id);if(l&&isOwn(l.id))return isOwn(f.id)&&f.of!==l.rev;return!!l&&new Date(l.modified)-new Date(f.modified)>5000}

const DAY=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function when(iso,time=true){const d=new Date(iso);if(isNaN(d))return'';const n=new Date(),day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()),k=Math.round((day(n)-day(d))/864e5);
  const t=k===0?'Today':k===1?'Yesterday':d.getFullYear()===n.getFullYear()?DAY[d.getDay()]+' '+d.getDate()+' '+MON[d.getMonth()]:d.getDate()+' '+MON[d.getMonth()]+' '+d.getFullYear();
  return time?t+', '+pad(d.getHours())+':'+pad(d.getMinutes()):t}

/* ---------- Aktionen ---------- */
export const say=e=>{const c=e&&e.code;return e&&e.ui||(isAuth(e)?'Google is not connected. Connect it again and retry.':c==='file_gone'?'This file was deleted':c==='folder_gone'?'This folder was deleted':c==='pdf_limit'?'The daily limit for PDFs is reached, try again tomorrow':c==='too_large'?'This file is too large to show here':'That did not work. Try again.')};
/* Gibt zurück, ob es geklappt hat. quiet: die Ansicht zeigt den Stand selbst. */
export async function download(f,label,quiet){
  try{const r=await readFile(f),u=URL.createObjectURL(new Blob([r.bytes],{type:r.mime})),a=document.createElement('a');a.href=u;a.download=f.name+(kindOf(f)==='doc'?'.pdf':'');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);if(!quiet)toast(label+' downloaded');return true}
  catch(e){if(!quiet)toast(say(e),{kind:'err'});return false}}
export const typeOf=x=>/\.pdf$/i.test(x.name)||x.type===PDF?PDF:/\.docx$/i.test(x.name)||x.type===DOCX?DOCX:'';
/* Datei wählen und in den Ordner legen, mit replace den Inhalt einer Datei austauschen. Gibt die Datei zurück oder null. */
export const pick=(accept,then)=>{const i=document.createElement('input');i.type='file';i.accept=accept;i.className='sr';i.setAttribute('aria-label','Choose a file');i.id='fxPick';const o=document.getElementById('fxPick');if(o)o.remove();i.onchange=()=>{const x=i.files[0];i.remove();if(x)then(x)};document.body.append(i);i.click()};
export async function putFile(x,{folder,replace}){
  const mime=typeOf(x);if(!mime){toast('Choose a PDF or Word file');return null}if(x.size>MAX){toast('The file is larger than 5 MB');return null}if(!x.size){toast('The file is empty');return null}
  toast(replace?'Replacing the file…':'Adding the file…');
  try{const r=await call('add_file',{folder,replace,name:x.name,mime,file:x});if(replace)forget(replace);await loadDrive(true);toast(replace?'File replaced':'File added');return r}
  catch(e){toast(say(e),{kind:'err'});return null}}
/* Ordner anlegen und an den Bewerbungen merken, in Paketen, weil der Server je Aufruf höchstens 20 annimmt */
export async function makeFolders(ids){
  let n=0;
  try{for(let i=0;i<ids.length;i+=20){const part=ids.slice(i,i+20).filter(id=>S.apps.has(id)&&!startOf(id));if(!part.length)continue;
      const r=await call('make_folders',{companies:part.map(id=>S.apps.get(id).company)});
      for(const [k,id] of part.entries()){const next={...(S.starts.get(id)||{}),v:2,appId:id,company:S.apps.get(id).company,status:'folder',at:today,folder:r.folders[k],letter:null,cv:null,pdf:null,changes:[],warn:[]};
        await S.db.doc('starts/'+id).set(next);S.starts.set(id,next);n++}}
    toast(n===1?'Folder created':n+' folders created')}
  catch(e){console.warn('folders',e);if(isAuth(e)){D.data=null;D.err=e}toast(say(e),{kind:'err'})}
  if(n||!D.err)await loadDrive(true);else if(D.view)D.view();
  return n}
export const trash=id=>call('trash_file',{id}),restore=id=>call('restore_file',{id});
