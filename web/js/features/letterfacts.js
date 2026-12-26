// Material für den Agenten: Text des CV aus Google Drive und Fakten über das Unternehmen aus der Suche. Bleibt nur im Speicher dieser Seite.
import { groupOf, pickWeb } from './letter.js?v=1.3.165';
import { pdfText } from './pdfview.js?v=1.3.165';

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
export async function companyWeb(a){
  try{const g=groupOf(a.company),r=await cockpit.google('Parallel Search','parallel_search',{objective:'What the company '+g+' does, its business areas, ownership, strategy and current projects, as background for a job application as '+(a.position||'')+'. Prefer the company website and recent news.',queries:[g+' Unternehmen Geschäftsfelder Strategie',g+' aktuelle Projekte Investition',...(g===a.company?[]:[g+' Investitionen Vorhaben '+new Date().getFullYear()]),a.company+' '+(a.location||'')+' '+(a.position||'')],maxResults:12,maxChars:20000});
    return pickWeb(r&&r.results,a.company)}
  catch(e){console.warn('company',e);return[]}}
