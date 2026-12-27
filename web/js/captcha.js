// Cloudflare Turnstile: prüft, dass ein Mensch anmeldet. Ohne CAPTCHA_SITE_KEY passiert nichts und nichts wird geladen.
// Meist sieht man das Feld nicht, es erscheint nur, wenn Cloudflare nachfragen muss.
import { CAPTCHA_SITE_KEY } from "../config.js?v=1.3.192";

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let script;
const load = () => (script ??= new Promise((ok, no) => {
  const s = document.createElement("script"); s.src = SRC; s.async = true;
  s.onload = ok; s.onerror = () => { script = null; s.remove(); no(new Error("captcha")); };
  document.head.append(s);
}));

/** Feld in host. token() liefert den Nachweis für genau eine Anfrage, reset() holt danach einen neuen.
    Ohne Schlüssel liefert token() undefined, dann schickt Supabase nichts mit. */
export function captcha(host) {
  if (!CAPTCHA_SITE_KEY) return { token: async () => undefined, reset() {} };
  let id = null, value = "", waiting = [];
  const done = (t) => { value = t || ""; waiting.splice(0).forEach((f) => f(value)); };
  const start = () => load().then(() => {
    if (id !== null) return;
    id = window.turnstile.render(host, { sitekey: CAPTCHA_SITE_KEY, appearance: "interaction-only", size: "flexible",
      callback: done, "expired-callback": () => { value = ""; }, "error-callback": () => done("") });
  });
  start().catch(() => {});
  const fail = () => Object.assign(new Error("The security check did not load. Turn off content blockers for this page and try again"), { captcha: true });
  return {
    async token() {
      try { await start(); } catch { throw fail(); }
      if (value) return value;
      const t = await new Promise((ok) => { waiting.push(ok); setTimeout(ok, 30000, ""); });
      if (!t) { this.reset(); throw fail(); }
      return t;
    },
    reset() { value = ""; if (id !== null) window.turnstile.reset(id); },
  };
}
