// Abhaken von Terminen. Gespeichert in meta/done.
import { S } from '../core/state.js?v=1.3.120';
import { iso, now, toast, today } from '../core/util.js?v=1.3.120';
import { renderStats, renderToday } from './dashboard.js?v=1.3.120';
import { getDb } from '../core/bridge.js?v=1.3.120';

export async function setDone(e,on,auto){
  const id=e.id||e.eventId;if(!id||!S.db)return toast('Saving is not possible right now');
  const cut=new Date(now);cut.setDate(cut.getDate()-14);const c=iso(cut);
  const ids={};for(const [k,v] of Object.entries(S.done||{}))if(v>=c)ids[k]=v;
  const au={};for(const [k,v] of Object.entries(S.doneAuto||{}))if(v>=c)au[k]=v;
  if(on)ids[id]=today;else delete ids[id];if(auto)au[id]=today;
  const prev=S.done,prevA=S.doneAuto;S.done=ids;S.doneAuto=au;renderToday();renderStats();
  try{
    await S.db.doc('meta/done').set({ids,auto:au});
    if(/kopfrechn|mental math/i.test(e.summary||'')){const wk={...(S.daily.week||{}),[today]:on};await S.db.doc('meta/kopfrechnen').set({week:wk})}
    if(!auto)toast(on?'Done':'Marked as open');
  }catch(x){S.done=prev;S.doneAuto=prevA;renderToday();renderStats();if(!auto)toast('Could not save');return false}
  return true;
}


/* Start: initDone */
export function initDone(){
S.done=S.done||{};
(async()=>{
  const db=await getDb();if(!db)return;
  db.doc('meta/done').onSnapshot(s=>{const d=s.data()||{};S.done=JSON.parse(JSON.stringify(d.ids||{}));S.doneAuto=JSON.parse(JSON.stringify(d.auto||{}));renderToday();renderStats()},()=>{});
})();
}
