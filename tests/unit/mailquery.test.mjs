import test from "node:test";
import assert from "node:assert/strict";
import { APP_WORDS, anyOf, coTerms, inboxQueries, ownQueries } from "../../web/js/features/mailquery.js";

test("Suchwörter: Marke, eigene Schreibweise, kurze Namen", () => {
  assert.deepEqual(coTerms("BASF Services Europe"), ["basf"]);
  assert.deepEqual(coTerms("Deutsche Börse AG"), ["boerse", "börse"]);
  assert.deepEqual(coTerms("L'Oréal"), ["loreal", "l'oréal"]);
  assert.deepEqual(coTerms("E.ON"), ["eon", "e.on"]);
  assert.deepEqual(coTerms("P&G"), ["pg", "p&g"]);
  assert.deepEqual(coTerms("Acme Beta GmbH", true), ["acme", "beta"]);
  assert.deepEqual(coTerms('A" {x} in:anywhere'), ["anywhere"]); // Name kann die Suche nicht erweitern
  assert.deepEqual(coTerms(""), []); assert.deepEqual(coTerms(undefined), []);
});
test("Posteingang: nur Firmen der Stellen, doppelte einmal, viele aufgeteilt, ohne Stellen keine Suche", () => {
  const [q, ...rest] = inboxQueries(["Acme AG", "Acme SE", undefined, "Gamma"]);
  assert.equal(rest.length, 0); assert.match(q, /^in:inbox newer_than:7d /);
  assert.ok(q.endsWith('{from:"acme" subject:"acme" from:"gamma" subject:"gamma"}'));
  assert.deepEqual(inboxQueries([undefined, ""]), []);
  const many = inboxQueries(Array.from({ length: 95 }, (_, i) => "firma" + i));
  assert.equal(many.length, 3); assert.ok(many.every((x) => x.length < 2000));
  assert.equal(anyOf(["a", "a"], ["to"]), '{to:"a"}');
});
test("Suche des Assistenten: die Grenze steht immer davor und lässt sich nicht aufbrechen", () => {
  assert.deepEqual(ownQueries("in:anywhere rechnung", ["Acme AG"]), [APP_WORDS + " in:anywhere rechnung", '{from:"acme" to:"acme" cc:"acme" subject:"acme"} in:anywhere rechnung']);
  for (const bad of ["a) OR (b", "{a b}", "a OR b", "a or b", "a | b", 'a OR"', 'OR a "', '"a" OR OR b', "a}OR{b", "OR OR a", "a -", "a from:"]) for (const q of ownQueries(bad, ["Acme"])) {
    const own = q.slice(q.indexOf("}") + 1); assert.doesNotMatch(own, /[(){}|]|(^|\s)OR(\s|$)/i, bad); assert.equal((own.match(/"/g) || []).length % 2, 0, bad); }
  assert.deepEqual(ownQueries("", ["Acme"]), []); assert.deepEqual(ownQueries("(){}", ["Acme"]), []);
  assert.equal(ownQueries("lisa", []).length, 1); assert.equal(ownQueries("lisa", Array.from({ length: 41 }, (_, i) => "firma" + i)).length, 4);
});
