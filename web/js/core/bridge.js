// Brücke zur Plattform: window.cockpit (Datenverbindung, Gemini, Google). boot.js befüllt sie nach der Anmeldung.
import { user } from './user.js?v=1.3.210';
import { passMissing } from './pass.js?v=1.3.210';

export function getDb(){return cockpit.dbP}
function subU(x){if(typeof x==='string')return x.replace(/Nils/g,user.name||'der Nutzer').replace(/Gerritzmann/g,user.last||'');if(Array.isArray(x))return x.map(subU);if(x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype){const o={};for(const k in x)o[k]=subU(x[k]);return o}return x}
/* Setzt den Namen des Nutzers in eine Vorlage ein. Enthält der Aufruf fremde Texte (Mails, Anzeigen), nur die Vorlage so behandeln und den Aufruf mit raw machen, sonst heißt eine Kontaktperson namens Nils plötzlich wie der Nutzer. */
export const forUser=t=>subU(t);
export async function getSample(){const s=cockpit.sample;if(!s)return null;return (p,o)=>o&&o.raw?s(p,o):s(subU(p),o?subU(o):o)} // raw: im Text wird nichts ersetzt
/* Vermerkt für die Verbrauchsmessung, wofür ein KI-Aufruf ist: kind (letter, briefing, job …) und bei Bedarf die Stelle. Alle Aufrufe mit derselben run zählen als ein Lauf. */
export const newUse=u=>({run:Math.random().toString(36).slice(2,12),...u});
/* Mails lesen und Antworten beurteilen läuft im Hintergrund mit. Ohne Pass fällt es still weg, wie ohne KI. */
export const tagged=(s,u)=>{if(['mail','training'].includes(u.kind)&&passMissing())return null;const use=newUse(u);return s&&Object.assign((p,o)=>s(p,{...o,use}),{use})};
const mcpShim={callTool:async(server,tool,input)=>({payload:await cockpit.google(server,tool,input)}),
  /* ruft sofort ab, danach alle refetchInterval Millisekunden und beim Zurückkommen in die App (höchstens einmal je Minute, nie im Hintergrund), meldet {type:'data',result:{payload}} oder {type:'error',error:{code}} */
  watchTool(server,tool,input,cb,o){let off=false,at=0;const run=async()=>{if(off)return;at=Date.now();try{const payload=await cockpit.google(server,tool,typeof input==='function'?input():input);if(!off)cb({type:'data',result:{payload}})}catch(e){if(!off)cb({type:'error',error:{code:e&&e.code||'tool_error',message:String(e&&e.message||e)}})}};
    run();const iv=o&&o.refetchInterval?setInterval(()=>{if(!document.hidden)run()},o.refetchInterval):0;const vis=()=>{if(!document.hidden&&Date.now()-at>6e4)run()};document.addEventListener('visibilitychange',vis);return Object.assign(()=>{off=true;clearInterval(iv);document.removeEventListener('visibilitychange',vis)},{refresh:run})}};
/* wartet, bis die Anmeldung steht (cockpit.dbP wird dann aufgelöst) */
export async function getMcp(){await cockpit.dbP;return mcpShim}

/* Start: initBridge */
export function initBridge(){
window.cockpit={};cockpit.dbP=new Promise(r=>{cockpit.resolveDb=r});cockpit.sample=null;
cockpit.google=async function(server,tool){throw Object.assign(new Error(server+' ist noch nicht verbunden'),{code:'server_not_connected'})};
}
