// Next steps auf Today: höchstens drei Dinge, die bei den Bewerbungen gerade anstehen, das Dringendste zuerst.
// Nur feste Regeln über gespeicherte Daten (Phase, Datum, letzter Wechsel, Stand des Anschreibens), nie KI.
// Ein Klick öffnet nur die passende Ansicht. Was dort Gemini benutzt, startet erst der Nutzer selbst.
import { S } from '../core/state.js?v=1.3.217';
import { $, days, esc, today } from '../core/util.js?v=1.3.217';
import { quietWeek } from './board.js?v=1.3.217';
import { isIv, ndNextIdx, openDetail, openRound } from './detail.js?v=1.3.217';
import { openReview } from './coverletter.js?v=1.3.217';

const MAX=3;
const AHEAD=14;  // so viele Tage vorher erscheint ein Termin
const PAST=14;   // so lange fragt ein vergangener Termin noch nach
const GIVEUP=30; // danach ist Nachfassen kaum noch sinnvoll
const SAVED=3;   // gespeicherte Stellen erst nach ein paar Tagen
const nDays=n=>n+(n===1?' day':' days');
const until=s=>{const d=String(s||'').slice(0,10);return/^\d{4}-\d\d-\d\d$/.test(d)?Math.round((new Date(d)-new Date(today))/864e5):null};
const soon=n=>n===0?'Today':n===1?'Tomorrow':'In '+nDays(n);
const ago=n=>n===1?'Yesterday':nDays(n)+' ago';
const since=(a,word)=>{const n=days(a.lastMove);return n?nDays(n)+' '+word:'Since today'};
const near=n=>n<=3?n:4+n/3; // die nächsten drei Tage gehen allem vor, spätere Termine reihen sich ein

/* Der eine nächste Schritt einer Stelle oder null. r: Rang, klein ist dringend */
function stepOf(a){
  if(a.pending)return null;
  const open=()=>openDetail(a.id),due=until(a.nextDue);
  if(a.phase==='merkliste'||a.phase==='anschreiben'){
    if(!S.startsReady||S.letterUi?.get(a.id)?.run)return null; // Stand noch unbekannt oder der Brief entsteht gerade
    const s=S.starts.get(a.id),l=s&&s.v===2&&s.letter?s:null;
    if(l&&l.got)return{r:5,t:'Did you send it?',w:'Documents downloaded',b:'Open',go:open};
    if(l&&l.status!=='copied')return{r:6,t:'Check your cover letter',w:'Ready to read',b:'Review',go:()=>openReview(a.id)};
    if(l)return{r:8,t:'Finish cover letter',w:since(a,'open'),b:'Continue',go:open};
    if(a.phase==='anschreiben')return{r:9,t:'Write cover letter',w:since(a,'open'),b:'Open',go:open};
    const n=days(a.lastMove);
    return n>=SAVED&&!a.postingOffline?{r:10,t:'Start your application',w:'Saved '+nDays(n)+' ago',b:'Open',go:open}:null}
  if(a.phase==='beworben'){
    const n=days(a.lastMove);
    return quietWeek(a)&&n<=GIVEUP?{r:7,t:'Ask for an update',w:nDays(n)+' quiet',b:'Follow up',go:open}:null}
  if(a.phase!=='test'&&a.phase!=='interviews'&&a.phase!=='angebot')return null;
  const i=ndNextIdx(a),x=i>=0?a.rounds[i]:null,n=x?until(x.prep?.facts?.date):null,name=x&&x.name||'the next round';
  if(n!=null&&n<0&&n>=-PAST)return{r:4,t:'Note how '+name+' went',w:ago(-n),b:'Open',go:open};
  if(n!=null&&n>=0&&n<=AHEAD){
    const iv=isIv(x),ready=!!(x.prep.briefing||x.prep.plan?.topics);
    return{r:near(n),t:(ready?'Go over ':'Prepare for ')+name,w:soon(n),b:iv?ready?'Open prep':'Prepare':'Open',go:iv?()=>openRound(a,i):open}}
  if(due!=null&&due>=0&&due<=AHEAD)return{r:near(due),t:a.next||'Next step',w:soon(due),b:'Open',go:open};
  if(a.phase==='angebot')return{r:4.5,t:'Review the offer',w:since(a,'open'),b:'Open',go:open};
  if(n==null&&a.phase==='interviews')return{r:6.5,t:'Prepare the interview',w:'No date yet',b:'Prepare',go:x&&isIv(x)?()=>openRound(a,i):open};
  if(n==null&&a.phase==='test')return{r:6.6,t:a.next||'Prepare the test',w:'No date yet',b:'Open',go:open};
  return null}

const prio=a=>a.prio||'B';
export const nextSteps=()=>[...S.apps.values()].map(a=>({a,s:stepOf(a)})).filter(x=>x.s)
  .sort((p,q)=>p.s.r-q.s.r||prio(p.a).localeCompare(prio(q.a))||(days(q.a.lastMove)??0)-(days(p.a.lastMove)??0)).slice(0,MAX);

const GO='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
let shown='';
export function renderSteps(){
  const L=S.dbReady&&S.appsInit?nextSteps():[],meta=x=>'<small><span>'+esc(x.a.company)+'</span><span>&nbsp;· '+esc(x.s.w)+'</span></small>';
  document.querySelector('.lay').classList.toggle('nosteps',!L.length);
  const [first,...rest]=L;
  const h=!first?'<div class="note">'+(S.dbReady?'Nothing to do right now. Deadlines, interviews and follow ups show up here.':'Loading…')+'</div>'
    :'<button type="button" class="nsbig" data-step="0"><span class="nstx">'+meta(first)+'<b>'+esc(first.s.t)+'</b></span><span class="nsgo">'+esc(first.s.b)+'</span></button>'
    +(rest.length?'<div class="nsrest">'+rest.map((x,i)=>'<button type="button" class="nsrow" data-step="'+(i+1)+'"><span class="nstx"><b>'+esc(x.s.t)+'</b>'+meta(x)+'</span>'+GO+'</button>').join('')+'</div>':'');
  S.steps=L;if(h!==shown){shown=h;$('steps').innerHTML=h}} // nur bei Änderung, sonst verliert der Knopf den Fokus

export function initSteps(){$('steps').addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b)S.steps[b.dataset.step]?.s.go()})}
