// Word-Datei vor dem Umwandeln anpassen. Reiner Text, damit es testbar bleibt.
/** Google rechnet bei Bildern in einer Tabellenzelle den Seitenrand doppelt ein, die Unterschrift rutscht dadurch nach rechts.
 *  Mit layoutInCell="0" stimmt der Platz (gemessen am 23.12.2026, mit und ohne Innenabstand der Zelle). */
export function fixAnchors(xml: string): string {
  let depth = 0, cell = 0;
  return xml.replace(/<w:tbl>|<\/w:tbl>|<w:tr[ >]|<w:tc>|<wp:anchor [\s\S]*?<\/wp:anchor>/g, (t) => {
    if (t === "<w:tbl>") { if (!depth++) cell = 0; return t; }
    if (t === "</w:tbl>") { depth--; return t; }
    if (t.startsWith("<w:tr")) { if (depth === 1) cell = 0; return t; }
    if (t === "<w:tc>") { if (depth === 1) cell++; return t; }
    // Nur die erste Zelle einer Zeile, dort beginnt der Text am Rand der Seite
    return depth === 1 && cell === 1 && t.includes('<wp:positionH relativeFrom="column">') ? t.replace(/ layoutInCell="(1|true)"/, ' layoutInCell="0"') : t;
  });
}
