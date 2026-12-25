// Stelle von Hand anlegen oder ausfüllen, wenn der Link fehlt oder die Anzeige sich nicht lesen lässt. Braucht keine KI.
import { S } from '../core/state.js?v=1.3.141';
import { $, CATS, catN, host, toast, today } from '../core/util.js?v=1.3.141';
import { closeDetail, drawerOpen, el } from '../core/ui.js?v=1.3.141';
import { openDetail } from './detail.js?v=1.3.141';
import { COUNTRIES, countryFrom, countryOf, normCountry } from '../core/country.js?v=1.3.141';
import { foreignParts } from '../core/lang.js?v=1.3.141';
import { catOf } from './job.js?v=1.3.141';

/* Lesen per Link gescheitert: fillPending schreibt den Grund in position. Ohne Gemini-Key bleibt pending stehen. */
export const fillFailed=a=>/^(Not found: |Position not found)/.test(String(a.position||''))||(!!a.pending&&S.fillStuck.has(a.id));

/* Eingefügter Anzeigentext wird ohne KI gegliedert. Überschrift ist eine kurze Zeile, die mit Doppelpunkt endet, vor einer Liste steht oder typisch beginnt. */
const BUL=/^\s*(?:[-*•·▪◦‣–—●○■]|\d{1,2}[.)])\s+/;
const LONE=/^\s*[-*•·▪◦‣–●○■]\s*$/;
const HEADS=/^(?:(?:deine|ihre|die|your|key|main)\s+)?(?:aufgaben|profil|anforderungen|qualifikation(?:en)?|benefits|kontakt|gehalt|vergütung|tasks|responsibilities|requirements|qualifications|profile|contact|salary|role)$|^(?:das bringst du mit|das bringen sie mit|was dich erwartet|was sie erwartet|was wir bieten|wir bieten|das bieten wir|unser angebot|über uns|about (?:us|the (?:role|job|company|team))|what (?:you|we)(?:['’]ll| will| bring| offer| do| need)?.{0,30}|who (?:you|we) are|why join us|we offer|job description|stellenbeschreibung)$/i;
export function parseJobText(t){
  const L=[];let lone=false;
  String(t||'').replace(/\r\n?/g,'\n').split('\n').forEach(r=>{
    if(LONE.test(r)){lone=true;return}
    const x=r.replace(/\s+/g,' ').trim();if(!x)return;
    const b=lone||BUL.test(x);lone=false;L.push({b,x:b?x.replace(BUL,'').trim():x})});
  let intro='',cur=null;const sections=[];
  L.forEach((l,i)=>{
    const n=L[i+1],bare=l.x.replace(/\s*:$/,'');
    if(!l.b&&n&&bare.length<=80&&(/:$/.test(l.x)||(n.b&&!/[.,;!]$/.test(l.x))||HEADS.test(bare.replace(/[?!]$/,'')))){cur={head:bare,items:[]};sections.push(cur);return}
    if(!cur){
      if(!i&&!l.b&&n&&l.x.length<=1500){intro=l.x;return} // die erste Zeile leitet ein
      cur={head:'Description',items:[]};sections.push(cur)}
    cur.items.push(l.x)});
  return{intro,sections:sections.filter(s=>s.items.length)}}
/* Gespeicherte Anzeige als Text zum Bearbeiten, vollständig und so, dass parseJobText sie wieder gleich gliedert */
export const jobText=j=>!j||!Array.isArray(j.sections)?'':[j.intro,...j.sections.map(s=>(s.head||'Details')+'\n'+(s.items||[]).map(x=>'- '+String(x).replace(/\s+/g,' ')).join('\n'))].filter(Boolean).join('\n\n');

/* id: vorhandene Stelle ausfüllen oder ändern, sonst neue Stelle. pre.link übernimmt den schon eingetippten Link. */
export function openManual({id=null,link=''}={}){
  const a=id?S.apps.get(id):null;if(id&&!a)return;
  const bad=a?fillFailed(a):false,dr=drawerOpen();dr.classList.add('psm');dr.classList.remove('dtl');
  const back=()=>a?openDetail(a.id):closeDetail();
  dr.innerHTML='<div class="dh"><div class="dht"><h2></h2></div><div class="dha"><button class="ib" id="mX" type="button" aria-label="Close">✕</button></div></div>';
  dr.querySelector('h2').textContent=a?(bad?'Fill in the job':'Edit job'):'Add a job manually';
  const f=el('form','mform');f.id='mF';f.noValidate=true;
  const field=(fid,lab,node)=>{node.id=fid;const w=el('div'),l=el('label','lbl',lab);l.htmlFor=fid;w.append(l,node);return w};
  const inp=(fid,lab,v,max,ph)=>{const i=el('input','fld');i.type='text';i.value=v||'';i.maxLength=max;i.autocomplete='off';if(ph)i.placeholder=ph;return field(fid,lab,i)};
  const co=a?(bad&&a.company===host(a.link)?'':a.company):'',po=a&&!bad?a.position:'';
  const sel=el('select','fld');CATS.forEach(c=>{const o=el('option','',catN(c));o.value=c;sel.append(o)});
  sel.value=a&&!bad&&CATS.includes(a.category)?a.category:'Sonstige';
  let own=!!a&&!bad;sel.onchange=()=>{own=true};
  const ta=el('textarea','fld');ta.maxLength=30000;ta.rows=7;ta.placeholder='Paste the text of the job ad';const t0=a?jobText(a.job):'';ta.value=t0;
  const pair=el('div','mpair');pair.append(inp('mO','Location',a&&a.location,120),inp('mN','Country',a?countryOf(a):'',120));
  const dl=el('datalist');dl.id='mNl';COUNTRIES.forEach(c=>{const o=el('option');o.value=c;dl.append(o)});pair.querySelector('#mN').setAttribute('list','mNl');
  const pair2=el('div','mpair');pair2.append(field('mK','Category',sel),inp('mA','Contact (optional)',a&&a.contact,200,'Name, role, email'));
  const lk=inp('mL','Link (optional)',a?a.link:link,2000,'https://');lk.querySelector('input').inputMode='url';
  const err=el('div','note warn');err.id='mE';err.setAttribute('role','alert');
  const ft=el('div','pfoot'),cn=el('button','btn','Cancel'),ok=el('button','btn pri',a?'Save':'Save to list');cn.type='button';ok.type='submit';cn.onclick=back;ft.append(el('span','sp'),cn,ok);
  f.append(inp('mC','Company',co,80),inp('mP','Position',po,160),pair,dl,pair2,lk,field('mD','Job description (optional)',ta),err,ft);
  dr.append(f);$('mX').onclick=closeDetail;
  $('mP').oninput=()=>{if(!own)sel.value=catOf($('mP').value)||'Sonstige'};
  /* Das Land folgt dem Ort, bis man es selbst eintippt. Bleibt es leer, trägt countryFill es nach. */
  let ownLand=false;$('mN').oninput=()=>{ownLand=true};
  $('mO').oninput=()=>{if(!ownLand){const l=$('mO').value.trim();$('mN').value=a&&l===(a.location||'')?countryOf(a):countryFrom(l)}};
  f.oninput=e=>{e.target.removeAttribute('aria-invalid');err.textContent=''};
  setTimeout(()=>$('mC')?.focus(),0);
  const fail=(i,m)=>{err.textContent=m;if(i){i.setAttribute('aria-invalid','true');i.focus()}};
  f.onsubmit=async e=>{e.preventDefault();
    const v=x=>$(x).value.replace(/\s+/g,' ').trim(),company=v('mC'),position=v('mP');let url=v('mL');
    if(!company)return fail($('mC'),'Enter the company');
    if(!position)return fail($('mP'),'Enter the position');
    if(url&&url!==(a&&a.link)){if(!/^[a-z][a-z\d+.-]*:/i.test(url))url='https://'+url;
      try{const x=new URL(url);if(!/^https?:$/.test(x.protocol)||!x.hostname.includes('.'))throw 0;url=x.href}catch(x){return fail($('mL'),'That is not a valid link')}}
    if(!S.db)return fail(null,'Saving is not possible right now');
    const p={company,tab:company,position,location:v('mO'),country:normCountry(v('mN'),true),category:sel.value,contact:v('mA'),link:url,pending:false};
    if(!p.country&&!ownLand&&!(a&&a.country===''&&p.location===(a.location||'')))p.country=null;
    const tx=ta.value.trim();
    if(tx!==t0.trim()){p.job=tx?{title:position,location:p.location,...parseJobText(tx),src:'',manual:true,at:new Date().toISOString()}:null;
      if(p.job&&foreignParts(p.job).length)p.job.toEn=true; // jobAuto übersetzt beim nächsten Anzeigen
      if(a)S.trTried.delete(a.id)}
    else if(a&&url!==(a.link||'')&&a.job&&a.job.missing)p.job=null; // neuer Link, die Anzeige darf noch einmal gelesen werden
    ok.disabled=true;
    try{
      if(a){await S.db.doc('apps/'+a.id).update(p);S.fillStuck.delete(a.id);if(url!==(a.link||''))S.jobTried.delete(a.id);
        const c=S.apps.get(a.id);if(c)S.apps.set(a.id,{...c,...p}); // sofort lokal, die Rückmeldung vom Server kommt später
        if(!f.isConnected)return;openDetail(a.id);toast('Saved')}
      else{const nid='neu-'+Date.now().toString(36);
        await S.db.doc('apps/'+nid).set({id:nid,...p,prio:'B',phase:'merkliste',next:'',lastMove:today,createdAt:today,events:[],rounds:[],docs:[]});
        if(f.isConnected)closeDetail();toast('Saved to list')}
    }catch(x){ok.disabled=false;fail(null,'Could not save')}};
}
