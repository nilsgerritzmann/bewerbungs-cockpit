// Small charts for the admin page: columns or a line over days, and ranked bars. Plain SVG and HTML, one colour per chart.
// Every value is also in a table for screen readers, and in the tooltip on hover, touch and arrow keys.
const NS = "http://www.w3.org/2000/svg";
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const svg = (tag, attrs, txt) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (txt != null) e.textContent = txt; return e; };
const DAY = 864e5;
const short = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Days without entries become 0. Long ranges are summed up by week. from and rows[].day are UTC dates like 2026-12-24. */
export function fillDays(rows, from, keys) {
  const by = new Map(rows.map((r) => [r.day, r])), end = Date.parse(new Date().toISOString().slice(0, 10)), out = [];
  const start = Date.parse(from || rows[0]?.day || new Date(end).toISOString().slice(0, 10)), n = Math.round((end - start) / DAY) + 1, size = n > 62 ? 7 : 1;
  for (let i = 0; i < n; i++) {
    const d = new Date(start + i * DAY), r = by.get(d.toISOString().slice(0, 10));
    if (i % size === 0) out.push({ label: short(d), ...Object.fromEntries(keys.map((k) => [k, 0])) });
    const o = out.at(-1); for (const k of keys) o[k] += Number(r?.[k]) || 0;
    if (size > 1 && i % size) o.label = o.label.split(" to ")[0] + " to " + short(d);
  }
  return { points: out, unit: size > 1 ? "week" : "day" };
}

/** Round axis end and two to four steps. whole: counts have no half steps. */
export function scale(max, whole) {
  if (!(max > 0)) return whole ? [0, 1] : [0];
  const p = 10 ** Math.floor(Math.log10(max / 3)), step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => max / s <= 4 && (!whole || Number.isInteger(s))) || Math.max(1, Math.ceil(max / 3));
  const out = [0]; while (out.at(-1) < max - step * 1e-9) out.push(Number((out.length * step).toPrecision(6))); return out;
}

function hiddenTable(title, heads, rows) {
  const box = el("div", "chsr"), t = el("table"), h = el("tr"); box.append(t); t.append(el("caption", null, title)); heads.forEach((x) => h.append(el("th", null, x))); t.append(h);
  for (const r of rows) { const tr = el("tr"); r.forEach((x) => tr.append(el("td", null, x))); t.append(tr); }
  return box;
}
function card(title, note) { const c = el("figure", "chcard"), h = el("figcaption", "chhead"); h.append(el("span", "chtitle", title), el("span", "note", note)); c.append(h); return c; }

/** Values over time. o: { title, note, points: [{ label }], key, fmt, line, whole, bad, name } */
export function timeChart({ title, note, points, key, fmt, line, whole, bad, name }) {
  const c = card(title, note), box = el("div", "chplot"), tip = el("div", "chtip"); tip.hidden = true; box.tabIndex = 0; box.setAttribute("role", "group");
  box.setAttribute("aria-label", title + ". Use the arrow keys to read single values");
  const vals = points.map((p) => Number(p[key]) || 0), max = Math.max(...vals);
  c.append(box);
  if (!max) { box.removeAttribute("tabindex"); box.removeAttribute("role"); box.removeAttribute("aria-label"); box.classList.add("chnone"); box.append(el("span", "note", "Nothing in this period")); return c; }
  c.append(hiddenTable(title, ["Date", name], points.map((p, i) => [p.label, fmt(vals[i])])));
  const ticks = scale(max, whole), top = ticks.at(-1), H = 168, T = 8, B = 24;
  let at = -1, X = () => 0, marks = [], hair, dot, lastW = 0;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const show = (i) => {
    marks[at]?.classList.remove("on"); at = i; tip.hidden = i < 0; if (hair) hair.style.display = dot.style.display = i < 0 ? "none" : "";
    if (i < 0) return;
    marks[i]?.classList.add("on"); const x = X(i);
    if (hair) { hair.setAttribute("x1", x); hair.setAttribute("x2", x); dot.setAttribute("cx", x); dot.setAttribute("cy", y(vals[i])); }
    tip.replaceChildren(el("b", null, fmt(vals[i])), el("span", null, points[i].label));
    tip.style.left = Math.max(tip.offsetWidth / 2, Math.min(lastW - tip.offsetWidth / 2, x)) + "px"; tip.style.top = y(vals[i]) - tip.offsetHeight - 10 + "px";
  };
  const draw = (W) => {
    lastW = W; marks = []; const s = svg("svg", { width: W, height: H, "aria-hidden": "true", class: bad ? "bad" : "" });
    const texts = ticks.map((t) => fmt(t)), L = Math.max(...texts.map((t) => t.length)) * 7.5 + 10, bw = (W - L) / points.length; X = (i) => L + bw * (i + 0.5);
    ticks.forEach((t, i) => { s.append(svg("line", { x1: L, x2: W, y1: y(t), y2: y(t), class: "chgrid" }), svg("text", { x: L - 8, y: y(t) + 4, "text-anchor": "end" }, texts[i])); });
    if (line) {
      const d = vals.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + y(v).toFixed(1)).join("");
      s.append(svg("path", { d: d + `L${X(vals.length - 1)} ${y(0)}L${X(0)} ${y(0)}Z`, class: "charea" }), svg("path", { d, class: "chline" }));
      hair = svg("line", { y1: T, y2: y(0), class: "chhair" }); dot = svg("circle", { r: 5, class: "chdot" }); hair.style.display = dot.style.display = "none"; s.append(hair, dot);
    } else vals.forEach((v, i) => {
      if (!v) return; // an empty day stays empty, also under the pointer
      const w = Math.min(24, Math.max(1, bw - 2)), x = X(i) - w / 2, h = Math.max(1, y(0) - y(v)), r = Math.min(4, w / 2, h), t = y(0) - h;
      marks[i] = svg("path", { d: `M${x} ${y(0)}V${t + r}Q${x} ${t} ${x + r} ${t}H${x + w - r}Q${x + w} ${t} ${x + w} ${t + r}V${y(0)}Z`, class: "chcol" }); s.append(marks[i]);
    });
    // first, middle and last date, the outer ones aligned to the edges
    const n = points.length, lab = (i, a, x) => s.append(svg("text", { x, y: H - 4, "text-anchor": a }, points[i].label.split(" to ")[0]));
    if (n === 1) lab(0, "middle", X(0)); else { lab(0, "start", L); lab(n - 1, "end", W); if (n > 6 && W > 320) lab(Math.floor((n - 1) / 2), "middle", X(Math.floor((n - 1) / 2))); }
    box.replaceChildren(s, tip); show(-1);
  };
  const near = (e) => { const r = box.getBoundingClientRect(), n = points.length, a = X(0), b = n > 1 ? X(1) - a : 1; show(Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - a) / b)))); };
  box.onpointermove = near; box.onpointerdown = near; box.onpointerleave = () => show(-1); box.onblur = () => show(-1);
  box.onfocus = () => { if (box.matches(":focus-visible")) show(points.length - 1); };
  box.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; e.preventDefault(); show(Math.max(0, Math.min(points.length - 1, (at < 0 ? points.length - 1 : at) + d))); };
  new ResizeObserver(([e]) => { const w = Math.floor(e.contentRect.width); if (w && w !== lastW) draw(w); }).observe(box);
  return c;
}

/** Bars with the value at the end. rows: [{ name, value, sub }] */
export function barChart({ title, note, rows, fmt, max = Math.max(0, ...rows.map((r) => r.value)) }) {
  const c = card(title, note);
  if (!max) { const n = el("div", "chplot chnone"); n.append(el("span", "note", "Nothing in this period")); c.append(n); return c; }
  const l = el("ul", "chbars");
  for (const r of rows) {
    const li = el("li"), h = el("div", "chbh"), nm = el("span", "chbn", r.name), track = el("div", "chtrack"), b = el("div", "chbar");
    if (r.sub) nm.append(el("span", "note", r.sub));
    h.append(nm, el("span", "chbv", fmt(r.value))); b.style.width = (r.value / max) * 100 + "%"; if (!r.value) b.hidden = true;
    track.append(b); li.append(h, track); l.append(li);
  }
  c.append(l); return c;
}
export const chartGrid = (...k) => { const g = el("div", "chgridbox"); g.append(...k); return g; };
