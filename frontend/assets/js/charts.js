// Dependency-free SVG charts. Every mark carries a data-tip for the shared tooltip.
import { esc, fmt } from "./ui.js";

export const PALETTE = ["#5046e5", "#16a34a", "#f59e0b", "#ef4444", "#0ea5e9", "#a855f7"];

const niceMax = (v) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= v);
};
const short = (v) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}k` : `${+v.toFixed(2)}`);

function frame(W, H, pad, max, fmtY, ticks = 4) {
  let s = "";
  for (let i = 0; i <= ticks; i++) {
    const v = (max / ticks) * i;
    const y = H - pad.b - ((H - pad.t - pad.b) * i) / ticks;
    s += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}"/><text x="${pad.l - 8}" y="${y + 4}" text-anchor="end">${esc(fmtY(v))}</text>`;
  }
  return s;
}

/** Vertical bars, optionally with a line on a secondary % axis. */
export function bars({ labels, values, color = PALETTE[0], height = 240, fmtV = fmt.int, line, lineName = "", name = "", width = 640 }) {
  const W = width, H = height, pad = { t: 14, r: line ? 44 : 12, b: 28, l: 46 };
  const max = niceMax(Math.max(...values, 0));
  const iw = (W - pad.l - pad.r) / labels.length, bw = Math.min(36, iw * 0.62);
  let s = frame(W, H, pad, max, fmtV === fmt.pct ? (v) => fmt.pct(v, 0) : short);
  labels.forEach((lab, i) => {
    const h = ((H - pad.t - pad.b) * values[i]) / max, x = pad.l + iw * i + (iw - bw) / 2;
    s += `<rect x="${x}" y="${H - pad.b - h}" width="${bw}" height="${Math.max(h, 0.5)}" rx="4" fill="${color}" data-tip="${esc(`${lab}\n${name ? name + ": " : ""}${fmtV(values[i])}${line ? `\n${lineName}: ${fmt.pct(line[i])}` : ""}`)}"/>`;
    s += `<text x="${pad.l + iw * i + iw / 2}" y="${H - 9}" text-anchor="middle">${esc(lab)}</text>`;
  });
  if (line) {
    const lm = niceMax(Math.max(...line));
    const pts = line.map((v, i) => [pad.l + iw * i + iw / 2, H - pad.b - ((H - pad.t - pad.b) * v) / lm]);
    s += `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linejoin="round"/>`;
    pts.forEach(([x, y], i) => { s += `<circle cx="${x}" cy="${y}" r="4" fill="#fff" stroke="#f59e0b" stroke-width="2" data-tip="${esc(`${labels[i]}\n${lineName}: ${fmt.pct(line[i])}`)}"/>`; });
    for (let i = 0; i <= 4; i++) {
      const y = H - pad.b - ((H - pad.t - pad.b) * i) / 4;
      s += `<text x="${W - pad.r + 8}" y="${y + 4}">${fmt.pct((lm / 4) * i, 0)}</text>`;
    }
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}

/** Grouped bars: series = [{name, values, color}] */
export function groupedBars({ labels, series, height = 240, fmtV = fmt.pct, percent = true, width = 640 }) {
  const W = width, H = height, pad = { t: 14, r: 12, b: 28, l: 46 };
  const max = niceMax(Math.max(...series.flatMap((s) => s.values), 0));
  const iw = (W - pad.l - pad.r) / labels.length, gw = iw * 0.74, bw = gw / series.length;
  let s = frame(W, H, pad, max, percent ? (v) => fmt.pct(v, 0) : short);
  labels.forEach((lab, i) => {
    series.forEach((se, j) => {
      const v = se.values[i] ?? 0, h = ((H - pad.t - pad.b) * v) / max;
      const x = pad.l + iw * i + (iw - gw) / 2 + bw * j;
      s += `<rect x="${x + 1}" y="${H - pad.b - h}" width="${bw - 2}" height="${Math.max(h, 0.5)}" rx="3" fill="${se.color}" data-tip="${esc(`${lab} · ${se.name}\n${fmtV(v)}`)}"/>`;
    });
    s += `<text x="${pad.l + iw * i + iw / 2}" y="${H - 9}" text-anchor="middle">${esc(lab)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}

/** Category line chart: series = [{name, values, color}] */
export function lines({ labels, series, height = 240, percent = true, area = false, width = 640 }) {
  const W = width, H = height, pad = { t: 14, r: 16, b: 28, l: 46 };
  const max = niceMax(Math.max(...series.flatMap((s) => s.values), 0));
  const step = (W - pad.l - pad.r) / Math.max(labels.length - 1, 1);
  const X = (i) => pad.l + step * i, Y = (v) => H - pad.b - ((H - pad.t - pad.b) * v) / max;
  let s = frame(W, H, pad, max, percent ? (v) => fmt.pct(v, 0) : short);
  labels.forEach((lab, i) => { s += `<text x="${X(i)}" y="${H - 9}" text-anchor="middle">${esc(lab)}</text>`; });
  series.forEach((se) => {
    const pts = se.values.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
    if (area) s += `<polygon points="${X(0)},${H - pad.b} ${pts} ${X(se.values.length - 1)},${H - pad.b}" fill="${se.color}" opacity=".10"/>`;
    s += `<polyline points="${pts}" fill="none" stroke="${se.color}" stroke-width="2.5" stroke-linejoin="round"/>`;
    se.values.forEach((v, i) => { s += `<circle cx="${X(i)}" cy="${Y(v)}" r="3.5" fill="#fff" stroke="${se.color}" stroke-width="2" data-tip="${esc(`${labels[i]} · ${se.name}\n${percent ? fmt.pct(v) : fmt.num(v)}`)}"/>`; });
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}

/** Donut: items = [{label, value, color}] */
export function donut({ items, size = 180, center = "", sub = "" }) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1;
  const r = 70, c = 90, sw = 22;
  let a0 = -Math.PI / 2, s = "";
  items.forEach((it) => {
    const frac = it.value / total;
    if (frac <= 0) return;
    const a1 = a0 + frac * Math.PI * 2 - (frac < 1 ? 0.0001 : 0.0002);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a) => `${c + r * Math.cos(a)},${c + r * Math.sin(a)}`;
    s += `<path d="M${p(a0)} A${r},${r} 0 ${large} 1 ${p(a1)}" fill="none" stroke="${it.color}" stroke-width="${sw}" data-tip="${esc(`${it.label}\n${fmt.int(it.value)} (${fmt.pct(frac)})`)}"/>`;
    a0 = a1 + 0.0001;
  });
  return `<svg class="chart" viewBox="0 0 180 180" style="max-width:${size}px;margin:auto">${s}
    <text x="90" y="88" text-anchor="middle" style="font-size:22px;font-weight:700;fill:var(--ink)">${esc(center)}</text>
    <text x="90" y="108" text-anchor="middle">${esc(sub)}</text></svg>`;
}

/** Semicircle gauge for one probability with a threshold marker. */
export function gauge({ value, threshold, size = 220 }) {
  const r = 80, cx = 100, cy = 96;
  const pt = (f, rr = r) => { const a = Math.PI * (1 - f); return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)]; };
  const arc = (f0, f1, color, w = 16) => {
    const [x0, y0] = pt(f0), [x1, y1] = pt(f1);
    return `<path d="M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  const col = value >= threshold ? "var(--high)" : value >= threshold / 2 ? "var(--medium)" : "var(--low)";
  const [tx0, ty0] = pt(threshold, r - 14), [tx1, ty1] = pt(threshold, r + 14);
  return `<svg class="chart" viewBox="0 0 200 112" style="max-width:${size}px;margin:auto">
    ${arc(0, 1, "var(--line-2)")}${value > 0.002 ? arc(0, Math.min(value, 0.999), col) : ""}
    <line x1="${tx0}" y1="${ty0}" x2="${tx1}" y2="${ty1}" stroke="var(--ink)" stroke-width="2" data-tip="Decision threshold ${fmt.pct(threshold)}"/>
    <text x="${cx}" y="${cy - 8}" text-anchor="middle" style="font-size:30px;font-weight:700;fill:var(--ink)">${Math.round(value * 100)}%</text>
    <text x="${cx}" y="${cy + 12}" text-anchor="middle">purchase probability</text></svg>`;
}

/** Horizontal bars: items = [{label, value}] */
export function hbars({ items, color = PALETTE[0], fmtV = (v) => fmt.pct(v), labelW = 170 }) {
  const rowH = 28, W = 640, H = items.length * rowH + 4;
  const max = Math.max(...items.map((i) => i.value)) || 1;
  let s = "";
  items.forEach((it, i) => {
    const y = i * rowH + 4, w = ((W - labelW - 70) * it.value) / max;
    s += `<text x="${labelW - 10}" y="${y + 15}" text-anchor="end" style="fill:var(--ink-2);font-size:12px">${esc(it.label)}</text>
      <rect x="${labelW}" y="${y + 3}" width="${W - labelW - 70}" height="16" rx="4" fill="var(--line-2)"/>
      <rect x="${labelW}" y="${y + 3}" width="${Math.max(w, 2)}" height="16" rx="4" fill="${it.color || color}" opacity="${1 - i * 0.035}" data-tip="${esc(`${it.label}: ${fmtV(it.value)}`)}"/>
      <text x="${labelW + w + 8}" y="${y + 15}" style="fill:var(--ink);font-weight:600">${esc(fmtV(it.value))}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}

/** ROC curves: models = [{name, auc, fpr, tpr}] */
export function roc({ models, colors = PALETTE, height = 300 }) {
  const W = 420, H = height, pad = { t: 10, r: 12, b: 34, l: 40 };
  const X = (v) => pad.l + (W - pad.l - pad.r) * v, Y = (v) => H - pad.b - (H - pad.t - pad.b) * v;
  let s = "";
  for (let i = 0; i <= 4; i++) {
    const v = i / 4;
    s += `<line class="grid-line" x1="${X(0)}" x2="${X(1)}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text><text x="${X(v)}" y="${H - pad.b + 16}" text-anchor="middle">${v}</text>`;
  }
  s += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(1)}" stroke="var(--faint)" stroke-dasharray="4 4"/>`;
  models.forEach((m, k) => {
    s += `<polyline points="${m.fpr.map((f, i) => `${X(f)},${Y(m.tpr[i])}`).join(" ")}" fill="none" stroke="${colors[k]}" stroke-width="2.4" data-tip="${esc(`${m.name}\nAUC ${m.auc.toFixed(3)}`)}"/>`;
  });
  s += `<text x="${X(0.5)}" y="${H - 2}" text-anchor="middle">False positive rate</text>
    <text transform="translate(10 ${Y(0.5)}) rotate(-90)" text-anchor="middle">True positive rate</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}

export const legend = (items) => `<div class="legend">${items.map((i) => `<span><i style="background:${i.color}"></i>${esc(i.label)}</span>`).join("")}</div>`;
