// Gemeinsame Helfer: Escaping, Datum, Toast. Aus dem Hauptscript ausgelagert, Code unverändert.
import { notify } from './notify.js?v=1.3.206';
export const PH=[['merkliste','Saved'],['anschreiben','Cover letter'],['beworben','Applied'],['test','Test'],['interviews','Interviews'],['angebot','Offer']];
export const PHN=Object.fromEntries([...PH,['absage','Rejected']]);
/* Kategorien: gespeichert wird der deutsche Wert, angezeigt der englische */
export const CATS=['Trainee','Inhouse Consulting','Consulting','Werkstudent','Sonstige'];
export const catN=c=>({Werkstudent:'Working student',Sonstige:'Other'}[c]||c||'');
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const $=id=>document.getElementById(id);
export const pad=n=>String(n).padStart(2,'0');
export const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
/* Heute, Montag dieser Woche und das Ende des geladenen Kalenders. Die App bleibt oft über Nacht offen, tickNow() zieht alle vier nach. */
export let now,today,monday,WEND;
export function tickNow(){now=new Date();const t=iso(now);if(t===today)return;today=t;
  monday=new Date(now);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);monday.setHours(0,0,0,0);
  WEND=new Date(now);WEND.setDate(WEND.getDate()+8);WEND.setHours(0,0,0,0)}
tickNow();
/* Kalenderwoche nach ISO, die Woche mit dem ersten Donnerstag des Jahres ist Woche 1 */
export const isoWk=d=>{const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const n=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-n);return Math.ceil(((t-Date.UTC(t.getUTCFullYear(),0,1))/864e5+1)/7)};
/* Fehler eines Laufs in Worten, die Codes sind nur für uns */
export const errText=c=>(/^gemini_5/.test(c)?'AI is not available right now':{no_gemini_key:'AI is not available right now',not_granted:'AI is not available right now',server_not_connected:'AI is not available right now',ai_limit:'your AI limit is reached',ai_locked:'AI is locked',no_pass:'you need a pass for this',rate_limited:'too many requests at once',unavailable:'no connection',not_signed_in:'you were signed out'}[c]||'something went wrong');
export const days=s=>s?Math.max(0,Math.floor((new Date(today)-new Date(String(s).slice(0,10)))/864e5)):null;
export const fmtD=s=>{if(!s)return'';const d=new Date(String(s).slice(0,10));return d.getDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]};
/* Antwortet ein Aufruf nicht rechtzeitig, zählt das als Fehler */
export const within=(p,ms)=>{let t;return Promise.race([p,new Promise((_,no)=>{t=setTimeout(()=>no(new Error('timeout')),ms)})]).finally(()=>clearTimeout(t))};
/* Meldungen unten links, Aussehen und Bewegung in notify.js */
export const toastUndo=(m,fn,sub)=>notify(m,{kind:'ok',sub,ms:8000,undo:true,action:['Undo',fn]});
export const toast=(m,opts)=>notify(m,opts);
export const https=u=>typeof u==='string'&&/^https:\/\//i.test(u);
export const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch(e){return''}};
export const initials=n=>String(n||'?').split(/\s+/).filter(Boolean).map(w=>w[0]).slice(0,2).join('').toUpperCase();
