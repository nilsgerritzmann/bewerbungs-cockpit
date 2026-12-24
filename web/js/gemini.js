// Gemini-Adapter: gleiche Aufrufform wie das bisherige `sample(prompt|messages, {tools, onText, signal})`.
// Alle Aufrufe gehen über die Edge Function `gemini`, der Key bleibt serverseitig. Er gehört der App oder dem Nutzer.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=1.3.120";
import { fnName } from "./stage.js?v=1.3.120";
import { renewSession, supabase } from "./db.js?v=1.3.120";
import { failed } from "./track.js?v=1.3.120";

const MAX_STEPS = 8; // vorher 12, jeder Schritt ist ein Gemini-Aufruf

const err = (code, message) => Object.assign(new Error(message), { code });

// Gemini versteht nur eine Teilmenge von JSON-Schema.
function cleanSchema(s) {
  if (Array.isArray(s)) return s.map(cleanSchema);
  if (!s || typeof s !== "object") return s;
  const out = {};
  for (const k of ["type", "description", "enum", "format", "required", "nullable"]) if (s[k] !== undefined) out[k] = s[k];
  if (s.properties) { out.properties = {}; for (const [k, v] of Object.entries(s.properties)) out.properties[k] = cleanSchema(v); }
  if (s.items) out.items = cleanSchema(s.items);
  return out;
}

function declarations(tools) {
  return tools.map((t) => {
    const d = { name: t.name, description: t.description || t.name };
    const sc = cleanSchema(t.inputSchema);
    if (sc && sc.properties && Object.keys(sc.properties).length) d.parameters = sc;
    return d;
  });
}

function toContents(input) {
  if (typeof input === "string") return [{ role: "user", parts: [{ text: input }] }];
  return input.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
  }));
}

const QUIET = ["no_gemini_key", "not_signed_in"]; // nothing is broken, the person has something to do
async function call(...a) {
  try { return await request(...a); }
  catch (e) { throw e.name === "AbortError" || QUIET.includes(e.code) ? e : failed("AI · " + (a[3]?.kind || "other"), e); }
}
async function request(body, signal, tier, use) {
  for (let attempt = 0; ; attempt++) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw err("not_signed_in", "Bitte melde dich an.");
    const t0 = Date.now();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("gemini")}`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ tier, body, use }),
    });
    if (r.ok) return r.json();
    const j = await r.json().catch(() => ({}));
    if (r.status === 412 || j.error === "no_gemini_key") throw err("no_gemini_key", "Hinterlege zuerst deinen Gemini-Key (Zahnrad oben).");
    if (r.status === 401 && !attempt && await renewSession()) continue;
    if (r.status === 401) throw err("not_signed_in", "Bitte melde dich erneut an.");
    if (j.error === "ai_limit") throw err("ai_limit", j.message);
    if (r.status === 429) throw err("rate_limited", "Das Gemini-Limit ist gerade erreicht. Versuche es gleich noch einmal.");
    if ((r.status === 503 || r.status === 500) && attempt < 2 && Date.now() - t0 < 20000) { await new Promise((res) => setTimeout(res, 1200 * (attempt + 1))); continue; }
    throw err("gemini_" + r.status, j.error?.message || j.error || "Gemini-Fehler " + r.status);
  }
}

const textOf = (resp) => (resp.candidates?.[0]?.content?.parts || []).filter((p) => p.text).map((p) => p.text).join("");

export async function sample(input, opts = {}) {
  const contents = toContents(input);
  const tools = opts.tools || [];
  const byName = new Map(tools.map((t) => [t.name, t]));
  let text = "";
  const max = Math.min(opts.maxSteps || MAX_STEPS, MAX_STEPS);
  for (let step = 0; step < max; step++) {
    const body = { contents };
    if (tools.length) body.tools = [{ functionDeclarations: declarations(tools) }];
    if (tools.length && opts.maxSteps && step === max - 1) body.toolConfig = { functionCallingConfig: { mode: "NONE" } }; // letzter Schritt: antworten statt weiter nachlesen
    if (opts.json) body.generationConfig = { responseMimeType: "application/json" }; // Gemini liefert dann gültiges JSON
    const resp = await call(body, opts.signal, tools.length || opts.modelTier === "quick" ? "fast" : ["text", "review"].includes(opts.modelTier) ? opts.modelTier : "default", opts.use);
    const parts = resp.candidates?.[0]?.content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    const t = textOf(resp);
    if (t) { text = t; opts.onText && opts.onText({ text }); }
    if (!calls.length) {
      if (!t) throw err("empty", resp.promptFeedback?.blockReason ? "Gemini hat die Anfrage blockiert." : "Gemini hat nicht geantwortet.");
      return { text, model: resp.modelVersion || "" };
    }
    contents.push({ role: "model", parts });
    const results = [];
    for (const p of calls) {
      const tool = byName.get(p.functionCall.name);
      let out;
      try { out = tool ? await tool.execute(p.functionCall.args || {}) : "Unbekanntes Werkzeug"; }
      catch (e) { out = "Fehler: " + String(e && e.message || e).slice(0, 300); }
      results.push({ functionResponse: { name: p.functionCall.name, response: { result: typeof out === "string" ? out : JSON.stringify(out) } } });
    }
    contents.push({ role: "user", parts: results });
    // Nur schreibende Aufrufe, alle ohne Fehler: kein weiterer Aufruf nur für den Schlusssatz. Was ausgeführt wurde, zeigt die Liste unter der Antwort.
    if (calls.every((p) => byName.get(p.functionCall.name) && !byName.get(p.functionCall.name).read) && results.every((x) => !String(x.functionResponse.response.result).startsWith("Fehler"))) return { text: text || "Done." };
  }
  return { text: text || "Das hat zu viele Schritte gebraucht, ich habe abgebrochen." };
}

export async function saveKey(apiKey) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("save-gemini-key")}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ apiKey }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(j.error || "failed", j.error === "key_rejected" ? "Google hat den Key abgelehnt. Prüfe, ob er vollständig kopiert ist." : "Der Key konnte nicht gespeichert werden.");
  return true;
}

/** Bringt die App den KI-Schlüssel selbst mit? Bei Fehlern und älteren Servern nein. */
export async function aiIncluded() {
  try {
    const { data } = await supabase.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("gemini")}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ status: true }),
    });
    return r.ok && (await r.json()).included === true;
  } catch { return false; }
}

export async function manage(action) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("manage-account")}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ action }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(j.error || "failed", j.message || "Das hat nicht geklappt.");
  return true;
}
