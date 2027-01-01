// Gemini-Adapter: gleiche Aufrufform wie das bisherige `sample(prompt|messages, {tools, onText, signal})`.
// Alle Aufrufe gehen über die Edge Function `gemini`, der Key bleibt serverseitig. Er gehört der App.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js?v=1.3.218";
import { fnName } from "./stage.js?v=1.3.218";
import { renewSession, supabase } from "./db.js?v=1.3.218";
import { failed } from "./track.js?v=1.3.218";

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

const QUIET = ["no_gemini_key", "not_signed_in", "ai_locked"]; // nothing is broken, the person has something to do
async function call(...a) {
  try { return await request(...a); }
  catch (e) { throw e.name === "AbortError" || QUIET.includes(e.code) ? e : failed("AI · " + (a[3]?.kind || "other"), e); }
}
async function request(body, signal, tier, use) {
  for (let attempt = 0; ; attempt++) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw err("not_signed_in", "Please sign in");
    const t0 = Date.now();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("gemini")}`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ tier, body, use }),
    }).catch((e) => { throw e.name === "AbortError" ? e : err("unavailable", "No connection. Try again"); });
    if (r.ok) return r.json();
    const j = await r.json().catch(() => ({}));
    if (r.status === 412 || j.error === "no_gemini_key") throw err("no_gemini_key", "AI is not available right now. Try again later");
    if (r.status === 401 && !attempt && await renewSession()) continue;
    if (r.status === 401) throw err("not_signed_in", "Please sign in again");
    if (j.error === "ai_limit") throw err("ai_limit", j.message);
    if (j.error === "ai_locked") { dispatchEvent(new Event("ai-locked")); throw err("ai_locked", j.message); }
    if (r.status === 429) throw err("rate_limited", "The Gemini limit is reached right now. Try again in a moment");
    if ((r.status === 503 || r.status === 500) && attempt < 2 && Date.now() - t0 < 20000) { await new Promise((res) => setTimeout(res, 1200 * (attempt + 1))); continue; }
    throw err("gemini_" + r.status, j.error?.message || j.error || "Gemini error " + r.status);
  }
}

const textOf = (resp) => (resp.candidates?.[0]?.content?.parts || []).filter((p) => p.text).map((p) => p.text).join("");

export async function sample(input, opts = {}) {
  const contents = toContents(input);
  const tools = opts.tools || [];
  const byName = new Map(tools.map((t) => [t.name, t]));
  let text = "";
  let max = Math.min(opts.maxSteps || MAX_STEPS, MAX_STEPS);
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
      if (!t) throw err("empty", resp.promptFeedback?.blockReason ? "Gemini blocked this request" : "Gemini did not answer");
      return { text, model: resp.modelVersion || "" };
    }
    contents.push({ role: "model", parts });
    const results = [];
    for (const p of calls) {
      const tool = byName.get(p.functionCall.name);
      let out;
      try { out = tool ? await tool.execute(p.functionCall.args || {}) : "Unbekanntes Werkzeug"; }
      catch (e) {
        out = "Fehler: " + String(e && e.message || e).slice(0, 300);
        if (tool?.retry) max = Math.min(max + 1, MAX_STEPS); // ein abgelehnter Entwurf bekommt einen Schritt zum Verbessern
      }
      results.push({ functionResponse: { name: p.functionCall.name, response: { result: typeof out === "string" ? out : JSON.stringify(out) } } });
    }
    contents.push({ role: "user", parts: results });
    // Nur schreibende Aufrufe, alle ohne Fehler: kein weiterer Aufruf nur für den Schlusssatz. Was ausgeführt wurde, zeigt die Liste unter der Antwort.
    if (calls.every((p) => byName.get(p.functionCall.name) && !byName.get(p.functionCall.name).read) && results.every((x) => !/^(Fehler|Nichts geändert)/.test(String(x.functionResponse.response.result)))) return { text: text || "Done." };
  }
  return { text: text || "That took too many steps, so I stopped." };
}

export async function manage(action) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("manage-account")}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ action }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(j.error || "failed", j.message || "That did not work");
  return true;
}

async function gem(body) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fnName("gemini")}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(j.error || "failed", j.message || "That did not work, try again");
  return j;
}
/** Muss erst der Einladungscode eingegeben werden? Im Zweifel nein, dann meldet es der erste KI-Aufruf. */
export const aiLocked = () => gem({ status: true }).then((j) => j.locked === true, () => false);
export const redeemCode = (code) => gem({ redeem: code });
