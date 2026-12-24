import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// Der „Reload“-Knopf in den Einstellungen lädt eine feste Dateiliste neu (web/js/settings.js).
// Dieser Test stellt sicher, dass jede App-Datei in der Liste steht, damit nach einem Umbau keine Datei veraltet bleibt.
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

test("Reload-Liste in settings.js enthält jede JS- und CSS-Datei der App", () => {
  const src = fs.readFileSync("web/js/settings.js", "utf8");
  const m = src.match(/const files = (\[[\s\S]*?\]);\n\s*await Promise\.all/);
  expect(m, "Liste const files nicht gefunden").toBeTruthy();
  const list = new Function("return " + m[1])();
  const actual = [...walk("web/js"), ...walk("web/css"), "web/settings.css"].filter((f) => /\.(js|css)$/.test(f)).map((f) => f.replace(/^web\//, ""));
  const missing = actual.filter((f) => !list.includes(f) && !/^(js|css)\/(admin|charts)\./.test(f)); // die Adminseite gehört nicht zur App
  expect(missing).toEqual([]);
  const stale = list.filter((f) => /\.(js|css)$/.test(f) && !fs.existsSync("web/" + f));
  expect(stale).toEqual([]);
});
