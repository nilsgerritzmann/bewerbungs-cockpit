// PDF-Anzeige mit pdf.js (Mozilla, Apache 2.0). Die Bibliothek liegt in web/vendor und wird erst beim ersten Öffnen geladen.
import { el } from '../core/ui.js?v=1.3.135';

const LIB=import.meta.url.replace(/js\/features\/.*$/,'')+'vendor/pdfjs-6.5.438/';
let lib=null;
const loadLib=()=>lib=lib||import(/* @vite-ignore */LIB+'pdf.min.js').then(p=>{p.GlobalWorkerOptions.workerSrc=LIB+'pdf.worker.min.js';return p}).catch(e=>{lib=null;throw e});

const svg=(d,s=18)=>'<svg width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
export const icon=svg;
export const iconBtn=(label,d,fn)=>{const b=el('button','ib');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=d.startsWith('<svg')?d:svg(d);b.onclick=fn;return b};
const GAP=16,MINZ=.5,MAXZ=3,MAXPX=16e6; // iOS zeichnet keine größeren Flächen

/* Nur den Text lesen, etwa aus dem CV. Zeilen entstehen aus den Zeilenenden im PDF. */
export async function pdfText(bytes){
  const L=await loadLib(),t=L.getDocument({data:bytes.slice(),standardFontDataUrl:LIB+'standard_fonts/',wasmUrl:LIB+'wasm/',isEvalSupported:false});
  try{const d=await t.promise,out=[];for(let i=1;i<=Math.min(d.numPages,6);i++){const c=await(await d.getPage(i)).getTextContent();out.push(c.items.map(x=>(x.str||'')+(x.hasEOL?'\n':'')).join(''))}return out.join('\n')}
  finally{t.destroy().catch(()=>{})}}

/* Eine Anzeige: node ist die Scrollfläche, pager und zoom sind die Bedienelemente. show(bytes) öffnet ein Dokument, fill(node) zeigt stattdessen einen Hinweis. */
export function pdfView(){
  const box=el('div','fxbox');box.tabIndex=0;box.setAttribute('role','region');box.setAttribute('aria-label','Document pages');
  const col=el('div','fxcol');box.append(col);
  const cnt=el('span','fxcnt'),pct=el('button','fxpct');pct.type='button';pct.setAttribute('aria-label','Fit to width');pct.title='Fit to width';
  const prev=iconBtn('Previous page','<path d="M15 6l-6 6 6 6"/>',()=>go(page-1)),next=iconBtn('Next page','<path d="M9 6l6 6-6 6"/>',()=>go(page+1));
  const minus=iconBtn('Zoom out','<path d="M5 12h14"/>',()=>setZoom(Math.ceil((z-.001)*4)/4-.25)),plus=iconBtn('Zoom in','<path d="M12 5v14M5 12h14"/>',()=>setZoom(Math.floor((z+.001)*4)/4+.25));
  const pager=el('div','fxgrp'),zoom=el('div','fxgrp');pager.append(prev,cnt,next);zoom.append(minus,pct,plus);
  let doc=null,task=null,pages=[],page=1,z=1,own=0,run=0,tm=0,L=null;

  const pad=()=>parseFloat(getComputedStyle(box).paddingLeft)||0;
  const fit=()=>{const w=box.clientWidth-2*pad(),m=Math.max(...pages.map(p=>p.w));return Math.min(MAXZ,Math.max(.2,w/m))};
  const tools=()=>{const on=!!doc;pager.classList.toggle('off',!on);zoom.classList.toggle('off',!on);cnt.textContent=on?'Page '+page+' of '+pages.length:'';prev.disabled=!on||page<=1;next.disabled=!on||page>=pages.length;
    pct.textContent=on?Math.round(z*100)+'%':'';minus.disabled=!on||z<=MINZ;plus.disabled=!on||z>=MAXZ;pct.disabled=!on};
  const layout=()=>{pages.forEach(p=>{p.n.style.width=p.w*z+'px';p.n.style.height=p.h*z+'px'});tools()};
  const see=()=>{if(!doc)return;const t=box.scrollTop-300,b=box.scrollTop+box.clientHeight+300;pages.forEach(p=>{const y=p.n.offsetTop;if(y+p.n.offsetHeight>=t&&y<=b)draw(p);else if(p.c&&(y+p.n.offsetHeight<t-3000||y>b+3000))clear(p)})};
  const clear=p=>{if(p.job)p.job.cancel();p.job=p.c=p.done=null;p.n.textContent=''};
  /* Schärfe passend zu Zoom und Bildschirm. Das alte Bild bleibt stehen, bis das neue fertig ist. */
  async function draw(p){
    const s=Math.min(z*(window.devicePixelRatio||1),Math.sqrt(MAXPX/(p.w*p.h)));if(p.done===s)return;p.done=s;if(p.job)p.job.cancel();
    const r=run,c=document.createElement('canvas');
    try{const pg=p.pg=p.pg||await doc.getPage(p.i);if(r!==run||p.done!==s)return;
      const vp=pg.getViewport({scale:s});c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);
      p.job=pg.render({canvas:c,viewport:vp});await p.job.promise;if(r!==run||p.done!==s)return;p.job=null;
      p.n.setAttribute('aria-label','Page '+p.i);
      if(p.c)p.c.replaceWith(c);else p.n.prepend(c);p.c=c;
      if(!p.t){const t=p.t=el('div','fxtext');p.n.append(t);await new L.TextLayer({textContentSource:pg.streamTextContent(),container:t,viewport:pg.getViewport({scale:1})}).render()}
      else if(!p.t.isConnected)p.n.append(p.t);
    }catch(e){if(e&&e.name==='RenderingCancelledException')return;if(r===run)console.warn('pdf page',e)}}
  const scale=()=>{pages.forEach(p=>p.n.style.setProperty('--total-scale-factor',z));layout()};
  function setZoom(v,keep=true){if(!doc)return;const f=box.scrollHeight?(box.scrollTop+box.clientHeight/2)/box.scrollHeight:0;
    own=v?Math.min(MAXZ,Math.max(MINZ,v)):0;z=own||fit();scale();if(keep)box.scrollTop=f*box.scrollHeight-box.clientHeight/2;clearTimeout(tm);tm=setTimeout(see,120)}
  function go(n){if(!doc)return;n=Math.min(pages.length,Math.max(1,n));box.scrollTop=pages[n-1].n.offsetTop-pad();page=n;tools();see()}
  pct.onclick=()=>setZoom(0);
  box.addEventListener('scroll',()=>{if(!doc||!box.clientHeight)return;const n=pages.length;
    /* Unten angekommen zählt immer als letzte Seite, auch wenn sie kürzer als das Fenster ist */
    const y=box.scrollTop+box.clientHeight*.4,at=box.scrollTop+box.clientHeight>=box.scrollHeight-4&&box.scrollTop>0?n:Math.max(1,pages.filter(p=>p.n.offsetTop<=y).length);
    if(at!==page){page=at;tools()}see()},{passive:true});
  new ResizeObserver(()=>{if(doc&&box.clientWidth){if(!own)setZoom(0);see()}}).observe(box);

  const reset=()=>{run++;clearTimeout(tm);pages.forEach(p=>p.job&&p.job.cancel());if(task)task.destroy().catch(()=>{});task=doc=null;pages=[];page=1;own=0;box.scrollTop=0;col.textContent='';box.classList.remove('msg');tools()};
  async function show(bytes){
    const keep=doc?{y:box.scrollTop,own}:null,r=run+1; // gleiche Datei, neue Fassung: an derselben Stelle bleiben
    L=await loadLib();if(run+1!==r)return;
    const t=L.getDocument({data:bytes.slice(),standardFontDataUrl:LIB+'standard_fonts/',wasmUrl:LIB+'wasm/',isEvalSupported:false});
    let d,ps;try{d=await t.promise;ps=[];for(let i=1;i<=d.numPages;i++){const pg=await d.getPage(i),v=pg.getViewport({scale:1});ps.push({i,pg,w:v.width,h:v.height})}}catch(e){t.destroy().catch(()=>{});throw e}
    if(run+1!==r){t.destroy().catch(()=>{});return}
    reset();task=t;doc=d;pages=ps;pages.forEach(p=>{p.n=el('div','fxpage');p.n.setAttribute('role','img');p.n.setAttribute('aria-label','Page '+p.i);p.n.removeAttribute('role');col.append(p.n)});
    own=keep?keep.own:0;z=own||(box.clientWidth?fit():1);scale();if(keep)box.scrollTop=keep.y;see()}
  const fill=n=>{reset();box.classList.add('msg');col.append(n)};
  tools();
  return{node:box,pager,zoom,show,fill,destroy:reset,GAP}}
