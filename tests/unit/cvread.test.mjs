// Name und Ort aus dem CV-Text, ohne KI
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// Die Regeln stehen in einem Modul für den Browser, hier zählt nur der Teil ohne Importe
const src = readFileSync(new URL("../../web/js/features/cvread.js", import.meta.url), "utf8");
const { guessPerson } = await import("data:text/javascript," + encodeURIComponent(src.slice(src.indexOf("const HEAD="), src.indexOf("/* Datei"))));

test("Name und Ort werden erkannt", () => {
  for (const [t, name, city] of [
    ["Lebenslauf\nLena Beispiel\nMusterweg 3, 48143 Münster\nlena@example.com", "Lena Beispiel", "Münster"],
    ["CURRICULUM VITAE\nJAN-PHILIPP VON DER HEIDE\n60311 FRANKFURT AM MAIN", "Jan-Philipp von der Heide", "Frankfurt"],
    ["Dr. Anna Maria Kowalski | Data Scientist\nD-80331 München", "Anna Maria Kowalski", "München"],
    ["Persönliche Daten\nName: Max Müller\nAdresse: Weg 1\n61348 Bad Homburg", "Max Müller", "Bad Homburg"],
  ]) { const g = guessPerson(t); assert.equal(g.name, name); assert.equal(g.city, city); }
});
test("Unklares bleibt leer", () => {
  assert.deepEqual(guessPerson("Berufserfahrung\nWerkstudent Controlling bei der Muster GmbH\nTel 0151 23456789"), { name: "", city: "" }); assert.deepEqual(guessPerson(""), { name: "", city: "" });
});
