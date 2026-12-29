// Eingangsbestätigungen erkennen und zuordnen. Die Texte sind echten Vorlagen nachgebaut, Firmen und Namen sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { confKind, confMatch, titleScore, unEnt } from "../../web/js/features/mailconf.js";
const n = (t) => t.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const kind = (s, t) => confKind(n(s), n(t));

const YES = {
  "erhalten, langer Titel": ["Ihre Bewerbung bei Acme", "vielen Dank für Ihr Interesse an Acme.\n\nWir haben Ihre Bewerbung auf die Stelle \"Traineeprogramm START Finance & Controlling mit Schwerpunkt Controlling (m/w/d)\" bei Acme Agricultural Solutions Deutschland GmbH erhalten.\n\nWir werden uns in Kürze wieder bei Ihnen melden."],
  "Dank und spätere Aufgaben": ["Acme Careers – Your Application", "We really appreciate your application to the position Finance Manager – Graduate Entry (m/f/d) !\n\nWe will reach out to you shortly to provide an update.\n\nDuring the recruiting process, you may be invited to complete different tasks. We invite you to explore more here."],
  "Eingangsbestätigung im Betreff": ["Eingangsbestätigung - Deine Bewerbung als Trainee (m/w/d/x) Fokus Finance", "vielen Dank für deine Bewerbung als Trainee. Danke für deine Geduld – sobald wir eine Entscheidung getroffen haben, melden wir uns wieder bei dir."],
  "umbrochene Zeilen, ae statt ä": ["Trainee Finance (m/w/d) - Deine Bewerbung ist eingegangen", "herzlichen Dank fuer Deine Bewerbung. Wir freuen\nuns sehr darueber. Wir werden uns\nschnellstmoeglich bei Dir melden."],
  "erfolgreich erhalten": ["Deine aktuelle Bewerbung für \"Trainee Finance\"", "vielen Dank, dass du dir die Zeit genommen hast, dich auf die Position zu bewerben.\nWir haben deine Bewerbung erfolgreich erhalten. Falls du Dokumente nachreichen möchtest, geht das jederzeit."],
  "nur Dank und Geduld": ["Trainee-Programm Controlling - Ihre Bewerbung", "vielen Dank fuer Ihre Bewerbungsunterlagen. Da wir jede Zuschrift\nsorgfaeltig pruefen moechten, bitten wir Sie um etwas Geduld."],
  "leider im Spamhinweis": ["Deine Reise @ Acme beginnt hier!", "vielen Dank für deine Bewerbung als Future Leaders Program! Unser Recruiting Team prüft derzeit deine Unterlagen. Überprüfe bitte deinen Spamordner. Leider landen unsere Nachrichten gelegentlich dort."],
  "englisch mit Interview im Konditional": ["Thank you for applying to Acme", "We have received your application and will review it carefully. If your profile matches, we will invite you to an interview."],
  "LinkedIn": ["Nils, your application was sent to Acme", "Data Analyst\nAcme · Berlin"],
};
const NO = {
  "Absage leider": ["Deine Bewerbung auf die Stelle Business Analyst", "Du hast dich auf die Stelle Business Analyst beworben. Leider müssen wir Dir mitteilen, dass wir uns nicht für Dich entscheiden konnten."],
  "Absage nach Interview": ["Vielen Dank für deine Bewerbung bei Acme - Update", "vielen Dank, dass du dich auf die Stelle beworben hast. Wir treffen viele Entscheidungen, dir heute abzusagen, gehört dazu. Wir haben uns dafür entschieden, andere Profile aufzunehmen."],
  "Absage englisch": ["Update on your Acme Application", "Thank you for taking the time to submit your application. We received your application and after careful consideration, we regret to inform you that we will not be progressing."],
  "Einladung Online-Test": ["Acme Careers - Invitation to Online Assessment", "Thank you for having invested time to submit your application! We are happy to invite you to the next step, our online assessments."],
  "Einladung Gespräch": ["Ihre Bewerbung bei Acme", "vielen Dank für Ihre Bewerbung, die wir geprüft haben. Gerne möchten wir Sie zu einem Gespräch einladen."],
  "Entwurf": ["Bewerbung für die Stelle \"Trainee Finance\" fortsetzen", "wir haben einen Entwurf deiner Bewerbung für die Stelle gespeichert. Wir bitten dich, deine Bewerbung abzuschließen."],
  "Umfrage": ["Einladung zur Befragung", "Nochmals vielen Dank für deine Bewerbung bei Acme. Füll bitte unsere Umfrage aus, wir melden uns."],
  "Zwischenstand": ["Nachfrage zu meiner Bewerbung", "derzeit ist noch keine Entscheidung hinsichtlich Ihrer Bewerbung getroffen worden."],
  "Werbung": ["Beliebter Job", "Schließ dich über 40 Bewerbern an und sende deine Bewerbung."],
};
for (const [k, [s, t]] of Object.entries(YES)) test("Bestätigung: " + k, () => assert.equal(kind(s, t), "yes"));
for (const [k, [s, t]] of Object.entries(NO)) test("keine Bestätigung: " + k, () => assert.equal(kind(s, t), ""));
test("bloßer Dank ist unklar", () => assert.equal(kind("Thank you for applying", "Thank you for applying to Acme."), "maybe"));

const app = (id, title, x = {}) => ({ id, title: n(title), pre: true, inHead: true, inBody: true, applied: null, ...x });
const m = (subject, text, from = "jobs@acme.de") => ({ from, subject: n(subject), text: n(text) });
const go = (apps, mail) => { const r = confMatch(apps, mail); return r && r.app.id + ":" + r.act; };
const plain = m("Ihre Bewerbung bei Acme", "Wir haben Ihre Bewerbung erhalten.");
const named = m("Ihre Bewerbung bei Acme", "Wir haben Ihre Bewerbung als Data Analyst (m/w/d) erhalten.");
test("eine Stelle, kein Titel in der Mail: verschieben", () => assert.equal(go([app("a", "Trainee Finance")], plain), "a:move"));
test("Titel passt: verschieben", () => assert.equal(go([app("a", "Trainee Finance"), app("b", "Data Analyst")], named), "b:move"));
test("Mail nennt eine andere Stelle: nur fragen", () => assert.equal(go([app("a", "Trainee Finance")], named), "a:ask"));
test("zwei Stellen, kein Titel: nur fragen", () => assert.match(go([app("a", "Trainee Finance"), app("b", "Data Analyst")], plain), /:ask$/));
test("gerade von Hand auf Applied gesetzt: nur vermerken", () => assert.equal(go([app("a", "Trainee Finance"), app("b", "Data Analyst", { pre: false, applied: 0 })], plain), "b:log"));
test("Firma nur im Text: Titel muss passen", () => {
  assert.equal(go([app("a", "Trainee Finance", { inHead: false })], plain), null);
  assert.equal(go([app("b", "Data Analyst", { inHead: false })], named), "b:move");
});
test("Portalmail mit fremdem Titel: nur fragen", () => assert.equal(go([app("a", "Trainee Finance")], m("your application was sent to Acme", "Data Analyst", "jobs-noreply@linkedin.com")), "a:ask"));
test("fremde Firma: nichts", () => assert.equal(go([app("a", "Trainee", { inHead: false, inBody: false })], plain), null));
test("Titelvergleich ohne m/w/d und Beugung", () => assert.equal(titleScore("analystin (m/w/d)", "data analyst"), 1));

// Echte Form einer Mail über SmartRecruiters: HTML-Zeichen im Klartext und ein Hinweis, die Mail nicht weiterzuleiten
test("Bosch-Bestätigung mit HTML-Zeichen und Weiterleitungshinweis", () => assert.equal(kind(
  "Der erste Schritt ist gemacht: Ihre Bewerbung als Junior Managers Program (Trainee) / The first step is made: Your application as Junior Managers Program (Trainee)",
  unEnt("So geht&rsquo;s jetzt weiter: Wir werden Ihre Unterlagen sorgf&auml;ltig pr&uuml;fen und uns dann schnellstm&ouml;glich wieder bei Ihnen melden. Bitte teilen Sie diese E-Mail nicht und leiten Sie sie nicht weiter, da sie sich auf Ihre Bewerbung bezieht.")), "yes"));
test("HTML-Zeichen werden lesbar", () => assert.equal(unEnt("geht&#39;s &amp; f&uuml;r &#x41; &unbekannt;"), "geht's & für A &unbekannt;"));
