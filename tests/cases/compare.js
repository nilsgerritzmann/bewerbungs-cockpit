// Vergleicht zwei Stände des Anschreiben-Agenten mit echtem Gemini. Läuft im angemeldeten Testkonto in der Browserkonsole der App, nie im Build.
// appV ist der Stand der geöffneten App, oldBase und oldV der alte Stand der Texte. Aufruf: const c = await setup({ raw, appV, oldBase, oldV }); await c.run("handwerk", "neu"). c.out sammelt Texte, Token und Kosten, geschrieben wird nichts.
// Dollar je Million Token, Ein- und Ausgabe, wie in supabase/functions/_shared/usage.ts (3.6 und 3.8 Flash bis Ende 2026 halb)
const PRICE = { "gemini-helium": [1.5, 7.5], "gemini-4-hydrogen": [1.5, 7.5], "gemini-3.8-flash": [0.75, 3.75], "gemini-3.6-flash": [0.75, 3.75], "gemini-3.5-flash-lite": [0.3, 2.5], "gemini-3.1-flash-lite": [0.25, 1.5] };
export async function setup({ raw, base = location.pathname.replace(/[^/]*$/, ""), appV, oldBase = base, oldV, price = PRICE }) {
  const load = (f) => import(location.origin + base + "js/" + f + "?v=" + appV), oldLoad = (f) => import(location.origin + oldBase + "js/" + f + "?v=" + oldV), text = async (f) => (await fetch(raw + f, { cache: "no-store" })).text(), blob = (t) => URL.createObjectURL(new Blob([t], { type: "text/javascript" }));
  const letterUrl = blob(await text("web/js/features/letter.js")), agentNew = await import(blob((await text("web/js/features/letteragent.js")).replace(/'\.\/letter\.js[^']*'/, "'" + letterUrl + "'")));
  const { CASES } = await import(blob(await text("tests/cases/letters.js"))), old = await oldLoad("features/letter.js"), L = { alt: old, neu: await import(letterUrl) }, A = { alt: await oldLoad("features/letteragent.js"), neu: agentNew };
  const { sample } = await load("gemini.js"), out = [], facts = new Map();
  // Token je Lauf: der Auftrag im Aufruf sagt, zu welchem Lauf er gehört, auch wenn mehrere gleichzeitig laufen
  const jobs = window.__cmpJobs = [], f = window.__cmpFetch ??= window.fetch.bind(window);
  window.fetch = async (...a) => { const r = await f(...a); if (/functions\/v1\/gemini/.test(String(a[0]?.url ?? a[0]))) { const b = String(a[1]?.body || ""), j = window.__cmpJobs.find((x) => b.includes(x.key)); if (j) j.read.push(r.clone().json().then((x) => j.use.push({ m: x.modelVersion, ...x.usageMetadata })).catch(() => {})); } return r; };
  const real = async (id) => { // echter Fall aus dem Testkonto: gleiche Unterlagen wie in write() von coverletter.js
    const { S } = await load("core/state.js"), { user } = await load("core/user.js"), { fileTool } = await load("features/ownfiles.js"), { cvText, companyWeb } = await load("features/letterfacts.js"), a = [...S.apps.values()].find((x) => new RegExp(id, "i").test(x.company)), s = S.starts.get(a.id) || {};
    const lib = (await S.db.doc("meta/letters").get()).data(), up = lib.letters.find((l) => l.file), paras = (await fileTool("read_letter", { id: up.id })).paras, cv = (await cvText(lib.cv)) || S.profile.text || "";
    return { id, paras, web: await companyWeb(a), o: { name: user.full, profile: user.profil, goal: S.profile.goal || "", why: s.why || "", company: a.company, position: a.position, location: a.location, posting: old.jobPlain(a.job), cv } }; };
  const cached = new Map(), find = async (id) => { const c = CASES.find((x) => x.id === id); if (c) return { ...c, paras: c.lines.map((t, n) => ({ n, text: t, plain: true })) }; if (!cached.has(id)) cached.set(id, await real(id)); return cached.get(id); };
  const run = async (id, which) => {
    const c = await find(id), st = L[which].structure(c.paras), o = { contact: "", address: [], date: "2026-12-26", ...c.o, web: c.web, blank: !!c.blank, srcBody: c.blank ? [] : st.body.map((p) => p.text), original: "", samples: [] };
    if (which === "alt") delete o.goal; else if (window.S?.profile?.text && o.profile) o.profile = o.profile.split(window.S.profile.text.trim()).join("(siehe CV)");
    const mine = { use: [], read: [] }, t0 = Date.now(), cache = { get: async (k) => facts.get(k), set: async (k, v) => { facts.set(k, v); } };
    const r = await A[which].compose({ st, o, cache, sample: (p, x) => { jobs.push({ key: JSON.stringify(p).slice(1, -1), use: mine.use, read: mine.read }); return sample(p, { ...x, use: { kind: "letter" } }); } }); await Promise.all(mine.read);
    const use = mine.use.map((u) => ({ m: u.m, in: u.promptTokenCount || 0, out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) })), usd = use.reduce((n, u) => { const k = Object.keys(price).filter((p) => (u.m || "").startsWith(p)).sort((a, b) => b.length - a.length)[0], q = price[k] || [4, 20]; return n + (u.in * q[0] + u.out * q[1]) / 1e6; }, 0);
    const x = { id, which, ms: Date.now() - t0, usd: +usd.toFixed(4), use, text: r.ans?.paragraphs.map((p) => p.text), was: st.body.map((p) => p.text.length), notes: r.notes, log: r.log, plan: r.plan, left: L[which] && A.neu.lint(st, Object.fromEntries((r.ans?.paragraphs || []).map((p) => [p.n, p.text])), { facts: [], ...o, goal: c.o.goal }) };
    out.push(x); return x; };
  return { run, out, CASES };
}
