// Small picture guide for the Google connection: three redrawn Google screens with the click target marked.
// No real data on them. Used in setup and in the settings.
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const G = '<svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.400-4.8 2.300-8.400 2.300-6.300 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
const bar = (w) => { const b = el("span", "ggbar"); b.style.width = w; return b; };
const top = (t) => { const h = el("div", "ggtop"); const g = el("span"); g.innerHTML = G; h.append(g, el("span", null, t)); return h; };
const check = () => { const c = el("span", "ggchk"); c.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'; return c; };

function screenAccount() {
  const m = el("div", "ggm"); m.setAttribute("aria-hidden", "true");
  const acc = el("div", "ggacc ggtarget"); acc.append(el("span", "ggav", "A"), (() => { const d = el("div"); d.append(el("div", "ggb", "Your name"), el("div", "ggs", "you@gmail.com")); return d; })());
  const other = el("div", "ggacc"); other.append(el("span", "ggav ggav2", "+"), el("div", "ggb", "Use another account"));
  m.append(top("Sign in with Google"), el("div", "ggh", "Choose an account"), acc, other);
  return m;
}
// Google shows the address of our server here, not the app name (seen on the real screen, 23.12.2026)
const HOST = "ntunbjyfpvtfbyzttvog.supabase.co";
const ALERT = '<svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true"><path fill="#b3261e" d="M12 0l12 22H0z"/><path stroke="#fff" stroke-width="2.4" d="M12 8v7M12 17v2.4"/></svg>';

function screenWarning() {
  const m = el("div", "ggm"); m.setAttribute("aria-hidden", "true");
  const icon = el("span", "ggalert"); icon.innerHTML = ALERT;
  const link = el("div", "ggurl ggtarget"); const [server, ...domain] = HOST.split(".");
  link.append("Continue to " + server, el("wbr"), "." + domain.join(".") + " (unsafe)"); // wraps before the domain on narrow tiles
  const box = el("div", "ggrisk"); box.append(el("div", null, "Continue only if you understand the risks and trust the developer."), link);
  const acts = el("div", "ggacts"); acts.append(el("span", "ggpill ggdim", "Back to safety"));
  m.append(top("Sign in with Google"), icon, el("div", "ggh", "Google hasn't verified this app"), box, acts);
  return m;
}
function screenAllow() {
  const m = el("div", "ggm"); m.setAttribute("aria-hidden", "true");
  const r = (t) => { const d = el("div", "ggck"); d.append(check(), el("span", null, t)); return d; };
  const boxes = el("div", "ggboxes ggtarget"); boxes.append(r("Calendar"), r("Gmail"), r("Documents"));
  const acts = el("div", "ggacts"); acts.append(el("span", "ggghost", "Cancel"), el("span", "ggpill ggtarget", "Continue"));
  m.append(top("Sign in with Google"), el("div", "ggh", "Select what to allow"), r("Select all"), boxes, acts);
  return m;
}

const NAMES = { calendar: "Calendar", gmail: "Gmail", drafts: "Gmail drafts", docs: "Google Docs" };
export const googleMissing = (status, parts) => parts.filter((k) => !status[k]).map((k) => NAMES[k]);
const names = (list) => (list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list[0]);
export const missingText = (list) => names(list) + (list.length > 1 ? " are" : " is") + " not connected. Connect again and tick every box at Google.";

/** What each service does, for the list with the switches. */
const GOOGLE_ITEMS = [
  ["calendar", "Calendar", "Shows your day and saves the changes you make here. Only calendars you own"],
  ["gmail", "Gmail", "Finds replies to your applications. The assistant can search all your mails, but only if you ask it to. Never sends, changes or deletes mails"],
  ["drafts", "Gmail drafts", "Lets the assistant save drafts. The app asks when you first need it"],
  ["docs", "Google Docs", "Creates a folder, cover letter and PDF per application. Sees only its own files"],
];

/** One switch per service and one button for all of them. rows go into a list, paint(status) shows a new state. */
export function googlePicker(status, onChange) {
  const sw = {}; let st = status;
  const rows = GOOGLE_ITEMS.map(([k, name, desc]) => {
    const r = el("label", "strow"), tx = el("div", "strt"), end = el("div", "stend");
    const i = sw[k] = el("input", "stsw"); i.type = "checkbox"; i.setAttribute("role", "switch"); i.setAttribute("aria-label", name); i.onchange = () => onChange();
    tx.append(el("div", "stt", name), el("div", "note", desc)); end.append(i); r.append(tx, end); return r;
  });
  const keys = Object.keys(sw), any = () => keys.some((k) => st[k]);
  const parts = () => keys.filter((k) => sw[k].checked);
  const changed = () => keys.some((k) => sw[k].checked !== !!st[k]);
  const paint = (next) => { st = next; for (const k of keys) { sw[k].checked = any() ? !!st[k] : k !== "drafts"; } };
  paint(status);
  return {
    rows, parts, paint,
    /** label, whether the button matters now, and the text above it */
    view() {
      const p = parts(), dropped = keys.filter((k) => st[k] && !sw[k].checked);
      if (!any()) return { label: "Connect Google", pri: true, off: !p.length, lead: p.length ? "Choose what you want to connect. One sign in at Google is enough." : "Switch on at least one service to connect Google." };
      if (!p.length) return { label: "Update Google", pri: false, off: true, lead: "To remove all services, choose Disconnect Google in the menu at the top." };
      if (changed()) return { label: "Update Google", pri: true, off: false, lead: dropped.length ? "Google removes the old access and asks once more for the services that stay on." : "Google asks once more for the services that are switched on." };
      const on = keys.filter((k) => st[k]).map((k) => NAMES[k]);
      return { label: "Reconnect Google", pri: false, off: false, lead: st.wide ? "The app now needs less access. Switch off what you do not use and reconnect once to give up the rest." : names(on) + (on.length > 1 ? " are" : " is") + " connected. If something stops loading, reconnect here." };
    },
  };
}

/** What the app reads and what it leaves alone, in plain words. */
export function googlePrivacy() {
  const d = el("details", "stdet"), ul = el("ul", "stsl");
  [
    "The automatic check asks Gmail only for mails that name a company on your board or confirm an application. Other mails are not loaded.",
    "The text of these mails goes to Gemini with your own key, to sum them up and suggest the next step.",
    "If you ask the assistant about your mails, it can search your whole mailbox. It shows up in the list of opened mails.",
    "The app never sends mails. Drafts wait in Gmail until you send them.",
    "Google has no smaller permission for Gmail, so its screen speaks of all your mails, and with drafts also of sending. The limits above are built into the app.",
    "Without Gmail everything else works. You then move jobs forward yourself.",
  ].forEach((t) => ul.append(el("li", null, t)));
  const a = el("a", null, "Privacy policy"); a.href = "privacy.html"; a.target = "_blank"; a.rel = "noopener noreferrer";
  const b = el("a", null, "Google account"); b.href = "https://myaccount.google.com/permissions"; b.target = "_blank"; b.rel = "noopener noreferrer";
  const p = el("p", "note stlead"); p.append("You can also remove the app in your ", b, ". More in the ", a, ".");
  d.append(el("summary", null, "What the app reads"), ul, p); return d;
}

export function googleGuide() {
  const wrap = el("div", "gg");
  const intro = el("p", "note", "After the click Google shows these three screens in your language. The warning is normal, Google shows it for every app it has not reviewed.");
  const grid = el("div", "ggrid");
  [[1, screenAccount(), "Pick your account", "Use the Google account with your job mails and calendar."], [2, screenWarning(), "Click the link in the red box", "It starts with Continue to. The long address is the server of this app. The blue button goes back."], [3, screenAllow(), "Tick every box", "Google lists only what you switched on here. Select all does it in one click. Then click Continue."]].forEach(([n, mock, h, t]) => {
    const tile = el("div", "ggt"); const cap = el("div", "ggc"); cap.append(el("div", "ggct", h), el("div", "ggcd", t));
    tile.append(el("span", "ggn", String(n)), mock, cap); grid.append(tile);
  });
  wrap.append(intro, grid);
  return wrap;
}
