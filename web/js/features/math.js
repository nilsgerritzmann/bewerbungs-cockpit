// Kopfrechnen-Trainer. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { S } from '../core/state.js?v=1.3.199';
import { $, iso, toast, today } from '../core/util.js?v=1.3.199';
import { setDone } from './done.js?v=1.3.199';
import { evS } from './calendar.js?v=1.3.199';
import { closeDetail, closePop, scrimOn } from '../core/ui.js?v=1.3.199';
import { getDb } from '../core/bridge.js?v=1.3.199';
import { renderTop } from './board.js?v=1.3.199';
import { renderStats } from './dashboard.js?v=1.3.199';


const GR_HTML="\n  <div class=\"gbar\">\n    <span class=\"count\" id=\"g-count\">20:00</span>\n    <button type=\"button\" class=\"gb go\" id=\"g-sessBtn\">Start</button>\n  </div>\n  <main id=\"g-main\">\n    <p class=\"meta\"><span class=\"badge\" id=\"g-badge\">Level 1</span><span aria-hidden=\"true\">\u00b7</span><span class=\"tsec\" id=\"g-time\"><span id=\"g-sec\">0</span> of <span id=\"g-tgt\">4</span> s</span></p>\n    <div class=\"task\" id=\"g-task\" aria-live=\"polite\">\u2026</div>\n    <form id=\"g-form\" autocomplete=\"off\">\n      <label for=\"g-ans\" class=\"sr\">Your answer</label>\n      <input type=\"text\" id=\"g-ans\" inputmode=\"decimal\" placeholder=\"?\">\n      <button class=\"gb go\" type=\"submit\" id=\"g-check\">Check</button>\n    </form>\n    <div class=\"fb\" id=\"g-fb\" aria-live=\"polite\">\n      <p class=\"pen\" id=\"g-pen\"></p>\n      <ol id=\"g-steps\"></ol>\n      <p class=\"up\" id=\"g-up\" hidden></p>\n    </div>\n    <p class=\"pnote\">Paused</p>\n    <div class=\"summary\" id=\"g-summary\" aria-live=\"polite\"></div>\n  </main>\n  <details>\n    <summary>Progress and settings</summary>\n    <div class='seg gtabs' role='tablist' aria-label='Mental math sections'><button type='button' role='tab' data-tab='progress' aria-selected='true' class='on'>Progress</button><button type='button' role='tab' data-tab='types' aria-selected='false'>Task types</button><button type='button' role='tab' data-tab='settings' aria-selected='false'>Settings</button></div><div class='gpane' data-pane='progress'><p class='sr' id='g-today'></p><div class='gk' id='g-kpi'></div><div class='sec'><h3>Levels</h3><div id='g-levels'></div></div><div class='sec'><h3>Level over time</h3><div id='g-lvh'></div></div></div><div class='gpane' data-pane='types' hidden><div class='sec'><h3>All task types</h3><div id='g-grid'></div><div class='glg'><span><i class='gsw s'></i>Solid</span><span><i class='gsw l'></i>Getting there</span><span><i class='gsw w'></i>Needs work</span><span><i class='gsw n'></i>Just started</span><span><i class='gsw u'></i>Not tried yet</span></div><p class='note' id='g-cell' style='margin-top:10px'></p></div><div class='sec'><h3>Needs work</h3><div id='g-weak'></div></div><div class='sec'><h3>Mistakes, last 14 days</h3><div id='g-errs'></div></div><div class='sec'><h3>Flashcards</h3><div id='g-facts'></div></div></div><div class='gpane' data-pane='settings' hidden><div class='sec'><h3>Practise these</h3><p class='note'>Switch an operation off to leave it out. − and + set the level where practice continues.</p><div id='g-ops'></div></div>\n      <details class='gh'><summary>How it works</summary>\n      <ul class=\"rules\">\n        <li>A session lasts 20 minutes and starts one level below where you stopped last time. Until your first mistake you climb fast. Below your best level one answer within one and a half times the target time is enough, otherwise one within the target time.</li>\n        <li>Each level practises one method, for example compensating, halving or splitting. If you are wrong or too slow, the solution shows exactly that method.</li>\n        <li>Levels adjust so that you get about three out of four right. Right within one and a half times the target time gives one point, clearly faster than the target time two, a mistake costs four. Five points move you up a level, minus six back down.</li>\n        <li>For a new task type only correctness counts at first. Speed counts from the sixth task of that type on.</li>\n        <li>Operations and older methods are mixed so you learn which method fits which task.</li>\n        <li>The flashcards ask times tables, square numbers and fractions in percent until you recall instead of calculate. What sticks comes back after 1, 3, 7, 16 and 40 days. A mistake comes back a few tasks later in the same session.</li>\n        <li>The learning log keeps a long-term profile of every task type, with accuracy and speed weighted towards your recent answers. Weak types come up more often. Types that come easy return as review at growing gaps of 1, 2, 4, 8, 16 and 32 days, so they stay fresh without eating your 20 minutes.</li><li>Task types where you make mistakes or are slow come up more often with new numbers. An operation that lags behind your strongest one comes up more often until it catches up.</li>\n      </ul></details>\n    <div class='sec'><button type='button' class='gb' id='g-reset'>Reset everything</button></div></div>\n    \n  </details>\n";
async function grHabit(){
  const ev=S.events.find(e=>{const s=evS(e);return s&&iso(s)===today&&/kopfrechn|mental math/i.test(e.summary||'')});
  if(ev&&!(S.done||{})[ev.id||ev.eventId])await setDone(ev,true);
  if(S.db&&!(S.daily.week||{})[today]){try{await S.db.doc('meta/kopfrechnen').set({week:{...(S.daily.week||{}),[today]:true}});toast('Mental math ticked off for today')}catch(e){}}
}
/* Angezeigt wird englisch (2,100 und 2.5). Handytastaturen haben oft nur ein Komma, deshalb gilt bei einem Zeichen vor genau drei Ziffern
   die Lesart, die zur Aufgabe passt, sonst Tausender. In allen anderen Fällen sind Punkt und Komma beide ein Dezimalzeichen. */
export function parse(raw,want,tol){
  const s=String(raw||'').trim().replace(/−/g,'-').replace(/\s/g,'').replace(/%$/,'');
  if(!/^-?[\d.,]*\d$/.test(s))return NaN;
  const num=x=>/^-?\d*\.?\d+$/.test(x)?Number(x):NaN;
  const sep=s.match(/[.,]/g)||[];
  if(!sep.length)return num(s);
  const dec=Math.max(s.lastIndexOf('.'),s.lastIndexOf(',')),both=new Set(sep).size===2;
  const thou=num(s.replace(/[.,]/g,'')),frac=num(s.slice(0,dec).replace(/[.,]/g,'')+'.'+s.slice(dec+1));
  if(both)return frac;
  if(!/^-?[1-9]\d{0,2}([.,]\d{3})+$/.test(s))return sep.length>1?NaN:frac;
  return sep.length===1&&want!=null&&Math.abs(frac-want)<=(tol||1e-6)+1e-9?frac:thou;
}
function grInit(dr){
const CS=S;
const R=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const P=a=>a[Math.floor(Math.random()*a.length)];
const rd=x=>Math.round(x*1e6)/1e6;
const fmt=(n,d=4)=>Number(n).toLocaleString('en-GB',{maximumFractionDigits:d});
const sw=(x,y)=>Math.random()<0.5?[x,y]:[y,x];
const gcd=(a,b)=>{while(b)[a,b]=[b,a%b];return a};
const OPS={add:{sym:'+',name:'Addition'},sub:{sym:'−',name:'Subtraction'},mul:{sym:'×',name:'Multiplication'},div:{sym:'÷',name:'Division'}};
/* Jede Stufe übt einen Rechenweg. Reihenfolge nach Schwierigkeit, Zielzeiten in Sekunden. */
const NAMES={
add:['crossing ten','2 digits + 2 digits','almost round number','3 digits + 2 digits','find the pair','3 digits + 3 digits','decimals','4 digits','large numbers','four numbers'],
sub:['crossing ten','2 digits − 2 digits','almost round number','up to 100 or 1,000','3 digits − 2 digits','close together','3 digits − 3 digits','decimals','large numbers','4 digits'],
mul:['times tables with zeros','2 digits × 1 digit','× 5, × 25, × 50','almost round number','× 11, × 12, × 15','double and halve','11 to 19 × 11 to 19','2 digits × 2 digits','percent and decimals','large numbers'],
div:['times tables with zeros','by 1 digit','by 5, 25, 50','decimal result','3-digit result','simplify first','by 11 to 19','share in percent','large numbers','by 0.25 and similar']};
const TG={add:[4,6,6,7,8,9,9,12,10,16],sub:[4,6,6,5,8,7,10,10,10,14],mul:[4,7,6,7,7,8,10,14,10,12],div:[4,7,6,8,9,9,10,12,12,10]};
const decs=n=>{const s=String(n);return s.includes('.')?s.split('.')[1].length:0};
const split=n=>{if(n<10)return[n,0];const p=10**Math.floor(Math.log10(n));const hi=Math.floor(n/p)*p;return[hi,n-hi]};
const strip=n=>{let z=0;while(n>=10&&n%10===0){n/=10;z++}return[n,z]};
const nz=n=>`${n} zero${n>1?'s':''}`;
const RECIP={0.2:'÷ 0.2 is the same as × 5',0.25:'÷ 0.25 is the same as × 4',0.4:'÷ 0.4 is the same as × 2.5, so × 10 ÷ 4',0.5:'÷ 0.5 is the same as × 2',0.75:'÷ 0.75 is the same as × 4 ÷ 3',1.5:'÷ 1.5 is the same as × 2 ÷ 3',2.5:'÷ 2.5 is the same as × 4 ÷ 10',1.25:'÷ 1.25 is the same as × 8 ÷ 10'};
const T=(op,a,b,ans,S)=>{ans=rd(ans);return{a,b,ans,txt:`${fmt(a)} ${OPS[op].sym} ${fmt(b)}`,steps:S||steps(op,a,b,ans)}};
const noTen=(lo,hi)=>{let x;do{x=R(lo,hi)}while(x%10===0);return x};
const nearRound=(x,y,sg)=>{const rx=Math.ceil(x/10)*10,e=rx-x;return[`${fmt(x)} is almost ${fmt(rx)}`,
  sg==='+'?`${fmt(y)} + ${fmt(rx)} = ${fmt(y+rx)}, then ${e} back is ${fmt(y+x)}`:`${fmt(y)} − ${fmt(rx)} = ${fmt(y-rx)}, that is ${e} too much, so + ${e} = ${fmt(y-x)}`]};
function pctSteps(p,N){const t=N/10,f=N/20,ans=rd(N*p/100);
  if(p===25)return[`25% is a quarter`,`${fmt(N)} ÷ 4 = ${fmt(ans)}`];
  if(p===75)return[`75% is three quarters`,`${fmt(N)} ÷ 4 = ${fmt(N/4)}, times 3 is ${fmt(ans)}`];
  const S=[`10% of ${fmt(N)} is ${fmt(t)}`],k=Math.floor(p/10);
  if(p===5){S.push(`5% is half of that, so ${fmt(ans)}`);return S}
  if(k>1)S.push(`${k*10}% is ${k} × ${fmt(t)} = ${fmt(k*t)}`);
  if(p%10===5)S.push(`Plus 5%, half of ${fmt(t)}, so ${fmt(k*t)} + ${fmt(f)} = ${fmt(ans)}`);
  return S}

const GEN={
add:[
()=>{let a,b;do{a=R(12,89);b=R(3,9)}while(a%10+b<=10||a%10===0);const n=10-a%10;return T('add',a,b,a+b,[`First up to the next ten, ${a} + ${n} = ${a+n}`,`Then the rest, ${a+n} + ${b-n} = ${a+b}`])},
()=>{const a=noTen(23,89),b=noTen(13,89);return T('add',a,b,a+b)},
()=>{const b=P([9,19,29,39,49,59,98,99,198,199,298]),a=b<100?R(23,189):R(112,899);return T('add',a,b,a+b,nearRound(b,a,'+'))},
()=>{const a=R(102,989),b=noTen(12,99);return T('add',a,b,a+b)},
()=>{let base,x,m;if(Math.random()<0.6){base=100;x=noTen(11,89);m=noTen(12,89)}else{base=1000;x=noTen(101,899);m=noTen(12,99)}
  const y=base-x,ns=P([[x,m,y],[x,y,m],[m,x,y],[y,m,x]]);
  return{a:x,b:m,ans:base+m,txt:ns.map(n=>fmt(n)).join(' + '),steps:[`Find the pair, ${fmt(x)} + ${fmt(y)} = ${fmt(base)}`,`Then ${fmt(base)} + ${fmt(m)} = ${fmt(base+m)}`]}},
()=>{const a=R(123,899),b=noTen(112,899);return T('add',a,b,a+b)},
()=>{let a,b;do{if(Math.random()<0.5){a=R(12,99)/10;b=R(101,999)/100}else{a=R(21,199)/10;b=R(21,199)/10}}while(Number.isInteger(a)||Number.isInteger(b));[a,b]=sw(a,b);return T('add',a,b,a+b)},
()=>{const a=R(1200,8999),b=Math.random()<0.5?noTen(120,999):noTen(1100,4999);return T('add',a,b,a+b)},
()=>{const a=R(12,99)*1e5,b=R(12,99)*1e4;return T('add',a,b,a+b,[`Count in thousands, ${fmt(a/1e3)} + ${fmt(b/1e3)} = ${fmt((a+b)/1e3)}`,`So ${fmt(a+b)}`])},
()=>{const x=R(105,495),y=P([600,700,800,900,1000])-x,m1=R(105,895),m2=R(105,895),s=x+y+m1+m2;
  return{a:x,b:m1,ans:s,txt:[x,m1,y,m2].map(n=>fmt(n)).join(' + '),steps:[`Find the pair, ${fmt(x)} + ${fmt(y)} = ${fmt(x+y)}`,`The rest, ${fmt(m1)} + ${fmt(m2)} = ${fmt(m1+m2)}`,`Together, ${fmt(x+y)} + ${fmt(m1+m2)} = ${fmt(s)}`]}}],
sub:[
()=>{let a,b;do{a=R(21,95);b=R(3,9)}while(a%10>=b);const n=a%10;return T('sub',a,b,a-b,n?[`First down to the ten, ${a} − ${n} = ${a-n}`,`Then the rest, ${a-n} − ${b-n} = ${a-b}`]:[`${a} − ${b} = ${a-b}`])},
()=>{const a=R(41,99),b=noTen(12,a-11);return T('sub',a,b,a-b)},
()=>{const b=P([9,19,29,39,49,98,99,198,199,298]),a=b<100?R(b+12,199):R(b+102,999);return T('sub',a,b,a-b,nearRound(b,a,'−'))},
()=>{const base=P([100,1000,1000]),b=base===100?noTen(11,89):noTen(101,989);
  const ds=String(b).padStart(String(base).length-1,'0').split('').map(Number),out=ds.map((d,i)=>i===ds.length-1?10-d:9-d);
  return T('sub',base,b,base-b,[`Fill every digit up to 9, the last one up to 10`,`${ds.join(' ')} becomes ${out.join(' ')}, so ${fmt(base-b)}`,`Check, ${fmt(base-b)} + ${fmt(b)} = ${fmt(base)}`])},
()=>{const a=R(120,999),b=noTen(12,99);return T('sub',a,b,a-b)},
()=>{const base=P([100,200,300,400,500,600,700,800,900,1000,1000,2000,5000]),a=base+R(1,15),b=base-R(2,25);
  return T('sub',a,b,a-b,[`From ${fmt(b)} up to ${fmt(base)} is ${base-b}`,`From ${fmt(base)} to ${fmt(a)} is ${a-base}`,`Together ${base-b} + ${a-base} = ${a-b}`])},
()=>{const a=R(400,999),b=noTen(112,a-50);return T('sub',a,b,a-b)},
()=>{let a,b;do{a=R(41,129)/10;b=R(101,Math.round(a*100)-20)/100}while(Number.isInteger(a)||Number.isInteger(b));return T('sub',a,b,a-b)},
()=>{const a=R(25,99)*1e5,b=R(11,Math.min(99,a/1e4-5))*1e4;return T('sub',a,b,a-b,[`Count in thousands, ${fmt(a/1e3)} − ${fmt(b/1e3)} = ${fmt((a-b)/1e3)}`,`So ${fmt(a-b)}`])},
()=>{const a=R(4000,9999),b=noTen(1100,a-500);return T('sub',a,b,a-b)}],
mul:[
()=>{const x=R(3,9),y=R(3,9),[a,b]=P([[x*10,y],[x*100,y],[x*10,y*10],[x*1000,y],[x*100,y*10]]),z=strip(a)[1]+strip(b)[1],[A,B]=sw(a,b);
  return T('mul',A,B,a*b,[`Drop the zeros, ${x} × ${y} = ${x*y}`,`Put ${nz(z)} back, ${fmt(a*b)}`])},
()=>{const[a,b]=sw(noTen(13,98),R(3,9));return T('mul',a,b,a*b)},
()=>{const m=P([5,5,25,25,50]),a=m===25&&Math.random()<0.5?4*R(3,24):noTen(12,m===25?48:98);
  const S=m===5?[`× 5 is × 10, then halve`,`${fmt(a)} × 10 = ${fmt(a*10)}, half of it is ${fmt(a*5)}`]:m===25?[`× 25 is × 100, then ÷ 4`,`${fmt(a)} × 100 = ${fmt(a*100)}, ÷ 4 is ${fmt(a*25)}`]:[`× 50 is × 100, then halve`,`${fmt(a)} × 100 = ${fmt(a*100)}, half of it is ${fmt(a*50)}`];
  const[A,B]=sw(a,m);return T('mul',A,B,a*m,S)},
()=>{let x,y;if(Math.random()<0.5){x=P([19,29,39,49,59,69,79,89,98,99,199]);y=R(3,9)}else{x=P([9,99]);y=x===9?noTen(13,98):noTen(12,89)}
  const rx=Math.ceil(x/10)*10,e=rx-x,[A,B]=sw(x,y);
  return T('mul',A,B,x*y,[`${x} is almost ${rx}, ${fmt(rx)} × ${fmt(y)} = ${fmt(rx*y)}`,`Take away ${e} × ${fmt(y)} = ${fmt(e*y)}, leaves ${fmt(x*y)}`])},
()=>{const m=P([11,11,12,15,15]),a=m===15?noTen(12,68):noTen(13,98);
  const S=m===11?[`× 11 is × 10 plus the number itself`,`${fmt(a*10)} + ${fmt(a)} = ${fmt(a*11)}`]:m===12?[`× 12 is × 10 plus double the number`,`${fmt(a*10)} + ${fmt(a*2)} = ${fmt(a*12)}`]:[`× 15 is × 10 plus half of that`,`${fmt(a*10)} + ${fmt(a*5)} = ${fmt(a*15)}`];
  const[A,B]=sw(a,m);return T('mul',A,B,a*m,S)},
()=>{const a=2*R(6,18),b=P([15,25,35,45]),[A,B]=sw(a,b);return T('mul',A,B,a*b,[`Halve ${a}, double ${b}, ${a/2} × ${b*2}`,`${a/2} × ${b*2} = ${fmt(a*b)}`])},
()=>{const a=R(11,19),b=R(11,19),s=a+b-10,u=(a-10)*(b-10);return T('mul',a,b,a*b,[`${a} + ${b-10} = ${s}, times 10 is ${s*10}`,`Ones times ones, ${a-10} × ${b-10} = ${u}`,`${s*10} + ${u} = ${a*b}`])},
()=>{if(Math.random()<0.3){const c=P([20,30,40,50,60,70,80,90]),d=R(1,4),[A,B]=sw(c-d,c+d);return T('mul',A,B,(c-d)*(c+d),[`Both are ${d} away from ${c}, so ${c}² − ${d}²`,`${fmt(c*c)} − ${d*d} = ${fmt(c*c-d*d)}`])}
  const a=noTen(21,98),b=noTen(21,98);return T('mul',a,b,a*b)},
()=>{if(Math.random()<0.6){const p=P([5,10,15,20,25,30,35,40,45,60,75]),N=R(4,60)*20;return{a:p,b:N,ans:rd(N*p/100),txt:`${p}% of ${fmt(N)}`,steps:pctSteps(p,N)}}
  let a;do{a=Math.random()<0.5?R(2,9)/10:R(11,25)/10}while(Number.isInteger(a));const[A,B]=sw(a,noTen(12,95));return T('mul',A,B,A*B)},
()=>{let a,b;if(Math.random()<0.5){a=R(12,95)*10**R(3,4);b=R(2,9)*10**R(1,2)}else{a=R(11,49)*1000;b=R(11,19)*100}const[A,B]=sw(a,b);return T('mul',A,B,a*b)}],
div:[
()=>{const x=R(3,9),y=R(3,9),v=R(0,3),f=`${x*y} ÷ ${x} = ${y}`;
  if(v===0)return T('div',x*y*10,x,y*10,[f,`Add the zero of ${fmt(x*y*10)}, ${y*10}`]);
  if(v===1)return T('div',x*y*100,x*10,y*10,[`Drop one zero from both, ${fmt(x*y*10)} ÷ ${x}`,`${f}, add a zero, ${y*10}`]);
  if(v===2)return T('div',x*y*100,x,y*100,[f,`Add two zeros, ${y*100}`]);
  return T('div',x*y*1000,x*100,y*10,[`Drop two zeros from both, ${fmt(x*y*10)} ÷ ${x}`,`${f}, add a zero, ${y*10}`])},
()=>{const b=R(3,9),q=noTen(13,49);return T('div',b*q,b,q)},
()=>{const m=P([5,5,25,50]),q=m===25?R(12,79):R(13,99),a=m*q;
  const S=m===5?[`÷ 5 is × 2, then ÷ 10`,`${fmt(a)} × 2 = ${fmt(a*2)}, ÷ 10 is ${fmt(q)}`]:m===25?[`÷ 25 is × 4, then ÷ 100`,`${fmt(a)} × 4 = ${fmt(a*4)}, ÷ 100 is ${fmt(q)}`]:[`÷ 50 is × 2, then ÷ 100`,`${fmt(a)} × 2 = ${fmt(a*2)}, ÷ 100 is ${fmt(q)}`];
  return T('div',a,m,q,S)},
()=>{const b=P([2,4,4,5,8,8]);let a;do{a=R(11,99)}while(a%b===0);return T('div',a,b,a/b)},
()=>{const b=R(3,9),q=R(112,399);return T('div',b*q,b,q)},
()=>{const b=P([12,14,15,16,18,24,25,28,32,35,36,45,48,56,64,72]),q=R(6,45),a=b*q;let f=1;for(const c of [9,8,7,6,5,4,3,2])if(b%c===0&&a%c===0&&b/c>=2){f=c;break}
  return T('div',a,b,q,[`Divide both by ${f}, ${fmt(a/f)} ÷ ${b/f}`,`${fmt(a/f)} ÷ ${b/f} = ${q}`,`Check, ${q} × ${b} = ${fmt(a)}`])},
()=>{const b=R(11,19),q=noTen(12,49);return T('div',b*q,b,q)},
()=>{const p=P([5,10,12.5,15,20,25,30,35,37.5,40,45,60,62.5,65,70,75,80,85,87.5,90]),N=R(2,30)*40,part=rd(N*p/100),g=gcd(part,N);
  return{a:part,b:N,ans:p,tol:0.05,txt:`${fmt(part)} of ${fmt(N)} in %`,steps:[`As a fraction, ${fmt(part)}/${fmt(N)} = ${part/g}/${N/g}`,`${part/g}/${N/g} = ${fmt(p)}%`]}},
()=>{const b=R(2,9)*10**R(1,3),q=R(12,99)*10**R(0,2);return T('div',b*q,b,q)},
()=>{const b=P([0.2,0.25,0.4,0.5,0.75,1.5,2.5,1.25]),q=R(12,200);return T('div',rd(b*q),b,q)}]};

function make(op,l){return Object.assign({op,l,tg:TG[op][l-1]},GEN[op][l-1]())}

function steps(op,a,b,ans){
  const S=[];
  if(op==='add'||op==='sub'){
    const d=Math.max(decs(a),decs(b)),k=10**d,A=Math.round(a*k),B=Math.round(b*k),[hi,lo]=split(B),sg=op==='add'?'+':'−',f=x=>fmt(x/k);
    const m=op==='add'?A+hi:A-hi;
    if(lo){S.push(`First the big part, ${f(A)} ${sg} ${f(hi)} = ${f(m)}`);S.push(`Then the rest, ${f(m)} ${sg} ${f(lo)} = ${fmt(ans)}`)}
    else S.push(`${f(A)} ${sg} ${f(hi)} = ${fmt(ans)}`);
    S.push(op==='add'?`Check, ${fmt(ans)} − ${fmt(b)} = ${fmt(a)}`:`Check, ${fmt(ans)} + ${fmt(b)} = ${fmt(a)}`);
    return S;
  }
  if(op==='mul'){
    const da=decs(a),db=decs(b);let A=Math.round(a*10**da),B=Math.round(b*10**db);
    if(da+db)S.push(`Leave out the decimal points, ${fmt(A)} × ${fmt(B)}, and move ${da+db} place${da+db>1?'s':''} back at the end`);
    const[sa,za]=strip(A),[sb,zb]=strip(B);
    if(za+zb){S.push(`Drop the zeros, ${fmt(sa)} × ${fmt(sb)}, then put ${nz(za+zb)} back`);A=sa;B=sb}
    let x=Math.max(A,B),y=Math.min(A,B);
    if(y>=10){const[t,o]=split(y);S.push(`${fmt(x)} × ${fmt(y)} = ${fmt(x)} × ${fmt(t)} + ${fmt(x)} × ${fmt(o)} = ${fmt(x*t)} + ${fmt(x*o)} = ${fmt(x*y)}`)}
    else if(x>=10){const[h,l]=split(x);S.push(`${fmt(x)} × ${y} = ${fmt(h)} × ${y} + ${fmt(l)} × ${y} = ${fmt(h*y)} + ${fmt(l*y)} = ${fmt(x*y)}`)}
    else S.push(`Times tables, ${x} × ${y} = ${x*y}`);
    S.push(`Result ${fmt(ans)}`);
    return S;
  }
  if(RECIP[b]){S.push(RECIP[b]);S.push(`Result ${fmt(ans)}`);S.push(`Check, ${fmt(ans)} × ${fmt(b)} = ${fmt(a)}`);return S}
  if(!Number.isInteger(ans)){
    const w=Math.floor(a/b),r=a-w*b;
    S.push(w?`${b} goes into ${a} ${w} time${w>1?'s':''}, ${r} left`:`${b} does not fit into ${a}`);
    S.push(`Divide what is left, ${r} ÷ ${b} = ${fmt(r/b)}`);
    S.push(`Together, ${w} + ${fmt(r/b)} = ${fmt(ans)}`);
    return S;
  }
  let A=a,B=b,z=0;while(A%10===0&&B%10===0){A/=10;B/=10;z++}
  if(z)S.push(`Drop the same number of zeros, ${fmt(A)} ÷ ${fmt(B)}`);
  const[hi,lo]=split(ans);
  if(lo&&hi){const rest=A-B*hi;S.push(`${fmt(B)} × ${fmt(hi)} = ${fmt(B*hi)}, ${fmt(rest)} left`);S.push(`${fmt(rest)} ÷ ${fmt(B)} = ${fmt(lo)}, together ${fmt(hi)} + ${fmt(lo)} = ${fmt(ans)}`)}
  else S.push(`${fmt(A)} ÷ ${fmt(B)} = ${fmt(ans)}`);
  S.push(`Check, ${fmt(ans)} × ${fmt(b)} = ${fmt(a)}`);
  return S;
}

/* Merkkartei: Fakten, die man abrufen statt ausrechnen soll */
const FACTS=[];
for(let a=3;a<=9;a++)for(let b=a;b<=9;b++)FACTS.push({id:`m${a}x${b}`,set:'ein',a,b,size:a*b,tg:3});
for(let n=11;n<=25;n++)if(n!==20)FACTS.push({id:`q${n}`,set:'quad',n,size:n,tg:4});
const BRUCH={'1/3':'One third is 33.3%','2/3':'Twice 1/3 (33.3%), so 66.7%','1/6':'Half of 1/3 (33.3%), so 16.7%','5/6':'100% minus 1/6 (16.7%), so 83.3%',
  '1/7':'1/7 is 14.3%, this one you just have to know','1/8':'Half of 1/4 (25%), so 12.5%','3/8':'3 × 12.5% = 37.5%','5/8':'5 × 12.5% = 62.5%','7/8':'100% minus 12.5%, so 87.5%',
  '1/9':'1/9 is 11.1%, every ninth repeats its digit (2/9 = 22.2%)','1/11':'1/11 is 9.1% (0.0909…)','1/12':'Half of 1/6 (16.7%), so 8.3%','1/16':'Half of 1/8 (12.5%), so 6.25%'};
for(const k of Object.keys(BRUCH)){const[z,n]=k.split('/').map(Number);FACTS.push({id:`f${z}_${n}`,set:'bruch',z,n,size:n,tg:5})}
const SETNAME={ein:'Times tables',quad:'Square numbers',bruch:'Fractions in %'};
const flabel=f=>f.set==='ein'?`${f.a} × ${f.b}`:f.set==='quad'?`${f.n}²`:`${f.z}/${f.n}`;
function einHint(x,y){const s=Math.min(x,y),g=Math.max(x,y);return g>5?[`${s} × ${g} = ${s} × 5 + ${s} × ${g-5} = ${s*5} + ${s*(g-5)} = ${s*g}`]:[`${s} × ${g} = ${s*g}`]}
function makeFact(f,mulOn,divOn){
  const base={fact:f.id,set:f.set,tg:f.tg,l:0};
  if(f.set==='ein'){const[x,y]=sw(f.a,f.b);
    if(divOn&&(!mulOn||Math.random()<0.3))return Object.assign(base,{op:'div',txt:`${x*y} ÷ ${x}`,ans:y,steps:[`${x} × ${y} = ${x*y}, so ${y}`,...einHint(x,y)]});
    return Object.assign(base,{op:'mul',txt:`${x} × ${y}`,ans:x*y,steps:einHint(x,y)})}
  if(f.set==='quad'){const n=f.n,d=n-20;
    return Object.assign(base,{op:'mul',txt:`${n}²`,ans:n*n,steps:n<20?[`${n} + ${n-10} = ${2*n-10}, times 10 is ${(2*n-10)*10}`,`Plus ${n-10}² = ${(n-10)**2}`,`${(2*n-10)*10} + ${(n-10)**2} = ${n*n}`]:[`${n}² = 20 × ${n+d} + ${d}²`,`${20*(n+d)} + ${d*d} = ${n*n}`]})}
  const v=f.z/f.n*100;
  return Object.assign(base,{op:'div',txt:`${f.z}/${f.n} in %`,ans:v,tol:0.1,show:fmt(v,Number.isInteger(rd(v*100))?2:1),steps:[BRUCH[`${f.z}/${f.n}`]]});
}

/* Stufenregler: zielt auf rund 85 % richtige Antworten (Wilson u. a. 2019).
   Richtig in der Zielzeit +1, in der halben Zielzeit +2, ein Fehler −7.
   Bei +8 eine Stufe hoch (neue Stufe startet bei −3, muss sich erst bestätigen), bei −8 eine zurück.
   Aufwärmen bis zum ersten Fehler der Session: unter der Bestmarke reicht eine Antwort in der Zielzeit,
   sonst eine in der halben Zielzeit für die nächste Stufe.
   Neue Aufgabenart: richtig zählt auch mit doppelter Zielzeit (erst Genauigkeit, dann Tempo).
   Werte per Simulation so gewählt, dass die Trefferquote an der Grenze bei 82 bis 85 % liegt. */
const UP=5,ERR=4,DOWN=-6,START=0;
/* Aufstieg nur, wenn die Stufe sitzt: 4 der letzten 5 Antworten auf dieser Stufe richtig (gate = true) */
function adjust(s,ok,r,nw,gate){
  let d=0;
  if(!ok){s.run-=ERR;s.warm=false}
  else if(s.warm&&((s.lvl<s.best-1&&r<=1.5)||r<=1))s.run=Math.max(s.run,UP);
  else if(r<=0.6)s.run+=2;
  else if(r<=1.5||(nw&&r<=2.5))s.run+=1;
  else if(r>3)s.run-=1;
  if(s.run>=UP&&s.lvl<10&&!gate){s.run=UP-1;d=2}
  else if(s.run>=UP){s.run=START;if(s.lvl<10){s.lvl++;d=1;s.best=Math.max(s.best,s.lvl)}}
  else if(s.run<=DOWN){s.run=0;if(s.lvl>1){s.lvl--;d=-1}}
  return d}

/* Abstände der Merkkartei in Tagen je Fach */
const BOX=[0,1,3,7,16,40];
function factUpdate(s,ok,fast,k,day){
  if(!s)return ok&&fast?{b:3,due:day+BOX[3]}:ok?{b:1,due:day+1}:{b:0,due:day,ag:k+4,rs:0};
  if(!ok){s.b=0;s.ag=k+4;s.rs=0;return s}
  if(s.ag!=null){if(s.rs>=1){delete s.ag;delete s.rs;s.b=1;s.due=day+1}else{s.rs=1;s.ag=k+10}return s}
  if(fast){s.b=Math.min(5,s.b+1);s.due=day+BOX[s.b]}else{s.b=Math.max(1,s.b);s.due=day+1}
  return s}

const correct=(t,v)=>!isNaN(v)&&Math.abs(v-t.ans)<=(t.tol||1e-6)+1e-9;
/* Art des Fehlers aus richtiger und gegebener Antwort */
const ERRN={place:'Decimal point or zeros',carry:'Carry or borrow',digit:'One digit wrong',swap:'Digits swapped',sign:'Wrong sign',near:'Slightly off',far:'Way off'};
function errKind(a,g){
  if(!isFinite(g))return'far';
  if(g===-a&&a!==0)return'sign';
  const q=g/a;if(a!==0&&g!==0&&q>0){const e=Math.log10(q);if(Math.abs(e-Math.round(e))<1e-9&&Math.round(e)!==0)return'place'}
  const ds=x=>String(Math.round(Math.abs(x)*1e6)).split('').sort().join('');
  if(g!==a&&ds(g)===ds(a))return'swap';
  const d=Math.abs(g-a);
  if(d>0){const k=Math.log10(d);if(Math.abs(k-Math.round(k))<1e-9&&Math.round(k)>=-2&&Math.abs(a)>=Math.abs(d)*10)return'carry';
    const k2=Math.floor(k+1e-9),m=d/10**k2;if(Math.abs(m-Math.round(m))<1e-9&&Math.round(m)<=9&&Math.abs(a)>=d)return'digit'}
  return a!==0&&Math.abs(d/a)<=0.1?'near':'far'}


  const $=id=>document.getElementById('g-'+id);
  /* Shrink the task text so long numbers fit the window */
  const fitTask=()=>{const e=$('task');if(!e)return;e.classList.remove('two');const txt=e.dataset.txt||e.textContent;e.dataset.txt=txt;e.textContent=txt;const w=e.clientWidth,r=document.createRange();r.selectNodeContents(e);const sw=r.getBoundingClientRect().width;
      const m=txt.match(/^(.+?) ([+−×÷:]) (.+)$/);if(w&&sw>w&&m){e.classList.add('two');e.textContent='';const g=document.createElement('span');g.className='tg2';['',m[1],m[2],m[3]].forEach((x,i)=>{const sp=document.createElement('span');sp.textContent=x;if(i===2)sp.className='op';g.append(sp)});e.append(g)}};
  try{const te=$('task');if(te&&window.ResizeObserver){let lw=0;new ResizeObserver(()=>{const w=te.clientWidth;if(w!==lw){lw=w;fitTask()}}).observe(te)}}catch(e){}

  const SESSION=1200,KS=Object.keys(OPS),NEWMAX=20;
  const obj=v=>Object.fromEntries(KS.map(k=>[k,typeof v==='function'?v():v]));
  const fresh=()=>({v:3,lvl:obj(1),run:obj(0),warm:obj(true),best:obj(1),on:obj(true),hist:obj(()=>[]),types:{},seen:{},facts:{},prof:{},log:[],errs:[],k:0,days:{},total:0,right:0,timeSum:0,streak:0,sess:null});
  let st=fresh();
  try{const s=CS.grSt?JSON.parse(JSON.stringify(CS.grSt)):null;
    if(s){const old=s.v!==3;st=Object.assign(fresh(),s);for(const x of ['lvl','run','warm','best','on','hist'])st[x]=Object.assign(fresh()[x],s[x]||{});for(const k of KS)st.best[k]=Math.max(st.best[k],st.lvl[k]);
      if(old){st.types={};st.seen={};st.run=obj(0);st.v=3}st.facts=st.facts||{};st.seen=st.seen||{};st.prof=st.prof||{};st.log=st.log||[];st.errs=st.errs||[];delete st.redo;delete st.miss}}catch(e){}
  let svT=null;const flush=()=>{clearTimeout(svT);svT=null;CS.grSt=JSON.parse(JSON.stringify(st));if(CS.db)CS.db.doc('meta/grundrechnen').set({st:CS.grSt}).catch(()=>{})};const save=()=>{if(!svT)svT=setTimeout(flush,2000)};
  const day=d=>(d||new Date()).toLocaleDateString('sv');
  const dnum=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};
  /* Learning log: start it from the recent answers already stored, so earlier practice counts */
  for(const [key,h] of Object.entries(st.types||{})){if(st.prof[key]||!h||!h.length)continue;const ok=h.filter(x=>x.ok).length;st.prof[key]={n:h.length,ok,t:0,a:ok/h.length,r:h.reduce((s,x)=>s+x.r,0)/h.length,last:dnum(),sd:0}}
  const main=$('main');
  let redo=null,t=null,t0=0,tick=null,done=true,auto=null,last=null,lastSig='',lastKind='',lastFact='',clock=null,pauseAt=0,freeNew=0;
  const live=()=>st.sess&&!st.sess.shown?st.sess:null;

  function weights(){const w={},on=KS.filter(k=>st.on[k]),top=Math.max(...on.map(k=>st.lvl[k]));
    for(const k of KS){const h=st.hist[k];
      if(h.length<3)w[k]=1.5;
      else{const err=1-h.filter(x=>x.ok).length/h.length,slow=h.reduce((s,x)=>s+Math.max(0,x.r-0.8),0)/h.length;w[k]=0.5+4*err+1.5*slow}
      w[k]*=1+0.5*Math.max(0,top-st.lvl[k])}
    const sum=on.reduce((s,k)=>s+w[k],0);for(const k of on)w[k]=Math.max(w[k],0.12*sum);
    return w}
  function pickFresh(){const ks=KS.filter(k=>st.on[k]),w=weights(),ws=ks.map(k=>w[k]*(k===last&&ks.length>1?0.35:1));
    let r=Math.random()*ws.reduce((a,b)=>a+b,0);for(let i=0;i<ks.length;i++){r-=ws[i];if(r<=0)return ks[i]}return ks[ks.length-1]}
  const tname=(op,l)=>`${OPS[op].name}, ${NAMES[op][l-1]}`;
  function weakTypes(){const out=[];for(const [key,h] of Object.entries(st.types)){if(h.length<2)continue;
      const op=key.replace(/\d+$/,''),l=Number(key.slice(op.length));if(!OPS[op])continue;
      const ok=h.filter(x=>x.ok).length,err=1-ok/h.length,slow=h.reduce((s,x)=>s+Math.max(0,x.r-1),0)/h.length,score=2*err+slow;
      if(score>=0.5)out.push({op,l,score,ok,n:h.length})}
    for(const [key,p] of Object.entries(st.prof||{})){if(out.some(x=>x.op+x.l===key)||pstat(p)!=='weak')continue;const op=key.replace(/\d+$/,''),l=Number(key.slice(op.length));if(!OPS[op])continue;out.push({op,l,score:2*(1-p.a)+Math.max(0,p.r-1),ok:p.ok,n:p.n})}
    return out.sort((a,b)=>b.score-a.score)}
  /* Long-term status of a task type. a = accuracy, r = time relative to target, both weighted towards recent answers */
  function pstat(p){if(!p||p.n<4)return'new';if(p.a<0.75||p.r>1.5)return'weak';if(p.n>=10&&p.a>=0.9&&p.r<=1.0)return'solid';return'learning'}
  const IV=[1,2,4,8,16,32];
  const dueScore=p=>(dnum()-(p.last||0))/IV[Math.min(5,p.sd||0)];
  function pickRev(op,l){const c=[];for(let k=1;k<l;k++){const p=st.prof[op+k];c.push({k,s:p?dueScore(p)+(pstat(p)==='weak'?2:0):1.5})}c.sort((a,b)=>b.s-a.s);const top=c.slice(0,3);return top.length?P(top).k:R(Math.max(1,l-4),l-1)}

  const factPool=()=>FACTS.filter(f=>f.set==='ein'?(st.on.mul||st.on.div):f.set==='quad'?st.on.mul:st.on.div);
  function pickFact(){
    const pool=factPool(),F=st.facts,d=dnum(),ok=f=>f.id!==lastFact;
    const again=pool.filter(f=>ok(f)&&F[f.id]&&F[f.id].ag!=null&&F[f.id].ag<=st.k);
    if(again.length)return{f:P(again),p:0.6};
    const due=pool.filter(f=>ok(f)&&F[f.id]&&F[f.id].ag==null&&F[f.id].due<=d).sort((x,y)=>F[x.id].b-F[y.id].b||F[x.id].due-F[y.id].due);
    if(due.length)return{f:P(due.slice(0,4)),p:0.3};
    const S=live(),nNew=S?S.nf||0:freeNew,nw=pool.filter(f=>ok(f)&&!F[f.id]);
    if(nw.length&&nNew<NEWMAX){const set=P([...new Set(nw.map(f=>f.set))]),c=nw.filter(f=>f.set===set).sort((x,y)=>y.size-x.size);return{f:P(c.slice(0,4)),p:0.3}}
    return null}

  function renderOps(){
    $('ops').innerHTML=KS.map(k=>`<div class="op"><label><input type="checkbox" data-k="${k}" ${st.on[k]?'checked':''}> ${OPS[k].name}</label>
      <span class="lv">Level ${st.lvl[k]} of 10 · best ${st.best[k]}</span>
      <button type="button" data-k="${k}" data-d="-1" aria-label="${OPS[k].name} one level down">−</button><button type="button" data-k="${k}" data-d="1" aria-label="${OPS[k].name} one level up">+</button></div>`).join('');
  }
  function factStats(){const pool=factPool(),F=st.facts,d=dnum();
    return{n:pool.length,known:pool.filter(f=>F[f.id]&&F[f.id].b>=3).length,due:pool.filter(f=>F[f.id]&&(F[f.id].ag!=null||F[f.id].due<=d)).length,
      fresh:pool.filter(f=>!F[f.id]).length,shaky:pool.filter(f=>F[f.id]&&F[f.id].b<=1).map(flabel)}}
  function dayStreak(){let n=0;const d=new Date();if((st.days[day(d)]||0)<SESSION)d.setDate(d.getDate()-1);
    while((st.days[day(d)]||0)>=SESSION){n++;d.setDate(d.getDate()-1)}return n}
  function renderSession(){
    const S=st.sess,left=S&&!S.shown?S.left:SESSION,m=Math.floor(left/60),s=left%60;
    $('count').textContent=`${m}:${String(s).padStart(2,'0')}`;$('count').classList.toggle('warn',!!S&&S.active&&left<60);
    $('today').textContent=`Today ${Math.min(Math.floor((st.days[day()]||0)/60),20)} of 20 minutes practised.`;
    $('sessBtn').textContent=!S||S.shown||S.over?'Start':S.paused?'Resume':'Pause';
    main.classList.toggle('paused',!!S&&S.active&&S.paused);
  }
  const DASH=(()=>{
  /* Dashboard in three tabs: progress, task types, settings */
  const SH={add:'+',sub:'−',mul:'×',div:'÷'};
  const esc2=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  let gcell=null;
  const setTab=k=>{for(const b of dr.querySelectorAll('.gtabs button')){const on=b.dataset.tab===k;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on))}for(const p of dr.querySelectorAll('.gpane'))p.hidden=p.dataset.pane!==k};
  for(const b of dr.querySelectorAll('.gtabs button'))b.addEventListener('click',()=>setTab(b.dataset.tab));
  const dl=d=>String(d).slice(8,10)+'.'+String(d).slice(5,7)+'.';
  function lineChart(series,labels,o){
    const W=420,H=150,L=o.L||40,R=o.R||28,T=8,B=22,n=labels.length;
    const vs=series.flatMap(s=>s.v.filter(v=>v!=null));
    if(n<2||vs.length<2)return '';
    let lo=o.min!=null?o.min:Math.min(...vs),hi=o.max!=null?o.max:Math.max(...vs);
    if(o.min==null&&o.max==null){if(hi-lo<1e-9){hi+=1;lo-=1}const p=(hi-lo)*0.15;lo-=p;hi+=p}
    const X=i=>L+(W-L-R)*(i/(n-1)),Y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo)),yf=o.yfmt||(v=>fmt(v,1));
    let s=`<svg class="gch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc2(o.label||'')}">`;
    for(const t of (o.ticks||[lo+(hi-lo)*0.1,(lo+hi)/2,hi-(hi-lo)*0.1])){const y=Y(t).toFixed(1);s+=`<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${L-5}" y="${(Y(t)+3).toFixed(1)}" text-anchor="end">${yf(t)}</text>`}
    s+=`<text x="${L}" y="${H-5}">${labels[0]}</text><text x="${W-R}" y="${H-5}" text-anchor="end">${labels[n-1]}</text>`;
    for(const sr of series){const pts=sr.v.map((v,i)=>v==null?null:[X(i),Y(v)]).filter(Boolean);if(!pts.length)continue;
      s+=`<path class="ln" d="${pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ')}" stroke="${sr.color}"${sr.dash?` stroke-dasharray="${sr.dash}"`:''}/>`;
      const e=pts[pts.length-1];s+=`<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="3" fill="${sr.color}"/>`;
      if(sr.tag)s+=`<text x="${(e[0]+7).toFixed(1)}" y="${(e[1]+4).toFixed(1)}" style="fill:${sr.color};font-weight:600;font-size:13px">${sr.tag}</text>`}
    return s+'</svg>'}
  function renderKpi(){
    const mins=Math.min(Math.floor((st.days[day()]||0)/60),20),n=st.total,ok=st.right,ds=dayStreak();
    const lg=st.log||[],last=lg[lg.length-1],prev=lg[lg.length-2];
    const tile=(l,v,sub,bar)=>`<div><small>${l}</small><b>${v}</b>${bar!=null?`<span class="kbar"><i style="width:${bar}%"></i></span>`:''}<small>${sub}</small></div>`;
    const cmp=last&&prev&&last.avg&&prev.avg?(last.avg<prev.avg?'faster than the session before':last.avg>prev.avg?'slower than the session before':'same as the session before'):'per correct answer';
    $('kpi').innerHTML=tile('Today',`${mins} / 20 min`,mins>=20?'done for today':`${20-mins} min to go`,Math.round(mins/20*100))
      +tile('Streak',ds?`${ds} ${ds===1?'day':'days'}`:'none yet',ds?'with the full 20 min':'practise 20 min to start one')
      ;
  }
  function renderLevels(){
    $('levels').innerHTML=KS.map(k=>{const on=st.on[k],l=st.lvl[k],b=st.best[k];
      return `<div class="glv${on?'':' off'}"><span>${OPS[k].name}</span><span class="gseg" role="img" aria-label="Level ${l} of 10, best ${b}">${Array.from({length:10},(_,i)=>`<i class="${i<l?'c':i<b?'b':''}"></i>`).join('')}</span><span class="note">${on?`${l} / 10`:'off'}</span></div>`}).join('');
  }
  function renderSpeed(){
    const lg=(st.log||[]).filter(x=>x.avg).slice(-14);
    const svg=lineChart([{color:'var(--blue)',v:lg.map(x=>x.avg)}],lg.map(x=>dl(x.d)),{label:'Seconds per correct answer in each session',yfmt:v=>fmt(v,1)+' s',R:14});
    $('speed').innerHTML=svg?svg:'<p class="note">Appears after your second session.</p>';
  }
  function renderLvh(){
    const lg=(st.log||[]).filter(x=>x.lv).slice(-14),cols=['var(--blue)','var(--org)','var(--grn)','var(--ink)'];
    const series=KS.filter(k=>st.on[k]).map(k=>({color:cols[KS.indexOf(k)],dash:KS.indexOf(k)===3?'4 3':'',tag:SH[k],v:lg.map(x=>x.lv[k]??null)}));
    const svg=lineChart(series,lg.map(x=>dl(x.d)),{label:'Best level of each operation in each session',ticks:[1,5,10],min:0.5,max:10.5,yfmt:v=>String(v),R:26});
    $('lvh').innerHTML=svg?svg:'<p class="note">Appears after your second session from now on.</p>';
  }
  const sk=p=>!p||!p.n?'u':({new:'n',weak:'w',learning:'l',solid:'s'})[pstat(p)];
  const SKN={u:'Not tried yet',n:'Just started',w:'Needs work',l:'Getting there',s:'Solid'};
  const cellText=(op,l)=>{const p=st.prof[op+l],nm=tname(op,l);if(!p||!p.n)return nm+': not tried yet.';const d=dnum()-(p.last||0);
    return `${nm}: ${SKN[sk(p)]}.`};
  function renderGrid(){
    let h='<div class="ghm"><span></span>'+Array.from({length:10},(_,i)=>`<span class="ghh">${i+1}</span>`).join('');
    for(const k of KS){h+=`<span class="ghr${st.on[k]?'':' off'}">${SH[k]} ${OPS[k].name}</span>`;
      for(let l=1;l<=10;l++){const p=st.prof[k+l],tx=cellText(k,l);
        h+=`<button type="button" class="gc ${sk(p)}${st.lvl[k]===l?' cur':''}${st.on[k]?'':' off'}" data-op="${k}" data-l="${l}" title="${esc2(tx)}" aria-label="${esc2(tx)}"></button>`}}
    $('grid').innerHTML=h+'</div>';
    $('cell').textContent=gcell?cellText(gcell.op,gcell.l):'Tap a square to see what it means.';
  }
  $('grid').addEventListener('click',e=>{const b=e.target.closest('.gc');if(!b)return;gcell={op:b.dataset.op,l:Number(b.dataset.l)};renderGrid()});
  function renderWeak(){
    const wk=weakTypes().filter(x=>st.on[x.op]).slice(0,3);
    $('weak').innerHTML=wk.length?wk.map(x=>{const p=st.prof[x.op+x.l];return `<div class="gwk"><span>${tname(x.op,x.l)}</span></div>`}).join(''):'<p class="note">Nothing right now. A task type that gets hard for you shows up here.</p>';
  }
  function renderErrs(){
    const from=new Date();from.setDate(from.getDate()-13);const f=day(from),es=(st.errs||[]).filter(x=>x.d>=f);
    if(!es.length){$('errs').innerHTML='<p class="note">Wrong answers are saved from now on. They show up here.</p>';return}
    const c={};for(const x of es)c[x.e]=(c[x.e]||0)+1;const hasty=es.filter(x=>x.r<=1).length;
    $('errs').innerHTML=Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<div class="gwk"><span>${ERRN[k]||k}</span><span class="note">${n}</span></div>`).join('')
      +`<p class="note" style="margin-top:8px">${hasty} of ${es.length} within the target time.</p>`
      +`<div style="margin-top:8px">${es.slice(-6).reverse().map(x=>`<div class="gwk"><span>${esc2(x.q)} = ${esc2(x.a)}</span><span class="note">you ${esc2(x.g)}</span></div>`).join('')}</div>`;
  }
  function renderFacts(){
    const F=st.facts,d=dnum(),pool=factPool();
    if(!pool.length){$('facts').innerHTML='<p class="note">Switch on multiplication or division to practise the flashcards.</p>';return}
    const sets=['ein','quad','bruch'].map(k=>{const ps=pool.filter(f=>f.set===k);return{k,n:ps.length,known:ps.filter(f=>F[f.id]&&F[f.id].b>=3).length,fresh:ps.filter(f=>!F[f.id]).length,shaky:ps.filter(f=>F[f.id]&&F[f.id].b<=1).map(flabel)}}).filter(x=>x.n);
    const due=pool.filter(f=>F[f.id]&&(F[f.id].ag!=null||F[f.id].due<=d)).length,fresh=sets.reduce((s,x)=>s+x.fresh,0),sh=sets.flatMap(x=>x.shaky);
    const kn=sets.reduce((s,x)=>s+x.known,0),tt=sets.reduce((s,x)=>s+x.n,0);$('facts').innerHTML=`<div class="gfc"><span>Known</span><span class="gbar2"><i style="width:${Math.round(kn/tt*100)}%"></i></span><span class="note">${kn} of ${tt}</span></div>`;return;void sets.map(x=>`<div class="gfc"><span>${SETNAME[x.k]}</span><span class="gbar2"><i style="width:${Math.round(x.known/x.n*100)}%"></i></span><span class="note">${x.known} of ${x.n}</span></div>`).join('')
      +`<p class="note">A fact counts as known once you recalled it quickly several times. ${due?`${due} due for review today.`:'Nothing due today.'}${fresh?` ${fresh} not asked yet.`:''}</p>`
      +(sh.length?`<p class="note">Still shaky: ${sh.slice(0,10).join(', ')}.</p>`:'');
  }
  return{render(){renderKpi();renderLevels();renderLvh();renderGrid();renderWeak();renderErrs();renderFacts()}};
  })();
  function renderAll(){renderOps();DASH.render();renderSession()}

  function next(){
    clearTimeout(auto);clearInterval(tick);
    const S=live();if(S&&S.over){showSummary();return}
    if(S&&S.paused)return;
    main.classList.remove('ended');$('summary').classList.remove('show');
    let kind='front';
    const fp=redo?null:pickFact();
    if(redo&&st.on[redo.op]){const R0=redo;redo=null;for(let i=0;i<8;i++){t=make(R0.op,R0.l);if(t.txt!==lastSig)break}kind=R0.l===st.lvl[R0.op]?'again':'weak'}
    else if(fp&&Math.random()<fp.p*(lastKind==='fact'?0.5:1)){
      t=makeFact(fp.f,st.on.mul,st.on.div);kind='fact';lastFact=fp.f.id;
      if(!st.facts[fp.f.id]){if(S)S.nf=(S.nf||0)+1;else freeNew++}
    }else{
      let op=pickFresh(),l=st.lvl[op];
      const front=l>=st.best[op]-1,wk=weakTypes().filter(x=>st.on[x.op]&&x.l<=st.lvl[x.op]&&!(x.op===op&&x.l===l)),r=Math.random();
      if(wk.length&&r<0.3){let q=Math.random()*wk.reduce((s,x)=>s+x.score,0);const w=wk.find(x=>(q-=x.score)<=0)||wk[0];op=w.op;l=w.l;kind='weak'}
      else if(front&&l>1&&r<0.45){l=pickRev(op,l);kind='rev'}
      for(let i=0;i<8;i++){t=make(op,l);if(t.txt!==lastSig)break}
    }
    t.kind=kind;lastSig=t.txt;lastKind=kind;last=t.op;done=false;
    const lab=kind==='again'?'Once more':kind==='fact'?'Memorize':kind==='weak'?'Weak spot':kind==='rev'?'Review':'Level '+t.l;
    $('badge').textContent=`${lab} · ${kind==='fact'?SETNAME[t.set]:NAMES[t.op][t.l-1]}`;
    $('task').dataset.txt=t.txt;$('task').textContent=t.txt;fitTask();
    $('ans').value='';delete $('ans').dataset.raw;$('fb').className='fb';$('up').hidden=true;$('check').textContent='Check';
    $('ans').focus();t0=performance.now();startTick();save();
  }
  function startTick(){clearInterval(tick);const tg=t.tg;$('tgt').textContent=tg;let shown=-1;
    const upd=()=>{if(!main.isConnected){clearInterval(tick);return}const s=Math.floor((performance.now()-t0)/1000);if(s===shown)return;shown=s;$('sec').textContent=s;$('time').classList.toggle('over',s>=tg)};
    upd();tick=setInterval(upd,200)}

  function finish(ok,given){
    if(done)return;done=true;clearInterval(tick);
    const secs=(performance.now()-t0)/1000,r=Math.min(secs/t.tg,3),fast=ok&&r<=1,op=t.op,S=live();
    const hasty=!ok&&r<=1,ek=ok?null:errKind(t.ans,given);
    if(!ok){st.errs=(st.errs||[]).concat({d:day(),op,l:t.l||0,kind:t.kind,q:t.txt,a:t.show||fmt(t.ans),g:fmt(given),e:ek,r:Math.round(r*100)/100}).slice(-400);
      if(S){S.err=S.err||{};S.err[ek]=(S.err[ek]||0)+1;if(hasty)S.hasty=(S.hasty||0)+1}}
    redo=hasty&&t.kind!=='fact'?{op,l:t.l}:null;
    st.total++;st.k++;if(ok){st.right++;st.streak++;st.timeSum+=secs}else st.streak=0;
    if(S){S.n++;if(ok){S.ok++;S.timeSum+=secs}}
    let msg='',nw=false;
    if(t.kind==='fact'){st.facts[t.fact]=factUpdate(st.facts[t.fact],ok,fast,st.k,dnum())}
    else{
      const key=op+t.l;nw=(st.seen[key]||0)<5;st.seen[key]=(st.seen[key]||0)+1;
      st.hist[op].push({ok,r});if(st.hist[op].length>20)st.hist[op].shift();
      const th=st.types[key]||(st.types[key]=[]);th.push({ok,r});if(th.length>8)th.shift();
      const pf=st.prof[key]||(st.prof[key]={n:0,ok:0,t:0,a:0.7,r:1.2,last:0,sd:0}),td=dnum();
      pf.n++;if(ok){pf.ok++;pf.t+=secs}pf.a=pf.a*0.85+(ok?0.15:0);pf.r=pf.r*0.85+r*0.15;
      if(pf.ld!==td){pf.ld=td;pf.sd=ok&&r<=1.2?Math.min(5,(pf.sd||0)+1):Math.max(0,(pf.sd||0)-(ok?1:2))}else if(!ok)pf.sd=Math.max(0,(pf.sd||0)-1);
      pf.last=td;
      if(t.kind==='front'||t.kind==='again'){const l5=(st.types[op+st.lvl[op]]||[]).slice(-5),gate=l5.length>=5&&l5.filter(x=>x.ok).length>=4;
        const s={lvl:st.lvl[op],run:st.run[op],best:st.best[op],warm:st.warm[op]},d=adjust(s,ok,r,nw,gate);
        st.lvl[op]=s.lvl;st.run[op]=s.run;st.best[op]=s.best;st.warm[op]=s.warm;
        if(d>0){if(S)S.peak[op]=Math.max(S.peak[op]||1,s.lvl);msg=`${OPS[op].name} now at level ${s.lvl}`}
        else if(d<0)msg=`${OPS[op].name} back to level ${s.lvl}`
        else if(d===2&&ok){const n=l5.filter(x=>x.ok).length;msg=`Level ${s.lvl+1} unlocks at 4 of the last 5 right on this level (now ${n} of ${l5.length})`}}
    }
    save();
    const sec=fmt(secs,1);
    $('fb').className='fb show '+(ok?'ok':'no');
    $('pen').textContent=!ok?`Correct answer ${t.show||fmt(t.ans)} · you wrote ${fmt(given)}${hasty?(t.kind==='fact'?' · quick but wrong, take a second':' · quick but wrong, estimate first. A similar task follows'):''}`:fast?`Right · ${sec} s`:r<=1.5?`Right · ${sec} s · a bit slow`:nw&&r<=2.5?`Right · ${sec} s · speed comes later`:`Right, but too slow · ${sec} s`;
    $('steps').innerHTML=fast?'':t.steps.map(x=>`<li>${x}</li>`).join('');
    $('steps').style.display=fast?'none':'';
    if(msg){$('up').textContent=msg;$('up').hidden=false}
    $('check').textContent='Next';
    renderAll();
    /* Richtig: immer automatisch weiter, mit etwas mehr Zeit, wenn Rechenweg oder Levelhinweis zu lesen ist. Der Fokus bleibt im Feld, damit die Handytastatur offen bleibt. Falsch: warten auf Next. */
    if(ok){$('ans').focus();auto=setTimeout(next,fast&&!msg?600:1500)}else $('check').focus();
  }

  function startSession(keep){
    st.sess={active:true,paused:false,over:false,shown:false,left:SESSION,n:0,ok:0,timeSum:0,nf:0,peak:obj(1)};st.freeDay=null;
    for(const k of KS){st.lvl[k]=Math.max(1,Math.min(st.lvl[k],st.best[k])-1);st.run[k]=0;st.warm[k]=true}
    save();runClock();renderAll();if(!keep)next();
  }
  function runClock(){clearInterval(clock);clock=setInterval(()=>{if(!main.isConnected){clearInterval(clock);return}const S=live();if(!S||!S.active||S.paused)return;
    S.left--;const d=day();st.days[d]=(st.days[d]||0)+1;
    if(S.left<=0){S.left=0;S.active=false;S.over=true;clearInterval(clock);save();renderSession();if(done)showSummary();return}
    if(S.left%5===0)save();renderSession()},1000)}
  function pause(){const S=live();if(!S||!S.active||S.paused)return;S.paused=true;pauseAt=performance.now();clearInterval(tick);clearTimeout(auto);save();renderSession()}
  function resume(){const S=live();if(!S||!S.paused)return;S.paused=false;
    if(!done){t0+=performance.now()-pauseAt;startTick()}else next();
    save();renderSession();$('ans').focus()}
  function showSummary(){
    const S=st.sess;if(!S)return;S.shown=true;S.active=false;clearInterval(tick);clearInterval(clock);save();
    const wt=weakTypes().filter(x=>st.on[x.op])[0],w=weights(),cand=KS.filter(k=>st.on[k]&&st.hist[k].length>=3).sort((a,b)=>w[b]-w[a]),weak=wt?tname(wt.op,wt.l):cand[0]?OPS[cand[0]].name:'',fs=factStats();
    if(!S.logged){S.logged=1;st.log=(st.log||[]).concat({d:day(),n:S.n,acc:S.n?Math.round(S.ok/S.n*100):0,avg:S.ok?Math.round(S.timeSum/S.ok*10)/10:0,weak,hasty:S.hasty||0,err:Object.assign({},S.err||{}),lv:Object.assign({},st.best)}).slice(-60);save()}
    main.classList.add('ended');
    $('summary').innerHTML=`<h2>Done</h2>
      <p>${S.n} tasks, ${S.n?Math.round(S.ok/S.n*100):0} % right, on average ${S.ok?fmt(S.timeSum/S.ok,1):'0'} s.</p>
      <ul>${KS.filter(k=>st.on[k]).map(k=>`<li>${OPS[k].name} up to level ${S.peak[k]||1} (best ${st.best[k]})</li>`).join('')}${fs.n?`<li>Flashcards: ${fs.known} of ${fs.n} facts stick</li>`:''}</ul>
      ${S.n-S.ok?`<p>${S.n-S.ok} mistakes${S.hasty?`, ${S.hasty} of them quick but wrong`:''}. Most common: <b>${ERRN[Object.entries(S.err||{}).sort((a,b)=>b[1]-a[1])[0]?.[0]]||'–'}</b>.</p>`:''}
      ${weak?`<p>Next time more of <b>${weak}</b>.</p>`:''}
      <div class="grow"><button class="gb go" type="button" id="g-again">New session</button><button class="gb" type="button" id="g-free">Keep practising freely</button></div>`;
    $('summary').classList.add('show');renderAll();grHabit();
    $('again').addEventListener('click',()=>startSession());
    $('free').addEventListener('click',()=>{st.sess=null;st.freeDay=day();save();renderAll();next()});
  }

  /* Handy und iPad: eigenes Tastenfeld statt der Systemtastatur, die auf dem iPhone keine Eingabetaste hat.
     Getippt wird in dataset.raw (Punkt ist immer Dezimalpunkt), im Feld stehen zusätzlich Tausenderkommas. */
  if(matchMedia('(max-width:700px),(pointer:coarse)').matches){
    const form=$('form'),ans=$('ans'),kp=document.createElement('div');kp.className='kp';
    const del='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 5H9l-6 7 6 7h12z"/><path d="m17 9-6 6M11 9l6 6"/></svg>';
    kp.innerHTML=['7','8','9','4','5','6','1','2','3','.','0','del'].map(k=>`<button type="button" class="kk" data-k="${k}"${k==='del'?' aria-label="Delete"':''}>${k==='del'?del:k}</button>`).join('');
    ans.setAttribute('inputmode','none');form.classList.add('pad');kp.append($('check'));form.append(kp);
    kp.addEventListener('pointerdown',e=>e.preventDefault()); /* Tastatur-Fokus bleibt im Feld */
    kp.addEventListener('click',e=>{const b=e.target.closest('.kk');if(!b||done)return;const k=b.dataset.k;
      let r=ans.dataset.raw??ans.value.replace(/,/g,'');
      if(k==='del')r=r.slice(0,-1);else if(r.length<12&&!(k==='.'&&r.includes('.')))r+=k==='.'&&!r?'0.':k;
      ans.dataset.raw=r;const[i,d]=r.split('.');ans.value=i.replace(/\B(?=(\d{3})+$)/g,',')+(d!=null?'.'+d:'')});
    ans.addEventListener('input',()=>{delete ans.dataset.raw}); /* echte Tastatur am iPad */
  }
  $('form').addEventListener('submit',e=>{e.preventDefault();const S=live();if(S&&S.paused)return;if(done){next();return}
    const raw=$('ans').dataset.raw,v=raw==null?parse($('ans').value,t.ans,t.tol):raw?Number(raw):NaN;if(isNaN(v)){$('ans').focus();return}
    if(!S&&st.freeDay!==day())startSession(true);
    finish(correct(t,v),v)});
    /* Antwort zählt erst mit Enter oder Check, nie schon beim Tippen */
  $('sessBtn').addEventListener('click',()=>{const S=live();if(!S||S.over)startSession();else if(S.paused)resume();else pause()});
  const vis=()=>{if(document.hidden)pause()};document.addEventListener('visibilitychange',vis);
  $('ops').addEventListener('change',e=>{const k=e.target.dataset.k;if(!k)return;st.on[k]=e.target.checked;if(!KS.some(x=>st.on[x])){st.on[k]=true;e.target.checked=true}save();renderAll();if(t&&!st.on[t.op]&&!done)next()});
  $('ops').addEventListener('click',e=>{const b=e.target.closest('button[data-d]');if(!b)return;const k=b.dataset.k;st.lvl[k]=Math.min(10,Math.max(1,st.lvl[k]+Number(b.dataset.d)));st.best[k]=Math.max(st.best[k],st.lvl[k]);st.run[k]=0;save();renderAll();if(t&&t.op===k&&!done)next()});
  $('reset').addEventListener('click',()=>{const b=$('reset');if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Really reset everything?';setTimeout(()=>{b.dataset.sure='';b.textContent='Reset everything'},4000);return}
    const on=st.on;st=fresh();st.on=on;save();b.dataset.sure='';b.textContent='Reset everything';renderAll();next()});

  const S0=live();
  if(S0&&S0.active){S0.paused=true;runClock()}
  if(!S0&&st.freeDay!==day())for(const k of KS){st.lvl[k]=Math.max(1,Math.min(st.lvl[k],st.best[k])-1);st.run[k]=0;st.warm[k]=true}
  renderAll();
  if(S0&&S0.over)showSummary();else{done=true;next();if(S0&&S0.paused)$('task').textContent='Paused'}
  return{close(){pause();clearInterval(clock);clearInterval(tick);clearTimeout(auto);document.removeEventListener('visibilitychange',vis);flush()}};
}
export function openMath(){
  closePop();if(S.gr){S.gr.close();S.gr=null}
  S.open=null;S.radarOpen=false;S.mathOpen=true;scrimOn();
  const dr=$('drawer');
  dr.classList.add('psm');
  dr.innerHTML='<div class="dh"><div class="dht"><h2>Mental math</h2><div class="note" id="mMeta"></div></div><div class="dha" id="mAct"><button class="ib" id="mX" aria-label="Close">✕</button></div></div>'
    +'<div class="ptabs" role="tablist" id="mTabs"><button type="button" role="tab" data-mt="practice">Practice</button><button type="button" role="tab" data-mt="progress">Progress</button><button type="button" role="tab" data-mt="types">Task types</button><button type="button" role="tab" data-mt="settings">Settings</button></div><section class="gr mgr">'+GR_HTML+'</section>';
  $('mX').onclick=closeDetail;
  S.gr=grInit(dr);
  /* panel template: Start in the header, facts under the title, tabs instead of the fold-out */
  const g=id=>document.getElementById('g-'+id);
  $('mAct').prepend(g('sessBtn'));g('sessBtn').classList.add('btn','pri');
  const meta=$('mMeta');meta.append(g('count'),document.createTextNode(' left · '),g('badge'));
  const det=dr.querySelector('.mgr>details');if(det){det.open=true}
  const setM=t=>{dr.querySelectorAll('[data-mt]').forEach(b=>{const on=b.dataset.mt===t;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on))});
    const main=g('main');if(main)main.hidden=t!=='practice';if(det)det.hidden=t==='practice';
    if(t!=='practice'){const sb=dr.querySelector('.gtabs [data-tab="'+t+'"]');if(sb)sb.click()}else{const an=g('ans');an&&an.focus()}};
  dr.querySelectorAll('[data-mt]').forEach(b=>b.onclick=()=>setM(b.dataset.mt));setM('practice');
}


/* Start: initMath */
export function initMath(){
/* Grundrechentrainer, aus dem Artifact "Grundrechentrainer" */
S.grSt=null;S.gr=null;S.mathOpen=false;
$('mathBtn').onclick=openMath;
(async()=>{
  const db=await getDb();if(!db)return;

  db.doc('meta/grundrechnen').onSnapshot(s=>{if(S.gr)return;const d=s.data();if(d&&d.st)S.grSt=JSON.parse(JSON.stringify(d.st))},()=>{});
  db.doc('meta/kopfrechnen').onSnapshot(s=>{const w=(s.data()||{}).week||{};S.daily={week:w,kopfrechnen:!!w[today]};renderTop();renderStats()},()=>{});
})();
}
