// Gemeinsame UI: Elemente, Drawer, Popover. Aus dem früheren Hauptscript (app.js) ausgelagert, Code unverändert.
import { S } from './state.js?v=1.3.100';
import { $, iso, pad, toast } from './util.js?v=1.3.100';
import { mcpCall, rtFill } from '../features/assistant.js?v=1.3.100';
import { renderToday } from '../features/dashboard.js?v=1.3.100';
import { deleteEvent, descFrag, editEvent, evE, evRehome, evS, moveEvent } from '../features/calendar.js?v=1.3.100';
import { setDone, zFmt, zMs, zPause, zStart } from '../features/zeit.js?v=1.3.100';
import { openMath } from '../features/math.js?v=1.3.100';

/* Gemeinsame Bausteine für die Fenster (Mail, Prepare, Briefing, Skill-Plan). Alle Texte per textContent, Links nur mit https. */
export const el=(t,c,tx)=>{const e=document.createElement(t);if(c)e.className=c;if(tx!=null){if(c&&/(^|\s)qav(\s|$)/.test(c))rtFill(e,tx);else e.textContent=tx}return e};
export function drawerOpen(fixed){closePop();S.open=null;S.radarOpen=false;S.mathOpen=false;if(S.gr){S.gr.close();S.gr=null}scrimOn();const dr=$('drawer');dr.textContent='';dr.scrollTop=0;dr.classList.remove('dtl');dr.classList.toggle('pv',!!fixed);return dr}
/* Kleines Fenster (480) mit Kopf, Inhalt und Fußzeile. Der Inhalt nutzt die Zeilen und Felder aus settings.css. */
export function dialog(title,sub,...foot){
  const dr=drawerOpen();dr.classList.add('psm');dr.setAttribute('aria-label',title);
  const h=el('div','dh'),t=el('div','dht'),a=el('div','dha'),x=el('button','ib'),w=el('div','ds-pop'),body=el('div','stbody'),note=el('div','note',sub),f=el('div','pfoot');
  x.type='button';x.setAttribute('aria-label','Close');x.onclick=closeDetail;a.append(x);t.append(el('h2','',title),note);h.append(t,a);w.append(body);f.append(el('span','sp'),...foot);dr.append(h,w,f);drawerFocus();
  return{body,note}}
export const drawerFocus=()=>setTimeout(()=>$('drawer').focus({preventScroll:true}),0);
export function scrimOn(){const dw=$('drawer');if(dw){dw.classList.remove('stwide','psm','fview');dw.removeAttribute('aria-label')}const c=$('scrim');clearTimeout(S.scT);c.classList.remove('bye');c.classList.add('on')}
export function closeDetail(){S.open=null;S.radarOpen=false;S.mathOpen=false;if(S.gr){S.gr.close();S.gr=null}const c=$('scrim');if(!c.classList.contains('on'))return;
  if(matchMedia('(prefers-reduced-motion:reduce)').matches){c.classList.remove('on');return}
  c.classList.add('bye');clearTimeout(S.scT);S.scT=setTimeout(()=>{c.classList.remove('on','bye')},130)}
export function closePop(){const p=$('evPop');if(p)p.remove();if(S.mk){const g=S.mk.g;S.mk=null;if(g)g.remove();renderToday()}}
export function openPop(e,anchor){
  closePop();const id=e.id||e.eventId,s=evS(e),en=evE(e);const ad=!s;
  const lock=ad||(e.attendees||[]).length>1,done=!!S.done[id];
  const p=document.createElement('div');p.className='evp';p.id='evPop';p.setAttribute('role','dialog');p.setAttribute('aria-label','Event options');
  const t=document.createElement('div');t.className='t';t.textContent=e.summary||'Event';
  const m=document.createElement('div');m.className='when';m.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  m.append((ad?'All day':s.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})+', '+pad(s.getHours())+':'+pad(s.getMinutes())+(en?' to '+pad(en.getHours())+':'+pad(en.getMinutes()):'')));
  const eh=document.createElement('div');eh.className='eh';eh.append(t);
  const ic=(h,l)=>{const b=document.createElement('button');b.type='button';b.className='eic';b.setAttribute('aria-label',l);b.title=l;b.innerHTML=h;return b};
  const xb=ic('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>','Close');xb.onclick=()=>closePop();
  p.append(eh,m);
  const dsc=document.createElement('div');dsc.className='desc';p.append(dsc);
  const fillD=()=>{dsc.textContent='';const raw=String(e.description||'');const tx=(()=>{const d=new DOMParser().parseFromString(raw.replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi,' '),'text/html');return(d.body.textContent||'').replace(/\s+/g,' ').trim()})();
    if(tx.length>220){const cut=tx.slice(0,200),sp=cut.lastIndexOf(' ');dsc.append((sp>120?cut.slice(0,sp):cut)+'…');const m=raw.match(/https:\/\/(?:teams\.microsoft\.com|teams\.live\.com|[\w.-]*zoom\.us|meet\.google\.com)\/[^\s<>"')]+/i);
      if(m){dsc.append(document.createElement('br'));const l=document.createElement('a');l.href=m[0];l.target='_blank';l.rel='noopener noreferrer';l.textContent='Join meeting';dsc.append(l)}}
    else{const f=descFrag(e.description);if(f)dsc.append(f)}
    dsc.hidden=!dsc.childNodes.length};fillD();
  if(e.description===undefined&&id&&!e._dl){e._dl=1;mcpCall('Google Calendar','get_event',{eventId:id}).then(r=>{const x=r&&(r.event||r);if(x&&typeof x.description==='string'){e.description=x.description;if(dsc.isConnected)fillD()}}).catch(()=>{})}
  const row=btns=>{const r=document.createElement('div');r.className='row';btns.forEach(([l,f,pri])=>{const b=document.createElement('button');b.type='button';b.className='btn'+(pri?' pri':'');b.textContent=l;b.onclick=()=>{closePop();f()};r.append(b)});p.append(r)};
  const big=(l,f,cls)=>{const b=document.createElement('button');b.type='button';b.className='btn big '+(cls||'');b.textContent=l;b.onclick=()=>{closePop();f()};p.append(b)};
  {const zr=document.createElement('div');zr.className='zb';
    const zi=(svg,l,f,cls)=>{const b=document.createElement('button');b.type='button';b.className='btn big '+cls;b.setAttribute('aria-label',l);b.title=l;b.innerHTML=svg;b.onclick=()=>{closePop();f()};zr.append(b)};
    const IP='<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
      IZ='<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>',
      IC='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
      IU='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg>';
    if(!done&&!ad&&!/kopfrechn|mental math/i.test(e.summary||'')){const zx=(S.zeit.sess||{})[id];
      if(zx&&zx.start)zi(IZ,'Pause · '+zFmt(zMs(zx)),()=>zPause(id),'sec');else zi(IP,zx&&zx.ms?'Resume · '+zFmt(zx.ms):'Start',()=>zStart(e),'sec')}
    zi(done?IU:IC,done?'Mark as open':'Done',()=>setDone(e,!done),done?'sec':'pri');p.append(zr)}
  if(/kopfrechn|mental math/i.test(e.summary||''))big('▶ Start training',()=>openMath(),'sec');
  const n=document.createElement('div');n.className='note';n.style.marginTop='8px';
  if(lock){n.textContent=ad?'All-day event. Change it in your calendar.':'This event has other attendees. Move it in your calendar.';p.append(n)}
  else{
    const plus=n=>async()=>{const ns=new Date(s);ns.setDate(ns.getDate()+n);await moveEvent(e,ns);evRehome(e);renderToday()};
    const rs=document.createElement('div');rs.className='rs';rs.innerHTML='<small>Move</small>';const sg=document.createElement('div');sg.className='sg';sg.style.gridTemplateColumns='repeat(2,1fr)';
    [['+1 day',plus(1),'Same time, one day later'],['+3 days',plus(3),'Same time, three days later']].forEach(([l,f,tt])=>{const b=document.createElement('button');b.type='button';b.textContent=l;b.title=tt;b.onclick=()=>{closePop();f()};sg.append(b)});
    rs.append(sg);p.append(rs);
    const ed=ic('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>','Edit event');
    ed.onclick=()=>{
      p.textContent='';
      const fs='height:40px;border:1px solid var(--line2);border-radius:8px;padding:0 8px;background:var(--bg);color:var(--ink);font:inherit;font-size:15px;min-width:0;width:100%';
      const mkI=(type,val,lab)=>{const i=document.createElement('input');i.type=type;i.value=val;i.setAttribute('aria-label',lab);i.style.cssText=fs;return i};
      const e2=en||new Date(s.getTime()+36e5);
      const ti=mkI('text',e.summary||'','Title');ti.maxLength=120;
      const di=mkI('date',iso(s),'Date'),si=mkI('time',pad(s.getHours())+':'+pad(s.getMinutes()),'Start'),ei=mkI('time',pad(e2.getHours())+':'+pad(e2.getMinutes()),'End');
      const top=document.createElement('div');top.style.cssText='display:flex;gap:6px;align-items:center';
      const x2=ic('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>','Close');x2.onclick=()=>closePop();top.append(ti,x2);
      const g=document.createElement('div');g.style.cssText='display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) minmax(0,1fr);gap:6px;margin-top:8px';g.append(di,si,ei);
      const sv=document.createElement('button');sv.type='button';sv.className='btn big pri';sv.title='Save';sv.setAttribute('aria-label','Save');
      sv.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
      const save=()=>{const title=ti.value.trim();if(!title){ti.focus();return}
        const st=new Date(di.value+'T'+si.value+':00'),ne=new Date(di.value+'T'+ei.value+':00');
        if(isNaN(st)||isNaN(ne)||ne<=st){toast('The end must be after the start');return}
        closePop();editEvent(e,title,st,ne)};
      sv.onclick=save;[ti,di,si,ei].forEach(i=>i.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();save()}});
      p.append(top,g,sv);ti.focus();ti.select();
      const r2=p.getBoundingClientRect();if(r2.bottom>window.innerHeight-8)p.style.top=Math.max(8,window.innerHeight-8-r2.height)+'px'};
    eh.append(ed);
    const del=ic('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>','Delete event');
    del.onclick=()=>{if(del.dataset.c){closePop();deleteEvent(e)}else{del.dataset.c='1';del.classList.add('arm');del.textContent='Delete?';del.setAttribute('aria-label','Really delete? Click again')}};
    eh.append(del);
  }
  eh.append(xb);document.body.append(p);
  const r=anchor.getBoundingClientRect(),W=p.offsetWidth,H=p.offsetHeight;
  const x=Math.min(window.innerWidth-W-8,Math.max(8,r.left));let y=r.bottom+6;if(y+H>window.innerHeight-8)y=Math.max(8,r.top-H-6);
  p.style.left=x+'px';p.style.top=y+'px';const fb=p.querySelector('.big');if(fb)fb.focus();
}


/* Start: initShell */
export function initShell(){
$('scrim').addEventListener('click',e=>{if(e.target.id==='scrim')closeDetail()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('scrim').classList.contains('on')&&!$('as').contains(e.target))closeDetail()});

(async()=>{const d=await window.claude?.use?.('desktop');try{const s=await d?.install?.state();if(s==='available'){const b=$('installBtn');b.style.display='';b.onclick=()=>d.install.request()}else if(s==='installed'&&d.install.open){const b=$('installBtn');b.style.display='';b.textContent='Open Mac app';b.onclick=()=>d.install.open()}}catch(e){}})();
}


/* Start: initGlobalInput */
export function initGlobalInput(){
document.addEventListener('pointerdown',ev=>{const p=$('evPop');if(p&&!p.contains(ev.target)&&!ev.target.closest('.blk'))closePop()},true);
document.addEventListener('keydown',ev=>{if(ev.key==='Escape')closePop()});
window.addEventListener('resize',closePop);
/* In Textfeldern setzt Enter eine angefangene Liste fort, Enter auf einem leeren Punkt beendet sie. Das Chatfeld bleibt beim Senden mit Enter. */
document.addEventListener('keydown',e=>{const ta=e.target;if(e.key!=='Enter'||e.shiftKey||e.altKey||e.metaKey||e.ctrlKey||e.isComposing||!ta||ta.tagName!=='TEXTAREA'||ta.id==='asI'||ta.selectionStart!==ta.selectionEnd)return;
  const v=ta.value,p=ta.selectionStart,ls=v.lastIndexOf('\n',p-1)+1,m=v.slice(ls,p).match(/^(\s*)([-*•]|\d+[.)])(\s+)(.*)$/);if(!m)return;e.preventDefault();
  if(!m[4].trim())ta.setRangeText('',ls,p,'end');else{const mk=/\d/.test(m[2])?(parseInt(m[2],10)+1)+m[2].slice(-1):m[2];ta.setRangeText('\n'+m[1]+mk+m[3],p,p,'end')}ta.dispatchEvent(new Event('input',{bubbles:true}))},true);
}
