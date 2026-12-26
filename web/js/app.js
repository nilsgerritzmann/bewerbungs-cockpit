// Einstiegspunkt: ruft die Start-Funktionen der Features auf.
import { getDb, initBridge } from './core/bridge.js?v=1.3.161';
import { $ } from './core/util.js?v=1.3.161';
import { S } from './core/state.js?v=1.3.161';
import { initDashboard, renderAll } from './features/dashboard.js?v=1.3.161';
import { fillPending, initJob, jobAuto, plainPos } from './features/job.js?v=1.3.161';
import { initMail, learnSync } from './features/mail.js?v=1.3.161';
import { grMigrateAll, initStories, stMigrate } from './features/stories.js?v=1.3.161';
import { initRadar } from './features/radar.js?v=1.3.161';
import { initBoard } from './features/board.js?v=1.3.161';
import { initDrag } from './features/drag.js?v=1.3.161';
import { initGlobalInput, initShell } from './core/ui.js?v=1.3.161';
import { initDone } from './features/done.js?v=1.3.161';
import { initCalendar } from './features/calendar.js?v=1.3.161';
import { initMath } from './features/math.js?v=1.3.161';
import { initAssistant } from './features/assistant.js?v=1.3.161';
import { initDetail } from './features/detail.js?v=1.3.161';
import { countryFill } from './features/country.js?v=1.3.161';
import { initFiles } from './features/files.js?v=1.3.161';
import { initMobile } from './features/mobile.js?v=1.3.161';
import { initCoverletter } from './features/coverletter.js?v=1.3.161';
import { initExtras } from './features/extras.js?v=1.3.161';
window.addEventListener('error',e=>{try{const t=document.getElementById('toast');if(t){t.textContent='Error: '+String(e.message||e.error||'').slice(0,160);t.style.display='block';setTimeout(()=>t.style.display='none',9000)}}catch(x){}});
window.addEventListener('unhandledrejection',e=>{try{const t=document.getElementById('toast');const r=e.reason||{};if(t){t.textContent='Error: '+String((r.code?r.code+' ':'')+(r.message||r)).slice(0,160);t.style.display='block';setTimeout(()=>t.style.display='none',9000)}}catch(x){}});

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
  initMobile();
  initExtras();
  initData();
  renderAll();
}
main();
