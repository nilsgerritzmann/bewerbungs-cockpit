// Prüft und ordnet den Text eines Mail-Entwurfs, bevor er in Gmail landet. Ohne DOM, damit es sich einzeln testen lässt.
const CLOSING='(?:Viele Grüße|Beste Grüße|Liebe Grüße|Herzliche Grüße|Freundliche Grüße|Mit freundlichen Grüßen|Mit besten Grüßen|Best regards|Kind regards|Warm regards|Best wishes|Many thanks and best regards|Yours sincerely|Yours faithfully|Sincerely)';
/* Anrede, Gruß und Name stehen für sich. Manche Antworten kommen als ein Block oder mit \n als zwei Zeichen. */
export function tidyMail(text,name){
  let t=String(text||'').replace(/\\r?\\n|\\n/g,'\n').replace(/\r/g,'').trim();
  t=t.replace(/^((?:Dear|Hi|Hello|Liebe[r]?|Hallo|Guten (?:Tag|Morgen)|Sehr geehrte[rs]?)(?: [^,!\n]{1,60})?[,!])[ \t]*\n?(?!\n)\s*/,'$1\n\n');
  t=t.replace(new RegExp('\\s*\\b('+CLOSING+'),?[ \\t]*\\n?\\s*([^\\n]{0,60})$'),(m,c,n)=>'\n\n'+c+(/^[A-Z]/.test(c)&&/Grüße|Grüßen/.test(c)?'':',')+((n||name)?'\n'+(n||name).trim():''));
  /* Ohne jede Leerzeile wird jede Zeile ein Absatz, der Name bleibt beim Gruß */
  const parts=t.split('\n\n');
  if(parts.length===3)parts[1]=parts[1].replace(/([.!?])\n(?=\S)/g,'$1\n\n');
  return parts.join('\n\n').replace(/\n{3,}/g,'\n\n')}
/* Stehengebliebene Platzhalter wie <Vor- und Nachname> oder [Name] */
export function placeholderIn(text){
  const m=String(text||'').match(/<(?!https?:|mailto:)[^<>\n@]{2,40}>|\[[^\]\n]{0,20}(?:name|anrede|datum|date|uhrzeit|time|firma|company|position|ansprechpartner)[^\]\n]{0,20}\]|\{\{?[^{}\n]{2,30}\}?\}/i);
  return m?m[0]:''}
/* Nur der neue Teil einer Mail, ohne das Zitierte darunter */
export const newestPart=t=>String(t||'').split(/\n(?=>|-{3,} ?(?:Original|Ursprüngliche|Forwarded)|(?:On|Am) [^\n]{5,120}(?:wrote|schrieb)[^\n]{0,60}:|(?:From|Von): )/)[0];
const DE=/\b(und|der|die|das|ich|wir|sie|ihre|ihr|mit|für|ist|nicht|vielen|dank|einladung|bitte|sehr|geehrte[rs]?|grüße|freue|zu|den|dem|ein|eine|auf|bei)\b/gi;
const EN=/\b(the|and|you|your|we|our|for|with|is|are|not|thank|thanks|invitation|please|dear|regards|forward|to|of|in this|will|would|have|be)\b/gi;
export function mailLang(text){
  const s=String(text||'').replace(/https?:\S+/g,' ');const de=(s.match(DE)||[]).length,en=(s.match(EN)||[]).length;
  if(de+en<4)return'';
  return de>en*1.5?'de':en>de*1.5?'en':''}
