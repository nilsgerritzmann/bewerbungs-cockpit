// Text des Anschreibens in der App ändern: Anschrift, Betreff, Anrede und jeder Absatz als Feld. Gespeichert wird von selbst in die Word-Datei, danach entsteht das PDF neu.
import { toast } from '../core/util.js?v=1.3.191';
import { el } from '../core/ui.js?v=1.3.191';
import { fieldEdits, fields, structure } from './letter.js?v=1.3.191';
import { loadDrive, say } from './drive.js?v=1.3.191';
import { fileTool } from './ownfiles.js?v=1.3.191';

const IDLE=1500;
/* info: { id, company, top } der Datei. sync(rev) lädt neu, wenn eine andere Fassung da ist, flush() speichert sofort. */
export function textPanel(info){
  const node=el('div','fxform'),msg=el('div','note');msg.setAttribute('role','status');
  let key='',loading='',gap=false,list=[],tm=0,run=null,off=false;
  const grow=t=>{t.style.height='auto';t.style.height=t.scrollHeight+2+'px'},open=()=>list.filter(f=>f.t.value!==f.text);
  const later=()=>{clearTimeout(tm);tm=setTimeout(()=>{if(open().every(f=>f.t.value.trim()))flush().catch(()=>{})},IDLE)};
  function draw(paras){
    node.textContent='';list=[];const st=structure(paras);
    if(!st){node.append(el('p','note','The app cannot find the paragraphs in this file. Change it in Word and upload it again'),msg);return}
    gap=st.gap;list=fields(st,info.company,info.top);
    for(const f of list){const l=el('label','fxf'),t=f.t=el('textarea','fld');t.rows=1;t.value=f.text;t.maxLength=6000;t.lang=st.lang;t.oninput=()=>{grow(t);later()};t.onchange=()=>flush().catch(()=>{});l.append(el('span','stfl',f.label),t);node.append(l)}
    node.append(msg);list.forEach(f=>grow(f.t))}
  async function sync(rev){
    if(!rev||off||rev===key||rev===loading||run)return;
    if(open().length)return; // erst speichern, was gerade getippt wird. Ist die Fassung veraltet, meldet das der Speicherversuch.
    loading=rev;try{const d=await fileTool('read_letter',{id:info.id});if(off||loading!==rev||open().length)return;key=d.revision;msg.textContent='';draw(d.paras)}
    catch(e){console.warn('letter text',e);if(!list.length){node.textContent='';node.append(el('p','note','The text could not be loaded'))}}
    finally{if(loading===rev)loading=''}}
  async function save(){
    const now=open();if(!now.length)return;const edits=now.flatMap(f=>fieldEdits(f,f.t.value,gap)),texts=now.map(f=>f.t.value);msg.textContent='Saving';msg.classList.remove('warn');
    try{const r=await fileTool('write_letter',{id:info.id,revision:key,edits,byApp:false});key=r.revision;
      /* Zeilennummern nachziehen, ohne die Felder neu zu zeichnen, damit der Cursor stehen bleibt */
      const extra=new Map(edits.map(e=>[e.n,(e.text.match(/[\v\n]/g)||[]).length]));
      for(const f of list)f.ns=f.ns.flatMap(n=>Array.from({length:1+(extra.get(n)||0)},(_,i)=>r.moved(n)+i));
      now.forEach((f,i)=>{f.text=texts[i]});msg.textContent=''}
    catch(e){console.warn('save letter',e);
      if(e.code==='changed'){list.forEach(f=>{f.text=f.t.value});key='';toast('The letter was changed somewhere else, your last edit was not saved');await loadDrive(true);return}
      msg.textContent=say(e);msg.classList.add('warn');throw e}
    await loadDrive(true)}
  /* nacheinander, was währenddessen dazukommt, folgt im nächsten Durchgang */
  function flush(){clearTimeout(tm);if(!run)run=(async()=>{while(open().length)await save()})().finally(()=>{run=null});return run}
  let w=0;const ro=new ResizeObserver(()=>{if(node.clientWidth!==w){w=node.clientWidth;requestAnimationFrame(()=>list.forEach(f=>grow(f.t)))}});ro.observe(node);
  return{node,sync,flush,dirty:()=>!!run||open().length>0,destroy(){const p=flush();off=true;ro.disconnect();p.catch(e=>toast(say(e),{kind:'err'}))}}}
