// Wandelt eine Word-Datei des angemeldeten Nutzers in ein PDF um. Der Umwandler (Gotenberg) läuft auf Google Cloud Run und nimmt nur Aufrufe mit Passwort an.
// Nichts wird gespeichert. Body: { docx: base64, tries: [{ "word/document.xml": "…", "word/styles.xml": "…" }] }  →  { pdf: base64, pages, level }
// Secrets: PDF_SECRET (dasselbe Passwort wie auf Cloud Run), auf Wunsch PDF_URL und PDF_USER.
import { strToU8, unzipSync, zipSync } from "https://esm.sh/fflate@0.8.2";
import { cors, json, userIdFrom } from "../_shared/crypto.ts";
import { overDayLimit } from "../_shared/daylimit.ts";
import { cleanTries, DAY_LIMIT, firstOnePage, isZip } from "../_shared/pdfrules.ts";

const URL_ = Deno.env.get("PDF_URL") ?? "https://pdf-76843713642.europe-west1.run.app";
const USER = Deno.env.get("PDF_USER") ?? "fjuture";
const NAME = "PDF server";

class Fail extends Error { constructor(public code: string, message: string, public status: number) { super(message); } }

async function convert(file: Uint8Array): Promise<Uint8Array> {
  const pass = Deno.env.get("PDF_SECRET"); if (!pass) throw new Fail("pdf_off", "PDF_SECRET fehlt.", 503);
  for (let i = 0; ; i++) {
    const f = new FormData();
    f.append("files", new Blob([file as BlobPart]), "letter.docx");
    f.append("exportFormFields", "false");
    const r = await fetch(URL_ + "/forms/libreoffice/convert", { method: "POST", headers: { Authorization: "Basic " + btoa(USER + ":" + pass) }, body: f, signal: AbortSignal.timeout(45000) }).catch((e) => { console.log("pdf", e?.name ?? e); return null; });
    if (r?.ok) return new Uint8Array(await r.arrayBuffer());
    const why = r ? r.status + " " + (await r.text().catch(() => "")).slice(0, 120) : "no answer";
    console.log("pdf server", why);
    // 429 und 5xx: Der Server startet gerade oder ist belegt. Ein zweiter Versuch reicht fast immer.
    if (i < 2 && (!r || r.status === 429 || r.status >= 500)) { await new Promise((ok) => setTimeout(ok, 1500 * (i + 1))); continue; }
    throw r?.status === 401 ? new Fail("pdf_off", "Das Passwort des PDF-Servers stimmt nicht.", 503) : new Fail("pdf_failed", "Das PDF konnte nicht erstellt werden.", 502);
  }
}
const swap = (file: Uint8Array, parts: Record<string, string>) => zipSync({ ...unzipSync(file), ...Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])) });

function base64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  try {
    if (Number(req.headers.get("content-length") ?? 0) > 30_000_000) throw new Fail("too_large", "Die Datei ist zu groß.", 413);
    const b = await req.json().catch(() => ({}));
    let file: Uint8Array;
    try { file = Uint8Array.from(atob(String(b.docx ?? "")), (c) => c.charCodeAt(0)); } catch { throw new Fail("bad_file", "Das ist keine Word-Datei.", 400); }
    if (!isZip(file)) throw new Fail("bad_file", "Das ist keine Word-Datei.", 400);
    if (await overDayLimit(uid, req.headers.get("Authorization") ?? "", NAME, DAY_LIMIT)) throw new Fail("pdf_limit", "Tagesgrenze erreicht.", 429);
    const r = await firstOnePage(file, cleanTries(b.tries), swap, convert);
    return json({ pdf: base64(r.bytes), pages: r.pages, level: r.level });
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.code, message: e.message }, e.status);
    console.error("pdf", e instanceof Error ? e.message : e);
    return json({ error: "pdf_failed", message: "Das PDF konnte nicht erstellt werden." }, 500);
  }
});
