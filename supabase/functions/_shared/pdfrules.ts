// Regeln für den PDF-Server ohne Netz und Deno, damit die Tests sie laden können.
import { pageCount } from "./onepage.ts";

export const MAX_BYTES = 5_242_880; // wie der Speicher
export const MAX_TRIES = 6; // die Datei selbst und fünf engere Fassungen
export const DAY_LIMIT = 150; // Aufrufe je Konto und Tag
const PARTS = ["word/document.xml", "word/styles.xml"];

export type Parts = Record<string, string>;
/** Engere Fassungen aus der Anfrage: nur Text für die zwei bekannten Teile einer Word-Datei. */
export function cleanTries(x: unknown): Parts[] {
  return (Array.isArray(x) ? x : []).slice(0, MAX_TRIES - 1)
    .map((t) => Object.fromEntries(PARTS.filter((k) => typeof t?.[k] === "string" && t[k].length && t[k].length < 8_000_000).map((k) => [k, t[k]])))
    .filter((t) => t[PARTS[0]]);
}
/** Ist das eine Word-Datei (zip)? */
export const isZip = (b: Uint8Array) => b.length > 100 && b.length <= MAX_BYTES && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

/** Wandelt um und nimmt die erste Fassung mit einer Seite. Reicht keine, zählt die letzte. level 0 ist die Datei, wie sie kam. */
export async function firstOnePage(file: Uint8Array, tries: Parts[], swap: (file: Uint8Array, parts: Parts) => Uint8Array, convert: (file: Uint8Array) => Promise<Uint8Array>) {
  let bytes = await convert(file), pages = pageCount(bytes), level = 0;
  for (const t of tries) {
    if (!pages || pages < 2) break;
    bytes = await convert(swap(file, t)); pages = pageCount(bytes); level++;
  }
  return { bytes, pages, level };
}
