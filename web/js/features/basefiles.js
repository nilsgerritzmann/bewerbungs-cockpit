// Anschreiben und CV des Nutzers, die jeder Bewerbung als Grundlage dienen: Liste, Hochladen, Zeilen für die Karte in der Stelle und die Einstellungen.
import { S } from '../core/state.js?v=1.3.170';
import { today } from '../core/util.js?v=1.3.170';
import { el } from '../core/ui.js?v=1.3.170';
import { user } from '../core/user.js?v=1.3.170';
import { googleStatus } from '../google.js?v=1.3.170';
import { fileName, structure } from './letter.js?v=1.3.170';
import { readCv, saveCv } from './cvread.js?v=1.3.170';
import { DOCX, MAX, PDF, adopt, fileTool, isOwn } from './ownfiles.js?v=1.3.170';
import { pick, typeOf } from './drive.js?v=1.3.170';

export const LIB=()=>S.db.doc('meta/letters');
/* Das erste Anschreiben ist die Grundlage der nächsten Bewerbung. Die eigene hochgeladene Vorlage geht immer vor, die neueste zuerst. Fertige Bewerbungen zählen nur, solange es keine gibt. */
const first=l=>[...l.filter(x=>x.file),...l.filter(x=>!x.file)];
export async function library(){const s=await LIB().get(),d=s.exists?s.data():{};return{letters:Array.isArray(d.letters)?first(d.letters):[],cv:d.cv||null}}
/* Was die nächste Bewerbung wirklich nutzen kann. Dateien aus Google Drive zählen nur, solange die Verbindung steht. */
export async function usable(){
  const lib=await library();if(lib.letters.every(l=>isOwn(l.id))&&(!lib.cv||isOwn(lib.cv.id)))return lib;
  const g=await googleStatus();return g.docs?lib:{letters:lib.letters.filter(l=>isOwn(l.id)),cv:lib.cv&&isOwn(lib.cv.id)?lib.cv:null}}
/* Liegt die Grundlage noch in Google Drive, kommt sie einmal zu uns. Danach läuft alles ohne Google. */
export async function takeOver(kind,x){
  const f=await adopt(x.id,kind),lib=await library(),n={...x,id:f.id,url:''};
  await LIB().set(kind==='cv'?{...lib,cv:n}:{...lib,letters:lib.letters.map(l=>l.id===x.id?n:l)});return n}

const no=m=>Object.assign(new Error(m),{ui:m});
const say=e=>e&&e.ui||'That did not work. Try again';
export async function importFile(kind,file){
  const letter=kind==='letter',mime=typeOf(file),who=user.last||user.full;
  if(letter&&mime!==DOCX)throw no('Your cover letter needs to be a Word file (docx)');
  if(!mime)throw no('Your CV needs to be a PDF or Word file');
  if(file.size>MAX)throw no('The file is larger than 5 MB');
  if(!file.size)throw no('The file is empty');
  const r=await fileTool('import_file',{kind,name:fileName(who,'',letter?'Cover letter':'CV',today),mime,file}),name=file.name.slice(0,120);
  const s=letter&&structure(r.paras||[]);
  if(letter&&!s){fileTool('trash_file',{id:r.id}).catch(()=>{});throw no('The app could not find a greeting, text and closing line in this file. Try a simpler version of the letter')}
  const lib=await library(),next=letter?{cv:lib.cv,letters:[{id:r.id,url:'',company:'',file:name,lang:s.lang,at:today},...lib.letters].slice(0,30)}:{letters:lib.letters,cv:{id:r.id,url:'',file:name,at:today}};
  await LIB().set(next);return next}
/* Der CV aus dieser Zeile zählt auch für Job radar und Anschreiben. Ist er nicht lesbar, bleibt der bisherige Text. */
const alsoText=f=>readCv(f).then(saveCv).catch(e=>console.warn('cv',e));

/* Eine Zeile mit Stand und einem Knopf. text sagt, was sie zeigt, solange nichts da ist. changed(lib) meldet jeden neuen Stand. */
export function fileRow(kind,lib,text,changed){
  const letter=kind==='letter',r=el('div','strow'),tx=el('div','strt'),end=el('div','stend'),name=el('div','stt'),note=el('div','note'),b=el('button','btn sm');
  b.type='button';note.setAttribute('role','status');tx.append(name,note);end.append(b);r.append(tx,end);
  const paint=()=>{const x=letter?lib.letters[0]:lib.cv;name.textContent=x?letter?'Your cover letter':'Your CV':text.name;b.textContent=x?'Replace':text.button;b.setAttribute('aria-label',(x?'Replace ':text.button+', ')+(letter?'cover letter':'CV'));
    note.classList.remove('warn');note.textContent=!x?text.note:x.company?'From your application to '+x.company:x.file||'Uploaded'};
  b.onclick=()=>pick(letter?'.docx':'.pdf,.docx',async f=>{b.disabled=true;note.classList.remove('warn');note.textContent='Uploading '+f.name;
    try{const n=await importFile(kind,f);if(!letter)await alsoText(f);lib.letters=n.letters;lib.cv=n.cv;paint();changed&&changed(lib)}
    catch(e){console.warn('import',e);paint();note.textContent=say(e);note.classList.add('warn')}
    b.disabled=false});
  paint();return r}
export const TEMPLATE={name:'Our simple template',note:'Written from your CV and the job ad',button:'Use my own'},NOCV={name:'Your CV',note:'Word or PDF file. The cover letter builds on it',button:'Upload'};
