// Small UI toolkit: safe HTML templates, formatting, icons, toasts, tooltips.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);

// html`...` escapes every interpolation except raw() values and arrays of them
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => {
    const one = (x) => (x instanceof Raw ? x.s : x === false || x == null ? "" : esc(x));
    out += (Array.isArray(v) ? v.map(one).join("") : one(v)) + strings[i + 1];
  });
  return raw(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const fmt = {
  int: (n) => (n == null ? "—" : Math.round(n).toLocaleString("en-US")),
  pct: (n, d = 1) => (n == null ? "—" : `${(n * 100).toFixed(d)}%`),
  num: (n, d = 2) => (n == null ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d })),
  date: (s) => (s ? new Date(s).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"),
};

export const segColor = (s) => ({ High: "var(--high)", Medium: "var(--medium)", Low: "var(--low)" })[s] || "var(--faint)";

const I = (d, size = 18) => raw(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`);
export const icon = {
  bag: (s) => I('<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8a3 3 0 0 1 6 0"/>', s),
  home: (s) => I('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>', s),
  upload: (s) => I('<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>', s),
  table: (s) => I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>', s),
  user: (s) => I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', s),
  chart: (s) => I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', s),
  target: (s) => I('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>', s),
  bars: (s) => I('<path d="M4 6h10M4 12h16M4 18h7"/>', s),
  sliders: (s) => I('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>', s),
  file: (s) => I('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>', s),
  logout: (s) => I('<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4M6 12h10"/>', s),
  eye: (s) => I('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', s),
  eyeOff: (s) => I('<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/>', s),
  mail: (s) => I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>', s),
  key: (s) => I('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>', s),
  shield: (s) => I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', s),
  back: (s) => I('<path d="M15 6l-6 6 6 6"/>', s),
  download: (s) => I('<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>', s),
  trash: (s) => I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', s),
  users: (s) => I('<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/><path d="M16 4a3.5 3.5 0 0 1 0 7M22 20a7 7 0 0 0-4-6.3"/>', s),
  trend: (s) => I('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>', s),
  calendar: (s) => I('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', s),
  cart: (s) => I('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h12L22 7H6"/>', s),
  menu: (s) => I('<path d="M4 6h16M4 12h16M4 18h16"/>', s),
  info: (s) => I('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h0"/>', s),
  refresh: (s) => I('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>', s),
};

export function toast(msg, type = "") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById("toasts").append(el);
  setTimeout(() => el.remove(), type === "error" ? 6000 : 4000);
}

export function errorText(e) {
  if (e?.code === "validation_failed" && e.data?.errors) {
    return Object.entries(e.data.errors).map(([k, v]) => `${k}: ${v.join(", ")}`).join("\n");
  }
  if (e?.code === "ml_unavailable") return "The ML service is waking up. Try again in 30–60 seconds.";
  return e?.message || "Something went wrong.";
}

export function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spin"></span>${esc(label || "Working…")}`; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}

// global tooltip for any element with data-tip
const tip = () => document.getElementById("tip");
document.addEventListener("mouseover", (e) => {
  const t = e.target.closest?.("[data-tip]");
  if (!t) { tip()?.classList.remove("on"); return; }
  tip().textContent = t.dataset.tip;
  tip().classList.add("on");
});
document.addEventListener("mousemove", (e) => {
  const el = tip();
  if (el?.classList.contains("on")) { el.style.left = `${e.clientX}px`; el.style.top = `${e.clientY}px`; }
});

export const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
