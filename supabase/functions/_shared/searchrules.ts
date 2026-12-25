// Was der Nutzer im Fenster "Job search" ausgewählt hat (meta/profile, search.pick), und ob eine Stelle dazu passt.
// Dieselben Regeln rechnet web/js/core/search.js für die Zahl der passenden Stellen, ein Test vergleicht beide.
import { AREA_KEYS, AREAS, type Area, ENTRY, type Entry, entryKind, type Field, FIELD_KEYS } from "./fields.ts";
import { cityKey, GEO, km, placeOf } from "./geo.ts";

export type PickedPlace = { n: string; km: number } | { s: number };
export type Search = {
  areas: Area[]; fields: Field[]; words: string[]; entry: Entry[]; places: PickedPlace[]; remote: boolean;
  no: Field[]; hide: string[]; skip: string[]; like: string[]; wish: string;
};
const uniq = <T>(a: T[]) => [...new Set(a)];
const texts = (v: unknown, n: number, len: number) => uniq((Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().slice(0, len))).slice(0, n);
const known = <T extends string>(v: unknown, keys: readonly T[]) => texts(v, 60, 20).filter((x): x is T => (keys as readonly string[]).includes(x));

/** Auswahl aus dem Profil, bereinigt. null, solange der Nutzer nur die alten Freitexte hat. */
export function pickOf(search: any): Search | null {
  const p = search?.pick;
  if (!p || typeof p !== "object") return null;
  const places = (Array.isArray(p.places) ? p.places : []).map((x: any): PickedPlace | null => {
    if (Number.isInteger(x?.s) && x.s >= 1 && x.s <= 16) return { s: x.s };
    const g = placeOf(x?.n), r = Number(x?.km);
    return g && Number.isFinite(r) ? { n: g[0], km: Math.max(0, Math.min(200, r)) } : null;
  }).filter((x: PickedPlace | null): x is PickedPlace => !!x).slice(0, 20);
  return {
    areas: known(p.areas, AREA_KEYS), fields: known(p.fields, FIELD_KEYS), words: texts(p.words, 10, 40), entry: known(p.entry, ENTRY), places, remote: p.remote !== false,
    no: known(p.no, FIELD_KEYS), hide: texts(p.hide, 100, 200), skip: texts(p.skip, 200, 30), like: texts(p.like, 10, 120), wish: String(p.wish ?? "").trim().slice(0, 1000),
  };
}
/** Gewünschte Fächer in der Reihenfolge der Bereiche. Ein Bereich zählt ganz, bis einzelne Fächer darin gewählt sind. */
export function wanted(s: Search): Field[] {
  return s.areas.flatMap((a) => { const all = AREAS[a][1] as readonly Field[], own = all.filter((f) => s.fields.includes(f)); return (own.length ? own : all).filter((f) => !s.no.includes(f)); });
}
type J = { id: string | number; title: string; company: string; cities?: string[] | null; arrangement?: string | null };
const inside = (city: string, p: PickedPlace) => { const g = placeOf(city); return "s" in p ? g?.[3] === p.s : cityKey(city) === cityKey(p.n) || (!!g && km(placeOf(p.n)!, g) <= p.km); };
/** Orte der Stelle, die im gewählten Gebiet liegen */
export const placesIn = (cities: string[] | null | undefined, places: PickedPlace[]) => (cities ?? []).filter((c) => places.some((p) => inside(c, p)));
/** Wie die Stelle zur Auswahl passt: gesuchtes Fach, Rotation, eigenes Wort im Titel, alles offen. "" heißt nicht zeigen. */
export function fits(j: J, field: string, s: Search): "field" | "rot" | "word" | "open" | "" {
  if (s.skip.includes(String(j.id)) || s.hide.includes(j.company) || s.no.includes(field as Field)) return "";
  if (s.entry.length && !s.entry.includes(entryKind(j.title, field))) return "";
  if (s.places.length && j.cities?.length && !placesIn(j.cities, s.places).length && !(s.remote && /remote/i.test(j.arrangement ?? ""))) return "";
  if (!s.areas.length && !s.words.length) return "open";
  if (wanted(s).includes(field as Field)) return "field";
  if (s.words.some((w) => j.title.toLowerCase().includes(w.toLowerCase()))) return "word";
  return field === "rot" && s.areas.length ? "rot" : "";
}
/** Orte für die Suche im Fenster: alle größeren und alle, in denen es gerade Stellen gibt */
export function placeList(cities: string[]) {
  const have = new Set(cities.map((c) => placeOf(c)?.[0]).filter(Boolean));
  return GEO.filter((g, i) => i < 700 || have.has(g[0]));
}
