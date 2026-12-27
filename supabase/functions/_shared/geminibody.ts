// Was der Browser an Gemini weiterreichen darf. Ohne Deno und Netz, damit die Tests es laden können.
// Die App braucht nur Text, Einstellungen und eigene Funktionen. Eingebaute Werkzeuge wie google_search, url_context oder
// code_execution bleiben draußen: Sie kosten mit dem zentralen Schlüssel extra und zählen nicht in die Monatsgrenze.
export function cleanBody(b: any): Record<string, unknown> | null {
  if (!b || typeof b !== "object" || !Array.isArray(b.contents) || !b.contents.length) return null;
  const out: Record<string, unknown> = { contents: b.contents };
  if (b.systemInstruction) out.systemInstruction = b.systemInstruction;
  if (b.generationConfig && typeof b.generationConfig === "object") {
    const { candidateCount: _, ...cfg } = b.generationConfig; // mehrere Antworten je Anfrage braucht niemand
    out.generationConfig = cfg;
  }
  const functions = (Array.isArray(b.tools) ? b.tools : []).flatMap((t: any) => Array.isArray(t?.functionDeclarations) ? t.functionDeclarations : []);
  if (functions.length) {
    out.tools = [{ functionDeclarations: functions }];
    if (b.toolConfig) out.toolConfig = b.toolConfig;
  }
  return out;
}
