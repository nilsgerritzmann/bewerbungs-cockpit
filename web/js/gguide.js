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
function screenWarning() {
  const m = el("div", "ggm"); m.setAttribute("aria-hidden", "true");
  const acts = el("div", "ggacts"); acts.append(el("span", "gglink ggtarget", "Advanced"), el("span", "ggpill ggdim", "Back to safety"));
  m.append(top("Sign in with Google"), el("div", "ggh", "Google hasn't verified this app"), bar("92%"), bar("78%"), acts, el("div", "gglink ggtarget", "Go to Bewerbungs-Cockpit (unsafe)"));
  return m;
}
function screenAllow() {
  const m = el("div", "ggm"); m.setAttribute("aria-hidden", "true");
  const r = (t) => { const d = el("div", "ggck"); d.append(check(), el("span", null, t)); return d; };
  const all = r("Select all"); all.classList.add("ggtarget", "ggall");
  const acts = el("div", "ggacts"); acts.append(el("span", "ggghost", "Cancel"), el("span", "ggpill ggtarget", "Continue"));
  m.append(top("Sign in with Google"), el("div", "ggh", "Select what to allow"), all, r("Calendar events"), r("Read your emails"), r("Files of this app in Drive"), acts);
  return m;
}

const NAMES = { calendar: "Calendar", gmail: "Gmail", docs: "Google Docs" };
export const googleMissing = (status, parts = Object.keys(NAMES)) => parts.filter((k) => !status[k]).map((k) => NAMES[k]);
const names = (list) => (list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list[0]);
export const missingText = (list) => names(list) + (list.length > 1 ? " are" : " is") + " not connected. Connect again and tick every box at Google.";

/** What each service does, for the status list. */
export const GOOGLE_ITEMS = [
  ["calendar", "Calendar", "Shows your day, creates and moves interview events"],
  ["gmail", "Gmail", "Reads application mails for suggestions, creates drafts, never sends"],
  ["docs", "Google Docs", "Creates a folder, cover letter and PDF per application, sees only its own files"],
];
export const googleButton = (status) => (Object.keys(NAMES).some((k) => status[k]) ? "Reconnect Google" : "Connect Google");

/** Text above the connect button, depending on what is already connected. */
export function googleLead(status) {
  const miss = googleMissing(status);
  if (!miss.length) return "Calendar, Gmail and Google Docs are connected. If one stops loading, reconnect here.";
  if (miss.length === 3) return "One sign in connects Calendar, Gmail and Google Docs. You do this once.";
  return names(miss) + (miss.length > 1 ? " are" : " is") + " still missing. Connect again and tick every box at Google.";
}

export function googleGuide() {
  const wrap = el("div", "gg");
  const intro = el("p", "note", "After the click Google shows these three screens in your language. The warning is normal, Google shows it for every app it has not reviewed.");
  const grid = el("div", "ggrid");
  [[1, screenAccount(), "Pick your account", "Use the Google account with your job mails and calendar."], [2, screenWarning(), "Click Advanced, then Go to", "Bewerbungs-Cockpit is the name of this app at Google. The big button goes back."], [3, screenAllow(), "Tick Select all", "Every box needs a tick, else that service stays off. Then click Continue and you return here."]].forEach(([n, mock, h, t]) => {
    const tile = el("div", "ggt"); const cap = el("div", "ggc"); cap.append(el("div", "ggct", h), el("div", "ggcd", t));
    tile.append(el("span", "ggn", String(n)), mock, cap); grid.append(tile);
  });
  wrap.append(intro, grid);
  return wrap;
}
