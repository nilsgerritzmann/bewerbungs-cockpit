// Google-Rechte je Dienst. Reine Logik ohne Deno, damit sie sich einzeln testen lässt.
const AUTH = "https://www.googleapis.com/auth/";
export const PARTS: Record<string, string[]> = {
  calendar: [AUTH + "calendar.events.owned"], // nur Kalender, die dem Nutzer gehören, keine abonnierten oder geteilten
  gmail: [AUTH + "gmail.readonly"],
  drafts: [AUTH + "gmail.compose"], // Entwürfe anlegen, erst beim ersten Entwurf angefragt (die App sendet nie selbst)
  docs: [AUTH + "drive.file"], // nur Dateien, die die App selbst anlegt (nicht sensibel)
};
/** Bis 1.3.108 angefragt, galt für alle sichtbaren Kalender. Bestehende Verbindungen laufen damit weiter. */
const OLD_CALENDAR = AUTH + "calendar.events";

const listOf = (scope?: string) => (scope ?? "").split(" ").filter(Boolean);

/** Welche Dienste ein gespeichertes Token abdeckt. wide: Der Kalender hat noch das alte, weitere Recht. */
export function granted(scope?: string) {
  const has = new Set(listOf(scope));
  const all = (part: string) => PARTS[part].every((s) => has.has(s));
  return { calendar: all("calendar") || has.has(OLD_CALENDAR), gmail: all("gmail"), drafts: all("drafts"), docs: all("docs"), wide: has.has(OLD_CALENDAR) };
}

/** Was angefragt wird. add behält die Dienste, die schon verbunden sind. */
export function wanted(parts: unknown, add: boolean, scope?: string): string[] {
  const ask = Array.isArray(parts) ? parts : [], old = granted(scope) as Record<string, boolean>;
  if (!ask.some((p) => p in PARTS)) return [];
  return Object.keys(PARTS).filter((p) => ask.includes(p) || (add && old[p])).flatMap((p) => PARTS[p]);
}

/** Hat das alte Token Rechte, die nicht mehr gewünscht sind? Google kann sie nur alle zusammen widerrufen. */
export const narrows = (scope: string | undefined, next: string[]) => listOf(scope).some((s) => s.startsWith(AUTH) && !next.includes(s));
