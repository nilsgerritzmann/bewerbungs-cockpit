// Welche Mails die App geöffnet hat, zum Nachsehen in den Settings. Es bleiben nur Absender, Betreff und Zeitpunkt, nie der Text.
import { logMerge } from './mailquery.js?v=1.3.206';
import { S } from '../core/state.js?v=1.3.206';
import { within } from '../core/util.js?v=1.3.206';

const PATH='meta/mailLog';
let queue=[],timer=0,chain=Promise.resolve();
const read=()=>within(S.db.doc(PATH).get(),8000).then(x=>(x.data()||{}).items||[]);
function flush(){clearTimeout(timer);timer=0;if(!queue.length||!S.db)return chain;const add=queue;queue=[];
  /* Lässt sich die Liste nicht lesen, wird sie nicht überschrieben. Die Einträge warten auf den nächsten Versuch. */
  return chain=chain.then(async()=>{try{await S.db.doc(PATH).set({items:logMerge(await read(),add)})}catch(e){queue=add.concat(queue)}})}
const put=x=>{queue.push({...x,at:Date.now()});clearTimeout(timer);timer=setTimeout(flush,1500)};
/* Hängt an mcpCall, dadurch läuft jeder Gmail-Zugriff hier vorbei. */
export function logGmail(tool,input,r,by){
  if(tool==='get_thread'){const ms=(r&&(r.messages||(r.thread&&r.thread.messages)))||[],m=ms[ms.length-1];if(m)put({tid:String(input.threadId),from:String(m.sender||'').slice(0,120),subject:String(m.subject||'').slice(0,160),by:by||'check'})}
  else if(tool==='search_threads'&&by==='assistant')put({q:String(input.asked||input.query||'').slice(0,160),by})}
export async function mailLog(){await flush();return logMerge(await read(),queue)}
