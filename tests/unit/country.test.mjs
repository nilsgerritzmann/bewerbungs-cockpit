import test from "node:test";
import assert from "node:assert/strict";
import { COUNTRIES, countryFrom, normCountry, placeOf } from "../../web/js/core/country.js";

test("Land aus dem Ortsfeld, leer wenn unsicher", () => {
  const cases = {
    "Berlin": "Germany", "Münster": "Germany", "10115 Berlin": "Germany", "Weissenhorn, DE, 89264": "Germany", "München, Bayern, Deutschland": "Germany",
    "Frankfurt am Main": "Germany", "DE-Erkrath": "Germany", "Erkrath (Germany)": "Germany", "Germany - Erkrath": "Germany", "Remote in Germany": "Germany", "Remote, Berlin": "Germany",
    "Munich, DE; Vienna, AT": "Germany, Austria", "Berlin, Hamburg": "Germany", "Zürich": "Switzerland", "Austin, TX, USA": "United States", "Wilmington, DE, US": "United States", "Prag, Tschechien": "Czech Republic",
    "Erkrath": "", "San Francisco, CA": "", "London, Ontario": "", "Atlanta, Georgia": "", "Remote": "", "": "", "Berlin; Erkrath": "", "Bern, BE": "",
  };
  for (const [a, b] of Object.entries(cases)) assert.equal(countryFrom(a), b, a);
});

test("Länderangaben werden vereinheitlicht", () => {
  const cases = { DE: "Germany", DEU: "Germany", Deutschland: "Germany", "United States of America": "United States", CA: "Canada", UK: "United Kingdom", "Österreich": "Austria", "DE; AT": "Germany, Austria", "Bosnia & Herzegovina": "Bosnia & Herzegovina", Europe: "", "": "" };
  for (const [a, b] of Object.entries(cases)) assert.equal(normCountry(a), b, a);
  assert.equal(normCountry("Europe", true), "Europe");
  assert.equal(normCountry("deutschland, wien", true), "Germany, wien");
  assert.ok(COUNTRIES.includes("Germany") && COUNTRIES.length > 180);
});

test("Anzeige: Ort mit Land, das Land nie doppelt", () => {
  const p = (location, country) => placeOf({ location, country });
  assert.equal(p("Berlin"), "Berlin, Germany");
  assert.equal(p("Erkrath"), "Erkrath");
  assert.equal(p("Erkrath", "Germany"), "Erkrath, Germany");
  assert.equal(p("Weissenhorn, DE, 89264", "Germany"), "Weissenhorn, Germany");
  assert.equal(p("Berlin, Deutschland", "Germany"), "Berlin, Germany");
  assert.equal(p("Berlin, DE", "Austria"), "Berlin, Austria");
  assert.equal(p("Munich, DE; Vienna, AT"), "Munich, Germany; Vienna, Austria");
  assert.equal(p("Berlin; Munich"), "Berlin; Munich, Germany");
  assert.equal(p("Singapore", "Singapore"), "Singapore");
  assert.equal(p("", "Germany"), "Germany");
  assert.equal(p("Germany", null), "Germany");
  assert.equal(p("Berlin", ""), "Berlin");
  assert.equal(p("", ""), "");
});
