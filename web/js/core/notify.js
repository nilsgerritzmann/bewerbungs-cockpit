// Alle Meldungen: eine Karte unten links, im selben Stapel wie der Fortschritt beim Schreiben.
// Ohne Abhängigkeiten, damit auch Anmeldung und Settings sie nutzen können.
const svg=(p,s=18,w=2.4)=>'<svg width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';
export const ICON={ok:svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),err:svg('<path d="M12 6v7M12 17.5v.01"/>'),info:svg('<path d="M12 11v7M12 6.5v.01"/>'),
  need:svg('<path d="M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5"/>',18,2),x:svg('<path d="M6 6l12 12M18 6L6 18"/>',16,2)};

/* Bewegung wie die Fenster der App: herein wie drIn, hinaus kurz, die anderen rücken weich nach */
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
let box=null;
export function stack(){if(!box){box=document.createElement('div');box.className='pgs';document.body.append(box)}return box}
function shift(change){const kids=()=>[...stack().children],old=new Map(kids().map(n=>[n,n.getBoundingClientRect().top]));change();if(calm())return;
  for(const n of kids()){const was=old.get(n);if(was===undefined)continue;const d=was-n.getBoundingClientRect().top;if(d)n.animate([{transform:'translateY('+d+'px)'},{transform:'none'}],{duration:320,easing:'cubic-bezier(.2,.8,.2,1)'})}}
export function show(n){shift(()=>stack().append(n));if(!calm())n.animate([{opacity:0,transform:'translateY(8px) scale(.96)'},{opacity:1,transform:'none'}],{duration:220,easing:'cubic-bezier(.16,1,.3,1)'})}
export function drop(n){if(n.dataset.gone)return;n.dataset.gone='1';clearTimeout(n.timer);if(n.id==='toast')n.removeAttribute('id');
  const out=()=>shift(()=>n.remove());if(calm())return out();n.style.pointerEvents='none';
  n.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(.98)'}],{duration:120,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).onfinish=out}

/* Welche Art eine Meldung ist, liest sich aus ihrem Text. Wo das nicht reicht, sagt es der Aufruf mit kind. */
const kindOf=m=>/^reconnect /i.test(m)?'need':/…$|^(saving|exporting|deleting|opening google|reading your file)\b/i.test(m)?'wait':
  /could not|did not|failed|^error|^something went wrong|^storage full|not possible|not available|not allowed|limit reached|is not a|was not saved|^choose a|is larger than|is empty|^this file was/i.test(m)?'err':
  /^(give |enter |the end must|no |nothing |sign in|research is already|the assistant is still|this question already|this page takes)/i.test(m)?'info':'ok';
const SPLIT=/^(Could not [^,.]+|Check failed|Something went wrong)[,.] (.+)$/;
const msgs=()=>[...stack().querySelectorAll('.pgm:not([data-gone])')];

/* opts: kind ok|err|need|info|wait, sub zweite Zeile, action [Beschriftung, Funktion], ms Anzeigedauer (0 bleibt), undo zeigt die ablaufende Linie */
export function notify(message,opts={}){
  let title=String(message??'').replace(/^✓\s*/,''),sub=opts.sub||'';if(!title)return null;
  const kind=opts.kind||kindOf(title),m=!sub&&title.match(SPLIT);
  if(m){title=m[1];sub=m[2][0].toUpperCase()+m[2].slice(1)}
  const ms=opts.ms??(kind==='err'||kind==='need'?0:4000);
  const key=title+'|'+sub;
  for(const o of msgs())if(o.dataset.key===key||o.dataset.kind==='wait')drop(o);
  const open=msgs();if(open.length>2)drop(open.find(o=>o.dataset.kind!=='err'&&o.dataset.kind!=='need')||open[0]);
  const make=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
  const n=make('div','pgm'),r=make('div','pgr'),ic=make('span','pgi '+(kind==='wait'?'info':kind)),t=make('div','pgx'),x=make('button','ib pgq');
  n.dataset.kind=kind;n.dataset.key=key;n.setAttribute('role',kind==='err'?'alert':'status');
  ic.innerHTML=ICON[kind==='wait'?'info':kind];t.append(make('div','pgt',title));if(sub)t.append(make('div','note',sub));
  r.append(ic,t);
  if(opts.action){const b=make('button','btn sm',opts.action[0]);b.type='button';b.onclick=()=>{drop(n);opts.action[1]()};r.append(b)}
  x.type='button';x.setAttribute('aria-label','Dismiss');x.innerHTML=ICON.x;x.onclick=()=>drop(n);r.append(x);n.append(r);
  const old=document.getElementById('toast');if(old)old.removeAttribute('id');n.id='toast';
  show(n);
  if(ms){n.timer=setTimeout(()=>drop(n),ms);if(opts.undo){const l=make('i','pgl');n.append(l);l.animate([{width:'100%'},{width:'0%'}],{duration:ms,fill:'forwards'})}}
  return n}
