// Termine ohne Google. Ist kein Google Kalender verbunden, speichert die App Termine selbst (Dokumente events/own-…).
// Hängt vor den Google-Aufrufen, dadurch merken Kalender, Assistent und Vorbereitung keinen Unterschied. Später verbunden, stehen beide nebeneinander.
const OFF=['server_not_connected','service_off'],PRE='own-';
const pad=n=>String(n).padStart(2,'0');
/* Mit Zeitzone speichern wie Google, sonst verschöbe sich ein Termin auf Reisen */
const stamp=v=>{if(/^\d{4}-\d\d-\d\d$/.test(v))return{date:v};
  const d=new Date(v);if(isNaN(d))throw Object.assign(new Error('Invalid time'),{code:'tool_error'});
  const o=-d.getTimezoneOffset(),a=Math.abs(o);
  return{dateTime:d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds())+(o<0?'-':'+')+pad(Math.floor(a/60))+':'+pad(a%60)}};
const at=x=>+new Date(x.dateTime||x.date+'T00:00:00');
const fields=i=>{const p={};if(i.summary!==undefined)p.summary=String(i.summary).slice(0,300);if(i.description!==undefined)p.description=String(i.description).slice(0,4000);if(i.startTime)p.start=stamp(i.startTime);if(i.endTime)p.end=stamp(i.endTime);return p};

/** google: (server, tool, input) → Ergebnis. db: Datenadapter. Gibt dieselbe Funktion zurück, die Termine notfalls selbst speichert. */
export function withOwnCalendar(google,db){
  const doc=id=>db.doc('events/'+id);
  const read=async()=>(await db.collection('events').get()).docs.map(d=>({description:'',...d.data(),id:d.id}));
  async function list(i){
    const [g,own]=await Promise.allSettled([google('Google Calendar','list_events',i),read()]);
    const code=g.status==='rejected'?g.reason?.code:'',off=OFF.includes(code),reauth=code==='needs_reauth';
    if(g.status==='rejected'&&!off&&!reauth)throw g.reason;
    if(own.status==='rejected'&&off)throw own.reason;
    const a=+new Date(i.startTime),b=+new Date(i.endTime),mine=(own.value||[]).filter(e=>e.start&&at(e.start)<b&&at(e.end||e.start)>=a);
    const r=g.value||{},theirs=Array.isArray(r)?r:r.items||r.events||[];
    return{items:[...theirs,...mine].sort((x,y)=>at(x.start||{date:'1970-01-01'})-at(y.start||{date:'1970-01-01'})),reauth}}
  return async(server,tool,input)=>{
    if(server!=='Google Calendar')return google(server,tool,input);
    const i=input||{},id=String(i.eventId||'');
    if(tool==='list_events')return list(i);
    if(id.startsWith(PRE)){
      if(tool==='delete_event'){await doc(id).delete();return{ok:true}}
      if(tool==='update_event')await doc(id).update(fields(i));
      const s=await doc(id).get();if(!s.exists)throw Object.assign(new Error('Event not found'),{code:'tool_error'});
      return{description:'',...s.data(),id}}
    try{return await google(server,tool,input)}
    catch(e){
      if(tool!=='create_event'||!OFF.includes(e&&e.code))throw e;
      const n=PRE+Date.now().toString(36)+Math.random().toString(36).slice(2,8),ev={description:'',...fields(i)};
      await doc(n).set(ev);return{...ev,id:n}}}}
