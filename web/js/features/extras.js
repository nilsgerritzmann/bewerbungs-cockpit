// Freiwillige Google-Extras: was verbunden ist und das Menü am Kalender.
import { S } from '../core/state.js?v=1.3.207';
import { $ } from '../core/util.js?v=1.3.207';
import { closeDetail, dialog, el } from '../core/ui.js?v=1.3.207';
import { getDb } from '../core/bridge.js?v=1.3.207';
import { callGoogle } from '../google.js?v=1.3.207';
import { openSettings } from '../settings.js?v=1.3.207';
import { local } from '../stage.js?v=1.3.207';
import { MOB } from './board.js?v=1.3.207';
import { addEvent } from './calendar.js?v=1.3.207';
import { renderAll, selDay } from './dashboard.js?v=1.3.207';
import { sheet } from './mobile.js?v=1.3.207';

/* Der letzte Stand liegt im Browser, damit beim Laden nichts springt */
const KEY=local('google-extras');
const remembered=()=>{try{return JSON.parse(localStorage.getItem(KEY))||{}}catch(e){return{}}};
export const googleOn=part=>!!(S.google||(S.googleWas=S.googleWas||remembered()))[part];

export async function loadExtras(){
  let g;try{g=await callGoogle('Google','status')}catch(e){return} // nicht erreichbar: es bleibt beim letzten Stand
  S.google=g||{};try{localStorage.setItem(KEY,JSON.stringify({gmail:!!S.google.gmail,calendar:!!S.google.calendar}))}catch(e){}
  renderAll()}

/* ---------- Kalender ---------- */
const calItems=()=>[['New event',newEvent],...(googleOn('calendar')?[]:[['Show my Google Calendar',()=>openSettings('google')]])];
export const calSheet=()=>sheet('Calendar',calItems());
function newEvent(){
  const d=selDay(),z=n=>String(n).padStart(2,'0'),save=el('button','btn pri','Add'),stop=el('button','btn','Cancel');save.type=stop.type='button';stop.onclick=closeDetail;
  const {body}=dialog('New event','',stop,save);
  const f=(label,type,val)=>{const l=el('label','stf'),i=el('input','fld');i.type=type;i.value=val;l.append(el('span','stfl',label),i);return[l,i]};
  const h=Math.min(22,Math.max(8,(S.dayOff||0)===0?new Date().getHours()+1:10));
  const [l1,title]=f('Title','text',''),[l2,day]=f('Date','date',d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())),[l3,from]=f('From','time',z(h)+':00'),[l4,to]=f('To','time',z(h+1)+':00');
  title.maxLength=120;const time=el('div','evtime'),err=el('div','note warn');err.setAttribute('role','alert');time.append(l3,l4);body.append(l1,l2,time,err);
  save.onclick=async()=>{
    const st=new Date(day.value+'T'+from.value+':00'),en=new Date(day.value+'T'+to.value+':00');err.textContent='';
    if(!title.value.trim()){err.textContent='Enter a title';title.focus();return}
    if(isNaN(st)||isNaN(en)||en<=st){err.textContent='The end must be after the start';return}
    save.disabled=true;if(await addEvent(title.value.trim(),st,en))closeDetail();else save.disabled=false};
  body.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();save.click()}});
  setTimeout(()=>title.focus(),30)}

/* Start: initExtras */
export function initExtras(){
  const b=$('calMore'),m=$('calMenu');
  const set=on=>{m.hidden=!on;b.setAttribute('aria-expanded',String(on))};
  b.onclick=()=>{if(MOB.matches){calSheet();return}if(m.hidden){m.textContent='';for(const [t,fn] of calItems()){const i=el('button','',t);i.type='button';i.setAttribute('role','menuitem');i.onclick=()=>{set(false);fn()};m.append(i)}}set(m.hidden);if(!m.hidden)m.firstChild.focus()};
  document.addEventListener('click',e=>{if(!m.hidden&&!e.target.closest('#calW'))set(false)});
  $('calW').addEventListener('keydown',e=>{
    if(m.hidden)return;const l=[...m.children],i=l.indexOf(document.activeElement);
    if(e.key==='Escape'){e.stopPropagation();set(false);b.focus()}
    else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();l[(i+(e.key==='ArrowDown'?1:l.length-1))%l.length].focus()}});
  addEventListener('google-changed',()=>{loadExtras();S.calFetch&&S.calFetch()});
  getDb().then(()=>setTimeout(loadExtras,0))}
