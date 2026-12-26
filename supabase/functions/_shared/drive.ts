// Dateien aus dem Google Drive des Nutzers in der App zeigen: Ordnerstruktur, Inhalt, hinzufügen, ersetzen, wiederherstellen.
// Berechtigung drive.file: Google liefert nur Dateien, die die App selbst angelegt hat. Inhalte werden durchgereicht und nicht gespeichert.
import { alive, FIELDS, file, folder, id, nameOf, root, upload } from "./docs.ts";
import { DOCX, driveTree, GDOC, PDF } from "./drivetree.ts";
import { accessToken, gfetch, GoogleError } from "./google.ts";

const DRIVE = "https://www.googleapis.com/drive/v3/files";
const MAX = 20_000_000;

export const DRIVE_TOOLS = ["list_files", "read_file", "add_file", "restore_file", "make_folders"];

function base64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function drive(uid: string, tool: string, i: any) {
  switch (tool) {
    case "list_files": {
      const all: any[] = []; let pageToken = "";
      for (let n = 0; n < 5; n++) {
        const q = new URLSearchParams({ q: "trashed=false", pageSize: "1000", orderBy: "createdTime", fields: `nextPageToken,files(${FIELDS},modifiedTime,appProperties)`, ...(pageToken ? { pageToken } : {}) });
        const r = await gfetch(uid, `${DRIVE}?${q}`);
        all.push(...(r.files ?? [])); pageToken = r.nextPageToken ?? "";
        if (!pageToken) break;
      }
      return driveTree(all);
    }
    case "read_file": { // PDF und Word im Original, Google-Dokumente als PDF oder mit as "docx" als Word-Datei
      const f = await alive(uid, i.id); if (!f) throw new GoogleError("file_gone", "Die Datei gibt es in Google Drive nicht mehr.", 404);
      const out = i.as === "docx" ? DOCX : PDF;
      const url = f.mimeType === GDOC ? `${DRIVE}/${f.id}/export?mimeType=${encodeURIComponent(out)}` : `${DRIVE}/${f.id}?alt=media`;
      const r = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken(uid)}` } });
      if (!r.ok) throw new GoogleError("tool_error", "Die Datei konnte nicht gelesen werden (" + r.status + ").", 502);
      if (Number(r.headers.get("content-length") ?? 0) > MAX) { await r.body?.cancel(); throw new GoogleError("too_large", "Die Datei ist zu groß.", 413); }
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length > MAX) throw new GoogleError("too_large", "Die Datei ist zu groß.", 413);
      return { mime: f.mimeType === GDOC ? out : f.mimeType, name: f.name, data: base64(bytes) };
    }
    case "add_file": { // neue Datei im Ordner, oder replace = Inhalt einer vorhandenen Datei austauschen
      const mime = i.mime === PDF ? PDF : i.mime === DOCX ? DOCX : "";
      if (!mime) throw new GoogleError("tool_error", "Dieses Format geht nicht.");
      const raw = String(i.data ?? ""); if (!raw || raw.length > 14_000_000) throw new GoogleError("tool_error", "Die Datei ist leer oder größer als 10 MB.");
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      if (i.replace) {
        const old = await alive(uid, i.replace); if (!old) throw new GoogleError("file_gone", "Die Datei gibt es in Google Drive nicht mehr.", 404);
        if (old.mimeType === GDOC) throw new GoogleError("tool_error", "Google-Dokumente werden nicht ersetzt.");
        return file(await upload(uid, { name: old.name.replace(/\.(pdf|docx)$/i, "") + (mime === PDF ? ".pdf" : ".docx"), mimeType: mime }, mime, bytes, old.id));
      }
      const dir = await alive(uid, id(i.folder)); if (!dir) throw new GoogleError("folder_gone", "Den Ordner gibt es in Google Drive nicht mehr.", 404);
      return file(await upload(uid, { name: nameOf(i.name), parents: [dir.id] }, mime, bytes));
    }
    case "make_folders": { // Ordner für Bewerbungen, die außerhalb der App verschickt wurden. Vorhandene Ordner werden wiederverwendet.
      const names: string[] = (Array.isArray(i.companies) ? i.companies : []).slice(0, 20).map(nameOf);
      if (!names.length) throw new GoogleError("tool_error", "Firma fehlt.");
      const parent = (await root(uid)).id, made = new Map<string, any>();
      // nacheinander und je Name nur einmal, sonst entstehen bei zwei Stellen in einer Firma doppelte Ordner
      for (const n of names) if (!made.has(n)) made.set(n, file(await folder(uid, n, parent)));
      return { folders: names.map((n) => made.get(n)) };
    }
    case "restore_file": return file(await gfetch(uid, `${DRIVE}/${id(i.id)}?fields=${FIELDS}`, { method: "PATCH", body: JSON.stringify({ trashed: false }) }));
  }
  throw new GoogleError("tool_error", "Unbekanntes Drive-Werkzeug: " + tool);
}
