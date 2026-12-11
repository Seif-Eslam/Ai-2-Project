import { api, download } from "../api.js";
import { $, $$, debounce, errorText, fmt, html, icon, segColor, toast } from "../ui.js";
import { currentBatch } from "../store.js";
import { batchPicker, wirePicker } from "./dashboard.js";

export default async function results(el, ctx) {
  const { list, batch } = await currentBatch();
  if (!batch) { el.innerHTML = html`<div class="card empty"><h2>No results yet</h2><p class="mt">Upload a CSV file to score visitor sessions and view predictions.</p><a class="btn primary mt" href="#/upload">${icon.upload(15)} Upload CSV</a></div>`; return; }
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const st = { page: 1, pageSize: 25, prediction: "all", segment: params.get("segment") || "all", q: "", sort: "probability_desc" };
  const sum = await api(`/api/batches/${batch.id}/summary`);
  if (!ctx.isCurrent()) return;
  const t = sum.totals;

  el.innerHTML = html`
    <div class="page-head"><div><h1>Prediction results</h1><p>${batch.fileName} · threshold ${fmt.pct(batch.threshold)} · ${batch.modelName}</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${batchPicker(list, batch)}<button class="btn primary" id="export">${icon.download(16)} Export CSV</button></div></div>
    <div class="grid g4">
      <div class="card kpi"><div class="label">Sessions scored</div><div class="value num">${fmt.int(t.sessions)}</div></div>
      <div class="card kpi"><div class="label">Will buy</div><div class="value num" style="color:var(--green)">${fmt.int(t.predictedBuyers)}</div><div class="sub">${fmt.pct(t.predictedBuyerRate)} of sessions</div></div>
      <div class="card kpi"><div class="label">Medium intent</div><div class="value num" style="color:var(--amber)">${fmt.int(sum.segments.medium)}</div><div class="sub">worth a nudge (coupon, reminder)</div></div>
      <div class="card kpi"><div class="label">Average probability</div><div class="value num">${fmt.pct(t.avgProbability)}</div>${t.actualPurchaseRate != null ? html`<div class="sub">actual buy rate ${fmt.pct(t.actualPurchaseRate)}</div>` : ""}</div>
    </div>
    <div class="card mt">
      <div class="toolbar">
        <div class="seg" id="pred">${[["all", "All"], ["buy", "Will buy"], ["nobuy", "Won't buy"]].map(([k, l]) => html`<button data-v="${k}" class="${st.prediction === k ? "on" : ""}">${l}</button>`)}</div>
        <select class="input" id="segment" aria-label="Segment">${[["all", "All segments"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]].map(([k, l]) => html`<option value="${k}" ${st.segment === k ? "selected" : ""}>${l}</option>`)}</select>
        <select class="input" id="sort" aria-label="Sort"><option value="probability_desc">Highest probability</option><option value="probability_asc">Lowest probability</option><option value="session">Session order</option></select>
        <input class="input" id="q" placeholder="Search session id…" style="min-width:200px">
        <span class="muted small" id="count" style="margin-left:auto"></span>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Session</th><th>Purchase probability</th><th>Prediction</th><th>Segment</th><th>Month</th><th>Visitor type</th>${t.actualBuyers != null ? html`<th>Actual</th>` : ""}${!batch.isSample ? html`<th>Date</th>` : ""}</tr></thead><tbody id="rows"></tbody></table></div>
      <div class="pager"><span id="pinfo"></span><div class="pages" id="pages"></div></div>
    </div>`;

  async function load() {
    const qs = new URLSearchParams({ ...st, q: st.q || "" });
    $("#rows", el).style.opacity = .5;
    try {
      const r = await api(`/api/batches/${batch.id}/sessions?${qs}`);
      if (!ctx.isCurrent()) return;
      $("#rows", el).style.opacity = 1;
      $("#count", el).textContent = `${fmt.int(r.total)} sessions`;
      $("#rows", el).innerHTML = r.items.length ? html`${r.items.map((s) => html`<tr>
        <td><b>${s.sessionId}</b></td>
        <td><div class="probbar"><div class="track"><div class="fill" style="width:${(s.probability * 100).toFixed(1)}%;background:${segColor(s.segment)}"></div></div><b>${fmt.pct(s.probability)}</b></div></td>
        <td><span class="tag ${s.willBuy ? "buy" : "nobuy"}">${s.willBuy ? "Will Buy" : "Won't Buy"}</span></td>
        <td><span class="tag ${s.segment.toLowerCase()}">${s.segment}</span></td>
        <td>${s.month}</td><td>${s.visitorType.replace("_", " ")}</td>
        ${t.actualBuyers != null ? html`<td>${s.actual == null ? "—" : html`<span class="tag ${s.actual === s.willBuy ? "neutral" : "medium"}" data-tip="${s.actual === s.willBuy ? "Prediction correct" : "Prediction wrong"}">${s.actual ? "Bought" : "Left"}</span>`}</td>` : ""}
        ${!batch.isSample ? html`<td>${s.date ? s.date.slice(0, 10) : "—"}</td>` : ""}</tr>`)}`
        : html`<tr><td colspan="8" class="empty">No sessions match these filters.</td></tr>`;
      const from = (r.page - 1) * r.pageSize + 1;
      $("#pinfo", el).textContent = r.total ? `Showing ${fmt.int(from)}–${fmt.int(Math.min(from + r.pageSize - 1, r.total))} of ${fmt.int(r.total)}` : "";
      const pages = [1, r.page - 1, r.page, r.page + 1, r.totalPages].filter((p, i, a) => p >= 1 && p <= r.totalPages && a.indexOf(p) === i).sort((a, b) => a - b);
      $("#pages", el).innerHTML = html`<button data-p="${r.page - 1}" ${r.page <= 1 ? "disabled" : ""} aria-label="Previous">‹</button>
        ${pages.map((p, i) => html`${i && p - pages[i - 1] > 1 ? html`<span style="padding:6px 2px">…</span>` : ""}<button data-p="${p}" class="${p === r.page ? "on" : ""}">${p}</button>`)}
        <button data-p="${r.page + 1}" ${r.page >= r.totalPages ? "disabled" : ""} aria-label="Next">›</button>`;
      $$("#pages button", el).forEach((b) => b.addEventListener("click", () => { st.page = Number(b.dataset.p); load(); }));
    } catch (e) { toast(errorText(e), "error"); }
  }

  $$("#pred button", el).forEach((b) => b.addEventListener("click", () => {
    $$("#pred button", el).forEach((x) => x.classList.toggle("on", x === b)); st.prediction = b.dataset.v; st.page = 1; load();
  }));
  $("#segment", el).addEventListener("change", (e) => { st.segment = e.target.value; st.page = 1; load(); });
  $("#sort", el).addEventListener("change", (e) => { st.sort = e.target.value; st.page = 1; load(); });
  $("#q", el).addEventListener("input", debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300));
  $("#export", el).addEventListener("click", () => download(`/api/batches/${batch.id}/export`, `shopintent_results_${batch.id}.csv`).catch((e) => toast(errorText(e), "error")));
  wirePicker(el, () => results(el, ctx));
  load();
}
