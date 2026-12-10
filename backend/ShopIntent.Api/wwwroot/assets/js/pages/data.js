import { api, download } from "../api.js";
import { $, errorText, fmt, html, icon, toast } from "../ui.js";
import { cached } from "../store.js";

export default async function data(el, ctx) {
  const [cols, sample, meta] = await Promise.all([cached("/api/columns"), api("/api/sample?take=8"), cached("/api/meta")]);
  if (!ctx.isCurrent()) return;
  el.innerHTML = html`
    <div class="page-head"><div><h1>Data samples & template</h1><p>The CSV schema the model expects, with real rows from the sample dataset.</p></div>
      <button class="btn primary" id="tpl">${icon.download(16)} Download CSV template</button></div>
    <div class="grid g-2-1" style="align-items:start">
      <div class="card"><div class="card-head"><div><h2>Sample rows</h2><p>First ${sample.rows.length} of ${fmt.int(sample.rowCount)} sessions in the Sample batch</p></div></div>
        <div class="table-wrap"><table><thead><tr>${sample.columns.map((c) => html`<th>${c}</th>`)}</tr></thead>
          <tbody>${sample.rows.map((r) => html`<tr>${r.map((x) => html`<td class="num">${/^\d+\.\d{4,}$/.test(x) ? Number(x).toFixed(3) : x}</td>`)}</tr>`)}</tbody></table></div></div>
      <div class="card"><div class="card-head"><div><h2>Limits & rules</h2></div></div>
        <div class="stat-list">
          <div><span>Max rows per file</span><b>${fmt.int(meta.limits.maxRows)}</b></div>
          <div><span>Max file size</span><b>${meta.limits.maxFileMb} MB</b></div>
          <div><span>Batches kept per user</span><b>5 most recent</b></div>
          <div><span>Decision threshold</span><b>${fmt.pct(meta.threshold)}</b></div>
          <div><span>High intent from</span><b>${fmt.pct(meta.segmentRule.highFrom)}</b></div>
          <div><span>Medium intent from</span><b>${fmt.pct(meta.segmentRule.mediumFrom)}</b></div>
        </div>
        <p class="muted small mt">Months seen in training: ${meta.known.months.join(", ")}. Jan and Apr predictions get a reliability warning.</p></div>
    </div>
    <div class="card mt"><div class="card-head"><div><h2>Column reference</h2><p>${cols.filter((c) => c.required).length} required · ${cols.filter((c) => !c.required).length} optional</p></div></div>
      <div class="table-wrap"><table><thead><tr><th>Column</th><th>Required</th><th>Type</th><th>Description</th><th>Allowed / example</th></tr></thead><tbody>
      ${cols.map((c) => html`<tr><td><span class="chip ${c.required ? "req" : ""}">${c.name}</span></td><td>${c.required ? html`<span class="tag accent">Required</span>` : html`<span class="tag neutral">Optional</span>`}</td>
        <td>${c.type}</td><td style="white-space:normal;min-width:260px">${c.description}</td><td style="white-space:normal">${Array.isArray(c.allowed) ? c.allowed.join(", ") : (c.allowed || c.example)}</td></tr>`)}
      </tbody></table></div></div>`;
  $("#tpl", el).addEventListener("click", () => download("/api/template.csv", "shopintent_template.csv").catch((e) => toast(errorText(e), "error")));
}
