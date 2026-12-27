// Rückkehr von Google (der Browser wird hierher weitergeleitet, daher ohne JWT deployen: --no-verify-jwt).
// Hier wird nichts gespeichert. Der Code geht an die App zurück, und google-auth-start löst ihn nur ein, wenn dort
// dasselbe Konto angemeldet ist, das die Verbindung gestartet hat. Sonst könnte jemand einen eigenen Anmeldelink
// an eine andere Person schicken und deren Gmail im eigenen Konto lesen.
import { allowedReturn, verifyState } from "../_shared/google.ts";

const back = (to: string, params: Record<string, string>) => {
  const u = new URL(to); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { Location: u.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
};

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  const state = q.get("state") ?? "";
  const st = await verifyState(state).catch(() => null);
  if (!st || typeof st.uid !== "string" || typeof st.returnTo !== "string" || !allowedReturn(st.returnTo)) {
    return new Response("Ungültige oder abgelaufene Anfrage. Bitte starte die Verbindung in der App neu.", { status: 400 });
  }
  if (q.get("error")) return back(st.returnTo, { google: q.get("error") === "access_denied" ? "denied" : "error" });
  const code = q.get("code");
  if (!code) return back(st.returnTo, { google: "error" });
  return back(st.returnTo, { google: "confirm", gcode: code, gstate: state });
});
