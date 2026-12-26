// Anschreiben und CV des Nutzers, die jeder Bewerbung als Grundlage dienen: Liste, Hochladen, Zeilen für Einrichtung und Einstellungen.
import { S } from '../core/state.js?v=1.3.166';
import { today } from '../core/util.js?v=1.3.166';
import { el } from '../core/ui.js?v=1.3.166';
import { user } from '../core/user.js?v=1.3.166';
import { fileName, structure } from './letter.js?v=1.3.166';
import { readCv, saveCv } from './cvread.js?v=1.3.166';
import { DOCX, MAX, PDF, b64, pick, typeOf } from './drive.js?v=1.3.166';

const docs=(tool,input)=>cockpit.google('Google Docs',tool,input);
export const LIB=()=>S.db.doc('meta/letters');
/* letters: neuestes zuerst, das erste ist die Grundlage der nächsten Bewerbung */
export async function library(){const s=await LIB().get(),d=s.exists?s.data():{};return{letters:Array.isArray(d.letters)?d.letters:[],cv:d.cv||null}}

const no=m=>Object.assign(new Error(m),{ui:m});
const say=e=>e&&e.ui||(/^(server_not_connected|needs_reauth)$/.test(e&&e.code)?'Google is not connected. Connect it again and retry':'That did not work. Try again');
export async function importFile(kind,file){
  const letter=kind==='letter',mime=typeOf(file),who=user.last||user.full;
  if(letter&&mime!==DOCX)throw no('Your cover letter needs to be a Word file (docx)');
  if(!mime)throw no('Your CV needs to be a PDF or Word file');
  if(file.size>MAX)throw no('The file is larger than 9 MB');
  if(!file.size)throw no('The file is empty');
  const r=await docs('import_file',{kind,name:fileName(who,'',letter?'Cover letter':'CV',today)+(letter?'':mime===PDF?'.pdf':'.docx'),mime,data:await b64(file)}),name=file.name.slice(0,120);
  const s=letter&&structure(r.paras||[]);
  if(letter&&!s){docs('trash_file',{id:r.id}).catch(()=>{});throw no('The app could not find a greeting, text and closing line in this file. Text boxes are a common reason. Try a simpler version of the letter')}
  const lib=await library(),next=letter?{cv:lib.cv,letters:[{id:r.id,url:r.url,company:'',file:name,lang:s.lang,at:today},...lib.letters].slice(0,30)}:{letters:lib.letters,cv:{id:r.id,url:r.url,file:name,at:today}};
  await LIB().set(next);return next}
/* Der CV aus dieser Zeile zählt auch für Job radar und Anschreiben. Ist er nicht lesbar, bleibt der bisherige Text. */
const alsoText=f=>readCv(f).then(saveCv).catch(e=>console.warn('cv',e));

/* Zwei Zeilen (Anschreiben, CV) mit Stand und einem Knopf. changed(lib) meldet jeden neuen Stand. */
export function fileRows(lib,changed){
  const make=(kind,title,accept,hint)=>{
    const r=el('div','strow'),tx=el('div','strt'),end=el('div','stend'),note=el('div','note'),chip=el('span','stck'),b=el('button','btn sm');
    chip.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Added"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';b.type='button';note.setAttribute('role','status');tx.append(el('div','stt',title),note);end.append(chip,b);r.append(tx,end);
    const paint=()=>{const x=kind==='letter'?lib.letters[0]:lib.cv;chip.hidden=!x;b.textContent=x?'Replace':'Choose file';b.setAttribute('aria-label',(x?'Replace ':'Choose ')+(kind==='letter'?'cover letter':'CV'));
      note.classList.remove('warn');note.textContent=!x?hint:x.company?'From your application to '+x.company:x.file||'Uploaded'};
    b.onclick=()=>pick(accept,async f=>{b.disabled=true;note.classList.remove('warn');note.textContent='Uploading '+f.name;
      try{const n=await importFile(kind,f);if(kind==='cv')await alsoText(f);lib.letters=n.letters;lib.cv=n.cv;paint();changed&&changed(lib)}
      catch(e){console.warn('import',e);paint();note.textContent=say(e);note.classList.add('warn')}
      b.disabled=false});
    paint();return r};
  return[make('letter','Cover letter','.docx','Word file, your latest one'),make('cv','CV','.pdf,.docx','Word or PDF file, gets copied to each application')]}
