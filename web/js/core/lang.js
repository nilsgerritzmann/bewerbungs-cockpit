// Spracherkennung ohne KI: Ist ein Text schon Englisch? Spart den Übersetzungs-Aufruf bei englischen Anzeigen.
const set=s=>new Set(s.split(' '));
/* Häufige kleine Wörter. Weggelassen sind Wörter, die es in beiden Gruppen gibt (in, an, was), und Teile von Namen (von, der, van, Las, El). */
const EN=set('the and of to with for you your our we are as by from that this have be or will at who their about into');
const OTHER=set('und die das mit für wir du sie ihr ist sind im zu zum zur vom dem des ein eine einen einer eines deine deinen dein unser unsere unseren auf bei oder als sowie nach durch aus auch nicht über aufgaben anforderungen profil kenntnisse erfahrung studium abgeschlossenes kontakt gehalt ansprechpartner '
 +'het een voor je wij zijn naar jouw ons onze bij les du une vous nous pour dans avec votre sur et para con una por il che della');
const words=t=>String(t||'').toLowerCase().match(/\p{L}+/gu)||[];
/* true, wenn der Text nicht Englisch ist. Kurze Stichworte ohne Hinweis auf eine Sprache (Excel, SQL) gelten nicht als fremd. */
export function isForeign(t){
  const w=words(t);let en=0,ot=0;for(const x of w){if(EN.has(x))en++;else if(OTHER.has(x))ot++}
  if(ot)return ot>=en*.4;
  return w.length>=12&&en/w.length<.04&&/[^\p{ASCII}]/u.test(w.join('')) // andere Sprachen, etwa Polnisch
}
/* Teile der Anzeige, die nicht Englisch sind: 'intro' und die Nummern der Abschnitte. */
export function foreignParts(job){
  const out=[];if(isForeign(job.intro))out.push('intro');
  (job.sections||[]).forEach((s,i)=>{if(isForeign(s.head+'\n'+s.items.join('\n')))out.push(i)});
  return out}
