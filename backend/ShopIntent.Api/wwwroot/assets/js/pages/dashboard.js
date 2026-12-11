import { api } from "../api.js";
import { bars, donut, legend } from "../charts.js";
import { $, fmt, html, icon, raw } from "../ui.js";
import { batchSel, currentBatch } from "../store.js";

export function batchPicker(list, batch) {
  if (!list || list.length <= 1) return "";
  return html`<select class="input" id="batch-pick" style="width:auto;min-width:240px;height:36px">
    ${list.map((b) => html`<option value="${b.id}" ${b.id === batch.id ? "selected" : ""}>${b.isSample ? "★ " : ""}${b.fileName} · ${fmt.int(b.rowCount)} rows</option>`)}</select>`;
}

export function wirePicker(el, onChange) {
  $("#batch-pick", el)?.addEventListener("change", (e) => { batchSel.set(Number(e.target.value)); onChange(); });
}

export default async function dashboard(el, ctx) {
  const { list, batch } = await currentBatch();
  if (!batch) { el.innerHTML = html`<div class="card empty"><h2>No data yet</h2><p class="mt">Upload a CSV file of visitor sessions to view your store's statistics and charts.</p><a class="btn primary mt" href="#/upload">${icon.upload(15)} Upload CSV</a></div>`; return; }
  const s = await api(`/api/batches/${batch.id}/summary`);
  if (!ctx.isCurrent()) return;
  const t = s.totals, seg = s.segments, m = s.sessionsPerMonth, v = s.byVisitorType;
  const segItems = [
    { label: "High intent", value: seg.high, color: "var(--high)" },
    { label: "Medium intent", value: seg.medium, color: "var(--medium)" },
    { label: "Low intent", value: seg.low, color: "var(--low)" },
  ];
  const kpi = (label, value, sub, ic) => html`<div class="card kpi"><div class="label">${label}<span class="ico">${ic}</span></div><div class="value num">${value}</div><div class="sub">${sub}</div></div>`;
  const hist = s.probabilityHistogram;

  el.innerHTML = html`
    ${batch.isSample ? html`<div class="banner"><span>${icon.info(16)} You're viewing the <b>sample dataset</b> (12,330 real sessions with known outcomes). Upload your own visitor CSV to score your store.</span><a class="btn primary sm" href="#/upload">${icon.upload(15)} Upload CSV</a></div>` : ""}
    <div class="page-head"><div><h1>Overview</h1><p>${batch.fileName} · uploaded ${fmt.date(batch.uploadedAt)} · scored by ${batch.modelName}</p></div>${batchPicker(list, batch)}</div>
    <div class="grid g4">
      ${kpi("Total sessions", fmt.int(t.sessions), html`${t.monthsCount} months of traffic`, icon.users(16))}
      ${kpi("Predicted buyer rate", fmt.pct(t.predictedBuyerRate), t.actualPurchaseRate != null ? html`<span class="tag neutral">actual ${fmt.pct(t.actualPurchaseRate)}</span>` : (t.avgProbability != null ? "avg probability " + fmt.pct(t.avgProbability) : "share predicted to buy"), icon.trend(16))}
      ${kpi("Predicted buyers", fmt.int(t.predictedBuyers), t.actualBuyers != null ? html`<span class="tag neutral">actual ${fmt.int(t.actualBuyers)}</span>` : "high-intent sessions", icon.cart(16))}
      ${kpi("Peak month", m.peak || "—", m.peak ? `${fmt.int(Math.max(...m.sessions))} sessions` : "", icon.calendar(16))}
    </div>
    <div class="grid g3 g-dash mt">
      <div class="card"><div class="card-head"><div><h2>Intent segments</h2><p>High ≥ threshold, Medium ≥ half of it</p></div></div>
        ${raw(donut({ items: segItems, center: fmt.int(t.sessions), sub: "sessions" }))}
        <div class="stat-list mt">${segItems.map((i) => html`<div><span class="legend"><span><i style="background:${i.color}"></i>${i.label}</span></span><b class="num">${fmt.int(i.value)} <span class="muted small">(${fmt.pct(i.value / t.sessions)})</span></b></div>`)}</div>
      </div>
      <div class="card" style="grid-column: span 1"><div class="card-head"><div><h2>Sessions per month</h2><p>Bars: sessions · line: predicted buyer rate</p></div></div>
        ${raw(bars({ labels: m.labels, values: m.sessions, line: m.buyerRate, lineName: "Buyer rate", name: "Sessions", height: 270, width: 520 }))}
        ${raw(legend([{ label: "Sessions", color: "#5046e5" }, { label: "Predicted buyer rate", color: "#f59e0b" }]))}
      </div>
      <div class="card quick"><div class="card-head"><div><h2>Quick actions</h2><p>Act on high-intent shoppers</p></div></div>
        <a href="#/results?segment=high">${icon.target(18)}<div><b>Review high-intent sessions</b><small>${fmt.int(seg.high)} visitors likely to buy</small></div></a>
        <a href="#/upload">${icon.upload(18)}<div><b>Score a new CSV</b><small>Up to 10,000 sessions per file</small></div></a>
        <a href="#/single">${icon.user(18)}<div><b>Predict one visit</b><small>Instant probability for a session</small></div></a>
        <a href="#/whatif">${icon.sliders(18)}<div><b>What-if simulator</b><small>See what would change the decision</small></div></a>
      </div>
    </div>
    <div class="grid g3 mt">
      <div class="card"><div class="card-head"><div><h2>Buyer rate by visitor type</h2><p>Share of sessions predicted to buy</p></div></div>
        ${raw(bars({ labels: v.labels.map((l) => l.replace("_", " ")), values: v.buyerRate, fmtV: fmt.pct, color: "#16a34a", name: "Buyer rate", height: 240, width: 380 }))}
        <div class="stat-list mt">${v.labels.map((l, i) => html`<div><span>${l.replace("_", " ")}</span><span class="muted num">${fmt.int(v.sessions[i])} sessions</span></div>`)}</div>
      </div>
      <div class="card"><div class="card-head"><div><h2>Probability distribution</h2><p>How confident the model is across sessions</p></div></div>
        ${hist ? raw(bars({ labels: hist.labels.map((l) => l.split("-")[0]), values: hist.sessions, color: "#0ea5e9", name: "Sessions", height: 240, width: 380 }))
          : raw(bars({ labels: segItems.map((i) => i.label.replace(" intent", "")), values: segItems.map((i) => i.value), color: "#0ea5e9", name: "Sessions", height: 240, width: 380 }))}
        <p class="muted small">${hist ? "Buckets of predicted purchase probability (%). Most visitors browse without buying." : "Session counts grouped by intent segment (High / Medium / Low)."}</p>
      </div>
      <div class="card"><div class="card-head"><div><h2>${s.accuracyOnBatch ? "Prediction vs. actual" : "Class balance"}</h2><p>${s.classBalance.basis === "actual" ? "Ground truth is available for this batch" : "Based on predictions"}</p></div></div>
        ${s.accuracyOnBatch ? html`
          <div class="cm"><div></div><div class="hdr">Predicted buy</div><div class="hdr">Predicted no</div>
            <div class="hdr">Actual buy</div><div class="cell" style="background:var(--green-soft)"><b>${fmt.int(s.accuracyOnBatch.tp)}</b>true pos.</div><div class="cell" style="background:var(--red-soft)"><b>${fmt.int(s.accuracyOnBatch.fn)}</b>missed</div>
            <div class="hdr">Actual no</div><div class="cell" style="background:var(--amber-soft)"><b>${fmt.int(s.accuracyOnBatch.fp)}</b>false alarm</div><div class="cell" style="background:var(--line-2)"><b>${fmt.int(s.accuracyOnBatch.tn)}</b>true neg.</div></div>
          <p class="mt"><span class="tag accent">Accuracy ${fmt.pct(s.accuracyOnBatch.accuracy)}</span> <span class="muted small">on this batch (includes training rows, see Model Performance for held-out test scores)</span></p>`
        : raw(donut({ items: [{ label: "Purchase", value: s.classBalance.purchase, color: "var(--high)" }, { label: "No purchase", value: s.classBalance.noPurchase, color: "#cbd5e1" }], center: fmt.pct(t.predictedBuyerRate), sub: "will buy" }))}
      </div>
    </div>
    ${s.warnings.length ? html`<div class="alert warn mt">${s.warnings.join(" ")}</div>` : ""}`;
  wirePicker(el, () => dashboard(el, ctx));
}
