// Gemeinsame Helfer: Supabase wird komplett gemockt. Die Tests berühren nie echte Daten.
const REF = "ntunbjyfpvtfbyzttvog"; // Projekt-Ref aus web/config.js, bestimmt den localStorage-Schlüssel von supabase-js

export const fakeSession = () => {
  const now = Math.floor(Date.now() / 1000);
  const user = { id: "00000000-0000-0000-0000-000000000001", aud: "authenticated", role: "authenticated", email: "test@example.com", app_metadata: {}, user_metadata: {} };
  return { access_token: "test.fake.token", refresh_token: "fake", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user };
};

export const APPS = {
  "apps/a1": { company: "Acme AG", role: "Data Analyst", phase: "beworben", prio: "A", location: "Berlin", next: "Wait for answer", lastMove: new Date().toISOString().slice(0, 10), rounds: [] },
  "apps/a2": { company: "Beta GmbH", role: "Business Analyst", phase: "merkliste", prio: "B", location: "Münster", lastMove: new Date().toISOString().slice(0, 10), rounds: [] },
  "apps/a3": { company: "Gamma SE", role: "Trainee Finance", phase: "interviews", prio: "A", next: "Interview Wed", lastMove: new Date().toISOString().slice(0, 10), rounds: [] },
};

/** Offene Stellen in Kurzform für das Fenster "Job search": id, Titel, Firma, Orte, Fach, Einstieg, remote */
export const POOL = {
  jobs: [[1, "Junior Consultant", "Alpha", ["Munich"], "cons", "direct", 0], [2, "Trainee Controlling", "Beta", ["Hamburg"], "control", "trainee", 0], [3, "Trainee Audit", "Gamma", ["Frankfurt"], "audit", "trainee", 0], [4, "Junior Mechanical Engineer", "Delta", ["Garching bei München"], "mech", "direct", 0],
    [5, "Trainee Vertrieb", "Epsilon", ["Darmstadt"], "sales", "trainee", 0], [6, "360 Trainee", "Zeta", ["Frankfurt"], "rot", "rot", 0], [7, "Junior SAP Consultant", "Eta", [], "itcons", "direct", 1], [8, "Trainee HR", "Theta", ["Berlin"], "hr", "trainee", 0]],
  geo: [["Berlin", 52.52, 13.41, 16], ["Hamburg", 53.55, 9.99, 4], ["Munich", 48.14, 11.58, 2], ["Frankfurt", 50.12, 8.68, 5], ["Darmstadt", 49.87, 8.65, 5], ["Garching bei München", 48.25, 11.65, 2]],
};

/** Mockt alle Supabase-Aufrufe. Alles Unbekannte wird abgewiesen, damit nichts nach außen geht. */
export async function mockBackend(page, { docs = {}, signedIn = true, google = null, gemini = null, feedback = null, radar = null, list = null, pool = POOL, pdf = null, locked = false, pass = null, store = new Map() } = {}) {
  const calls = [];
  // Geschriebenes liegt über docs, denn ohne Realtime lädt die App nach eigenen Schreibzugriffen selbst neu. null heißt gelöscht.
  const written = new Map();
  const current = () => ({ ...docs, ...Object.fromEntries(written) });
  const sets = []; // Schreibzugriffe über upsert auf documents: { path, data }
  const patches = []; // Schreibzugriffe über doc_update: { path, patch }
  if (signedIn) {
    await page.addInitScript(([ref, s]) => localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(s)), [REF, fakeSession()]);
  }
  await page.route("**/*.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    calls.push(route.request().method() + " " + url.pathname);
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.startsWith("/rest/v1/documents") && route.request().method() === "POST") {
      const b = route.request().postDataJSON();
      for (const r of [].concat(b)) { sets.push({ path: r.path, data: r.data }); written.set(r.path, r.data); }
      return json([]);
    }
    if (url.pathname.startsWith("/rest/v1/documents") && route.request().method() === "DELETE") {
      written.set(url.searchParams.get("path").slice(3), null);
      return route.fulfill({ status: 204, body: "" });
    }
    if (url.pathname.startsWith("/rest/v1/documents")) {
      const like = url.searchParams.get("path");
      const eq = like?.startsWith("eq.") ? like.slice(3) : null;
      const pre = like?.startsWith("like.") ? like.slice(5).replace(/%$/, "") : null;
      const rows = Object.entries(current()).filter(([p, d]) => d && (eq ? p === eq : pre ? p.startsWith(pre) : true)).map(([path, data]) => ({ path, data }));
      const single = (route.request().headers().accept || "").includes("vnd.pgrst.object");
      return single ? (rows[0] ? json(rows[0]) : json({ message: "none" }, 406)) : json(rows);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/my_connections")) return json([]);
    if (url.pathname.startsWith("/rest/v1/rpc/doc_update")) {
      const b = route.request().postDataJSON();
      patches.push({ path: b.p_path, patch: b.p_patch });
      written.set(b.p_path, { ...current()[b.p_path], ...b.p_patch });
      return route.fulfill({ status: 204, body: "" });
    }
    // Eigene Dateien: store ist der Speicher (Pfad → Inhalt), pdf der Umwandler
    if (url.pathname.startsWith("/storage/v1/object/files")) {
      const m = route.request().method(), path = decodeURIComponent(url.pathname.slice("/storage/v1/object/files/".length));
      if (m === "DELETE") { for (const p of route.request().postDataJSON().prefixes) store.delete(p); return json([]); }
      if (m === "GET") return store.has(path) ? route.fulfill({ status: 200, contentType: "application/octet-stream", body: store.get(path) }) : json({ statusCode: "404", error: "not_found", message: "Object not found" }, 400);
      // Der Browser schickt die Datei als Formular, der Inhalt steht zwischen dem letzten Kopf und der Grenze am Ende
      const b = route.request().postDataBuffer(), end = b.lastIndexOf("\r\n--"), head = b.lastIndexOf("\r\n\r\n", b.indexOf("filename=") < 0 ? end : b.indexOf("\r\n\r\n", b.indexOf("filename=")));
      store.set(path, b.subarray(head + 4, end)); return json({ Id: "x", Key: "files/" + path });
    }
    if (url.pathname === "/functions/v1/pdf" && pdf) { const r = await pdf(route.request().postDataJSON()); return r.error ? json({ error: r.error, message: r.error }, r.status || 502) : json(r); }
    if (url.pathname === "/functions/v1/google" && google) {
      const b = route.request().postDataJSON();
      const payload = await google(b);
      if (payload && payload.__error) return json({ error: payload.__error.error, message: payload.__error.error }, payload.__error.status);
      return payload === undefined ? json({ error: "tool_error", message: "mocked_off" }, 503) : json({ payload });
    }
    if (url.pathname === "/functions/v1/radar" && (route.request().postData() || "").includes("boards")) return json({ added: 0, more: false });
    if (url.pathname === "/functions/v1/radar" && (route.request().postData() || "").includes("pool")) return pool ? json(pool) : json({ error: "tool_error", message: "mocked_off" }, 503);
    // list: Antwort auf die stille Abfrage nach dem Start, für die Zahl am Knopf
    if (url.pathname === "/functions/v1/radar" && (route.request().postData() || "").includes('"list"')) return list ? json({ state: "ok", jobs: list }) : json({ error: "tool_error", message: "mocked_off" }, 503);
    if (url.pathname === "/functions/v1/radar" && radar) { const r = await radar(docs); return r.error ? json(r, r.status || 500) : json(r); } // radar darf docs ergänzen wie der Server
    if (url.pathname === "/functions/v1/pass") return json(pass ? pass(route.request().postDataJSON()) : { on: false }); // ohne pass keine Bezahlschranke
    if (url.pathname === "/functions/v1/gemini" && route.request().postDataJSON()?.status) return json({ included: true, locked });
    if (url.pathname === "/functions/v1/gemini" && gemini) {
      const text = await gemini(route.request().postDataJSON());
      if (text && typeof text === "object" && text.parts) return json({ candidates: [{ content: { role: "model", parts: text.parts } }] });
      return text === undefined ? json({ error: "mocked_off" }, 503) : json({ candidates: [{ content: { parts: [{ text }] } }] });
    }
    // feedback: { admin, rows, fail }. Without it the table does not exist yet.
    if (url.pathname === "/rest/v1/rpc/is_app_admin") return feedback ? json(!!feedback.admin) : json({ code: "PGRST202", message: "not found" }, 404);
    if (url.pathname === "/rest/v1/feedback" && feedback) {
      const m = route.request().method(); const rows = (feedback.rows ??= []);
      if (feedback.fail) return json({ code: feedback.fail, message: "denied" }, 403);
      if (m === "POST") { (feedback.sent ??= []).push(route.request().postDataJSON()); return route.fulfill({ status: 201, body: "" }); }
      if (m === "PATCH") { const r = rows.find((x) => "eq." + x.id === url.searchParams.get("id")); Object.assign(r, route.request().postDataJSON()); return route.fulfill({ status: 204, body: "" }); }
      if (m === "HEAD") return route.fulfill({ status: 200, headers: { "content-range": "*/" + rows.filter((r) => !r.done).length, "access-control-expose-headers": "content-range" }, body: "" });
      return json(rows);
    }
    if (url.pathname.startsWith("/auth/v1/")) return json({ ...fakeSession().user, session: fakeSession() });
    return json({ error: "mocked_off" }, 503); // Edge Functions (Gemini, Google) laufen im Test nie
  });
  // supabase-js kommt vom CDN. Ohne Zugang zu esm.sh zeigt SUPABASE_JS_FILE auf ein lokales Bündel.
  const sbFile = process.env.SUPABASE_JS_FILE;
  await page.route("**/esm.sh/**", (route) => (sbFile ? route.fulfill({ path: sbFile, contentType: "application/javascript" }) : route.continue()));
  return { calls, patches, sets, store };
}

/** Konto mit Bezahlschranke wie in der Testversion. state ist der Stand, buy und withdraw ändern ihn wie der Server. */
export function fakePass(state = {}) {
  const at = (days) => new Date(Date.now() + days * 864e5).toISOString(), sent = [];
  const s = { on: true, test: true, until: null, total: 0, used: 0, ended: null, bought: [], jobs: [], ...state };
  const answer = (b) => {
    if (b.buy) { sent.push(b); s.until = at(s.until ? 181 : 90); s.total += 30; s.bought.push({ kind: "test", cents: 2999, at: at(0) }); }
    if (b.withdraw) { sent.push(b); Object.assign(s, { until: null, total: 0, used: 0, bought: [] }); }
    return structuredClone(s);
  };
  return { s, sent, answer, at };
}

// Seite der unteren Leiste am Handy: today, pipeline, radar, practice, files
export const tab = (page, name) => page.locator(`#mnav [data-nav="${name}"]`).click();
