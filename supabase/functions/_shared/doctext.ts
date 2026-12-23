// Text eines Google-Dokuments als nummerierte Absätze lesen und einzelne Absätze ersetzen. Ohne Netz, damit es testbar bleibt.
export type Para = { n: number; start: number; end: number; text: string; plain: boolean };

/** Alle Zeilen in Lesereihenfolge, auch aus Tabellen (viele Vorlagen setzen den Brief in eine Tabelle). end ist ohne das Absatzende. */
export function paragraphs(content: any[]): Para[] {
  const out: Para[] = [];
  const walk = (els: any[]) => {
    for (const e of els ?? []) {
      if (e.table) for (const r of e.table.tableRows ?? []) for (const c of r.tableCells ?? []) walk(c.content);
      else if (e.paragraph) {
        const el = e.paragraph.elements ?? [];
        const start = e.startIndex ?? el[0]?.startIndex ?? 0, plain = el.every((x: any) => !!x.textRun);
        const text = el.map((x: any) => x.textRun?.content ?? "").join("").replace(/\n$/, "");
        if (!plain) { out.push({ n: out.length, start, end: e.endIndex - 1, text, plain }); continue; }
        // Zeilenumbrüche im Absatz (Umschalt+Enter) zählen als eigene Zeilen, sonst stecken Anrede, Text und Gruß in einem Absatz
        let at = start;
        for (const t of text.split("\v")) { out.push({ n: out.length, start: at, end: at + t.length, text: t, plain }); at += t.length + 1; }
      }
    }
  };
  walk(content);
  return out;
}

/** Ersetzt Absätze von hinten nach vorn, damit die Positionen stimmen. Der neue Text erbt die Schrift des ersten Zeichens. */
export function editRequests(paras: Para[], edits: { n: number; text: string }[]): any[] {
  const req: any[] = [], seen = new Set<number>();
  const list = edits.map((e) => ({ p: paras[Number(e?.n)], text: String(e?.text ?? "").replace(/\r/g, "").slice(0, 6000) }))
    .filter(({ p, text }) => p && p.plain && p.text !== text && !seen.has(p.n) && seen.add(p.n)).sort((a, b) => b.p.start - a.p.start);
  for (const { p, text } of list) {
    const len = p.end - p.start, del = (a: number, b: number) => req.push({ deleteContentRange: { range: { startIndex: a, endIndex: b } } });
    if (!len) { if (text) req.push({ insertText: { location: { index: p.start }, text } }); continue; }
    if (!text) { del(p.start, p.end); continue; }
    // Hinter dem ersten Zeichen einfügen (ein Emoji belegt zwei Stellen), dann den alten Rest und das erste Zeichen löschen
    const one = Math.min(len, (p.text.codePointAt(0) ?? 0) > 0xffff ? 2 : 1);
    req.push({ insertText: { location: { index: p.start + one }, text } });
    if (len > one) del(p.start + one + text.length, p.end + text.length);
    del(p.start, p.start + one);
  }
  return req;
}
