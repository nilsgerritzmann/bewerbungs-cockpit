import test from "node:test";
import assert from "node:assert/strict";
import { foreignParts, isForeign } from "../../web/js/core/lang.js";

test("Fremdsprachige Texte werden erkannt", () => {
  for (const t of [
    "Du unterstützt unser Team bei der Erstellung von Reports",
    "Aufgaben\nReporting, Controlling",
    "Abgeschlossenes Studium der Wirtschaftswissenschaften, sehr gute MS-Office-Kenntnisse",
    "Wir bieten\n30 Tage Urlaub\nHomeoffice und flexible Arbeitszeiten",
    "Vous travaillez dans une équipe internationale avec nos clients",
    "Je werkt samen met het team en je bent verantwoordelijk voor de cijfers",
    "Twoje zadania obejmują przygotowywanie raportów finansowych, analizę danych oraz współpracę z zespołem sprzedaży w Warszawie",
  ]) assert.equal(isForeign(t), true, t);
});

test("Englische Texte und reine Stichworte lösen keine Übersetzung aus", () => {
  for (const t of [
    "", "Excel, SQL, Power BI", "Contact\nAnna von der Heide, HR, anna@firma.de",
    "You will support the finance team with monthly reporting and the budget process",
    "About us\nBASF SE is one of the largest companies in Ludwigshafen, with sites in Münster and Düsseldorf",
    "Requirements\nDegree in finance\nFluent in English and German\nAll deadlines are met",
    "Join our offices in Los Angeles, Las Vegas and El Paso",
    "Strong skills: Excel, SQL, Python, Tableau, PowerPoint, Word, Outlook, SAP, Salesforce, Jira, Confluence, Git, Figma",
  ]) assert.equal(isForeign(t), false, t);
});

test("Nur die nicht englischen Teile einer gemischten Anzeige werden genannt", () => {
  assert.deepEqual(foreignParts({ intro: "We are looking for you.", sections: [
    { head: "Your tasks", items: ["Support the team with reports"] }, { head: "Über uns", items: ["Wir sind ein Familienunternehmen."] }] }), [1]);
});
