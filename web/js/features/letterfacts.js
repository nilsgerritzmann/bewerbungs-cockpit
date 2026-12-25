// Material für den Agenten: Text des CV aus Google Drive und Fakten über das Unternehmen aus der Suche. Bleibt nur im Speicher dieser Seite.
import { pdfText } from './pdfview.js?v=1.3.137';

const cache=new Map(),PDF='application/pdf';
/* word/document.xml aus einer Word-Datei holen, ohne Bibliothek */
async function docxXml(b){
  const v=new DataView(b.buffer,b.byteOffset,b.length),d=new TextDecoder();let e=b.length-22;while(e>0&&v.getUint32(e,true)!==0x06054b50)e--;if(e<=0)throw new Error('no zip');
  let o=v.getUint32(e+16,true);for(let n=v.getUint16(e+10,true);n>0;n--){
    const l=v.getUint16(o+28,true);
    if(d.decode(b.subarray(o+46,o+46+l))==='word/document.xml'){
      const h=v.getUint32(o+42,true),s=h+30+v.getUint16(h+26,true)+v.getUint16(h+28,true),raw=b.slice(s,s+v.getUint32(o+20,true));
      return v.getUint16(o+10,true)?new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text():d.decode(raw)}
    o+=46+l+v.getUint16(o+30,true)+v.getUint16(o+32,true)}
  throw new Error('no document')}
export async function docxText(b){
  const x=new DOMParser().parseFromString(await docxXml(b),'application/xml');
  return[...x.getElementsByTagName('w:p')].filter(p=>!p.getElementsByTagName('w:p').length)
    .map(p=>[...p.getElementsByTagName('*')].map(n=>n.nodeName==='w:t'?n.textContent:/^w:(tab|br)$/.test(n.nodeName)&&n.parentNode.nodeName==='w:r'?' ':'').join('')).join('\n')}
/* Kontaktdaten braucht Gemini nicht */
export const cleanCv=t=>String(t||'').split('\n').map(x=>x.replace(/\s+/g,' ').trim()).filter(x=>x&&!/@|linkedin\.|https?:|\+\d[\d\s\/()-]{7,}|\b0\d{2,5}[\s\/-]\d{4,}|^(geb|geboren|geburts|born|date of birth)/i.test(x)).join('\n').slice(0,12000);
export async function cvText(cv){
  if(!cv||!cv.id)return'';if(cache.has(cv.id))return cache.get(cv.id);
  try{const r=await cockpit.google('Google Docs','read_file',{id:cv.id}),b=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)),t=cleanCv(r.mime===PDF?await pdfText(b):await docxText(b));if(t)cache.set(cv.id,t);return t}
  catch(e){console.warn('cv',e);return''}}
/* Öffentliche Seiten über das Unternehmen. Nur Treffer, die den Namen nennen, Jobbörsen und Bewertungen zählen nicht. */
const SKIP=/(^|\.)(kununu|glassdoor|indeed|stepstone|linkedin|xing|facebook|instagram|youtube|tiktok|northdata|firmenwissen|handelsregister|creditreform|firmeneintrag|unternehmensregister|bundesanzeiger|implisense|dnb|wlw|gelbeseiten|11880|companyhouse|azubiyo|ausbildung|jobware|monster|gehalt)\./i;
export function pickWeb(results,company){
  const name=String(company||'').replace(/\s+(gmbh|ag|se|kg|kgaa|mbh|ohg|eg|&|co\.?|inc\.?|ltd\.?)(?=\s|$)/gi,'').trim().toLowerCase();if(name.length<2)return[];
  return(results||[]).map(r=>{let host='';try{host=new URL(r.url).hostname}catch(e){return null}
    const text=(r.excerpts||[]).join('\n').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/[ \t]+/g,' ').trim().slice(0,2000);
    return SKIP.test(host)||text.length<80||!(r.title+' '+text).toLowerCase().includes(name)?null:{url:r.url,title:String(r.title||host).slice(0,120),text}}).filter(Boolean).slice(0,7)}
export async function companyWeb(a){
  try{const r=await cockpit.google('Parallel Search','parallel_search',{objective:'What the company '+a.company+' does, its business areas, ownership, strategy and current projects, as background for a job application as '+(a.position||'')+'. Prefer the company website and recent news.',queries:[a.company+' Unternehmen Geschäftsfelder Strategie',a.company+' aktuelle Projekte Investition',a.company+' '+(a.location||'')+' '+(a.position||'')],maxResults:12,maxChars:20000});
    return pickWeb(r&&r.results,a.company)}
  catch(e){console.warn('company',e);return[]}}
