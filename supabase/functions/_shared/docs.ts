// Bewerbungsordner im Google Drive des Nutzers. Berechtigung drive.file: Die App sieht nur Dateien, die sie selbst angelegt hat.
import { strFromU8, strToU8, unzipSync, zipSync } from "https://esm.sh/fflate@0.8.2";
import { fixAnchors } from "./docxfix.ts";
import { GoogleError, accessToken, gfetch } from "./google.ts";
import { type Para, editRequests, paragraphs } from "./doctext.ts";
import { LEVELS, fitRequests, pageCount } from "./onepage.ts";

const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const DOCS = "https://docs.googleapis.com/v1/documents";
const FOLDER = "application/vnd.google-apps.folder";
const GDOC = "application/vnd.google-apps.document";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PDF = "application/pdf";
export const FIELDS = "id,name,mimeType,webViewLink,trashed,parents";

export const id = (v: unknown) => { const s = String(v ?? ""); if (!/^[\w-]{10,200}$/.test(s)) throw new GoogleError("tool_error", "Ungültige Datei."); return s; };
export const nameOf = (v: unknown) => { const s = String(v ?? "").replace(/[\/\\\u0000-\u001f]+/g, " ").trim().slice(0, 180); if (!s) throw new GoogleError("tool_error", "Dateiname fehlt."); return s; };
const quote = (s: string) => "'" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
export const file = (f: any) => ({ id: f.id, name: f.name, url: f.webViewLink ?? "", mime: f.mimeType });

export async function folder(uid: string, name: string, parent?: string) {
  const q = [`mimeType='${FOLDER}'`, "trashed=false", `name=${quote(name)}`, ...(parent ? [`${quote(parent)} in parents`] : ["appProperties has { key='tracker' and value='root' }"])].join(" and ");
  const r = await gfetch(uid, `${DRIVE}?${new URLSearchParams({ q, fields: `files(${FIELDS})`, pageSize: "1", orderBy: "createdTime" })}`);
  if (r.files?.[0]) return r.files[0];
  return await gfetch(uid, `${DRIVE}?fields=${FIELDS}`, { method: "POST", body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : { appProperties: { tracker: "root" } }) }) });
}
export const root = (uid: string) => folder(uid, "Applications");

/** Datei hochladen (multipart). target = Google Docs wandelt eine Word-Datei um, update ersetzt den Inhalt einer Datei. */
export async function upload(uid: string, meta: Record<string, unknown>, mime: string, bytes: Uint8Array, update?: string) {
  const b = "tracker" + crypto.randomUUID(), enc = new TextEncoder();
  const body = new Blob([
    enc.encode(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`), bytes as BlobPart, enc.encode(`\r\n--${b}--`)]);
  const r = await fetch(`${UPLOAD}${update ? "/" + update : ""}?uploadType=multipart&fields=${FIELDS}`, { method: update ? "PATCH" : "POST", headers: { Authorization: `Bearer ${await accessToken(uid)}`, "Content-Type": `multipart/related; boundary=${b}` }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError("tool_error", j?.error?.message ?? "Google-Fehler " + r.status, r.status === 404 ? 404 : 400);
  return j;
}
const XML = "word/document.xml";
/** Ist die Datei ungewöhnlich aufgebaut, geht sie unverändert zu Google. */
function prepare(bytes: Uint8Array, change: (xml: string, settings: string) => string) {
  try {
    const z = unzipSync(bytes, { filter: (f: any) => { if (f.originalSize > 60_000_000) throw new Error("zu groß"); return true; } }), was = strFromU8(z[XML]);
    const now = change(was, z["word/settings.xml"] ? strFromU8(z["word/settings.xml"]) : "");
    if (now === was) return bytes;
    z[XML] = strToU8(now); return zipSync(z);
  } catch (e) { console.error("docx", e instanceof Error ? e.message : e); return bytes; }
}
async function readDoc(uid: string, docId: string): Promise<{ revision: string; paras: Para[] }> {
  const d = await gfetch(uid, `${DOCS}/${docId}`);
  return { revision: d.revisionId ?? "", paras: paragraphs(d.body?.content ?? []) };
}
/** PDF der aktuellen Fassung. Hat es mehr als eine Seite, wird das Dokument stufenweise enger gesetzt, bis eine Seite reicht. */
async function onePage(uid: string, docId: string): Promise<{ bytes: Uint8Array; pages: number | null; level: number }> {
  const pdf = async () => {
    const r = await fetch(`${DRIVE}/${docId}/export?mimeType=${encodeURIComponent(PDF)}`, { headers: { Authorization: `Bearer ${await accessToken(uid)}` } });
    if (!r.ok) throw new GoogleError("tool_error", "Das PDF konnte nicht erstellt werden (" + r.status + ").", 502);
    return new Uint8Array(await r.arrayBuffer());
  };
  const change = (requests: any[]) => gfetch(uid, `${DOCS}/${docId}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests }) });
  let bytes = await pdf(), pages = pageCount(bytes), level = 0;
  if (!pages || pages < 2) return { bytes, pages, level };
  try {
    const d = await gfetch(uid, `${DOCS}/${docId}`);
    while (pages && pages > 1 && level < LEVELS) {
      const requests = fitRequests(d, ++level);
      if (!requests.length) continue;
      await change(requests);
      bytes = await pdf(); pages = pageCount(bytes);
    }
  } catch (e) { console.error("one page", level, e instanceof Error ? e.message : e); } // dann bleibt das letzte PDF, die App zeigt die Seitenzahl
  return { bytes, pages, level };
}
export async function alive(uid: string, v: unknown) { // gibt es die Datei noch, und liegt sie nicht im Papierkorb?
  if (!v) return null;
  try { const f = await gfetch(uid, `${DRIVE}/${id(v)}?fields=${FIELDS}`); return f.trashed ? null : f; }
  catch (e) { if (e instanceof GoogleError && e.status === 404) return null; throw e; }
}

export async function docs(uid: string, tool: string, i: any) {
  switch (tool) {
    case "import_file": { // eigenes Anschreiben (Word, wird ein Google-Dokument) oder CV (bleibt, wie er ist)
      const mime = i.mime === PDF ? PDF : i.mime === DOCX ? DOCX : "";
      const letter = i.kind === "letter";
      if (!mime || (letter && mime !== DOCX)) throw new GoogleError("tool_error", "Dieses Format geht nicht.");
      const raw = String(i.data ?? ""); if (!raw || raw.length > 14_000_000) throw new GoogleError("tool_error", "Die Datei ist leer oder größer als 10 MB.");
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      const dir = await folder(uid, "My documents", (await root(uid)).id);
      const f = await upload(uid, { name: nameOf(i.name), parents: [dir.id], ...(letter ? { mimeType: GDOC } : {}) }, mime, letter ? prepare(bytes, fixAnchors) : bytes);
      return { ...file(f), ...(letter ? await readDoc(uid, f.id) : {}) };
    }
    case "trash_file": return file(await gfetch(uid, `${DRIVE}/${id(i.id)}?fields=${FIELDS}`, { method: "PATCH", body: JSON.stringify({ trashed: true }) }));
    case "start": { // Ordner der Firma mit Kopien von Anschreiben und CV
      const src = await alive(uid, i.letterId); if (!src) throw new GoogleError("letter_gone", "Das Anschreiben gibt es in Google Drive nicht mehr.", 404);
      const cvSrc = i.cvId ? await alive(uid, i.cvId) : null;
      const dir = await folder(uid, nameOf(i.company), (await root(uid)).id);
      const copy = (from: string, name: string) => gfetch(uid, `${DRIVE}/${from}/copy?fields=${FIELDS}`, { method: "POST", body: JSON.stringify({ name: nameOf(name), parents: [dir.id] }) });
      const letter = await copy(src.id, i.letterName);
      const ext = cvSrc?.mimeType === PDF ? ".pdf" : cvSrc?.mimeType === DOCX ? ".docx" : "";
      const cv = cvSrc ? await copy(cvSrc.id, i.cvName + ext) : null;
      return { folder: file(dir), letter: file(letter), cv: cv && file(cv) };
    }
    case "move_picture": { // Unterschrift in einem schon umgewandelten Brief versetzen. from = Vorlage, deren Aufbau übernommen wird
      const from = id(i.from ?? i.id), left = Math.round(Number(i.left)); if (!Number.isFinite(left)) throw new GoogleError("tool_error", "Position fehlt.");
      const r = await fetch(`${DRIVE}/${from}/export?mimeType=${encodeURIComponent(DOCX)}`, { headers: { Authorization: `Bearer ${await accessToken(uid)}` } });
      if (!r.ok) throw new GoogleError("tool_error", "Die Datei konnte nicht gelesen werden (" + r.status + ").", 502);
      let seen = ""; const bytes = prepare(new Uint8Array(await r.arrayBuffer()), (x) => x.replace(/<wp:anchor [\s\S]*?<\/wp:positionV>/g, (a) => { seen = a; return a.replace(/ layoutInCell="\w+"/, ' layoutInCell="0"').replace(/<wp:positionH[\s\S]*?<\/wp:positionH>/, `<wp:positionH relativeFrom="column"><wp:posOffset>${left}</wp:posOffset></wp:positionH>`); }));
      if (!seen) throw new GoogleError("tool_error", "Kein Bild gefunden.");
      return { ...file(await upload(uid, { mimeType: GDOC }, DOCX, bytes, id(i.id))), was: seen.slice(0, 900) };
    }
    case "read_letter": return await readDoc(uid, id(i.id));
    case "write_letter": {
      const docId = id(i.id), d = await readDoc(uid, docId);
      if (i.revision && d.revision !== i.revision) throw new GoogleError("changed", "Das Dokument wurde inzwischen geändert.", 409);
      const requests = editRequests(d.paras, Array.isArray(i.edits) ? i.edits : []);
      if (requests.length) await gfetch(uid, `${DOCS}/${docId}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests, ...(d.revision ? { writeControl: { requiredRevisionId: d.revision } } : {}) }) });
      return { ok: true };
    }
    case "fit_letter": { const { pages, level } = await onePage(uid, id(i.id)); return { pages, level }; }
    case "make_pdf": { // aktuelle Fassung aus Google Docs, ein vorhandenes PDF wird ersetzt
      const doc = await alive(uid, i.id); if (!doc) throw new GoogleError("letter_gone", "Das Anschreiben gibt es in Google Drive nicht mehr.", 404);
      const { bytes, pages } = await onePage(uid, doc.id), old = await alive(uid, i.pdfId);
      const f = file(await upload(uid, { name: doc.name + ".pdf", ...(old ? {} : { parents: doc.parents }) }, PDF, bytes, old?.id));
      return { ...f, pages };
    }
  }
  throw new GoogleError("tool_error", "Unbekanntes Docs-Werkzeug: " + tool);
}
