// Bewerbungsordner in der App: Tab Documents, PDF-Fenster und der Explorer über alle Ordner. Daten in drive.js, Seitenanzeige in pdfview.js, Textfelder in lettertext.js.
import { S } from '../core/state.js?v=1.3.205';
import { $, host, https, PHN, toast, toastUndo } from '../core/util.js?v=1.3.205';
import { blankState, closeDetail, dialog, drawerFocus, drawerOpen, el } from '../core/ui.js?v=1.3.205';
import { connectGoogle } from '../google.js?v=1.3.205';
import { openArchive } from './board.js?v=1.3.205';
import { moveApp } from './drag.js?v=1.3.205';
import { openDetail, save } from './detail.js?v=1.3.205';
import { go as runLetter, markGot, openRewrite, refreshPdf, saveStart, ui } from './coverletter.js?v=1.3.205';
import { D, KIND, appOfFolder, download, filesOf, freshen, isAuth, isOwn, kindOf, listed, loadDrive, longTitle, makeFolders, noFolder, outdated, pick, putFile, readFile, restore, say, startOf, titleOf, trash, when } from './drive.js?v=1.3.205';
import { icon, iconBtn, pdfView } from './pdfview.js?v=1.3.205';
import { textPanel } from './lettertext.js?v=1.3.205';
import { fileTool } from './ownfiles.js?v=1.3.205';
import { saveTemplate } from './basefiles.js?v=1.3.205';

const I={file:'<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',fold:'<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h5l2 2.5h8A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z"/>',
  ext:'<path d="M7 17 17 7M8 7h9v9"/>',dl:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',plus:'<path d="M12 5v14M5 12h14"/>',r:'<path d="M9 6l6 6-6 6"/>',edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  side:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',find:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  dots:'<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>'};
const FILES='.pdf,.docx',mq=matchMedia('(max-width:860px)');
const count=(n,w='file')=>n+' '+w+(n===1?'':'s');

/* ---------- Bausteine ---------- */
const btn=(t,cls,fn,ic)=>{const b=el('button','btn'+(cls?' '+cls:''));b.type='button';if(ic)b.innerHTML=icon(ic);b.append(el('span','',t));b.onclick=fn;return b};
const link=(t,url,cls,ic)=>{const l=el('a','btn'+(cls?' '+cls:''));if(ic)l.innerHTML=icon(ic);l.append(el('span','',t));l.href=https(url)?url:'https://drive.google.com';l.target='_blank';l.rel='noopener noreferrer';return l};
const closeBtn=()=>{const b=iconBtn('Close',I.x,closeDetail);b.title='';return b};
/* Knopf, der während der Arbeit gesperrt ist */
const busyBtn=(t,cls,fn,ic)=>{const b=btn(t,cls,async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}finally{b.disabled=false}},ic);return b};
const dlBtn=(f,cls,ic)=>busyBtn('Download',cls,()=>download(f,titleOf(f)),ic);
const empty=(h,n,...k)=>{const e=el('div','fxempty');e.append(el('h3','',h),el('div','note',n));const b=k.filter(Boolean);if(b.length){const r=el('div','fxebar');r.append(...b);e.append(r)}return e};
const notice=(t,cls,b)=>{const n=el('div','fxnote '+cls);n.setAttribute('role','status');n.append(el('span','',t));if(b)n.append(b);return n};
const skelRows=n=>{const c=el('div','fxcard');c.setAttribute('role','status');c.setAttribute('aria-label','Loading files');for(let i=0;i<n;i++){const r=el('div','fxrow fxsk');r.append(el('i','a'),el('i','b'));c.append(r)}return c};
const skelPage=()=>{const p=el('div','fxskp');p.setAttribute('role','status');p.setAttribute('aria-label','Loading the document');for(const w of[30,24,52,100,96,99,62,100,94,97,40]){const i=el('i');i.style.width=w+'%';p.append(i)}return p};
const tile=f=>{const s=el('span','fxtile'+(f&&kindOf(f)!=='doc'?' pdf':''));s.innerHTML=icon(f?I.file:I.fold,20);return s};
function row({ic,title,meta,open,sel,end}){
  const r=el('div','fxrow'+(sel?' on':'')),b=el('button','fxgo');b.type='button';b.onclick=open;if(sel)b.setAttribute('aria-current','true');
  const t=el('span','fxtx');t.append(el('span','fxt',title),el('span','note',meta));b.append(ic,t);r.append(b,...(end||[]).filter(Boolean));return r}
const connectBox=()=>empty('Google is not connected','These files are in your own Google Drive. Connect it to see them here',busyBtn('Connect Google','',async()=>{try{await connectGoogle(['docs'],true)}catch(e){toast('Could not open Google. Try again.')}}));
const failBox=()=>empty('Your files could not be loaded','This usually passes after a moment',busyBtn('Try again','',()=>loadDrive(true)));
const editLink=(f,cls,t='Edit in Google Docs',ic)=>link(t,f.url,cls,ic);
const section=(h,files,rowOf)=>{const s=el('section','fxsec'),t=el('div','fxsh');t.append(el('h3','',h),el('span','note',count(files.length)));const c=el('div','fxcard');files.forEach(f=>c.append(rowOf(f)));s.append(t,c);return s};
const meta=(f,id)=>{const s=id&&startOf(id);return KIND[kindOf(f)]+' · '+(s&&s.status==='copied'&&s.letter.id===f.id?'Not adapted yet':when(f.modified))};
const parts=files=>[['Ready to send',files.filter(f=>kindOf(f)!=='doc')],['Draft',files.filter(f=>kindOf(f)==='doc')]].filter(x=>x[1].length);
const addBtn=(id,then)=>btn('Add file','fxadd',()=>{const s=startOf(id);if(s)pick(FILES,async x=>{const r=await putFile(x,{folder:s.folder.id});if(r&&then)then(r)})},I.plus);

/* ---------- Tab Documents in der Bewerbung ---------- */
/* Zahl am Tab nachziehen, sobald die Liste aus Google Drive da ist */
export function countTab(id){const t=document.querySelector('#drawer [data-dt=docs]'),a=S.apps.get(id);if(S.open===id&&t&&a)t.textContent='Documents '+docCount(a)}
/* Verweise, die nicht aus dem Ordner kommen, bleiben als Links stehen */
const others=a=>(a.docs||[]).filter(d=>!(d.auto&&startOf(a.id)));
export const docCount=a=>{const s=startOf(a.id);return(s?D.data?filesOf(a.id).length:[s.letter,s.cv,s.pdf].filter(x=>x&&x.id).length:0)+others(a).length};
export function showDocs(a){
  const box=$('dDocs');if(!box)return;const id=a.id;
  D.view=()=>{if(S.open!==id)return;const b=$('dDocs'),c=S.apps.get(id);if(b&&c){drawDocs(c,b);countTab(id)}};countTab(id);
  if(startOf(id))freshen();drawDocs(a,box)}
function drawDocs(a,box){
  const id=a.id,s=startOf(id),oth=others(a);box.textContent='';
  if(!s){const pre=['merkliste','anschreiben'].includes(a.phase),can=noFolder().includes(id),mk=(cls,ic)=>busyBtn('Create folder',cls,async()=>{await makeFolders([id]);if(!startOf(id)&&isAuth(D.err)&&S.open===id){box.textContent='';box.append(connectBox())}else if(D.view)D.view()},ic);
    if(oth.length){if(can){const r=el('div','fxbar');r.append(mk('fxadd',I.plus));box.append(r)}}
    else{
      box.append(blankState('folder','No documents yet',pre?'Start the application and the folder appears here with your cover letter and CV':can?'Create a folder and add the cover letter and CV you sent':'The folder appears here when you start an application in the app',can?mk(''):null))}}
  else if(!listed(id)){if(!D.err)box.append(skelRows(3));else box.append(isAuth(D.err)?connectBox():failBox())}
  else{const fs=filesOf(id);
    parts(fs).forEach(([h,l])=>box.append(section(h,l,f=>row({ic:tile(f),title:titleOf(f),meta:meta(f,id),open:()=>openViewer(id,f.id),end:[kindOf(f)==='doc'?editLink(f,'sm','Edit'):dlBtn(f,'sm')]}))));
    if(!fs.length)box.append(s.letter.id?empty('This folder is empty','Its files were deleted. Add a file or start again'):empty('This folder is empty','Add the cover letter and CV you sent, then you can read them here'));
    const bar=el('div','fxbar');bar.append(addBtn(id));if(s.folder.url){bar.append(link('Open in Google Drive',s.folder.url,'',''));bar.lastChild.insertAdjacentHTML('beforeend',icon(I.ext))}box.append(bar)}
  if(oth.length){const c=el('div','fxcard');oth.forEach(d=>{const u=d.assetId?'/_blob/'+d.assetId:d.url,r=el('div','fxrow fxlk'),t=el('span','fxtx');t.append(el('span','fxt',d.label||'Document'));if(d.note)t.append(el('span','note',d.note));r.append(t);
      if(u&&(https(u)||u.startsWith('/_blob/'))){const l=el('a','btn sm','Open');l.href=u;l.target='_blank';l.rel='noopener noreferrer';l.insertAdjacentHTML('beforeend',icon(I.ext,14));r.append(l)}c.append(r)});
    const x=el('section','fxsec'),t=el('div','fxsh');t.append(el('h3','','Links'),el('span','note',count(oth.length,'link')));x.append(t,c);box.append(x)}
}

/* ---------- Eine Datei anzeigen, gemeinsam für PDF-Fenster und Explorer ---------- */
function preview(){
  const v=pdfView(),note=el('div','fxnotes'),pane=el('div','fxpane');pane.append(note,v.node);let key='',tok=0;
  const gone=o=>{key='';tok++;note.textContent='';note.append(notice('This file was deleted','bad',busyBtn('Try again','sm',async()=>{await loadDrive(true)})));
    v.fill(empty('Nothing to show',o.pdf?'Add the file again or create a new PDF from the draft':o.hint||'Add the file again',...(o.fix||[])))};
  async function open(f,o={}){
    note.textContent='';if(o.note)note.append(o.note);
    const k=f.id+'|'+f.modified;if(k===key)return;const same=key.startsWith(f.id+'|'),t=++tok;key=k;
    const word=kindOf(f)==='word';
    if(word&&!isOwn(f.id)){const cv=titleOf(f)==='CV';v.fill(empty('No preview for Word files','Add '+(cv?'your CV':'this file')+' as a PDF to read it here and send it as it looks',btn('Replace with a PDF','',()=>pick('.pdf',x=>putFile(x,{replace:f.id})))));return}
    if(!same)v.fill(skelPage());
    try{const r=await readFile(f,word?'pdf':'');if(t!==tok)return;await v.show(r.bytes)}
    catch(e){if(t!==tok)return;console.warn('preview',e);key='';
      if(e&&e.code==='file_gone')return gone(o);
      if(isAuth(e))return v.fill(connectBox());
      const pw=e&&e.name==='PasswordException',bad=e&&/^(InvalidPDF|FormatError)/.test(e.name),big=e&&e.code==='too_large';
      v.fill(empty(pw?'This PDF is protected with a password':bad?'This PDF cannot be shown here':big?say(e):'This file could not be loaded',pw||bad||big?f.url?'Open it in Google Drive to read it':'Download it to read it':'This usually passes after a moment',
        pw||bad||big?f.url?link('Open in Google Drive',f.url):dlBtn(f,''):busyBtn('Try again','',()=>open(f,o))))}}
  const box=n=>{key='';tok++;note.textContent='';v.fill(n)},wait=()=>{if(key!=='wait'){box(skelPage());key='wait'}};
  return{pane,pager:v.pager,zoom:v.zoom,open,gone,box,wait,destroy:()=>{tok++;v.destroy()}}}

/* Fenster mit fester Höhe, in dem nur die Seiten oder Listen scrollen. build() zeichnet neu, wenn das Fenster zwischen Handy und Desktop wechselt. */
function frame(label,build,update){
  if(frame.off)frame.off();const dr=drawerOpen(true);dr.classList.add('stwide','fview');dr.setAttribute('aria-label',label);
  const alive=()=>dr.classList.contains('fview')&&frame.me===me&&$('scrim').classList.contains('on'),me={};frame.me=me;
  const make=()=>{dr.textContent='';build(dr,mq.matches);update()},turn=()=>alive()?make():off(),back=()=>{if(document.visibilityState!=='visible')return;if(alive())freshen(3000);else off()};
  const off=()=>{mq.removeEventListener('change',turn);document.removeEventListener('visibilitychange',back);window.removeEventListener('focus',back);frame.off=null;if(frame.end)frame.end();frame.end=null};
  mq.addEventListener('change',turn);document.addEventListener('visibilitychange',back);window.addEventListener('focus',back);frame.off=off;
  D.view=()=>{if(alive())update()};make();drawerFocus();return dr}
export function menu(items){
  const w=el('span','pmw'),m=el('div','pmenu');m.hidden=true;const b=iconBtn('More actions',I.dots,e=>{e.stopPropagation();m.hidden=!m.hidden;b.setAttribute('aria-expanded',String(!m.hidden));
    if(!m.hidden)setTimeout(()=>document.addEventListener('click',()=>{m.hidden=true;b.setAttribute('aria-expanded','false')},{once:true}))});b.setAttribute('aria-expanded','false');
  items.filter(Boolean).forEach(([t,fn,cls])=>{const x=el('button',cls||'',t);x.type='button';x.onclick=fn;m.append(x)});w.append(b,m);return w}
const crumbs=(...k)=>{const n=el('nav');n.setAttribute('aria-label','Breadcrumb');k.forEach(([t,fn],i)=>{if(i)n.append(el('span','','›'));const long=/^(Pipeline|Files|Documents)$/.test(t)?'':' long';if(fn){const b=el('button','bcl'+long,t);b.type='button';b.title=long&&t;b.onclick=fn;n.append(b)}else n.append(el('span','cur'+long,t))});return n};

/* ---------- PDF-Fenster einer Bewerbung ---------- */
const PRE=['merkliste','anschreiben'];
/* Vor dem Bewerben ist das Fenster die Leseansicht: das Anschreiben als PDF, daneben der Text zum Ändern, unten der eine Weg weiter.
   Ältere Anschreiben liegen in Google Docs, dort ändert man sie dort und das PDF zieht nach (ow ist dann false).
   Danach bleibt das PDF, wie es verschickt wurde, und wird nur auf Wunsch erneuert. fileId 'letter' meint das Anschreiben. */
export function openViewer(id,fileId){
  const a0=S.apps.get(id);if(!a0||!startOf(id))return;let cur=fileId,side=true,seen='',H,A,F,T,R,C,L,E,editing=false;const pv=preview();
  const ow=PRE.includes(a0.phase)&&isOwn(startOf(id).letter.id),tp=ow?textPanel({id:startOf(id).letter.id,company:a0.company,top:!!startOf(id).blank}):null;
  const isLetter=x=>{const s=startOf(id);return x==='letter'||x===s.letter.id||!!s.pdf&&x===s.pdf.id};let onLetter=isLetter(fileId);
  const back=()=>{S.dTab={id,t:'docs'};openDetail(id)};
  const updatePdf=async()=>{await refreshPdf(id);const e=ui(id).updErr;if(e){toast(say(e),{kind:'err'});return}const s=startOf(id);if(s&&s.pdf)go(s.pdf.id);toast('PDF updated')};
  const go=x=>{cur=x;editing=false;onLetter=isLetter(x);update()};
  /* Der CV gehört zu allen Bewerbungen. Hier wird er nur ausgetauscht oder weggelassen, die Datei selbst bleibt. */
  const shared=f=>isOwn(f.id)&&f.folder!==startOf(id).folder.id;
  const swap=f=>pick(FILES,async x=>{if(!shared(f)){await putFile(x,{replace:f.id});return}const r=await putFile(x,{folder:startOf(id).folder.id});if(r){await saveStart(id,{cv:{id:r.id,name:r.name,url:''}});go(r.id)}});
  const asTpl=async()=>{try{await tp.flush();const t=await saveTemplate(startOf(id).letter.id,id,S.apps.get(id).company);await loadDrive(true);toast('Saved as template, '+t.dir)}catch(e){toast(say(e),{kind:'err'})}};
  async function remove(f){
    const s=startOf(id),k=['pdf','cv'].find(x=>s[x]&&s[x].id===f.id),before={docs:(S.apps.get(id).docs||[]),start:k&&{[k]:s[k],status:s.status}};
    const keep=shared(f);try{if(!keep)await trash(f.id)}catch(e){toast(say(e),{kind:'err'});return}
    if(k)await saveStart(id,{[k]:null,...(k==='pdf'&&s.status==='pdf'?{status:'review'}:{})});
    await save(id,{docs:before.docs.filter(d=>!f.url||d.url!==f.url)});await loadDrive(true);if(frame.me===own){if(!filesOf(id).length)back();else if(PRE.includes(S.apps.get(id).phase))go('letter')}
    toastUndo(titleOf(f)+' removed',async()=>{try{if(!keep)await restore(f.id);if(before.start)await saveStart(id,before.start);await save(id,{docs:before.docs});await loadDrive(true)}catch(e){toast(say(e),{kind:'err'})}})}
  function build(dr,ph){
    H=el('div','dh ph');A=el('div','fxside');F=el('div','fxfoot');T=el('div','fxmain');R=el('div','fxrf');const body=el('div','fxbody');
    if(ow){E=el('aside','fxedit');C=el('div');L=el('div','fxedf');E.append(C,tp.node,L)}
    if(ph){T.append(pv.pane);if(E)T.append(E);body.append(T);const t=el('div','fxtools');t.append(pv.pager,pv.zoom);F.append(t,el('div','fxact'));dr.append(H,body,F)}
    else{const t=el('div','fxtools');if(ow){t.append(pv.pager,pv.zoom);T.append(t,pv.pane);body.append(T,E);dr.append(H,body,R);return}
      const b=iconBtn('Hide files',I.side,()=>{side=!side;A.hidden=!side;b.title=side?'Hide files':'Show files';b.setAttribute('aria-label',b.title)});A.hidden=!side;t.append(b,pv.pager,pv.zoom);T.append(t,pv.pane);body.append(A,T);dr.append(H,body,R)}}
  const addFile=()=>btn('Add file','',()=>pick(FILES,async x=>{const r=await putFile(x,{folder:startOf(id).folder.id});if(r)go(r.id)}));
  function update(){
    const a=S.apps.get(id),s=startOf(id),ph=mq.matches,u=ui(id);if(!a||!s)return;const rv=PRE.includes(a.phase)&&!!s.letter.id;
    const all=filesOf(id),letter=all.find(x=>x.id===s.letter.id),fs=rv?all.filter(x=>x!==letter):all;
    if(onLetter&&(rv||cur==='letter'))cur=s.pdf?s.pdf.id:rv?'':s.letter.id;
    let f=fs.find(x=>x.id===cur);
    /* Ist die Liste noch nicht da, reicht für den Anfang, was in der Bewerbung steht */
    if(!f&&!listed(id)){const k=['letter','cv','pdf'].find(x=>s[x]&&s[x].id===cur);if(k&&!D.err)f={...s[k],mime:k==='letter'?isOwn(s[k].id)?'word':'application/vnd.google-apps.document':/\.docx$/i.test(s[k].name)?'word':'application/pdf',modified:'',wait:true}}
    const kind=f&&kindOf(f),title=rv&&onLetter?'Cover letter':f?titleOf(f):s.pdf&&s.pdf.id===cur?'Cover letter':'Document',old=f&&outdated(id,f);
    const writing=rv&&(!!u.run||s.status==='copied'),pdf=rv&&s.pdf&&fs.find(x=>x.id===s.pdf.id);
    /* Fehlt das PDF oder ist der Brief neuer, einmal je Stand des Briefs erneuern */
    const need=rv&&letter&&!writing&&(!pdf||outdated(id,pdf)),rev=letter&&(letter.rev||letter.modified);
    if(tp&&letter&&!writing)tp.sync(letter.rev);
    if(need&&!u.upd&&seen!==rev){seen=rev;refreshPdf(id);return}
    const failed=!!need&&!u.upd&&(!!u.updErr||!pdf),ready=pdf&&!writing&&!u.upd&&!failed;
    const more=ow&&onLetter?letter&&!writing&&menu([['Rewrite',async()=>{await tp.flush().catch(()=>{});openRewrite(id)}],['Save as template',asTpl],['Upload my edited Word file',upload],letter.ai&&letter.ai!==letter.rev&&['Undo my changes',undo]]):f&&!f.wait&&menu(rv&&onLetter?[letter&&['Rewrite',()=>openRewrite(id)],['Open in Google Drive',()=>window.open(f.url,'_blank','noopener')]]
      :[f.url&&['Open in Google Drive',()=>window.open(f.url,'_blank','noopener')],kind!=='doc'&&['Replace file',()=>swap(f)],['Remove from folder',()=>remove(f),'danger']]);
    const next=()=>{const b=btn('Download and apply','pri',()=>sendOff(id,pdf,s.cv&&all.find(x=>x.id===s.cv.id)));b.disabled=!ready;return b};
    /* Erst speichern, was noch im Feld steht, dann mit dem neuen PDF weiter */
    const fresh=async()=>{await tp.flush();if(outdated(id,filesOf(id).find(x=>x.id===startOf(id).pdf.id)||{}))await refreshPdf(id);const e=ui(id).updErr;if(e)throw e};
    const get=(name,cls,fn)=>{const b=busyBtn(name,cls,async()=>{try{await fresh()}catch(e){toast(say(e),{kind:'err'});return}await fn(filesOf(id),startOf(id))});b.disabled=!ready;return b};
    const acts=ow?[get('Word','',async(l,z)=>{if(await download(l.find(x=>x.id===z.letter.id),'Word file'))markGot(id)}),get('Download PDF','pri',(l,z)=>sendOff(id,l.find(x=>x.id===z.pdf.id),z.cv&&l.find(x=>x.id===z.cv.id),true))]:rv?[letter&&editLink(letter,'',ph?'Edit':'Edit in Google Docs',ph?I.edit:''),next()]:!f||f.wait?[]:kind==='doc'?[s.letter.id===f.id&&s.status!=='copied'&&busyBtn(s.pdf?'Update PDF':'Create PDF','',updatePdf),editLink(f,'pri')]
      :[kind==='pdf'&&s.pdf&&s.pdf.id===f.id&&letter&&editLink(letter,'',ph?'Edit':'Edit in Google Docs',ph?I.edit:''),dlBtn(f,'pri',I.dl)];
    H.textContent='';const bc=el('div','phbc'),r=el('div','fxacts');
    bc.append(crumbs(...(ph?[]:[['Pipeline',closeDetail]]),[a.company,rv?()=>openDetail(id):back],[rv?'Cover letter':'Documents']),r);if(!ph&&!rv)r.append(...acts.filter(Boolean));r.append(...[more,closeBtn()].filter(Boolean));H.append(bc);
    const warn=rv&&!writing?s.warn||[]:[];
    if(ph){const t=el('div','ptabs');t.setAttribute('role','tablist');const tab=(on,name,fn)=>{const b=el('button',on?'on':'',name);b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(on));b.onclick=fn;t.append(b)};
      if(rv&&!pdf)tab(onLetter&&!editing,'Cover letter',()=>go('letter'));
      if(ow&&letter&&!writing)fs.sort((x,y)=>(y===pdf)-(x===pdf));
      const edit=()=>{if(ow&&letter&&!writing)tab(editing,'Edit text',()=>{go('letter');editing=true;update()})};if(!pdf)edit();
      fs.forEach(x=>{tab(x.id===cur&&!editing,s.letter.id===x.id?'Draft':titleOf(x),()=>go(x.id));if(x===pdf)edit()});H.append(t);const on=t.querySelector('.on');if(on)t.scrollLeft=on.offsetLeft-16;
      const c=F.querySelector('.fxact');c.textContent='';c.append(...acts.filter(Boolean));c.hidden=!c.children.length;if(ow){pv.pane.hidden=editing;E.hidden=!editing;F.querySelector('.fxtools').hidden=editing}}
    else{const h=el('div','fxhd'),l=el('div','fxhl');l.append(el('h2','',title));if(rv&&onLetter){if(!failed&&(letter||writing||!D.data))l.append(ready?el('span','chip ok','Ready'):el('span','chip',writing?'Writing':'Updating'))}else if(f)l.append(el('span','chip',KIND[kind]));h.append(l,el('div','note',f?f.name:''));H.append(h);
      R.textContent='';R.hidden=!rv;if(rv)R.append(el('span','note',!letter?'':ow?'Changes are saved on their own':'Changes in Google Docs show up here on their own'),...acts.filter(Boolean));
      A.textContent='';if(warn.length)A.append(checkFirst(warn));
      const item=x=>row({ic:tile(x),title:titleOf(x),meta:meta(x,id),sel:x.id===cur,open:()=>go(x.id)});
      if(!D.data)A.append(skelRows(rv?2:3));else{(rv?fs.length?[['Files',fs]]:[]:parts(fs)).forEach(([t,l])=>A.append(section(t,l,item)));A.append(addBtn(id,x=>go(x.id)))}
      if(ow){L.textContent='';if(D.data){if(fs.length)L.append(section('Files',fs,item));L.append(addBtn(id,x=>go(x.id)))}}}
    if(ow){C.textContent='';if(warn.length)C.append(checkFirst(warn));tp.node.hidden=writing||!letter}
    if(editing&&(writing||!letter))editing=false;
    if(rv&&onLetter){
      if(writing)return pv.box(empty('The cover letter is not ready yet','It appears here as soon as it is written'));
      if(u.updErr&&isAuth(u.updErr)&&!ow)return pv.box(connectBox());
      const again=cls=>btn('Try again',cls,()=>refreshPdf(id));
      if(f&&!f.wait)return pv.open(f,{note:u.upd?notice('Updating the PDF with your changes','info'):failed?notice('The PDF could not be updated','bad',again('sm')):ph&&warn.length&&!ow?checkFirst(warn,true):null,fix:[again('')]});
      if(failed)return pv.box(empty('The PDF could not be created',say(u.updErr),again('')));
      if(listed(id)&&!letter)return pv.gone({hint:'The app can write it again from your latest cover letter',fix:[btn('Start again','',()=>{closeDetail();runLetter(id,{fresh:true})}),addFile()]})}
    if(f&&f.wait&&!D.err||rv&&onLetter&&(listed(id)||!D.err))return pv.wait();
    if(!f||f.wait){if(!listed(id)&&D.err)return pv.box(isAuth(D.err)?connectBox():failBox());
      return pv.gone({pdf:!!letter,fix:[letter&&s.status!=='copied'&&(!s.pdf||s.pdf.id===cur)&&busyBtn('Create PDF','',updatePdf),addFile()]})}
    pv.open(f,{note:old&&notice('The draft changed after this PDF was made','warn',busyBtn('Update PDF','sm',updatePdf)),pdf:!!letter,fix:[addFile()]})}
  const upload=()=>pick('.docx',async x=>{toast('Reading your file');try{await tp.flush().catch(()=>{});await fileTool('put_letter',{id:startOf(id).letter.id,file:x});await loadDrive(true);toast('Your Word file is in')}catch(e){toast(say(e),{kind:'err'})}});
  const undo=async()=>{try{await tp.flush().catch(()=>{});await fileTool('undo_letter',{id:startOf(id).letter.id});await loadDrive(true);toast('Your changes are undone')}catch(e){toast(say(e),{kind:'err'})}};
  freshen(3000);frame('Documents',build,update);const own=frame.me;frame.end=()=>{pv.destroy();if(tp)tp.destroy()}}

/* Hinweise aus der Prüfung des Briefs. Am Handy zugeklappt, damit das PDF Platz hat. */
function checkFirst(list,fold){
  const w=el(fold?'details':'section','fxcheck'),ul=el('ul');list.forEach(t=>ul.append(el('li','',t)));
  w.append(el(fold?'summary':'h3','',fold?'Check first, '+count(list.length,'point'):'Check first'),ul);return w}

/* Herunterladen, Anzeige öffnen (quiet: nur anbieten) und fragen, ob die Bewerbung raus ist. Das neue Fenster muss direkt im Klick aufgehen, sonst sperrt es der Browser. */
function sendOff(id,pdf,cv,quiet){
  const a=S.apps.get(id),url=/^https?:\/\//i.test(a.link||'')?a.link:'',visit=()=>window.open(url,'_blank','noopener');if(url&&!quiet)visit();
  const list=el('div','stlist'),item=(title,note,end)=>{const r=el('div','strow'),t=el('div','strt'),e=el('div','stend'),n=el('div','note',note);n.title=note;t.append(el('div','stt',title),n);e.append(end);r.append(t,e);list.append(r);return e};
  const yes=btn('Yes, applied','pri',()=>{closeDetail();moveApp(id,'beworben')}),{body}=dialog('Did you send it?',[a.company,a.position].filter(Boolean).join(' · '),btn('Not yet','',closeDetail),yes);
  const file=(f,label)=>{const e=item(label,f.name,el('span','chip','Downloading'));const get=async()=>{e.replaceChildren(el('span','chip','Downloading'));const ok=await download(f,label,true);e.replaceChildren(ok?el('span','chip ok','Downloaded'):btn('Download','sm',get))};return get};
  /* nacheinander, sonst verwirft mancher Browser den zweiten Download */
  const jobs=[[pdf,'Cover letter'],[cv,'CV']].filter(x=>x[0]).map(([f,l])=>file(f,l));(async()=>{for(const get of jobs)await get()})();
  if(url)item('Job posting',host(url),btn(quiet?'Open':'Open again','sm',visit));body.append(list);markGot(id)}

/* ---------- Explorer ---------- */
export function openFiles(){
  let dir='',file='',q='';const open=new Set(['root']);let H,N,M,F;const pv=preview();let wide=null;
  const folders=()=>D.data?[...D.data.folders].sort((a,b)=>b.mine-a.mine||a.name.localeCompare(b.name)):[],inside=d=>D.data.files.filter(f=>f.folder===d.id).sort((a,b)=>(kindOf(a)==='doc')-(kindOf(b)==='doc')||b.modified.localeCompare(a.modified));
  const go=(d,f)=>{dir=d;file=f||'';q='';if(d)open.add(d);update()};
  const newest=l=>l.map(f=>f.modified).sort().at(-1),dirMeta=l=>count(l.length)+(l.length?' · '+when(newest(l),false):'');
  const act=f=>kindOf(f)==='doc'?editLink(f,'sm','Edit'):dlBtn(f,'sm');
  const field=()=>{const w=el('div','fxfind');w.innerHTML=icon(I.find);const i=el('input','fld');i.type='search';i.placeholder='Search files';i.setAttribute('aria-label','Search files');i.value=q;i.oninput=()=>{q=i.value;list()};w.append(i);return w};
  function build(dr,ph){wide=!ph;H=el('div','fxtop');N=el('div','fxtree');M=el('div','fxmain');F=el('div','fxfoot');const b=el('div','fxbody');
    if(ph){b.append(M);dr.append(H,b,F)}else{const s=el('div','fxside fxnav');s.append(field(),N);b.append(s,M);dr.append(H,b)}}
  const drive=()=>{if(!D.data.root.url)return'';const l=link('Open in Google Drive',D.data.root.url);l.insertAdjacentHTML('beforeend',icon(I.ext));return l};
  const headLine=()=>{const h=el('div','dh'),t=el('div','dht');t.append(el('h2','','Files'),el('div','note',D.data?count(D.data.folders.length,'folder')+' · '+count(D.data.files.filter(f=>f.folder).length):''));const r=el('div','dha');
    if(wide&&[...S.apps.values()].some(x=>x.phase==='absage'))r.append(btn('Rejections','',openArchive)); // am Handy ist das ein Tab der Pipeline
    if(wide&&D.data&&D.data.root)r.append(drive());r.append(closeBtn());h.append(t,r);return h};
  const makeBtn=ids=>busyBtn(ids.length===1?'Create folder':'Create '+ids.length+' folders','sm',()=>makeFolders(ids));
  function tree(){
    N.textContent='';if(!D.data)return;const node=(k,name,lvl,f,sel,fn)=>{const r=el('div','fxn'+(sel?' on':''));r.style.paddingLeft=lvl+'px';
        if(!f){const c=el('button','fxtw');c.type='button';const o=open.has(k);c.setAttribute('aria-label',(o?'Close ':'Open ')+name);c.setAttribute('aria-expanded',String(o));c.innerHTML=icon(I.r,14);c.onclick=()=>{o?open.delete(k):open.add(k);tree()};r.append(c)}
        const b=el('button','fxnb'+(f&&kindOf(f)!=='doc'?' pdf':''));b.type='button';b.title=name;b.innerHTML=icon(f?I.file:I.fold);b.append(el('span','',name));if(sel)b.setAttribute('aria-current','true');b.onclick=fn;r.append(b);N.append(r)};
    if(!D.data.root)return;const root=D.data.root,none=!q.trim();node('root',root.name,0,null,none&&!dir&&!file,()=>go(''));if(!open.has('root'))return;
    folders().forEach(d=>{node(d.id,d.name,16,null,none&&dir===d.id&&!file,()=>go(d.id));if(open.has(d.id))inside(d).forEach(f=>node(f.id,longTitle(f,d.mine),60,f,none&&file===f.id,()=>go(d.id,f.id)))});
    inside(root).forEach(f=>node(f.id,longTitle(f),40,f,none&&file===f.id,()=>go('',f.id)))}
  function list(){
    const s=q.trim().toLowerCase(),d=dir&&folders().find(x=>x.id===dir),f=file&&D.data.files.find(x=>x.id===file),a=d&&appOfFolder(d);if(wide)tree();
    M.textContent='';F.textContent='';F.hidden=true;const foot=n=>{const r=el('div','fxact');r.append(n);F.append(r);F.hidden=false};
    const openApp=()=>btn('Open application','',()=>openDetail(a.id));
    /* Was bei uns liegt und zu keiner Bewerbung mehr gehört, lässt sich hier löschen. Einen Tag lang geht es zurück. */
    const del=(x,label,back)=>isOwn(x.id)&&menu([['Delete '+label,async()=>{try{await trash(x.id);await loadDrive(true)}catch(e){toast(say(e),{kind:'err'});return}go(back);toastUndo((label==='folder'?x.name:longTitle(x))+' deleted',async()=>{try{await restore(x.id);await loadDrive(true)}catch(e){toast(say(e),{kind:'err'})}})},'danger']]);
    const top=(name,info,chip,...k)=>{const h=el('div','fxhead'),l=el('div','fxtx'),t=el('div','fxhl');t.append(el('h3','',name));if(chip)t.append(el('span','chip',chip));l.append(t,el('div','note',info));h.append(l);const b=k.filter(Boolean);if(b.length){const r=el('div','fxacts');r.append(...b);h.append(r)}M.append(h)};
    const card=rows=>{const w=el('div','fxscroll'),c=el('div','fxcard');c.append(...rows);w.append(rows.length?c:empty('This folder is empty',a?'Open the application and add the files you sent':'Files the app creates for this application appear here'));M.append(w)};
    if(s){const by=new Map(D.data.folders.map(x=>[x.id,x])),hit=D.data.files.filter(x=>x.folder).map(x=>({f:x,d:by.get(x.folder)})).filter(x=>((x.d?x.d.name:'')+' '+longTitle(x.f,x.d&&x.d.mine)+' '+KIND[kindOf(x.f)]+' '+x.f.name).toLowerCase().includes(s)).sort((x,y)=>y.f.modified.localeCompare(x.f.modified));
      top('Results',count(hit.length));if(hit.length)card(hit.map(({f:x,d:y})=>row({ic:tile(x),title:longTitle(x,y&&y.mine),meta:(y?y.name+' · ':'')+when(x.modified,false),open:()=>go(y?y.id:'',x.id),end:[act(x)]})));
      else M.append(empty('No files found','Try the company or the type of document',btn('Clear search','',()=>{q='';const i=$('drawer').querySelector('.fxfind input');if(i){i.value='';i.focus()}list()})));return}
    if(f){const bt=ic=>kindOf(f)==='doc'?editLink(f,'pri'):dlBtn(f,'pri',ic);top(longTitle(f,d&&d.mine),f.name,'',!a&&del(f,'file',dir),wide&&bt(I.dl));const t=el('div','fxtools');t.append(pv.pager,pv.zoom);
      if(wide)M.append(t,pv.pane);else{M.append(pv.pane);F.append(t);foot(bt(I.dl))}
      pv.open(f,{fix:[btn('Back to the folder','',()=>go(dir))]});return}
    if(d){const l=inside(d);top(d.name,dirMeta(l),a&&PHN[a.phase],!a&&!d.mine&&del(d,'folder',''),wide&&a&&openApp());card(l.map(x=>row({ic:tile(x),title:longTitle(x,d.mine),meta:meta(x,a&&a.id),open:()=>go(d.id,x.id),end:[act(x)]})));if(!wide&&a)foot(openApp());return}
    const chev=()=>{const c=el('span','fxchev');c.innerHTML=icon(I.r);return c};
    if(wide)top(D.data.root.name,count(D.data.folders.length,'folder'));
    if(D.err)M.append(notice(isAuth(D.err)?'Older files are in your Google Drive':'Your older files in Google Drive could not be loaded','info',isAuth(D.err)?busyBtn('Connect','sm',async()=>{try{await connectGoogle(['docs'],true)}catch(e){toast('Could not open Google. Try again.')}}):busyBtn('Try again','sm',()=>loadDrive(true))));
    const miss=noFolder();if(miss.length)M.append(notice(count(miss.length,'running application')+(miss.length===1?' has':' have')+' no folder yet','info',makeBtn(miss)));
    card([...folders().map(x=>{const y=appOfFolder(x);return row({ic:tile(),title:x.name,meta:dirMeta(inside(x)),open:()=>go(x.id),end:[y&&el('span','chip',PHN[y.phase]||y.phase),chev()]})}),...inside(D.data.root).map(x=>row({ic:tile(x),title:longTitle(x),meta:meta(x),open:()=>go('',x.id),end:[act(x)]}))])}
  function update(){
    if(D.data){if(file&&!D.data.files.some(f=>f.id===file)){file='';toast('This file was deleted')}if(dir&&!D.data.folders.some(d=>d.id===dir))dir=''}
    const side=H.parentNode.querySelector('.fxside');H.textContent='';
    if(!D.data||!D.data.root){H.append(headLine());if(side)side.hidden=true;F.hidden=true;M.textContent='';
      M.append(D.data?noFolder().length?blankState('folder','No documents yet','Create a folder for each application you already sent, then add your files there',makeBtn(noFolder())):blankState('folder','No documents yet','Start an application and its folder appears here with your cover letter and CV'):!D.err?skelRows(4):isAuth(D.err)?S.starts.size?connectBox():blankState('folder','No documents yet','Start an application and its folder appears here with your cover letter and CV'):failBox());return}
    if(side){side.hidden=false;const i=side.querySelector('input');if(i.value!==q)i.value=q}
    if(wide)H.append(headLine());
    else if(!dir&&!file)H.append(headLine(),field());
    else{const d=folders().find(x=>x.id===dir),bc=el('div','phbc');bc.append(crumbs(['Files',()=>go('')],...(d?[[d.name,file?()=>go(dir):null]]:[]),...(d?[]:[[longTitle(D.data.files.find(x=>x.id===file))]])),closeBtn());H.append(bc)}
    list()}
  freshen(3000);frame('Files',build,update);frame.end=pv.destroy}

/* Start: initFiles */
export function initFiles(){$('filesBtn').onclick=openFiles}
