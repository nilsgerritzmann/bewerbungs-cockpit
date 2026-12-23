// Word-Datei vor dem Umwandeln anpassen. Reiner Text, damit es testbar bleibt.
/** Google rechnet bei Bildern in einer Tabellenzelle den Seitenrand doppelt ein, die Unterschrift rutscht dadurch nach rechts.
 *  layoutInCell="0" rechnet ab der Textspalte der Seite. Der Innenabstand der Zelle kommt dann von Hand dazu. */
export function fixAnchors(xml: string, settings = ""): string {
  const EMU = 635, modern = Number(settings.match(/compatibilityMode"[^>]*w:val="(\d+)"/)?.[1] ?? 0) >= 15;
  let depth = 0, pad = 0, cell = 0;
  return xml.replace(/<w:tbl>|<\/w:tbl>|<w:tr[ >]|<w:tc>|<w:tblCellMar>[\s\S]*?<\/w:tblCellMar>|<wp:anchor [\s\S]*?<\/wp:anchor>/g, (t) => {
    if (t === "<w:tbl>") { if (!depth++) { pad = 108; cell = 0; } return t; }
    if (t === "</w:tbl>") { depth--; return t; }
    if (t.startsWith("<w:tr")) { if (depth === 1) cell = 0; return t; }
    if (t === "<w:tc>") { if (depth === 1) cell++; return t; }
    if (t.startsWith("<w:tblCellMar>")) { const m = t.match(/<w:(?:left|start) [^>]*w:w="(\d+)"/); if (m && depth === 1) pad = Number(m[1]); return t; }
    // Nur die erste Zelle einer Zeile, dort beginnt der Text am Rand der Seite
    if (depth !== 1 || cell !== 1 || !/ layoutInCell="(1|true)"/.test(t)) return t;
    const h = t.match(/(<wp:positionH relativeFrom="column">\s*<wp:posOffset>)(-?\d+)(<\/wp:posOffset>)/);
    return h ? t.replace(/ layoutInCell="(1|true)"/, ' layoutInCell="0"').replace(h[0], h[1] + (Number(h[2]) + (modern ? pad * EMU : 0)) + h[3]) : t;
  });
}
