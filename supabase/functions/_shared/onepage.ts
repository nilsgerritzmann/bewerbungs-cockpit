// Das Anschreiben passt immer auf eine Seite. Reine Rechenarbeit ohne Netz, damit es testbar bleibt.
// Alle Anfragen ändern nur Formate, nie den Text. So bleiben die Positionen über alle Stufen gleich.
export const LEVELS = 5;
const MIN_FONT = 9.5;

/** Seitenzahl eines PDFs aus Google Docs. null, wenn sie sich nicht lesen lässt. */
export function pageCount(bytes: Uint8Array): number | null {
  const s = new TextDecoder("latin1").decode(bytes);
  const pages = s.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;
  if (pages) return pages;
  const counts = [...s.matchAll(/\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
  return counts.length ? Math.max(...counts) : null;
}

type P = { start: number; end: number; blank: boolean; pic: boolean; floats: string[]; style: any; type: string; runs: any[] };

function read(content: any[]) {
  const paras: P[] = []; let table: { start: number; rows: number } | null = null;
  const walk = (els: any[], top: boolean) => {
    for (const e of els ?? []) {
      if (e.table) {
        if (top) table = { start: e.startIndex, rows: (e.table.tableRows ?? []).length };
        for (const r of e.table.tableRows ?? []) for (const c of r.tableCells ?? []) walk(c.content, false);
      } else if (e.paragraph) {
        const el = e.paragraph.elements ?? [];
        // Ein Absatz mit Bild ist nie leer, dort hängt oft die Unterschrift
        const floats = e.paragraph.positionedObjectIds ?? [], pic = !!floats.length || el.some((x: any) => x.inlineObjectElement);
        const blank = !pic && el.every((x: any) => x.textRun && !x.textRun.content.trim());
        paras.push({ start: e.startIndex ?? el[0]?.startIndex ?? 0, end: e.endIndex, blank, pic, floats, style: e.paragraph.paragraphStyle ?? {}, type: e.paragraph.paragraphStyle?.namedStyleType ?? "NORMAL_TEXT", runs: el.filter((x: any) => x.textRun) });
      }
    }
  };
  walk(content, true);
  return { paras, table: table as { start: number; rows: number } | null };
}

/** Zeile mit dem Bild der Unterschrift am Ende des Briefs, sonst -1. Logos im Briefkopf zählen nicht. */
const signature = (paras: P[], last: number) => { for (let i = last - 1; i >= Math.max(1, last - 6); i--) if (paras[i].pic) return i; return -1; };
const lastText = (paras: P[]) => { let n = paras.length; while (n && paras[n - 1].blank) n--; return n; };

/** Eine frei schwebende Unterschrift verrutscht in Google Docs. Sie kommt fest in die leere Zeile zwischen Gruß und Name. */
export function signatureRequests(doc: any): any[] {
  const { paras } = read(doc.body?.content ?? []), last = lastText(paras), i = signature(paras, last), p = paras[i], line = paras[i + 1];
  if (!p || p.floats.length !== 1 || !line?.blank || i + 2 >= last) return [];
  const o = doc.positionedObjects?.[p.floats[0]]?.positionedObjectProperties?.embeddedObject, uri = o?.imageProperties?.contentUri;
  if (!uri || !o.size?.height?.magnitude || !o.size?.width?.magnitude) return [];
  const range = { startIndex: line.start, endIndex: line.start + 1 };
  return [
    { insertInlineImage: { location: { index: line.start }, uri, objectSize: { height: o.size.height, width: o.size.width } } },
    { updateParagraphStyle: { range, paragraphStyle: { spaceAbove: { magnitude: 2, unit: "PT" }, spaceBelow: { magnitude: 0, unit: "PT" }, lineSpacing: 100, alignment: "START" }, fields: "spaceAbove,spaceBelow,lineSpacing,alignment" } },
    { deletePositionedObject: { objectId: p.floats[0] } },
  ];
}

/** Stufe 1 entfernt nur Leerraum am Ende, danach werden Rand, Abstände und zuletzt die Schrift etwas kleiner. */
export function fitRequests(doc: any, level: number): any[] {
  const { paras, table } = read(doc.body?.content ?? []), req: any[] = [];
  const named: Record<string, any> = Object.fromEntries((doc.namedStyles?.styles ?? []).map((s: any) => [s.namedStyleType, s]));
  const pt = (n: number) => ({ magnitude: Math.round(n * 10) / 10, unit: "PT" });
  const last = lastText(paras), sig = signature(paras, last);
  // Leere Zeilen hinter dem Brief. Die letzte lässt sich in Google Docs nicht löschen, deshalb werden sie winzig.
  for (const p of paras.slice(last)) {
    const range = { startIndex: p.start, endIndex: p.end };
    req.push({ updateTextStyle: { range, textStyle: { fontSize: pt(1) }, fields: "fontSize" } },
      { updateParagraphStyle: { range, paragraphStyle: { spaceAbove: pt(0), spaceBelow: pt(0), lineSpacing: 100 }, fields: "spaceAbove,spaceBelow,lineSpacing" } });
  }
  // Viele Vorlagen geben der letzten Tabellenzeile eine feste Mindesthöhe bis zum Seitenende
  if (table?.rows) req.push({ updateTableRowStyle: { tableStartLocation: { index: table.start }, rowIndices: [table.rows - 1], tableRowStyle: { minRowHeight: pt(0) }, fields: "minRowHeight" } });
  if (level < 2) return req;
  const margin = doc.documentStyle?.marginBottom?.magnitude ?? 72;
  if (margin > 28) req.push({ updateDocumentStyle: { documentStyle: { marginBottom: pt(28) }, fields: "marginBottom" } });
  const gap = level === 2 ? .75 : .5, less = level === 4 ? .5 : level >= 5 ? 1 : 0;
  for (const p of paras.slice(0, sig < 0 ? last : sig)) { // ab der Unterschrift bleiben die Abstände, sonst rutscht sie in den Namen
    const base = { ...(named.NORMAL_TEXT?.paragraphStyle ?? {}), ...(named[p.type]?.paragraphStyle ?? {}), ...p.style }, st: any = {}, range = { startIndex: p.start, endIndex: p.end };
    for (const k of ["spaceAbove", "spaceBelow"]) { const v = base[k]?.magnitude ?? 0; if (v > 2) st[k] = pt(v * gap); }
    if (level > 2 && (base.lineSpacing ?? 100) > 105) st.lineSpacing = Math.max(105, Math.round(base.lineSpacing * .92));
    if (Object.keys(st).length) req.push({ updateParagraphStyle: { range, paragraphStyle: st, fields: Object.keys(st).join(",") } });
    if (less) for (const r of p.runs) {
      const size = r.textRun.textStyle?.fontSize?.magnitude ?? named[p.type]?.textStyle?.fontSize?.magnitude ?? named.NORMAL_TEXT?.textStyle?.fontSize?.magnitude ?? 11;
      if (size > MIN_FONT) req.push({ updateTextStyle: { range: { startIndex: r.startIndex, endIndex: r.endIndex }, textStyle: { fontSize: pt(Math.max(MIN_FONT, size - less)) }, fields: "fontSize" } });
    }
  }
  return req;
}
