// App shell + hash router.
import { api, session } from "./api.js";
import * as auth from "./auth.js";
import { $, $$, html, icon, toast } from "./ui.js";
import { cached } from "./store.js";
import dashboard from "./pages/dashboard.js";
import upload from "./pages/upload.js";
import results from "./pages/results.js";
import { single, whatif } from "./pages/predict.js";
import { insights, performance, importance } from "./pages/analytics.js";
import data from "./pages/data.js";

const PAGES = {
  dashboard: { title: "Dashboard", icon: icon.home, render: dashboard, group: "Overview" },
  upload: { title: "Upload & Predict", icon: icon.upload, render: upload, group: "Overview" },
  results: { title: "Results", icon: icon.table, render: results, group: "Overview" },
  single: { title: "Single Visit", icon: icon.user, render: single, group: "Predict" },
  whatif: { title: "What-If Simulator", icon: icon.sliders, render: whatif, group: "Predict" },
  insights: { title: "Behavior Insights", icon: icon.chart, render: insights, group: "Analytics" },
  performance: { title: "Model Performance", icon: icon.target, render: performance, group: "Analytics" },
  importance: { title: "Feature Importance", icon: icon.bars, render: importance, group: "Analytics" },
  data: { title: "Data Samples & Template", icon: icon.file, render: data, group: "Analytics" },
};
const AUTH = { login: auth.login, register: auth.register, forgot: auth.forgot, verify: auth.verify, reset: auth.reset };

const root = document.getElementById("app");
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
let user = null;

function shell() {
  const groups = [...new Set(Object.values(PAGES).map((p) => p.group))];
  const initials = (user.fullName || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  root.innerHTML = html`
    <div class="shell">
      <aside class="side">
        <div class="brand"><div class="logo">${icon.bag(18)}</div><div><b>ShopIntent</b><small>Purchase Intelligence</small></div></div>
        <nav class="nav">${groups.map((g) => html`<div class="group">${g}</div>${Object.entries(PAGES).filter(([, p]) => p.group === g)
          .map(([k, p]) => html`<a href="#/${k}" data-page="${k}">${p.icon(17)}${p.title}</a>`)}`)}</nav>
        <div class="side-user"><div class="avatar">${initials}</div><div class="who"><b>${user.fullName}</b><small>${user.storeName}</small></div>
          <button class="btn ghost sm" id="logout" data-tip="Sign out" aria-label="Sign out">${icon.logout(17)}</button></div>
      </aside>
      <div class="main">
        <header class="topbar"><div style="display:flex;align-items:center;gap:10px"><button class="btn ghost sm menu-btn" id="menu" aria-label="Menu">${icon.menu(18)}</button><h1 id="title"></h1></div>
          <div class="right"><span class="pill" id="model-pill"><span class="dot"></span>Loading model…</span></div></header>
        <main class="content" id="page"></main>
      </div>
    </div>`;
  $("#logout").addEventListener("click", logout);
  $("#menu").addEventListener("click", () => $(".side").classList.toggle("open"));
  Promise.all([cached("/api/meta"), startupHealth.then((h) => h || api("/api/health", { auth: false }))]).then(([m, h]) => {
    const pill = $("#model-pill");
    if (!pill) return;
    pill.classList.toggle("down", h.ml !== "up");
    pill.innerHTML = `<span class="dot"></span>Model: ${m.modelName} · v${m.modelVersion.slice(0, 7)}`;
    pill.dataset.tip = `ML: ${h.ml} · DB: ${h.db}\nThreshold ${(m.threshold * 100).toFixed(1)}%`;
  }).catch(() => { const p = $("#model-pill"); if (p) { p.classList.add("down"); p.innerHTML = '<span class="dot"></span>ML unavailable'; } });
}

async function logout() {
  const s = session.get();
  if (s?.refreshToken) await api("/api/auth/logout", { method: "POST", auth: false, body: { refreshToken: s.refreshToken } }).catch(() => {});
  session.clear(); user = null;
  go("#/login");
}

let renderId = 0;
async function route() {
  const name = (location.hash.replace(/^#\/?/, "").split("?")[0] || "dashboard");
  if (AUTH[name]) {
    if (session.get() && name === "login") return go("#/dashboard");
    user = null;
    document.title = "ShopIntent · Sign in";
    return AUTH[name](root, go);
  }
  if (!session.get()) return go("#/login");
  if (!user) {
    try { user = await api("/api/auth/me"); } catch { session.clear(); return go("#/login"); }
  }
  const page = PAGES[name] || PAGES.dashboard;
  if (!$(".shell")) shell();
  $$(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.page === name));
  $(".side").classList.remove("open");
  $("#title").textContent = page.title;
  document.title = `${page.title} · ShopIntent`;
  const el = $("#page");
  el.innerHTML = '<div class="grid g4">' + '<div class="card skeleton" style="height:110px"></div>'.repeat(4) + '</div><div class="card skeleton mt" style="height:300px"></div>';
  const id = ++renderId;
  try {
    await page.render(el, { go, user, isCurrent: () => id === renderId });
  } catch (e) {
    if (id !== renderId) return;
    el.innerHTML = html`<div class="card empty"><h2>Couldn't load this page</h2><p class="mt">${e.message}</p>
      <button class="btn primary mt" onclick="location.reload()">Try again</button></div>`;
  }
  window.scrollTo(0, 0);
}

const startupHealth = api("/api/health", { auth: false }).catch(() => null);
window.addEventListener("hashchange", route);
window.addEventListener("auth:expired", () => { if (user) { toast("Your session expired. Please sign in again.", "error"); session.clear(); user = null; go("#/login"); } });
route();
