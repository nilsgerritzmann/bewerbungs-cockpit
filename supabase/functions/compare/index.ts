// Nur für den Blindvergleich der Anschreiben: derselbe Auftrag an OpenAI oder Claude statt an Gemini.
// Läuft nur in der Test-App und nur für ein Testkonto, denn die Schlüssel kosten Geld. Danach löschen.
// Body: { provider: "openai" | "claude", prompt: string }
import Anthropic from "https://esm.sh/@anthropic-ai/sdk";
import { cors, json, userIdFrom } from "../_shared/crypto.ts";

const TESTER = "6dba0f9f35e2bee9243abb34c06c3c98bd0deee523265e1c37e33b52b866ad3b"; // SHA-256 der Nutzer-ID des Testkontos
const MODEL = { openai: "gpt-6.2-sol", claude: "claude-sonnet-5-6" }; // beide 2 $ je Mio. Token rein, 10 $ raus (Stand 24.12.2026)
const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function openai(key: string, prompt: string) {
  const r = await fetch("https://api.openai.com/v1/responses", { method: "POST", signal: AbortSignal.timeout(140000), headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODEL.openai, input: prompt, text: { format: { type: "json_object" } }, store: false }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`openai ${r.status} ${j?.error?.code ?? ""}`);
  if (j.status !== "completed") throw new Error(`openai ${j.status}`);
  const text = (j.output ?? []).flatMap((o: any) => o.type === "message" ? o.content : []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("");
  return { text, model: j.model, input: j.usage?.input_tokens ?? 0, output: j.usage?.output_tokens ?? 0 };
}
async function claude(key: string, prompt: string) {
  // Ohne Ersatzmodell bei einer Ablehnung, sonst wäre unklar, wer geschrieben hat.
  const m = await new Anthropic({ apiKey: key, timeout: 140000, maxRetries: 0 }).messages.create({ model: MODEL.claude, max_tokens: 16000, output_config: { effort: "medium" }, messages: [{ role: "user", content: prompt }] });
  if (m.stop_reason !== "end_turn") throw new Error(`claude ${m.stop_reason}`);
  return { text: m.content.map((b: any) => b.type === "text" ? b.text : "").join(""), model: m.model, input: m.usage.input_tokens, output: m.usage.output_tokens };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const uid = await userIdFrom(req);
  if (!uid) return json({ error: "not_signed_in" }, 401);
  if (await sha(uid) !== TESTER) return json({ error: "not_allowed" }, 403);
  const { provider, prompt } = await req.json().catch(() => ({}));
  if (provider !== "openai" && provider !== "claude" || typeof prompt !== "string" || prompt.length > 120000) return json({ error: "bad_request" }, 400);
  const key = Deno.env.get(provider === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY");
  if (!key) return json({ error: "no_key" }, 412);
  try { return json(await (provider === "openai" ? openai : claude)(key, prompt)); }
  catch (e) { const m = String((e as Error)?.message ?? e).slice(0, 200); console.log("compare failed", provider, m); return json({ error: "failed", message: m }, 502); }
});
