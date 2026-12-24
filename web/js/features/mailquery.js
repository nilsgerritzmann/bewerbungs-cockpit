// Gmail-Suchen so eng wie möglich: nur Mails, die eine Firma aus den eigenen Stellen nennen. Ohne DOM, damit es sich einzeln testen lässt.
export const anorm=t=>String(t||'').toLowerCase().replace(/[äöüß]/g,c=>({ä:'ae',ö:'oe',ü:'ue',ß:'ss'})[c]).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const COSTOP=new Set(['deutsche','deutschland','germany','gmbh','group','holding','international','services','service','und','the','company','konzern','markt','digital']);
export const coKeys=n=>anorm(n).replace(/['’]/g,'').split(/[^a-z0-9]+/).filter(w=>w.length>=3&&!COSTOP.has(w));
/* Suchwörter einer Firma, passend zu mailCoMatch in mail.js: das erste Wort des Namens (die Marke), mit all jedes Wort.
   Namen mit Umlaut oder Akzent auch in der eigenen Schreibweise, kurze Namen wie E.ON oder P&G ganz und ohne Zeichen. */
export function coTerms(name,all=false){
  const n=String(name||'').toLowerCase().replace(/["{}()]/g,' ').trim(),keys=coKeys(n).slice(0,all?undefined:1);
  if(!keys.length){const c=anorm(n).replace(/[^a-z0-9]/g,'');return c.length<2?[]:[...new Set([c,n])]}
  const own=n.normalize('NFC').split(/[^\p{L}\p{N}'’]+/u).filter(w=>keys.includes(anorm(w).replace(/['’]/g,'')));
  return[...new Set([...keys,...own])]}
/* {from:"acme" subject:"acme"} trifft bei Gmail, sobald eines davon passt */
export const anyOf=(terms,fields)=>'{'+[...new Set(terms)].flatMap(t=>fields.map(f=>f+':"'+t+'"')).join(' ')+'}';
const PER=40; /* Suchwörter je Anfrage, sonst wird sie bei vielen Stellen zu lang */
export function inboxQueries(names){
  const terms=[...new Set(names.flatMap(n=>coTerms(n)))],out=[];
  for(let i=0;i<terms.length;i+=PER)out.push('in:inbox newer_than:7d -category:promotions -category:social -category:forums -category:updates '+anyOf(terms.slice(i,i+PER),['from','subject']));
  return out}
/* Liste der geöffneten Mails (maillog.js): höchstens 200 Einträge aus 90 Tagen */
const KEEP=200,DAYS=90;
const idOf=x=>x.q?'q:'+x.q:x.tid;
/* Neueste zuerst. Dieselbe Mail oder Suche steht nur einmal da, mit dem letzten Zeitpunkt. */
export function logMerge(old,add,now=Date.now()){
  const seen=new Set(),out=[];
  for(const x of [...add].reverse().concat(old)){const id=idOf(x);if(seen.has(id)||now-x.at>DAYS*864e5)continue;seen.add(id);out.push(x)}
  return out.slice(0,KEEP)}
