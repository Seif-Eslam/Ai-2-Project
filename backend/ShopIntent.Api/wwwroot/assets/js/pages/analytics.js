import { api } from "../api.js";
import { bars, groupedBars, hbars, legend, lines, PALETTE, roc } from "../charts.js";
import { $, $$, fmt, html, icon, raw } from "../ui.js";
import { cached } from "../store.js";

const VT = { New_Visitor: "#16a34a", Other: "#f59e0b", Returning_Visitor: "#5046e5" };

// ------------------------------------------------------------------ behavior insights
export async function insights(el, ctx) {
  let d;
  try {
    d = await api("/api/insights/behavior");
  } catch (e) {
    if (e?.status === 404) {
      if (!ctx.isCurrent()) return;
      el.innerHTML = html`<div class="card empty"><h2>No behavior insights yet</h2><p class="mt">Upload a CSV file of visitor sessions to analyze your store's conversion patterns.</p><a class="btn primary mt" href="#/upload">${icon.upload(15)} Upload CSV</a></div>`;
      return;
    }
    throw e;
  }
  if (!ctx.isCurrent()) return;
  const m = d.byMonth, v = d.byVisitorType;
  const peakIdx = m.rate.length ? m.rate.indexOf(Math.max(...m.rate)) : -1;
  const peak = peakIdx >= 0 ? m.labels[peakIdx] : "—";
  const peakRate = peakIdx >= 0 ? m.rate[peakIdx] : 0;
  const pvLift = d.byPageValues && (d.byPageValues.rate[0] > 0 || d.byPageValues.rate[1] > 0)
    ? `${(d.byPageValues.rate[1] / Math.max(d.byPageValues.rate[0], 0.001)).toFixed(1)}×`
    : "—";
  el.innerHTML = html`
    <div class="page-head"><div><h1>Behavior insights</h1><p>What your uploaded sessions (${fmt.int(d.totals.sessions)} sessions, ${fmt.pct(d.totals.purchaseRate)} predicted to buy) show about who buys.</p></div></div>
    <div class="grid g4">
      <div class="card kpi"><div class="label">Sessions analysed</div><div class="value">${fmt.int(d.totals.sessions)}</div></div>
      <div class="card kpi"><div class="label">Predicted buyer rate</div><div class="value">${fmt.pct(d.totals.purchaseRate)}</div><div class="sub">${fmt.int(d.totals.buyers)} predicted buyers</div></div>
      <div class="card kpi"><div class="label">Best converting month</div><div class="value">${peak}</div><div class="sub">${fmt.pct(peakRate)} buyer rate</div></div>
      ${d.byPageValues
        ? html`<div class="card kpi"><div class="label">Page value effect</div><div class="value">${pvLift}</div><div class="sub">buy rate when PageValues &gt; 0</div></div>`
        : html`<div class="card kpi"><div class="label">Weekend buyer rate</div><div class="value">${fmt.pct(d.byWeekend.rate[1])}</div><div class="sub">vs ${fmt.pct(d.byWeekend.rate[0])} weekday</div></div>`}
    </div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><div><h2>Traffic & conversion by month</h2><p>Bars: sessions · line: predicted buyer rate</p></div></div>
        ${raw(bars({ labels: m.labels, values: m.sessions, line: m.rate, lineName: "Buyer rate", name: "Sessions", width: 560 }))}
        <p class="muted small mt">Monthly session volume and predicted buyer rate across your uploaded CSV.</p></div>
      <div class="card"><div class="card-head"><div><h2>Buyer rate by visitor type and month</h2></div></div>
        ${raw(groupedBars({ labels: d.byMonthVisitor.labels, series: Object.entries(d.byMonthVisitor.series).map(([k, vals]) => ({ name: k.replace("_", " "), values: vals, color: VT[k] || PALETTE[0] })), width: 560 }))}
        ${raw(legend(Object.keys(d.byMonthVisitor.series).map((k) => ({ label: k.replace("_", " "), color: VT[k] || PALETTE[0] }))))}</div>
      <div class="card"><div class="card-head"><div><h2>Visitor type</h2><p>Session share and predicted buyer rate by visitor segment</p></div></div>
        ${raw(bars({ labels: v.labels.map((x) => x.replace("_", " ")), values: v.rate, fmtV: fmt.pct, color: "#16a34a", name: "Buyer rate", height: 240, width: 520 }))}
        <div class="stat-list mt">${v.labels.map((l, i) => html`<div><span>${l.replace("_", " ")}</span><span class="muted num">${fmt.int(v.sessions[i])} sessions (${fmt.pct(v.sessions[i] / Math.max(d.totals.sessions, 1))})</span></div>`)}</div></div>
      <div class="card"><div class="card-head"><div><h2>Closeness to a special day</h2><p>Valentine's Day / Mother's Day proximity</p></div></div>
        ${raw(lines({ labels: d.bySpecialDay.labels, series: [{ name: "Buyer rate", values: d.bySpecialDay.rate, color: "#5046e5" }], area: true, height: 240, width: 520 }))}
        <p class="muted small mt">Predicted buyer rate grouped by SpecialDay proximity derived from session dates.</p></div>
      <div class="card"><div class="card-head"><div><h2>Weekday vs weekend</h2></div></div>
        ${raw(bars({ labels: d.byWeekend.labels, values: d.byWeekend.rate, fmtV: fmt.pct, color: "#0ea5e9", name: "Buyer rate", height: 220, width: 520 }))}
        <div class="stat-list mt">${d.byWeekend.labels.map((l, i) => html`<div><span>${l}</span><span class="muted num">${fmt.int(d.byWeekend.sessions[i])} sessions</span></div>`)}</div></div>
      ${d.byPageValues ? html`<div class="card"><div class="card-head"><div><h2>Page value</h2><p>Sessions with PageValues = 0 vs &gt; 0</p></div></div>
        ${raw(bars({ labels: d.byPageValues.labels, values: d.byPageValues.rate, fmtV: fmt.pct, color: "#a855f7", name: "Buyer rate", height: 220, width: 520 }))}
        <div class="stat-list mt">${d.byPageValues.labels.map((l, i) => html`<div><span>${l}</span><span class="muted num">${fmt.int(d.byPageValues.sessions[i])} sessions</span></div>`)}</div></div>` : ""}
    </div>`;
}

// ------------------------------------------------------------------ model performance
export async function performance(el, ctx) {
  const d = await cached("/api/models/performance");
  if (!ctx.isCurrent()) return;
  const r = d.results, ms = r.models;
  const best = (k) => Math.max(...ms.map((m) => m.test[k]));
  const cell = (m, k) => html`<td class="r num" style="${m.test[k] === best(k) ? "font-weight:700;color:var(--accent)" : ""}">${fmt.pct(m.test[k])}</td>`;
  el.innerHTML = html`
    <div class="page-head"><div><h1>Model performance</h1><p>Three classifiers trained on ${fmt.int(r.split.train)} sessions, threshold tuned on ${fmt.int(r.split.val)} validation sessions, scored on ${fmt.int(r.split.test)} held-out test sessions (${fmt.int(r.split.testBuyers)} buyers).</p></div></div>
    <div class="card"><div class="card-head"><div><h2>Test-set comparison</h2><p>Best value per metric in bold · model chosen by validation F1</p></div><span class="tag neutral">Baseline (always "no"): ${fmt.pct(r.baselineAccuracy)} accuracy</span></div>
      <div class="table-wrap"><table><thead><tr><th>Model</th><th class="r">Accuracy</th><th class="r">Precision</th><th class="r">Recall</th><th class="r">F1</th><th class="r">ROC-AUC</th><th class="r">PR-AUC</th><th class="r">Threshold</th><th class="r">Val F1</th></tr></thead><tbody>
      ${ms.map((m) => html`<tr><td><b>${m.name}</b> ${m.isBest ? html`<span class="tag accent">Best · active</span>` : ""}</td>
        ${cell(m, "accuracy")}${cell(m, "precision")}${cell(m, "recall")}${cell(m, "f1")}${cell(m, "rocAuc")}${cell(m, "prAuc")}
        <td class="r num">${fmt.pct(m.threshold)}</td><td class="r num">${fmt.pct(m.valF1)}</td></tr>`)}
      </tbody></table></div></div>
    <div class="grid g3 mt">
      <div class="card"><div class="card-head"><div><h2>ROC curves</h2><p>Test set · higher & further left is better</p></div></div>
        ${raw(roc({ models: d.roc.models }))}
        ${raw(legend(d.roc.models.map((m, i) => ({ label: `${m.name} (AUC ${m.auc.toFixed(3)})`, color: PALETTE[i] }))))}</div>
      <div class="card"><div class="card-head"><div><h2>Confusion matrix</h2><p id="cm-sub"></p></div>
        <select class="input" id="cm-model" style="width:auto;height:32px">${d.confusion.models.map((m) => html`<option ${m.name === r.best ? "selected" : ""}>${m.name}</option>`)}</select></div>
        <div id="cm"></div></div>
      <div class="card"><div class="card-head"><div><h2>How to read this</h2></div></div>
        <div class="stat-list" style="font-size:13px;line-height:1.5;display:block">
          <p><b>Accuracy</b> alone is misleading: only ~15% of visitors buy, so always saying "no" already scores ${fmt.pct(r.baselineAccuracy)}.</p>
          <p class="mt"><b>Recall</b>: of the real buyers, how many we caught. <b>Precision</b>: of those we flagged, how many really bought.</p>
          <p class="mt"><b>F1</b> balances both; each model's decision threshold is tuned on the validation set to maximise F1 instead of the default 50%.</p>
          <p class="mt"><b>ROC-AUC</b> measures ranking quality over all thresholds (1.0 = perfect, 0.5 = random).</p></div></div>
    </div>`;
  const drawCM = () => {
    const c = d.confusion.models.find((x) => x.name === $("#cm-model", el).value);
    const n = c.tn + c.fp + c.fn + c.tp;
    $("#cm-sub", el).textContent = `${c.name} at threshold ${fmt.pct(c.threshold)}`;
    $("#cm", el).innerHTML = html`<div class="cm"><div></div><div class="hdr">Predicted buy</div><div class="hdr">Predicted no</div>
      <div class="hdr">Actual buy</div><div class="cell" style="background:var(--green-soft)"><b>${fmt.int(c.tp)}</b>true positive</div><div class="cell" style="background:var(--red-soft)"><b>${fmt.int(c.fn)}</b>false negative</div>
      <div class="hdr">Actual no</div><div class="cell" style="background:var(--amber-soft)"><b>${fmt.int(c.fp)}</b>false positive</div><div class="cell" style="background:var(--line-2)"><b>${fmt.int(c.tn)}</b>true negative</div></div>
      <p class="muted small mt">Correct: ${fmt.pct((c.tp + c.tn) / n)} of ${fmt.int(n)} test sessions. Caught ${fmt.int(c.tp)} of ${fmt.int(c.tp + c.fn)} buyers.</p>`;
  };
  $("#cm-model", el).addEventListener("change", drawCM);
  drawCM();
}

// ------------------------------------------------------------------ feature importance
const EXPLAIN = {
  HasPageValue: "Did the visitor reach any page with a page value? (engineered flag)",
  PageValues: "Average value of the pages visited before completing a transaction.",
  Month: "Seasonality: November and autumn convert far better than spring.",
  ExitRates: "How often the visited pages were the last page of a session.",
  BounceRates: "How often visitors left right from the landing page.",
  ProductRelated_Duration: "Seconds spent on product pages.",
  ProductRelated: "Number of product pages viewed.",
  TotalDuration: "Total time in the session (engineered).",
  AvgProductTime: "Seconds per product page (engineered).",
  TotalPages: "All pages viewed (engineered).",
  VisitorType: "New, returning or other visitor.",
  TrafficType: "Where the visitor came from (ads, search, direct…).",
};

export async function importance(el, ctx) {
  const d = await cached("/api/models/feature-importance");
  if (!ctx.isCurrent()) return;
  const items = d.items.map((i) => ({ label: i.feature, value: i.importance }));
  el.innerHTML = html`
    <div class="page-head"><div><h1>Feature importance</h1><p>Top ${items.length} inputs of the active ${d.model} model (${d.method}; one-hot columns summed back to their source feature).</p></div></div>
    <div class="grid g-2-1" style="align-items:start">
      <div class="card"><div class="card-head"><div><h2>Normalised importance</h2><p>Share of the model's total importance</p></div></div>${raw(hbars({ items, labelW: 190 }))}</div>
      <div class="card"><div class="card-head"><div><h2>What the top features mean</h2></div></div>
        ${d.items.slice(0, 7).map((i, k) => html`<div class="factor"><span class="arrow neutral">${k + 1}</span><div><b>${i.feature}</b> <span class="muted small">${fmt.pct(i.importance)}</span><br><span class="muted">${EXPLAIN[i.feature] || "Technical / categorical attribute of the session."}</span></div></div>`)}
        <div class="alert info mt">Business takeaway: get visitors to high-value pages (product detail, cart) and keep exit rates low. That is where the purchase decision is made.</div></div>
    </div>`;
}
