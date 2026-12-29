// Eingangsbestätigung nach einer Bewerbung erkennen und der richtigen Stelle zuordnen. Ohne KI, ohne DOM, damit es sich einzeln testen lässt.
// Alle Texte kommen klein geschrieben und ohne Umlaute herein (anorm aus calendar.js).
const YOUR='(?:ihre[rn]?|deine[rn]?|eure[rn]?)',APP='(?:online-?)?bewerbung(?:sunterlagen)?';
/* Die Firma oder das Portal sagt ausdrücklich, dass die Bewerbung angekommen ist. */
const RECEIPT=new RegExp([
  YOUR+' '+APP+'[^.!?]{0,200}\\b(?:eingegangen|erhalten|angekommen|eingetroffen|uebermittelt|versendet|versandt|gesendet|verschickt|abgeschickt)\\b',
  '(?:haben|hat|bestaetigen|bestaetigt)\\b[^.!?]{0,60}'+YOUR+' '+APP+'[^.!?]{0,200}\\b(?:erhalten|bekommen)\\b',
  '(?:den )?(?:eingang|erhalt) '+YOUR+' '+APP,'eingangsbestaetigung','bewerbungseingang','bestaetigung '+YOUR+' '+APP,'bewerbungsbestaetigung',
  '(?:du hast|sie haben) (?:dich|sich) erfolgreich (?:[^.!?]{0,60} )?beworben',
  '(?:received|receiving|receipt of|got) your (?:[a-z-]+ ){0,2}application',
  'your (?:[a-z-]+ ){0,2}application\\b[^.!?]{0,200}\\b(?:has been|was|is|been)(?: \\w+)? (?:received|submitted|sent|delivered)',
  'der erste schritt ist (?:gemacht|geschafft)[^.!?]{0,20}'+YOUR+' '+APP,'first step is (?:made|done)[^.!?]{0,20}your application',
  'application (?:successfully )?(?:received|submitted|confirmation)','(?:successfully|have) (?:applied|submitted your application)',
].join('|'));
const THANKS=new RegExp('dank fuer '+YOUR+' '+APP+'|dass (?:sie|du) (?:sich|dich) [^.!?]{0,60}(?:beworben|bewerben)|appreciate your (?:[a-z-]+ ){0,2}application|(?:thank you|thanks|thank you so much)(?: again)? for (?:applying|your (?:[a-z-]+ ){0,2}application|submitting your application)');
/* Ein Dank allein steht auch in Absagen. Er zählt nur zusammen mit der Ankündigung, dass die Prüfung noch läuft. */
const REVIEW=/\b(?:pruef\w*|sichten|sichtung)\b|melden uns|meldet sich|(?:werden|wird) (?:uns|sich) [^.!?]{0,60}melden|\b(?:will|to|currently|are|is) (?:now |carefully )?review(?:ing)?\b|(?:get|be|reach) (?:back to|out to|in touch|in contact)|(?:will|shall) contact you/;
const REJECT=/absage|abzusagen|andere profile|leider|bedauer|nicht beruecksichtig|nicht weiter|nicht in die engere|anderen? (?:kandidat|bewerber)|(?:gegen|nicht fuer) (?:sie|dich) entschieden|bereits besetzt|unfortunately|regret|not (?:be )?(?:moving|move|proceed|progress|continu|select|successful)|other (?:candidates|applicants)|decided (?:not )?to|been filled|won.?t be/;
const INVITE=/laden (?:wir )?(?:sie|dich)\b|(?:sie|dich)\b[^.!?]{0,80}\b(?:einladen|einzuladen|kennenlernen|kennenzulernen)\b|einladung zu|invit(?:e|ing) you(?! to (?:explore|visit|learn|follow|discover|check|have a look))|invitation to|(?:would|we.d) (?:like|love) to (?:schedule|speak|meet|talk|get to know)|(?:schedule|book|choose|pick|select) (?:a|an|your) (?:time|slot|call|interview|date|appointment)|termin (?:aus|waehlen|buchen|vereinbaren)|(?:complete|take|absolvier\w*|bearbeite\w*|durchfuehren)\b[^.!?]{0,50}\b(?:test|assessment|challenge)/;
/* Erinnerung an eine angefangene Bewerbung */
const OPEN=/entwurf|bewerbung\b[^.!?]{0,200}\b(?:fortsetzen|abzuschliessen|vervollstaendigen)|(?:complete|finish|continue|resume) your application|application is (?:incomplete|not complete|still)|not yet (?:been )?submitted|bewerbung (?:ist |wurde )?(?:noch )?(?:nicht|un)[^.!?]{0,30}(?:abgeschlossen|vollstaendig|abgeschickt|gesendet|eingereicht|eingegangen|erhalten)|bewerbung (?:fortsetzen|abschliessen|vervollstaendigen)|unvollstaendig/;
/* Sätze wie "Falls dein Profil passt, laden wir dich ein" sagen nichts über den Stand. */
const COND=/\b(?:if|should|once|in case|whether|wenn|falls|sofern|sobald|sollte[nst]*|ob|bei interesse|im falle)\b/;
/* Umfragen zum Bewerbungsprozess kommen oft Wochen später mit demselben Dank. */
const SURVEY=/umfrage|befragung|survey/;
/* Leider und unfortunately stehen auch in harmlosen Hinweisen, etwa zum Spamordner. */
const HARMLESS=/\b(?:spam\w*|junk|individuell\w*|individually|laenger dauern|verzoegerung\w*)\b|nachrichten gelegentlich/;
const flat=t=>String(t||'').replace(/\s+/g,' ');
const ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',auml:'ä',ouml:'ö',uuml:'ü',Auml:'Ä',Ouml:'Ö',Uuml:'Ü',szlig:'ß',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',bdquo:'„',ndash:'–',mdash:'—',hellip:'…',eacute:'é',egrave:'è'};
/** Manche Mails und die Gmail-Vorschau kommen mit HTML-Zeichen wie &#39; oder &uuml; an */
export const unEnt=t=>String(t||'').replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi,(all,e)=>{if(e[0]!=='#')return Object.hasOwn(ENT,e)?ENT[e]:all;const n=e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):+e.slice(1);return n<=0x10ffff?String.fromCodePoint(n):all});
/** "Leiten Sie diese Mail nicht weiter" ist keine Absage */
export const noFwd=t=>flat(t).replace(/\bleite[nt]?\b[^.!?]{0,60}?\bnicht weiter\b/g,' ');
const facts=t=>flat(t).split(/(?<=[.!?])\s+/).filter(x=>!COND.test(x)&&!HARMLESS.test(x)).join(' ');

/** 'yes' ist eine klare Eingangsbestätigung, 'maybe' klingt danach, '' ist etwas anderes. */
export function confKind(subject,text){
  const all=flat(subject)+'. '+flat(text),f=facts(noFwd(subject))+'. '+facts(noFwd(text));
  const rec=RECEIPT.test(all),th=THANKS.test(all);
  if(!rec&&!th)return'';
  if(OPEN.test(all)||SURVEY.test(all)||REJECT.test(f)||INVITE.test(f))return'';
  return rec||REVIEW.test(all)?'yes':'maybe';
}

const TSTOP=new Set(['und','and','the','for','der','die','das','fuer','mit','von','bei','all','gender','genders','mwd','wmd','div','position','stelle','job','in']);
const words=t=>[...new Set(String(t||'').split(/[^a-z0-9+#]+/).map(w=>w.replace(/(?:in|innen)$/,m=>w.length>7?'':m)).filter(w=>w.length>=2&&!TSTOP.has(w)))];
/** Anteil der Wörter des Stellentitels, die in der Mail stehen, 0 bis 1 */
export function titleScore(title,hay){const ws=words(String(title||'').replace(/\((?:[a-z]\s*[/|,*]\s*)+[a-z*]\)/g,' '));if(!ws.length)return 0;const h=new Set(words(hay));return ws.filter(w=>h.has(w)).length/ws.length}
/* Die Mail nennt eine bestimmte Stelle. Passt sie nicht zum Titel, darf die App nicht von selbst verschieben. */
const GEN='(?:this|the|our|a|an|diese[rn]?|die|unsere[rn]?|eine[rn]?|ihre?n?|deine?n?) (?:[a-z]+ )?(?:position|role|job|opening|vacancy|stelle|ausschreibung|vakanz|stellenausschreibung|company|team|unternehmen)(?:[.,!?]| (?:and|und|at|bei|in|is|ist|has|was|wurde|with|haben|erhalten|eingegangen)\\b|$)';
const NAMED=new RegExp('\\b(?:application|bewerbung|applying|applied|beworben)(?: (?:to|at|bei|with) (?:\\S+ ){1,4}?)? ?\\b(?:for|as|als|auf|um|fuer)\\b (?!'+GEN+')|\\b(?:position|role|stelle|job)(?: (?:as|als|of)\\b|:) ?\\S');
const PORTAL=/linkedin\.|indeed\.|stepstone\.|xing\./;

/**
 * Sucht die Stelle zur Bestätigung. apps mit {id, phase, titles, applied (Tage zwischen Klick auf Applied und Mail, sonst null)},
 * inHead und inBody sagen, ob die Firma in Absender oder Betreff oder nur im Text steht.
 * Ergebnis null, {app, act:'move'|'ask'|'log'}.
 */
export function confMatch(apps,mail){
  const hay=flat(mail.subject+' '+mail.text);
  const l=apps.filter(a=>a.inHead||a.inBody).map(a=>({a,s:titleScore(a.title,hay)}));
  const near=l.filter(x=>x.a.inHead||x.s>=.6);if(!near.length)return null;
  near.sort((x,y)=>y.s-x.s);
  const pre=near.filter(x=>x.a.pre),done=near.filter(x=>!x.a.pre);
  const top=near[0],tie=near.filter(x=>x.s===top.s).length>1,fits=top.s>=.6&&!tie;
  if(fits)return{app:top.a,act:top.a.pre?'move':'log'};
  /* Kein eindeutiger Titel. Gerade erst von Hand auf Applied gesetzt, dann gehört die Mail dazu. */
  const rec=done.filter(x=>x.a.applied!=null&&Math.abs(x.a.applied)<=3);
  if(rec.length)return{app:rec[0].a,act:'log'};
  if(!pre.length)return{app:done[0].a,act:'log'};
  const named=NAMED.test(hay)||PORTAL.test(mail.from);
  return{app:pre[0].a,act:near.length===1&&!named?'move':'ask'};
}
