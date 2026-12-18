// Rückkehr von Google (der Browser wird hierher weitergeleitet, daher ohne JWT deployen: --no-verify-jwt).
// Schutz: der signierte, 15 Minuten gültige State bindet die Anfrage an den Nutzer.
import { allowedReturn, redirectUri, saveTokens, tokenRequest, verifyState, loadTokens } from "../_shared/google.ts";

const back = (to: string, result: string, reason?: string) => {
  const u = new URL(to); u.searchParams.set("google", result);
  if (reason) u.searchParams.set("reason", reason.slice(0, 120));
  return new Response(null, { status: 302, headers: { Location: u.toString(), "Cache-Control": "no-store" } });
};

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  const st = await verifyState(q.get("state") ?? "").catch(() => null);
  if (!st || typeof st.uid !== "string" || typeof st.returnTo !== "string" || !allowedReturn(st.returnTo)) {
    return new Response("Ungültige oder abgelaufene Anfrage. Bitte starte die Verbindung in der App neu.", { status: 400 });
  }
  if (q.get("error")) return back(st.returnTo, q.get("error") === "access_denied" ? "denied" : "error");
  const code = q.get("code");
  if (!code) return back(st.returnTo, "error");

  try {
    const { ok, j } = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
    if (!ok) { console.error("token exchange failed", j.error, j.error_description); return back(st.returnTo, "error", "Google: " + (j.error_description ?? j.error ?? "Token-Tausch fehlgeschlagen")); }

    // Ohne neuen Refresh-Token den alten behalten (kommt vor, wenn Google ihn nicht erneut ausstellt).
    const old = await loadTokens(st.uid).catch(() => null);
    const refresh = j.refresh_token ?? old?.refresh_token;
    if (!refresh) return back(st.returnTo, "error", "Google hat keinen Refresh-Token geliefert");
    await saveTokens(st.uid, { refresh_token: refresh, access_token: j.access_token, expires_at: Date.now() + (j.expires_in ?? 3600) * 1000, scope: [...new Set([...(old?.scope ?? "").split(" "), ...(j.scope ?? "").split(" ")].filter(Boolean))].join(" ") });
    return back(st.returnTo, "connected");
  } catch (e) {
    console.error("callback crashed", e);
    return back(st.returnTo, "error", "Server: " + String((e as Error)?.message ?? e));
  }
});
