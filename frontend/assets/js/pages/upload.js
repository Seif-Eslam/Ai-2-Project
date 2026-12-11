import { api, download } from "../api.js";
import { $, busy, errorText, fmt, html, icon, toast } from "../ui.js";
import { batchSel, cached } from "../store.js";

export default async function upload(el, ctx) {
  const [cols, meta, latest] = await Promise.all([
    cached("/api/columns"),
    cached("/api/meta"),
    api("/api/batches/latest").catch((e) => (e?.status === 404 ? null : Promise.reject(e))),
  ]);
  if (!ctx.isCurrent()) return;
  const mine = latest && !latest.isSample ? [latest] : [];
  let file = null;

  el.innerHTML = html`
    <div class="page-head"><div><h1>Upload & Predict</h1><p>Score a CSV of visitor sessions. Each row gets a purchase probability, a decision and an intent segment.</p></div></div>
    <div class="grid g-2-1">
      <div class="card">
        <div class="drop" id="drop" tabindex="0" role="button" aria-label="Choose CSV file">
          <div class="ico">${icon.upload(22)}</div>
          <h2 id="drop-title">Drop your sessions CSV here or browse</h2>
          <p class="muted small mt" id="drop-sub">.csv only · max ${meta.limits.maxFileMb} MB · up to ${fmt.int(meta.limits.maxRows)} rows</p>
          <input type="file" id="file" accept=".csv" hidden>
        </div>
        <div class="steps" id="steps">
          <div class="now"><b>1</b>Choose file</div><div><b>2</b>Validate</div><div><b>3</b>Score with ML</div><div><b>4</b>Review results</div>
        </div>
        <div style="display:flex;gap:8px;margin-top:16px;justify-content:flex-end">
          <button class="btn" id="validate" disabled>Validate only</button>
          <button class="btn primary" id="score" disabled>${icon.target(16)} Score sessions</button>
        </div>
        <div id="report" class="mt"></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h2>CSV format</h2><p>Required columns are highlighted</p></div></div>
        <div class="chips">${cols.map((c) => html`<span class="chip ${c.required ? "req" : ""}" data-tip="${c.description}">${c.name}</span>`)}</div>
        <p class="muted small mt">Give either <b>Date</b> (Month, Weekend and SpecialDay are derived) or <b>Month</b>. Empty optional values use training defaults. Add a <b>Revenue</b> column to compare predictions with real outcomes.</p>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button class="btn sm" id="tpl">${icon.download(15)} Download template</button>
          <a class="btn sm ghost" href="#/data">Column reference →</a>
        </div>
      </div>
    </div>
    <div class="card mt"><div class="card-head"><div><h2>Your recent batches</h2><p>The 5 most recent uploads are kept, plus the shared Sample batch.</p></div></div>
      ${mine.length ? html`<div class="table-wrap"><table><thead><tr><th>File</th><th>Uploaded</th><th class="r">Rows</th><th>Model</th><th></th></tr></thead><tbody>
        ${mine.map((b) => html`<tr><td><b>${b.fileName}</b></td><td>${fmt.date(b.uploadedAt)}</td><td class="r num">${fmt.int(b.rowCount)}</td><td>${b.modelName}</td>
          <td class="r"><button class="btn sm" data-open="${b.id}">Open</button> <button class="btn sm danger" data-del="${b.id}" aria-label="Delete">${icon.trash(15)}</button></td></tr>`)}
      </tbody></table></div>` : html`<p class="muted">No uploads yet. Upload a CSV file above or download the template to get started.</p>`}
    </div>`;

  const input = $("#file", el), drop = $("#drop", el);
  const setStep = (n) => [...$("#steps", el).children].forEach((d, i) => { d.className = i < n ? "done" : i === n ? "now" : ""; });
  const pick = (f) => {
    if (!f) return;
    file = f;
    $("#drop-title", el).textContent = f.name;
    $("#drop-sub", el).textContent = `${(f.size / 1024).toFixed(1)} KB · ready to validate`;
    $("#validate", el).disabled = $("#score", el).disabled = false;
    $("#report", el).innerHTML = "";
    setStep(1);
  };
  drop.addEventListener("click", () => input.click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") input.click(); });
  input.addEventListener("change", () => pick(input.files[0]));
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => pick(e.dataTransfer.files[0]));
  $("#tpl", el).addEventListener("click", () => download("/api/template.csv", "shopintent_template.csv").catch((e) => toast(errorText(e), "error")));

  const showReport = (rep, ok, title) => {
    $("#report", el).innerHTML = html`
      <div class="alert ${ok ? "ok" : "error"}"><div><b>${title}</b><br>${fmt.int(rep.totalRows)} rows checked · ${fmt.int(rep.errorRows)} with errors
        ${rep.missingColumns.length ? html`<br>Missing columns: <b>${rep.missingColumns.join(", ")}</b>` : ""}${rep.tooManyRows ? html`<br>Too many rows (max ${fmt.int(meta.limits.maxRows)}).` : ""}</div></div>
      ${rep.warnings.map((w) => html`<div class="alert warn">${w}</div>`)}
      ${rep.errors.length ? html`<div class="table-wrap"><table><thead><tr><th>Row</th><th>Column</th><th>Value</th><th>Problem</th></tr></thead><tbody>
        ${rep.errors.slice(0, 50).map((e) => html`<tr><td>${e.row}</td><td><span class="chip">${e.column}</span></td><td>${e.value || "(empty)"}</td><td>${e.message}</td></tr>`)}
      </tbody></table></div>${rep.errors.length > 50 || rep.truncated ? html`<p class="muted small mt">Showing the first 50 problems.</p>` : ""}` : ""}`;
  };
  const form = () => { const f = new FormData(); f.append("file", file); return f; };

  $("#validate", el).addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    busy(btn, true, "Validating…");
    try {
      const r = await api("/api/batches/validate", { method: "POST", form: form() });
      showReport(r.report, r.valid, r.valid ? "File looks good. Ready to score." : "The file has problems to fix.");
      setStep(r.valid ? 2 : 1);
    } catch (err) { toast(errorText(err), "error"); } finally { busy(btn, false); }
  });
  $("#score", el).addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    busy(btn, true, "Scoring…"); setStep(2);
    try {
      const r = await api("/api/batches", { method: "POST", form: form() });
      setStep(4);
      batchSel.set(r.batchId);
      toast(`Scored ${fmt.int(r.rowCount)} sessions with ${r.modelName}.`, "ok");
      ctx.go("#/results");
    } catch (err) {
      if (["csv_validation_failed", "csv_missing_columns", "csv_too_many_rows", "csv_empty"].includes(err.code) || err.data?.totalRows !== undefined) {
        showReport(err.data, false, err.message);
      } else {
        toast(errorText(err), "error");
      }
      setStep(1);
    } finally { busy(btn, false); }
  });
  el.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => { batchSel.set(Number(b.dataset.open)); ctx.go("#/results"); }));
  el.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("Delete this batch and its predictions? This cannot be undone.")) return;
    try { await api(`/api/batches/${b.dataset.del}`, { method: "DELETE" }); toast("Batch deleted.", "ok"); upload(el, ctx); }
    catch (err) { toast(errorText(err), "error"); }
  }));
}
