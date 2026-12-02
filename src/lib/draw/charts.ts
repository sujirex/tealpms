/** Small SVG chart kit: time-series lines (S-curve, indices) and bar histograms. Hover targets carry data-tip. */
import { esc } from '../fmt';
import { toMs } from '../calendar';

export interface Series { key: string; label: string; cls: string; pts: { date: string; y: number }[]; dash?: boolean; tip?: (p: { date: string; y: number }) => string }
interface LineOpts {
  w?: number; h?: number; series: Series[]; yFmt: (v: number) => string; yMax?: number; yMin?: number;
  marks?: { date: string; label: string; cls: string }[]; hlines?: { y: number; label: string; cls: string }[];
  xFrom?: string; xTo?: string; label: string;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function lineChart(o: LineOpts) {
  const W = o.w ?? 760, H = o.h ?? 280, L = 64, R = 16, T = 14, B = 34;
  const all = o.series.flatMap((s) => s.pts);
  if (!all.length) return `<p class="empty">No data yet.</p>`;
  const xs = all.map((p) => toMs(p.date));
  const x0 = o.xFrom ? toMs(o.xFrom) : Math.min(...xs), x1 = Math.max(o.xTo ? toMs(o.xTo) : 0, ...xs, ...(o.marks ?? []).map((m) => toMs(m.date)));
  const yMin = o.yMin ?? 0;
  const rawMax = Math.max(...all.map((p) => p.y), ...(o.hlines ?? []).map((h) => h.y));
  const step = o.yMax != null ? (o.yMax - yMin) / 4 : niceMax((rawMax - yMin) / 4 || 1);
  const yMax = o.yMax ?? yMin + step * Math.max(1, Math.ceil((rawMax - yMin) / step));
  const sx = (ms: number) => L + ((ms - x0) / Math.max(1, x1 - x0)) * (W - L - R);
  const sy = (v: number) => T + (1 - (v - yMin) / Math.max(1e-9, yMax - yMin)) * (H - T - B);
  const nT = Math.round((yMax - yMin) / step);
  const grid = Array.from({ length: nT + 1 }, (_, i) => i / nT).map((f) => { const v = yMin + (yMax - yMin) * f; return `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" class="grid" /><text x="${L - 8}" y="${sy(v) + 4}" class="tick end">${esc(o.yFmt(v))}</text>`; }).join('');
  // month ticks
  const ticks: string[] = []; const d = new Date(x0); d.setUTCDate(1);
  const months = (x1 - x0) / (30 * 864e5), mStep = months > 18 ? 3 : months > 9 ? 2 : 1;
  for (let i = 0; i < 60; i++) {
    const m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1); if (m > x1) break; if (m < x0 || i % mStep) continue;
    const md = new Date(m);
    ticks.push(`<line x1="${sx(m)}" x2="${sx(m)}" y1="${H - B}" y2="${H - B + 4}" class="axis" /><text x="${sx(m)}" y="${H - B + 17}" class="tick mid">${MON[md.getUTCMonth()]}${md.getUTCMonth() === 0 || i === 0 ? ' ' + String(md.getUTCFullYear()).slice(2) : ''}</text>`);
  }
  const marks = (o.marks ?? []).map((m, i) => { const mx = sx(toMs(m.date)), right = mx > W - 90; return `<line x1="${mx}" x2="${mx}" y1="${T}" y2="${H - B}" class="mark ${m.cls}" /><text x="${right ? mx - 4 : mx + 4}" y="${T + 10 + i * 13}" class="mark-l ${m.cls}${right ? ' end' : ''}">${esc(m.label)}</text>`; }).join('');
  const used: number[] = [];
  const hl = (o.hlines ?? []).slice().sort((a, b) => b.y - a.y).map((h) => {
    let ty = sy(h.y) - 5;                                  // label above the line, or below if it would collide
    if (used.some((u) => Math.abs(u - ty) < 13)) ty = sy(h.y) + 14;
    used.push(ty);
    return `<line x1="${L}" x2="${W - R}" y1="${sy(h.y)}" y2="${sy(h.y)}" class="mark ${h.cls}" /><text x="${L + 6}" y="${ty}" class="mark-l ${h.cls}">${esc(h.label)}</text>`;
  }).join('');
  const lines = o.series.map((s) => {
    if (!s.pts.length) return '';
    const path = s.pts.map((p, i) => `${i ? 'L' : 'M'}${sx(toMs(p.date)).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
    const hits = s.pts.map((p) => `<circle cx="${sx(toMs(p.date)).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="8" class="hit" tabindex="-1" data-tip="${esc(s.tip ? s.tip(p) : `${s.label}\n${p.date}: ${o.yFmt(p.y)}`)}" />`).join('');
    const last = s.pts[s.pts.length - 1];
    return `<path d="${path}" class="ln ${s.cls}${s.dash ? ' dash' : ''}" /><circle cx="${sx(toMs(last.date))}" cy="${sy(last.y)}" r="4" class="dot ${s.cls}" />${hits}`;
  }).join('');
  const legend = o.series.map((s) => `<span class="lg"><i class="sw ${s.cls}${s.dash ? ' dash' : ''}"></i>${esc(s.label)}</span>`).join('');
  return `<div class="chart"><div class="legend">${legend}</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label)}">${grid}<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="axis" />${ticks.join('')}${hl}${marks}${lines}</svg></div>`;
}

export function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** Weekly histogram of load against capacity for one trade */
export function histogram(o: { title: string; weeks: { label: string; load: number; cap: number; tip: string }[]; w?: number; h?: number }) {
  const W = o.w ?? 360, H = o.h ?? 150, L = 40, R = 8, T = 10, B = 22;
  const max = niceMax(Math.max(1, ...o.weeks.map((w) => Math.max(w.load, w.cap))));
  const n = o.weeks.length, bw = (W - L - R) / n;
  const sy = (v: number) => T + (1 - v / max) * (H - T - B);
  const bars = o.weeks.map((w, i) => {
    const over = w.cap > 0 && w.load > w.cap;
    const x = L + i * bw + 1;
    return `<rect x="${x}" y="${sy(w.load)}" width="${Math.max(1, bw - 2)}" height="${Math.max(0, H - B - sy(w.load))}" rx="2" class="bar${over ? ' over' : ''}" /><rect x="${x - 1}" y="${T}" width="${bw}" height="${H - T - B}" class="hit" data-tip="${esc(w.tip)}" />`;
  }).join('');
  const capPath = o.weeks.map((w, i) => `${i ? 'L' : 'M'}${L + i * bw},${sy(w.cap)} L${L + (i + 1) * bw},${sy(w.cap)}`).join(' ');
  const labels = o.weeks.map((w, i) => (i % 3 === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - 6}" class="tick mid">${esc(w.label)}</text>` : '')).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}"><line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="axis" />
    <text x="${L - 6}" y="${sy(max) + 4}" class="tick end">${Math.round(max)}</text><text x="${L - 6}" y="${sy(max / 2) + 4}" class="tick end">${Math.round(max / 2)}</text>
    <line x1="${L}" x2="${W - R}" y1="${sy(max / 2)}" y2="${sy(max / 2)}" class="grid" />${bars}<path d="${capPath}" class="cap-line" />${labels}</svg>`;
}

/** Horizontal progress bars with a planned tick (e.g. by SFI group) */
export function progressBars(rows: { label: string; done: number; planned: number; tip: string; href?: string }[]) {
  return `<div class="pbars">${rows.map((r) => `<div class="pbar" data-tip="${esc(r.tip)}" tabindex="0"><span class="pl">${r.href ? `<a href="${r.href}">${esc(r.label)}</a>` : esc(r.label)}</span>
    <span class="pt"><span class="pf" style="width:${Math.min(100, r.done).toFixed(1)}%"></span><span class="pk" style="left:${Math.min(100, r.planned).toFixed(1)}%"></span></span><b>${r.done.toFixed(0)}%</b></div>`).join('')}</div>`;
}
