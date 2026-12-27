// Ohne Deno und Netz, damit die Tests es laden können.
/** null: der Zähler ist gestört, dann nicht aussperren. 0 trotz Zählen: Der Nutzer hat die 100 Zeilen je Tag selbst gefüllt, damit sein Zähler fehlt. */
export const overDay = (count: number | null, limit: number): boolean => count !== null && (count === 0 || count > limit);
