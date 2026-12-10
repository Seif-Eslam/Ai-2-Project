import { api } from "../api.js";
import { gauge } from "../charts.js";
import { $, $$, busy, debounce, errorText, fmt, html, icon, raw, toast } from "../ui.js";
import { cached, lastVisit } from "../store.js";

const today = () => new Date().toISOString().slice(0, 10);

const FIELDS = [
  // key, label, step, hint, required
  ["productRelated", "Product pages viewed", 1, "How many product pages the visitor opened", true],
  ["productRelated_Duration", "Product time (sec)", 1, "Total seconds on product pages", true],
  ["pageValues", "Page value", 0.1, "Avg. value of pages visited before a purchase (Google Analytics). 0 = never reached valuable pages", true],
  ["bounceRates", "Bounce rate (0–1)", 0.001, "Share of visits that left from the entry page", true],
  ["exitRates", "Exit rate (0–1)", 0.001, "Share of page views that were the last of the session", true],
];
const OPTIONAL = [
  ["administrative", "Administrative pages", 1], ["administrative_Duration", "Administrative time (sec)", 1],
  ["informational", "Informational pages", 1], ["informational_Duration", "Informational time (sec)", 1],
  ["specialDay", "Special day (0–1, empty = from date)", 0.2], ["operatingSystems", "Operating system code", 1],
  ["browser", "Browser code", 1], ["region", "Region code", 1], ["trafficType", "Traffic type code", 1],
];

async function defaultVisit() {
  const d = (await cached("/api/reference/defaults")).defaults;
  return { date: today(), visitorType: "Returning_Visitor", productRelated: Math.round(d.ProductRelated),
    productRelated_Duration: Math.round(d.ProductRelated_Duration), bounceRates: +d.BounceRates.toFixed(4),
    exitRates: +d.ExitRates.toFixed(4), pageValues: 0 };
}

function readForm(f) {
  const v = { date: f.date.value, visitorType: f.visitorType.value };
  [...FIELDS, ...OPTIONAL].forEach(([k]) => { const x = f[k].value.trim(); if (x !== "") v[k] = Number(x); });
  return v;
}

export function resultCard(p, title = "Prediction") {
  return html`<div class="card gauge-box"><div class="card-head"><h2>${title}</h2><span class="tag ${p.segment.toLowerCase()}">${p.segment} intent</span></div>
    ${raw(gauge({ value: p.probability, threshold: p.threshold }))}
    <div class="decision ${p.willBuy ? "buy" : "nobuy"}">${p.willBuy ? "✓ Will buy" : "✕ Won't buy"}</div>
    <p class="muted small mt">${p.modelName} · threshold ${fmt.pct(p.threshold)} · ${p.month}${p.weekend ? " · weekend" : ""}${p.specialDay ? ` · special day ${p.specialDay}` : ""}</p>
    ${p.warnings.map((w) => html`<div class="alert warn mt" style="text-align:left">${w}</div>`)}</div>`;
}

// --------------------------------------------------------------------- single visit
export async function single(el, ctx) {
  const v = lastVisit.get() || (await defaultVisit());
  if (!ctx.isCurrent()) return;
  const num = ([k, label, step, hint, req]) => html`<label class="field"><span>${label}${req ? "" : raw(' <span class="muted small">optional</span>')}</span>
    <input class="input" type="number" min="0" step="${step}" name="${k}" value="${v[k] ?? ""}" ${req ? "required" : ""} ${hint ? raw(`data-tip="${hint}"`) : ""}></label>`;

  el.innerHTML = html`
    <div class="page-head"><div><h1>Single visit prediction</h1><p>Describe one browsing session and get the purchase probability from all three models.</p></div></div>
    <div class="grid g-1-2" style="align-items:start">
      <form class="card" id="f" novalidate>
        <div class="card-head"><div><h2>Session details</h2><p>Required fields first · optional ones use training medians</p></div></div>
        <div class="row2">
          <label class="field"><span>Visit date</span><input class="input" type="date" name="date" value="${v.date}" required></label>
          <label class="field"><span>Visitor type</span><select class="input" name="visitorType">
            ${["Returning_Visitor", "New_Visitor", "Other"].map((t) => html`<option value="${t}" ${v.visitorType === t ? "selected" : ""}>${t.replace("_", " ")}</option>`)}</select></label>
        </div>
        <div class="row2">${FIELDS.map(num)}</div>
        <details class="adv"><summary>Advanced (optional)</summary><div class="row2">${OPTIONAL.map(num)}</div></details>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn primary" type="submit" style="flex:1">${icon.target(16)} Predict</button>
          <button class="btn" type="button" id="buyer" data-tip="Fill an engaged session">Engaged example</button>
          <button class="btn" type="button" id="reset">Reset</button>
        </div>
        <div class="form-error hidden"></div>
      </form>
      <div id="out"><div class="card empty">${icon.target(28)}<p class="mt">Fill the form and press <b>Predict</b>.</p></div></div>
    </div>`;

  const f = $("#f", el);
  const run = async (btn) => {
    const body = readForm(f);
    busy(btn, true, "Predicting…");
    try {
      const p = await api("/api/predict/single", { method: "POST", body });
      lastVisit.set(body);
      $("#out", el).innerHTML = html`<div class="grid">
        ${resultCard(p)}
        ${Array.isArray(p.models) && p.models.length ? html`<div class="card"><div class="card-head"><div><h2>All models</h2><p>Each model has its own tuned threshold</p></div></div>
          <div class="table-wrap"><table><thead><tr><th>Model</th><th>Probability</th><th class="r">Threshold</th><th>Decision</th></tr></thead><tbody>
          ${p.models.map((m) => html`<tr><td><b>${m.name}</b> ${m.isActive ? html`<span class="tag accent">active</span>` : ""}</td>
            <td><div class="probbar"><div class="track"><div class="fill" style="width:${m.probability * 100}%;background:var(--accent)"></div></div><b>${fmt.pct(m.probability)}</b></div></td>
            <td class="r num">${fmt.pct(m.threshold)}</td><td><span class="tag ${m.willBuy ? "buy" : "nobuy"}">${m.willBuy ? "Will Buy" : "Won't Buy"}</span></td></tr>`)}
          </tbody></table></div></div>` : ""}
        ${Array.isArray(p.factors) && p.factors.length ? html`<div class="card"><div class="card-head"><div><h2>Why?</h2><p>Signals in this session that the data links to buying</p></div><a class="btn sm" href="#/whatif">${icon.sliders(15)} Try what-if</a></div>
          ${p.factors.map((x) => html`<div class="factor"><span class="arrow ${x.impact}">${x.impact === "up" ? "↑" : x.impact === "down" ? "↓" : "•"}</span><div><b>${x.label}</b><br><span class="muted">${x.text}</span></div></div>`)}</div>` : html`<div class="card"><div class="card-head"><div><h2>Explore sensitivity</h2><p>Test how changes in browsing metrics affect the prediction</p></div><a class="btn sm" href="#/whatif">${icon.sliders(15)} Try what-if</a></div></div>`}
      </div>`;
    } catch (e) {
      const box = $(".form-error", f); box.className = "form-error alert error mt"; box.textContent = errorText(e);
    } finally { busy(btn, false); }
  };
  f.addEventListener("submit", (e) => { e.preventDefault(); $(".form-error", f).className = "form-error hidden"; run($("button[type=submit]", f)); });
  $("#reset", el).addEventListener("click", async () => { localStorage.removeItem("shopintent.visit"); single(el, ctx); });
  $("#buyer", el).addEventListener("click", () => {
    Object.entries({ productRelated: 42, productRelated_Duration: 1850, pageValues: 28.5, bounceRates: 0.005, exitRates: 0.018 })
      .forEach(([k, x]) => { f[k].value = x; });
    f.date.value = `${new Date().getFullYear()}-11-20`;
    run($("button[type=submit]", f));
  });
}

// ------------------------------------------------------------------------- what-if
const SLIDERS = [
  ["pageValues", "Page value", 0, 100, 0.5],
  ["productRelated", "Product pages viewed", 0, 200, 1],
  ["productRelated_Duration", "Time on product pages (sec)", 0, 8000, 10],
  ["exitRates", "Exit rate", 0, 0.2, 0.001],
  ["bounceRates", "Bounce rate", 0, 0.2, 0.001],
];

export async function whatif(el, ctx) {
  const base = lastVisit.get() || (await defaultVisit());
  if (!ctx.isCurrent()) return;
  const sim = { ...base };
  const show = (k, x) => (k.endsWith("Rates") ? Number(x).toFixed(3) : fmt.num(x, 1));

  el.innerHTML = html`
    <div class="page-head"><div><h1>What-if simulator</h1><p>Start from a session (your last Single Visit input) and move the sliders to see what would change the model's decision.</p></div>
      <button class="btn" id="reset">${icon.refresh(15)} Reset to baseline</button></div>
    <div class="grid g-1-2" style="align-items:start">
      <div class="card"><div class="card-head"><div><h2>Simulated session</h2><p>Baseline values shown in grey</p></div></div>
        ${SLIDERS.map(([k, label, min, max, step]) => html`<div class="slider"><div class="top"><span>${label}</span><span><b id="v-${k}">${show(k, sim[k])}</b><span class="was">was ${show(k, base[k])}</span></span></div>
          <input type="range" min="${min}" max="${Math.max(max, base[k])}" step="${step}" value="${sim[k]}" data-k="${k}" aria-label="${label}"></div>`)}
        <div class="row2">
          <label class="field"><span>Visitor type</span><select class="input" id="vt">${["Returning_Visitor", "New_Visitor", "Other"].map((t) => html`<option value="${t}" ${sim.visitorType === t ? "selected" : ""}>${t.replace("_", " ")}</option>`)}</select></label>
          <label class="field"><span>Visit date</span><input class="input" type="date" id="dt" value="${sim.date}"></label>
        </div>
      </div>
      <div><div class="grid g2" id="cmp"></div><div class="card mt" id="delta"></div></div>
    </div>`;

  const update = debounce(async () => {
    try {
      const r = await api("/api/predict/whatif", { method: "POST", body: { baseline: base, simulated: sim } });
      if (!ctx.isCurrent()) return;
      $("#cmp", el).innerHTML = html`${resultCard(r.baseline, "Baseline")}${resultCard(r.simulated, "Simulated")}`;
      const up = r.delta >= 0;
      $("#delta", el).innerHTML = html`<div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap">
        <div><div class="muted small">Change in probability</div><div class="delta ${up ? "up" : "down"}">${up ? "+" : ""}${(r.delta * 100).toFixed(1)} pts</div></div>
        <div style="flex:1;min-width:220px">${r.decisionChanged
          ? html`<div class="alert ${r.simulated.willBuy ? "ok" : "error"}" style="margin:0"><b>Decision changed:</b>&nbsp;${r.baseline.willBuy ? "Will buy" : "Won't buy"} → ${r.simulated.willBuy ? "Will buy" : "Won't buy"}</div>`
          : html`<div class="alert info" style="margin:0">Decision unchanged (${r.simulated.willBuy ? "Will buy" : "Won't buy"}). ${r.simulated.willBuy ? "" : "Tip: page value and exit rate move the needle most."}</div>`}</div></div>`;
    } catch (e) { toast(errorText(e), "error"); }
  }, 250);

  $$("input[type=range]", el).forEach((s) => s.addEventListener("input", () => {
    sim[s.dataset.k] = Number(s.value); $(`#v-${s.dataset.k}`, el).textContent = show(s.dataset.k, s.value); update();
  }));
  $("#vt", el).addEventListener("change", (e) => { sim.visitorType = e.target.value; update(); });
  $("#dt", el).addEventListener("change", (e) => { if (e.target.value) { sim.date = e.target.value; update(); } });
  $("#reset", el).addEventListener("click", () => whatif(el, ctx));
  update();
}
