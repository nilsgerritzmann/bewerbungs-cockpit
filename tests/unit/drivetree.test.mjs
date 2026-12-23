import test from "node:test";
import assert from "node:assert/strict";
import { driveTree, FOLDER, GDOC, PDF } from "../../supabase/functions/_shared/drivetree.ts";

test("Ordnerstruktur: Wurzel über die Markierung, Firmenordner, Dateien, verschobene Dateien", () => {
  const t = driveTree([
    { id: "fremd", name: "Applications", mimeType: FOLDER },
    { id: "root", name: "Bewerbungen", mimeType: FOLDER, appProperties: { tracker: "root" }, webViewLink: "https://x" },
    { id: "mine", name: "My documents", mimeType: FOLDER, parents: ["root"] },
    { id: "beta", name: "Beta GmbH", mimeType: FOLDER, parents: ["root"] },
    { id: "pdf", name: "a.pdf", mimeType: PDF, parents: ["beta"], modifiedTime: "2026-12-23T13:00:00Z" },
    { id: "weg", name: "b", mimeType: GDOC, parents: ["unsichtbar"] },
  ]);
  assert.deepEqual(t.root, { id: "root", name: "Bewerbungen", url: "https://x" });
  assert.deepEqual(t.folders.map((f) => [f.id, f.mine]), [["fremd", false], ["mine", true], ["beta", false]]);
  assert.deepEqual(t.files.map((f) => [f.id, f.folder, f.modified]), [["pdf", "beta", "2026-12-23T13:00:00Z"], ["weg", "", ""]]);
});

test("Noch nichts angelegt", () => assert.deepEqual(driveTree([]), { root: null, folders: [], files: [] }));
