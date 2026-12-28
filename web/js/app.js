// Einstiegspunkt: ruft die Start-Funktionen der Features auf.
import { notify } from './core/notify.js?v=1.3.207';
import { getDb, initBridge } from './core/bridge.js?v=1.3.207';
import { $ } from './core/util.js?v=1.3.207';
import { S } from './core/state.js?v=1.3.207';
import { initDashboard, renderAll } from './features/dashboard.js?v=1.3.207';
import { fillPending, initJob, jobAuto, plainPos } from './features/job.js?v=1.3.207';
import { initMail, learnSync } from './features/mail.js?v=1.3.207';
import { grMigrateAll, initStories, stMigrate } from './features/stories.js?v=1.3.207';
import { initRadar } from './features/radar.js?v=1.3.207';
import { initBoard } from './features/board.js?v=1.3.207';
import { initDrag } from './features/drag.js?v=1.3.207';
import { initGlobalInput, initShell } from './core/ui.js?v=1.3.207';
import { initDone } from './features/done.js?v=1.3.207';
import { initCalendar } from './features/calendar.js?v=1.3.207';
import { initMath } from './features/math.js?v=1.3.207';
import { initAssistant } from './features/assistant.js?v=1.3.207';
import { initDetail } from './features/detail.js?v=1.3.207';
import { countryFill } from './features/country.js?v=1.3.207';
import { initFiles } from './features/files.js?v=1.3.207';
import { initMobile } from './features/mobile.js?v=1.3.207';
import { initSteps } from './features/steps.js?v=1.3.207';
import { initBack } from './features/back.js?v=1.3.207';
import { initCoverletter } from './features/coverletter.js?v=1.3.207';
import { initExtras } from './features/extras.js?v=1.3.207';
window.addEventListener('error',e=>{try{notify('Something went wrong',{kind:'err',sub:String(e.message||e.error||'').slice(0,160)})}catch(x){}});
window.addEventListener('unhandledrejection',e=>{try{const r=e.reason||{};notify('Something went wrong',{kind:'err',sub:String((r.code?r.code+' ':'')+(r.message||r)).slice(0,160)})}catch(x){}});

function initData(){
(async()=>{
  const db=await getDb();
  if(!db){$('status').textContent='Data is not available. Please sign in.';S.dbReady=true;renderAll();return}
  S.db=db;setTimeout(()=>window.initProfile&&window.initProfile(),0);
  const DOWN='Your jobs cannot be loaded right now. They appear once the connection is back.';
  const down=()=>{S.dataErr=true;$('status').textContent=DOWN;renderAll()},timer=setTimeout(()=>{if(!S.dbReady)down()},10000);
  db.collection('apps').onSnapshot(snap=>{const before=S.appsInit?new Set(S.apps.keys()):null;S.apps=new Map(snap.docs.map(d=>{const a={...JSON.parse(JSON.stringify(d.data()||{})),id:d.id};if(a.position)a.position=plainPos(a.position);return[d.id,a]}));if(!snap.metadata.fromCache){if(before)snap.docs.forEach(d=>{if(!before.has(d.id))setTimeout(()=>jobAuto(d.id),1500)});S.appsInit=true;snap.docs.forEach(d=>{if((d.data()||{}).pending)setTimeout(()=>fillPending(d.id),800)})}if(!snap.metadata.fromCache){S.dbReady=true;S.dataErr=false;clearTimeout(timer);if($('status').textContent===DOWN)$('status').textContent=''}else S.dbReady=true;renderAll();if(!snap.metadata.fromCache){setTimeout(async()=>{learnSync();await grMigrateAll();stMigrate()},800);clearTimeout(S.ctT);S.ctT=setTimeout(countryFill,2500)}},()=>{clearTimeout(timer);down()});
})();
}

/* Reihenfolge ist wichtig, wo Handler am selben Ziel hängen. Document keydown (Escape): radar, shell, dashboard, globalinput, assistant.
   Document visibilitychange: dashboard vor mail. */
function main(){
  initBridge();
  initRadar();
  initBoard();
  initDrag();
  initShell();
  initDashboard();
  initDone();
  initGlobalInput();
  initCalendar();
  initMath();
  initAssistant();
  initMail();
  initDetail();
  initStories();
  initJob();
  initCoverletter();
  initFiles();
  initSteps();
  initMobile();
  initExtras();
  initBack();
  initData();
  renderAll();
}
main();
