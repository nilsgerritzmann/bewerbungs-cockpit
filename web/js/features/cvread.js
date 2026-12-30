// CV als Datei: PDF und Word werden im Browser gelesen, gespeichert wird nur der Text ohne Kontaktdaten (meta/profile, text und cv).
import { S } from '../core/state.js?v=1.3.213';
import { fmtD, today } from '../core/util.js?v=1.3.213';
import { el } from '../core/ui.js?v=1.3.213';
import { cleanCv, docxText } from './letterfacts.js?v=1.3.213';
import { pdfText } from './pdfview.js?v=1.3.213';
import { MAX, PDF, pick, typeOf } from './drive.js?v=1.3.213';

const no=m=>Object.assign(new Error(m),{ui:m});
const HEAD=/lebenslauf|curriculum|vitae|resume|résumé|profil|personal|persönlich|kontakt|contact|daten|details|erfahrung|experience|education|ausbildung|bildung|studium|summary|skills|kenntnisse|universit|hochschule|school|gmbh|manager|consultant|analyst|engineer|student|master|bachelor|trainee/i;
const WORD="\\p{Lu}[\\p{L}'’]+(?:-\\p{Lu}[\\p{L}'’]+)*";
const NAME=new RegExp(`^(?:(?:Dr|Prof)\\.? )?(${WORD}(?: (?:von|van|de|der|den|zu|di|da|al|el|\\p{Lu}\\.|${WORD})){0,3} ${WORD})$`,'u');
const CITY=/(?:^|[^\d])\d{5} (?:(?:Bad|BAD|Sankt|St\.) )?\p{Lu}[\p{L}-]+(?: (?:am|an der|im|bei|ob der) \p{Lu}\p{L}+)?/u;
const calm=s=>s===s.toUpperCase()?s.toLowerCase().replace(/(^|[\s'’-])\p{L}/gu,x=>x.toUpperCase()).replace(/ (Von|Van|De|Der|Den|Zu)(?= )/g,x=>x.toLowerCase()):s;
/* Name und Ort zum Vorausfüllen, ohne KI. Leer, wenn es nicht eindeutig aussieht. */
export function guessPerson(raw){
  const lines=String(raw||'').split('\n').map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
  const name=lines.slice(0,8).map(x=>x.replace(/^name:? /i,'').split(/ [|•·] /)[0]).find(x=>x.length<45&&!HEAD.test(x)&&NAME.test(x))||'';
  const city=(CITY.exec(lines.slice(0,25).join('\n'))||[''])[0].replace(/^\D?\d{5} /,'');
  return{name:calm(name.replace(/^(?:Dr|Prof)\.? /,'')),city:calm(city)}}

/* Datei → { text, name, city, file }. Fehler tragen in ui den Satz für den Nutzer. */
export async function readCv(file){
  const mime=typeOf(file);if(!mime)throw no('Please use a Word (docx) or PDF file');
  if(file.size>MAX)throw no('The file is larger than 5 MB');
  let raw;try{const b=new Uint8Array(await file.arrayBuffer());raw=mime===PDF?await pdfText(b):await docxText(b)}catch(e){console.warn('cv',e);throw no('This file could not be opened. Try another one or paste the text')}
  const text=cleanCv(raw);if(text.length<120)throw no('There is no readable text in this file, it may be a scan. Paste the text instead');
  return{text,...guessPerson(raw),file:file.name.slice(0,120)}}
export const cvPatch=x=>({text:x.text,cv:{file:x.file,at:today}});
export const saveCv=x=>S.db.doc('meta/profile').set({...(S.profile||{}),...cvPatch(x),updated:Date.now()});

/* Zeile "CV" mit einem Knopf, darunter auf Wunsch der Text. val: { text, cv }. loaded(x, file) nach dem Lesen, darf warten oder werfen. */
export function cvField(val,loaded){
  const box=el('div','stcard cvbox'),r=el('div','cvrow'),tx=el('div','strt'),note=el('div','note'),b=el('button','btn sm'),link=el('button','lglink'),ta=el('textarea','fld');
  b.type=link.type='button';note.setAttribute('role','status');tx.append(el('div','stt','CV'),note);r.append(tx,b);
  ta.rows=8;ta.placeholder='CV as text or bullet points';ta.setAttribute('aria-label','CV as text');ta.value=val.text||'';ta.hidden=true;
  const paint=()=>{const has=ta.value.trim();note.classList.remove('warn');
    note.textContent=!has?'Word or PDF file. Used for job matches, cover letters and interview prep':val.cv?val.cv.file+', '+fmtD(val.cv.at):'Added as text';
    b.textContent=has?'Replace':'Upload';b.setAttribute('aria-label',(has?'Replace':'Upload')+' CV');link.textContent=ta.hidden?(has?'Show text':'Paste as text instead'):'Hide text';link.hidden=!!(has&&val.cv)&&ta.hidden};
  link.onclick=()=>{ta.hidden=!ta.hidden;paint();if(!ta.hidden)ta.focus()};
  ta.oninput=()=>{val.text=ta.value};
  b.onclick=()=>pick('.pdf,.docx',async f=>{b.disabled=true;note.classList.remove('warn');note.textContent='Reading '+f.name;
    try{const x=await readCv(f);Object.assign(val,cvPatch(x));ta.value=x.text;await loaded?.(x,f);ta.hidden=true;paint()}
    catch(e){paint();note.textContent=e&&e.ui||'Could not save, try again';note.classList.add('warn');if(e&&e.ui&&/text/.test(e.ui)&&ta.hidden){ta.hidden=false;link.textContent='Hide text';link.hidden=false}}
    b.disabled=false});
  box.append(r,ta,link);paint();return box}
