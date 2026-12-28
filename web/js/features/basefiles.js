// Anschreiben und CV des Nutzers, die jeder Bewerbung als Grundlage dienen: Liste, Hochladen, Zeilen für die Karte in der Stelle und die Einstellungen.
import { S } from '../core/state.js?v=1.3.205';
import { today } from '../core/util.js?v=1.3.205';
import { el } from '../core/ui.js?v=1.3.205';
import { user } from '../core/user.js?v=1.3.205';
import { googleStatus } from '../google.js?v=1.3.205';
import { fileName, structure } from './letter.js?v=1.3.205';
import { aboutOf, dirOf } from './lettertpl.js?v=1.3.205';
import { readCv, saveCv } from './cvread.js?v=1.3.205';
import { DOCX, MAX, PDF, adopt, fileTool, isOwn } from './ownfiles.js?v=1.3.205';
import { pick, typeOf } from './drive.js?v=1.3.205';

export const LIB=()=>S.db.doc('meta/letters');
/* Das erste Anschreiben ist die Grundlage der nächsten Bewerbung. Die eigene hochgeladene Vorlage geht immer vor, die neueste zuerst. Fertige Bewerbungen zählen nur, solange es keine gibt. */
export const isTpl=x=>!!(x.file||x.tpl);
const first=l=>[...l.filter(isTpl),...l.filter(x=>!isTpl(x))];
/* Vorlagen des Nutzers: hochgeladene Briefe und fertige, die er als Vorlage gespeichert hat. Dieselbe Datei zweimal hochgeladen zählt einmal, die neuere gilt. */
const same=(a,b)=>a.id===b.id||!!a.file&&a.file===b.file;
export const templates=lib=>lib.letters.filter((x,i,l)=>isTpl(x)&&l.findIndex(y=>same(x,y))===i);
export const fromText=x=>x.company?'From your application to '+x.company:x.file||'Uploaded';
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
  const lib=await library(),next=letter?{cv:lib.cv,letters:[{id:r.id,url:'',company:'',file:name,lang:s.lang,at:today,dir:dirOf(s),about:aboutOf(s)},...lib.letters].slice(0,30)}:{letters:lib.letters,cv:{id:r.id,url:'',file:name,at:today}};
  await LIB().set(next);return next}
/* Die Liste immer frisch lesen, ein anderes Fenster kann sie geändert haben */
async function change(fn){const lib=await library(),next={...lib,letters:fn(lib.letters)};await LIB().set(next);return next}
/* Ältere Vorlagen haben noch keine Richtung. Sie steht im Betreff des Briefs. */
export async function withDirs(lib){
  const found=new Map();for(const t of templates(lib))if(!t.dir&&isOwn(t.id))try{const s=structure((await fileTool('read_letter',{id:t.id})).paras||[]);if(s)found.set(t.id,{dir:dirOf(s),about:aboutOf(s)})}catch(e){console.warn('template',e)}
  if(!found.size)return lib;const put=l=>l.map(x=>found.has(x.id)&&!x.dir?{...x,...found.get(x.id)}:x);
  await change(put).catch(e=>console.warn('template',e));return{...lib,letters:put(lib.letters)}}
export const nameTpl=(id,dir)=>change(l=>l.map(x=>x.id===id?{...x,dir}:x));
/* Löschen mit Rückweg: gibt eine Funktion zurück, die alles wiederherstellt */
export async function dropTpl(t){
  const gone=(await library()).letters.filter(x=>isTpl(x)&&same(x,t));if(isOwn(t.id))await fileTool('trash_file',{id:t.id}).catch(e=>{if(e.code!=='file_gone')throw e});
  await change(l=>l.filter(x=>!gone.some(g=>g.id===x.id)));
  return async()=>{if(isOwn(t.id))await fileTool('restore_file',{id:t.id});await change(l=>[...gone,...l])}}
/* Fertiges Anschreiben als Vorlage: eine eigene Kopie, damit spätere Änderungen an der Bewerbung sie nicht berühren */
export async function saveTemplate(letterId,appId,company){
  const r=await adopt(letterId,'letter'),s=structure(r.paras||[]);if(!s)throw no('The app could not read this letter');
  const t={id:r.id,url:'',company,file:'',tpl:true,app:appId,lang:s.lang,at:today,dir:dirOf(s),about:aboutOf(s)};let old=[];
  await change(l=>{old=l.filter(x=>x.tpl&&x.app===appId);return[t,...l.filter(x=>!old.includes(x))].slice(0,30)});
  for(const x of old)fileTool('trash_file',{id:x.id}).catch(()=>{});return t}
/* Der CV aus dieser Zeile zählt auch für Job radar und Anschreiben. Ist er nicht lesbar, bleibt der bisherige Text. */
const alsoText=f=>readCv(f).then(saveCv).catch(e=>console.warn('cv',e));

/* Eine Zeile mit Stand und einem Knopf. text sagt, was sie zeigt, solange nichts da ist. changed(lib) meldet jeden neuen Stand. */
export function fileRow(kind,lib,text,changed){
  const letter=kind==='letter',r=el('div','strow'),tx=el('div','strt'),end=el('div','stend'),name=el('div','stt'),note=el('div','note'),b=el('button','btn sm');
  b.type='button';note.setAttribute('role','status');tx.append(name,note);end.append(b);r.append(tx,end);
  const paint=()=>{const x=letter?lib.letters[0]:lib.cv;name.textContent=x?letter?'Your cover letter':'Your CV':text.name;const t=!x?text.button:!letter?'Replace':isTpl(x)?'Add another':TEMPLATE.button;b.textContent=t;b.setAttribute('aria-label',t+(x&&!letter?' ':', ')+(letter?'cover letter':'CV'));
    note.classList.remove('warn');note.textContent=x?fromText(x):text.note};
  b.onclick=()=>pick(letter?'.docx':'.pdf,.docx',async f=>{b.disabled=true;note.classList.remove('warn');note.textContent='Uploading '+f.name;
    try{const n=await importFile(kind,f);if(!letter)await alsoText(f);lib.letters=n.letters;lib.cv=n.cv;paint();changed&&changed(lib)}
    catch(e){console.warn('import',e);paint();note.textContent=say(e);note.classList.add('warn')}
    b.disabled=false});
  paint();return r}
export const TEMPLATE={name:'Our simple template',note:'Written from your CV and the job ad',button:'Use my own'},NOCV={name:'Your CV',note:'Word or PDF file. The cover letter builds on it',button:'Upload'};

/* Auswahl der Vorlage, ab zwei Vorlagen. Die Beschriftung ist die Richtung, bei gleichen steht dabei, woher der Brief kommt. */
export function tplSelect(list,value,onChange){
  const s=el('select','fld stsel');s.setAttribute('aria-label','Template');
  const name=t=>t.dir||fromText(t),twice=t=>list.filter(x=>name(x)===name(t)).length>1;
  for(const t of list){const o=el('option','',name(t)+(twice(t)&&t.dir?', '+(t.company||t.file):''));o.value=t.id;o.selected=t.id===value;s.append(o)}
  s.onchange=()=>onChange(s.value);return s}
/* Einstellungen: alle Vorlagen mit Richtung, Seltenes im Menü. menu und say kommen von außen. */
export function tplList(lib,{menu,undo,fail}){
  const box=el('div','stcard tpll');
  const draw=()=>{box.textContent='';const list=templates(lib);
    if(!list.length){box.append(fileRow('letter',lib,TEMPLATE,draw));return}
    const h=fileRow('letter',lib,TEMPLATE,draw);h.querySelector('.stt').textContent='Your cover letters';h.querySelector('.note').textContent=list.length>1?'Each application starts from the one that fits the job':'Add one for each kind of job you apply for';h.querySelector('.btn').textContent='Add';box.append(h);
    for(const t of list){
      const r=el('div','strow'),tx=el('div','strt'),end=el('div','stend'),n=el('div','stt',t.dir||'No direction yet');tx.append(n,el('div','note',fromText(t)));
      const set=async v=>{v=v.trim().slice(0,40);if(!v||v===t.dir){draw();return}try{lib.letters=(await nameTpl(t.id,v)).letters}catch(e){fail(say(e))}draw()};
      const edit=()=>{const i=el('input','fld');i.value=t.dir||'';i.maxLength=40;i.setAttribute('aria-label','Kind of job');let off=false;const end=save=>{if(off)return;off=true;save?set(i.value):draw()};
        i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();end(true)}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();end(false)}};i.onblur=()=>end(true);n.replaceWith(i);i.focus();i.select()};
      const del=async()=>{try{const back=await dropTpl(t),before=lib.letters;lib.letters=lib.letters.filter(x=>!same(x,t));draw();undo((t.dir||'Cover letter')+' deleted',async()=>{try{await back();lib.letters=before;draw()}catch(e){fail(say(e))}})}catch(e){fail(say(e))}};
      const m=menu([['Rename',edit],['Delete',del,'danger']]);m.querySelector('button').setAttribute('aria-label','More actions, '+(t.dir||fromText(t)));end.append(m);r.append(tx,end);box.append(r)}};
  draw();return box}
