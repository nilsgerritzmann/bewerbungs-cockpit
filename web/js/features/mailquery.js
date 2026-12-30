// Gmail-Suchen so eng wie möglich: nur Mails, die eine Firma aus den eigenen Stellen nennen. Ohne DOM, damit es sich einzeln testen lässt.
export const anorm=t=>String(t||'').toLowerCase().replace(/[äöüß]/g,c=>({ä:'ae',ö:'oe',ü:'ue',ß:'ss'})[c]).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const COSTOP=new Set(['deutsche','deutschland','germany','gmbh','group','holding','international','services','service','und','the','company','konzern','markt','digital']);
export const coKeys=n=>anorm(n).replace(/['’]/g,'').split(/[^a-z0-9]+/).filter(w=>w.length>=3&&!COSTOP.has(w));
/* Kurze Marke am Anfang eines längeren Namens: E.ON Inhouse Consulting, P&G Germany, EY Parthenon. Sonst zählte "inhouse" als Marke.
   Zwei Großbuchstaben oder Ziffern sind Pflicht, damit Dr. oder St. nicht als Marke gelten. */
export function shortBrand(name){
  const t=(String(name||'').replace(/["{}()]/g,' ').trim().split(/\s+/)[0]||'').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
  if(coKeys(t).length||(t.match(/[\p{Lu}\p{N}]/gu)||[]).length<2)return[];
  const c=anorm(t).replace(/[^a-z0-9]/g,'');if(c.length<2||COSTOP.has(c))return[];
  return[...new Set([.../[a-z]/.test(c)?[c]:[],t.toLowerCase()])]}
const word=(k,hay)=>new RegExp('(^|[^a-z0-9])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^a-z0-9]|$)').test(hay);
/* Zuordnung einer Mail zu einer Bewerbung. Es zählt nur das erste Wort des Firmennamens (die Marke), damit Nebenwörter wie Europe in BASF Services Europe nicht auf (Europe/Berlin) im Betreff anspringen. Kurze Namen wie P&G oder E.ON treffen über die Absenderdomain (pg.com, eon.com) oder die Schreibweise im Text. */
export function mailCoMatch(name,hay){
  if(!name)return false;const b=shortBrand(name);if(b.length)return b.some(k=>word(anorm(k),hay));
  const ks=coKeys(name);if(ks.length)return word(ks[0],hay);
  const a=anorm(name).trim(),c=a.replace(/[^a-z0-9]/g,'');if(c.length<2)return false;return word(c,hay)||(a.length>=3&&hay.includes(a))}
/* Suchwörter einer Firma, passend zu mailCoMatch: das erste Wort des Namens (die Marke), mit all jedes Wort.
   Namen mit Umlaut oder Akzent auch in der eigenen Schreibweise, kurze Namen wie E.ON oder P&G ganz und ohne Zeichen. */
export function coTerms(name,all=false){
  const n=String(name||'').toLowerCase().replace(/["{}()]/g,' ').trim(),b=shortBrand(name),keys=b.length&&!all?[]:coKeys(n).slice(0,all?undefined:1);
  if(!keys.length&&!b.length){const c=anorm(n).replace(/[^a-z0-9]/g,'');return c.length<2?[]:[...new Set([c,n])]}
  const own=n.normalize('NFC').split(/[^\p{L}\p{N}'’]+/u).filter(w=>keys.includes(anorm(w).replace(/['’]/g,'')));
  return[...new Set([...b,...keys,...own])]}
/* Einladungen kommen oft von Dienstleistern, bei denen die Firma nur im Text oder in Cc steht (etwa eine Tochterfirma oder ein Bewerbungsportal).
   Deshalb eine zweite Suche: Einladungswort im Betreff und eine Firma irgendwo in der Mail. */
const INV_WORDS=['einladung','invitation','invite','interview','assessment','vorstellungsgespräch','kennenlernen','hiring day','auswahltag'];
export const inviteSubject=s=>/einladung|\binvit(?:e|ation)|interview|assessment|vorstellungsgespraech|kennenlernen|hiring day|auswahltag/.test(anorm(s));
/* {from:"acme" subject:"acme"} trifft bei Gmail, sobald eines davon passt */
export const anyOf=(terms,fields)=>'{'+[...new Set(terms)].flatMap(t=>fields.map(f=>f+':"'+t+'"')).join(' ')+'}';
/* Wendungen, an denen man Mails zu einer Bewerbung auch ohne Firmennamen erkennt */
export const APP_WORDS='{'+['ihre bewerbung','deine bewerbung','eure bewerbung','ihrer bewerbung','deiner bewerbung','eingangsbestätigung','bewerbungseingang','erfolgreich beworben','your application','for applying','application received','application submitted','successfully applied'].map(x=>'"'+x+'"').join(' ')+'}';
const PER=40; /* Suchwörter je Anfrage, sonst wird sie bei vielen Stellen zu lang */
export function inboxQueries(names){
  const terms=[...new Set(names.flatMap(n=>coTerms(n)))],out=[];
  for(let i=0;i<terms.length;i+=PER)out.push('in:inbox newer_than:7d -category:promotions -category:social -category:forums -category:updates '+anyOf(terms.slice(i,i+PER),['from','subject']));
  return out}
export function inviteQueries(names){
  const terms=[...new Set(names.flatMap(n=>coTerms(n)))],out=[];
  for(let i=0;i<terms.length;i+=PER)out.push('in:inbox newer_than:7d -category:promotions -category:social -category:forums '+anyOf(INV_WORDS,['subject'])+' {'+terms.slice(i,i+PER).map(t=>'"'+t+'"').join(' ')+'}');
  return out}
/* Suche des Assistenten, fest auf Bewerbungsmails begrenzt. Was Gemini als Suche schickt, verliert Klammern und OR,
   dadurch gilt die Einschränkung davor immer für alles. Davor, weil ein offenes Minus oder from: am Ende sonst auf sie wirken könnte. */
export function ownQueries(ask,names){
  let q=String(ask||'').replace(/[(){}|]/g,' ').replace(/[“”„]/g,'"');if((q.match(/"/g)||[]).length%2)q=q.replace(/"/g,' ');
  q=q.replace(/(^|\s)OR(?=\s|$)/gi,' ').replace(/\s+/g,' ').trim().slice(0,300);if((q.match(/"/g)||[]).length%2)q=q.replace(/"/g,' ').trim();
  if(!q)return[];
  const terms=[...new Set(names.flatMap(n=>coTerms(n)))],out=[APP_WORDS+' '+q];
  for(let i=0;i<terms.length;i+=PER/2)out.push(anyOf(terms.slice(i,i+PER/2),['from','to','cc','subject'])+' '+q);
  return out}
/* Liste der geöffneten Mails (maillog.js): höchstens 200 Einträge aus 90 Tagen */
const KEEP=200,DAYS=90;
const idOf=x=>x.q?'q:'+x.q:x.tid;
/* Neueste zuerst. Dieselbe Mail oder Suche steht nur einmal da, mit dem letzten Zeitpunkt. */
export function logMerge(old,add,now=Date.now()){
  const seen=new Set(),out=[];
  for(const x of [...add].reverse().concat(old)){const id=idOf(x);if(seen.has(id)||now-x.at>DAYS*864e5)continue;seen.add(id);out.push(x)}
  return out.slice(0,KEEP)}
