// Text einer Word-Datei als nummerierte Zeilen lesen und einzelne Zeilen austauschen. Reiner Text ohne DOM, läuft in Browser, Deno und Node.
// Ausgabe wie doctext.ts ({n,text,plain}), damit structure() und buildEdits() aus letter.js unverändert passen.
// Die Datei wird im Browser geöffnet und gepackt, fflate (MIT) liegt in web/vendor und lädt erst bei Bedarf.
const dec=s=>s.replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
const enc=s=>s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const OBJ=/^(w:drawing|w:pict|w:object|w:fldChar|w:instrText|w:fldSimple|w:footnoteReference|w:endnoteReference|w:commentReference|w:sym|m:oMath)$/;
function scan(xml){
  const re=/<(\/?)([\w:]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g,ps=[],st=[];let m,skip=0,run=null,t=null;
  while(m=re.exec(xml)){const [all,close,name,,self]=m,at=m.index,end=re.lastIndex;
    // Fallback wiederholt Textfelder für alte Word-Versionen, gelöschter Text (Änderungsverfolgung) zählt nicht
    if(/^(mc:Fallback|w:del|w:moveFrom)$/.test(name)&&!self){skip+=close?-1:1;continue}
    if(skip)continue;const p=st[st.length-1];
    if(name==='w:p'){if(self){ps.push({start:at,end,self:true,atoms:[],obj:false,open:all});continue}
      if(!close){const q={start:at,open:all,atoms:[],obj:false,run:null,seq:ps.length};ps.push(q);st.push(q)}else{p.end=end;p.inner=at;st.pop()}continue}
    if(!p)continue;
    if(OBJ.test(name)&&!close){p.obj=true;continue}
    if(name==='w:pPr'&&!self){if(close)p.ppr=end;else p.inPpr=true;if(close)p.inPpr=false;continue}
    if(p.inPpr)continue;
    if(name==='w:r'){if(self)continue;if(!close)p.run={start:at,open:all,rpr:''};else{if(p.run)p.run.end=end;p.run=null}continue}
    if(!p.run)continue;
    if(name==='w:rPr'){if(self)continue;if(!close)p.run.r0=at;else p.run.rpr=xml.slice(p.run.r0,end);continue}
    if(name==='w:t'){if(self)continue;if(!close)p.t=end;else p.atoms.push({r:p.run,text:dec(xml.slice(p.t,at))});continue}
    if(self||!close){if(name==='w:tab')p.atoms.push({r:p.run,text:'\t'});else if(name==='w:br'){if(/w:type="(page|column)"/.test(all))p.obj=true;else p.atoms.push({r:p.run,text:'\v'})}else if(name==='w:noBreakHyphen')p.atoms.push({r:p.run,text:'\u2011'})}
  }
  return ps}
/** Zeilen in Lesereihenfolge, auch aus Tabellen und Textfeldern. Umschalt+Enter trennt Zeilen. */
export function lines(xml){
  const out=[];for(const p of scan(xml)){const all=p.atoms.map(a=>a.text).join('');let from=0;for(const t of all.split('\v')){out.push({n:out.length,text:t,plain:!p.obj,p,from,to:from+t.length});from+=t.length+1}}return out}
const runXml=(rpr,text)=>text?'<w:r>'+rpr+text.split(/(\t|\v)/).filter(Boolean).map(x=>x==='\t'?'<w:tab/>':x==='\v'?'<w:br/>':'<w:t xml:space="preserve">'+enc(x)+'</w:t>').join('')+'</w:r>':'';
/** Neuer Inhalt eines Absatzes: Was vorn und hinten gleich bleibt, behält seine Schrift. Das Neue bekommt die Schrift, die im ersetzten Teil überwiegt. */
function rebuild(xml,p,edits){
  const ch=[];for(const a of p.atoms)for(const c of a.text)ch.push([c,a.r.rpr]);
  const flat=[];let i=0;for(const [c,r] of ch){for(let k=0;k<c.length;k++)flat.push([c[k],r])}
  // Betreff und Datum stehen oft in einer Zeile mit Tabulator dazwischen, dann zählt jeder Teil für sich
  const parts=edits.flatMap(e=>{const o=flat.slice(e.from,e.to).map(x=>x[0]).join('').split('\t'),n=e.text.split('\t');if(o.length<2||o.length!==n.length)return[e];let at=e.from;return o.map((t,i)=>{const q={from:at,to:at+t.length,text:n[i]};at+=t.length+1;return q})});
  for(const {from,to,text} of parts.sort((a,b)=>b.from-a.from)){
    const old=flat.slice(from,to).map(x=>x[0]).join('');if(old===text)continue;let a=0,b=0;const max=Math.min(old.length,text.length);
    while(a<max&&old[a]===text[a])a++;while(b<max-a&&old[old.length-1-b]===text[text.length-1-b])b++;
    // nur ganze Wörter behalten
    while(a&&/[\p{L}\d]/u.test(old[a-1]||'')&&(/[\p{L}\d]/u.test(old[a]||'')||/[\p{L}\d]/u.test(text[a]||'')))a--;
    while(b&&/[\p{L}\d]/u.test(old[old.length-b]||'')&&(/[\p{L}\d]/u.test(old[old.length-b-1]||'')||/[\p{L}\d]/u.test(text[text.length-b-1]||'')))b--;
    const gone=flat.slice(from+a,to-b),cnt=new Map();for(const [,r] of gone.length?gone:flat.slice(from,to))cnt.set(r,(cnt.get(r)||0)+1);
    const near=flat[from+a-1]||flat[from+a]||flat[from-1]||[,''],rpr=cnt.size?[...cnt].sort((x,y)=>y[1]-x[1])[0][0]:near[1]||(xml.slice(p.start,p.ppr||p.start).match(/<w:rPr>[\s\S]*?<\/w:rPr>/)||[''])[0];
    const mid=text.slice(a,text.length-b),neu=[...Array(mid.length).keys()].map(k=>[mid[k],rpr]);
    // Hervorgehobene Stellen (fett, kursiv) bleiben es, wenn ihr Wortlaut im neuen Text wieder vorkommt
    for(let i=0;i<gone.length;){let j=i;while(j<gone.length&&gone[j][1]===gone[i][1])j++;const w=gone.slice(i,j).map(x=>x[0]).join('').trim(),k=w.length>2&&gone[i][1]!==rpr?mid.indexOf(w):-1;if(k>=0)for(let q=k;q<k+w.length;q++)neu[q][1]=gone[i][1];i=j}
    flat.splice(from+a,to-b-from-a,...neu)}
  // \n beginnt einen neuen Absatz mit demselben Format
  const paras=[[]];for(const x of flat)x[0]==='\n'?paras.push([]):paras[paras.length-1].push(x);
  const ppr=p.ppr?xml.slice(p.start+p.open.length,p.ppr):'',open=p.self?p.open.replace(/\/>$/,'>'):p.open;
  return paras.map((q,k)=>{let s='',cur=null,buf='';for(const [c,r] of q){if(r!==cur){s+=runXml(cur||'',buf);buf='';cur=r}buf+=c}s+=runXml(cur||'',buf);
    return(k?open.replace(/ w14:(paraId|textId)="[^"]*"/g,''):open)+ppr+s+'</w:p>'}).join('')}
/** edits = [{n,text}] wie bei Google Docs. Zeilen mit Bild oder Feld bleiben unangetastet. Alles andere im Dokument bleibt Zeichen für Zeichen gleich. */
export function edit(xml,edits){
  const L=lines(xml),by=new Map();for(const e of edits){const l=L[e.n];if(!l||!l.plain||l.text===e.text)continue;if(!by.has(l.p))by.set(l.p,[]);by.get(l.p).push({from:l.from,to:l.to,text:String(e.text)})}
  let out=xml;for(const [p,es] of [...by].sort((a,b)=>b[0].start-a[0].start))out=out.slice(0,p.start)+rebuild(xml,p,es)+out.slice(p.end);return out}
/** Enger setzen, bis eine Seite reicht. Arbeitet auf document.xml und styles.xml, ab der Unterschrift bleiben die Abstände. */
export function fit(doc,styles,level){
  const gap=[1,1,.75,.5,.5,.5][level],less=[0,0,0,0,1,2][level]; // halbe Punkte
  const sp=s=>s.replace(/<w:spacing\b[^>]*\/>/g,t=>t.replace(/ w:(before|after)="(\d+)"/g,(_,k,v)=>` w:${k}="${v>40?Math.round(v*gap):v}"`).replace(/ w:line="(\d+)"/,(a,v)=>level>2&&!/lineRule="(exact|atLeast)"/.test(t)&&v>252?` w:line="${Math.max(252,Math.round(v*.92))}"`:a));
  const sz=s=>less?s.replace(/<w:(sz|szCs) w:val="(\d+)"\/>/g,(a,k,v)=>v>19?`<w:${k} w:val="${Math.max(19,v-less)}"/>`:a):s;
  let cut=doc.length;for(const m of doc.matchAll(/<w:drawing>/g))cut=m.index;const pos=doc.lastIndexOf('<w:p ',cut);if(pos>doc.length*.4)cut=pos;else cut=doc.length;
  let d=doc.slice(0,cut),e=doc.slice(cut);if(level>1)d=sp(d);d=sz(d);e=sz(e);let o=d+e;
  o=o.replace(/<w:trHeight\b[^>]*\/>(?![\s\S]*<w:trHeight)/,'');
  if(level>1)o=o.replace(/(<w:pgMar\b[^>]*w:bottom=")(\d+)"/g,(a,b,v)=>b+Math.min(v,567)+'"');
  return[o,sz(level>1?sp(styles):styles)]}
/** Verfolgte Änderungen annehmen und Kommentare entfernen, sonst stehen sie im PDF. */
export const accept=xml=>xml.replace(/<w:(del|moveFrom)\b[^>]*[^\/]>[\s\S]*?<\/w:\1>/g,'').replace(/<w:(del|ins|moveFrom|moveTo)\b[^>]*\/>/g,'').replace(/<\/?w:(ins|moveTo)(\s[^>]*)?>/g,'').replace(/<w:(moveFrom|moveTo)Range(Start|End)\b[^>]*\/>/g,'').replace(/<w:comment(RangeStart|RangeEnd|Reference)\b[^>]*\/>/g,'');

/* ---------- Schriften im PDF ---------- */
/* Diese Schriften hat der PDF-Server oder einen Ersatz mit gleicher Breite. Für alle anderen setzt nur das PDF eine ähnliche ein, das Word bleibt. */
const FONTS=/^(calibri|carlito|cambria|caladea|arial|helvetica|liberation .*|times new roman|times|courier new|courier|dejavu .*|noto sans|noto serif|symbol|wingdings.*|opensymbol|palatino linotype|book antiqua|segoe ui emoji|segoe ui symbol|ms gothic|ms mincho)$/i;
const SERIF=/serif(?! ?free)|roman|garamond|georgia|palat|book|baskerville|caslon|didot|bodoni|constantia|minion|century|times|merriweather|playfair|lora/i;
const swapName=f=>/sans/i.test(f)||!SERIF.test(f)?'Liberation Sans':'Liberation Serif';
/** Teile der Datei mit ersetzten Schriften, dazu die Namen der ersetzten Schriften, die der Text wirklich nutzt. */
export function pdfFonts(parts){
  const used=new Set(),theme=parts.theme||'',main=k=>(theme.match(new RegExp('<a:'+k+'Font>\\s*<a:latin typeface="([^"]*)"'))||[])[1]||'';
  const swap=f=>{const n=dec(f);if(!n||n.startsWith('+')||FONTS.test(n))return f;used.add(n);return swapName(n)};
  const fix=x=>x.replace(/<w:rFonts\b[^>]*>/g,t=>t.replace(/ w:(ascii|hAnsi|cs)="([^"]*)"/g,(a,k,f)=>` w:${k}="${k==='cs'?f:swap(f)}"`));
  const doc=fix(parts.doc),styles=parts.styles.replace(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>|<w:style [^>]*w:styleId="([^"]*)"[^>]*>[\s\S]*?<\/w:style>/g,(x,id)=>!id||/w:default="1"/.test(x)||parts.doc.includes(`w:val="${id}"`)?fix(x):x);
  const all=doc+styles,t2=theme.replace(/<a:(major|minor)Font>\s*<a:latin typeface="([^"]*)"/g,(a,k,f)=>all.includes(k+'HAnsi')||all.includes(k+'Ascii')?a.replace('"'+f+'"','"'+swap(f)+'"'):a);
  return{parts:{doc,styles,...(theme?{theme:t2}:{})},fonts:[...used]}}

/* ---------- Datei öffnen und packen ---------- */
const DOC='word/document.xml',STY='word/styles.xml',THE='word/theme/theme1.xml',MAXXML=40e6;
let lib=null;
export const zip=()=>lib=lib||import(/* @vite-ignore */import.meta.url.replace(/js\/features\/.*$/,'')+'vendor/fflate-0.8.4/fflate.js').catch(e=>{lib=null;throw e});
/** Bytes → {z, doc, styles, theme}. Wirft, wenn es keine Word-Datei ist. */
export async function openDocx(bytes){
  const f=await zip();let size=0;const z=f.unzipSync(bytes,{filter:x=>{size+=x.originalSize;if(size>MAXXML)throw new Error('too big');return true}});
  if(!z[DOC])throw new Error('no document');
  return{z,doc:f.strFromU8(z[DOC]),styles:z[STY]?f.strFromU8(z[STY]):'',theme:z[THE]?f.strFromU8(z[THE]):''}}
/** Nur geänderte Teile werden neu gepackt, alles andere bleibt, wie es war. */
export async function packDocx(d,parts){
  const f=await zip(),z={...d.z};
  if(parts.doc!==undefined)z[DOC]=f.strToU8(parts.doc);if(parts.styles&&z[STY])z[STY]=f.strToU8(parts.styles);if(parts.theme&&z[THE])z[THE]=f.strToU8(parts.theme);
  return f.zipSync(z)}
/** Zeilen ohne interne Angaben, so wie der Server sie bei Google Docs liefert */
export const plainLines=doc=>lines(doc).map(({n,text,plain})=>({n,text,plain}));
/** Neue Zeilennummer nach edits: Umbrüche und neue Absätze im neuen Text verschieben alles dahinter. */
export const moved=(edits,n)=>edits.reduce((k,e)=>e.n<n?k+(String(e.text).match(/[\v\n]/g)||[]).length:k,n);
