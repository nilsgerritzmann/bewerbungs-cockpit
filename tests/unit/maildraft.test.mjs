import test from "node:test";
import assert from "node:assert/strict";
import { replyHead } from "../../supabase/functions/_shared/reply.ts";
import { mailLang, newestPart, placeholderIn, tidyMail } from "../../web/js/features/maildraft.js";

const ORIG = { from: '"Meyer, Anna" <anna@firma.com>', replyTo: "", to: "me@x.com, Ben <ben@firma.com>", cc: "Recruiting Team <team@firma.com>, noreply@portal.com", subject: "AW: Invitation to our Assessment Center" };

test("Antwort geht an den Absender, alle anderen in CC, Betreff als Antwort", () => {
  assert.deepEqual(replyHead(ORIG, "Me@x.com"), { to: ["anna@firma.com"], cc: ["ben@firma.com", "team@firma.com"], subject: "Re: Invitation to our Assessment Center" });
  assert.deepEqual(replyHead(ORIG, "me@x.com", { noCc: true }).cc, []);
  assert.deepEqual(replyHead({ ...ORIG, replyTo: "hr@firma.com" }, "me@x.com").to, ["hr@firma.com"]);
});

test("Nachfassen auf die eigene Mail geht an die damaligen Empfänger", () => {
  const r = replyHead({ from: "Ich <me@x.com>", replyTo: "", to: "anna@firma.com", cc: "ben@firma.com", subject: "Frage" }, "me@x.com");
  assert.deepEqual(r, { to: ["anna@firma.com"], cc: ["ben@firma.com"], subject: "Re: Frage" });
});

test("Ein Block Text bekommt Absätze, der Name steht unter dem Gruß", () => {
  assert.equal(tidyMail("Dear Anna, thank you for the invitation. I will be there. Kind regards Max Muster", "Max Muster"), "Dear Anna,\n\nthank you for the invitation. I will be there.\n\nKind regards,\nMax Muster");
  assert.equal(tidyMail("Liebe Anna,\\n\\nich komme gern.\\n\\nViele Grüße", "Max Muster"), "Liebe Anna,\n\nich komme gern.\n\nViele Grüße\nMax Muster");
  const fine = "Dear Anna,\n\nthank you.\n\nSee you soon.\n\nKind regards,\nMax";
  assert.equal(tidyMail(fine, "Max Muster"), fine);
});

test("Platzhalter und Sprache werden erkannt", () => {
  assert.equal(placeholderIn("Dear <Vor- und Nachname>,"), "<Vor- und Nachname>");
  assert.equal(placeholderIn("Hallo [Name],"), "[Name]");
  assert.equal(placeholderIn("Link <https://x.com> und Anna <a@b.com>"), "");
  assert.equal(mailLang("Dear Max, we would like to invite you to our assessment center. Please confirm."), "en");
  assert.equal(mailLang("vielen Dank für die Einladung, ich freue mich auf den Termin mit Ihnen"), "de");
  assert.equal(newestPart("Thanks!\nOn Mon, 1 Jan 2027 Max wrote:\n> Hallo"), "Thanks!");
});
