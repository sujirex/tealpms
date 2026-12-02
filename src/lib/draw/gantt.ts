/**
 * Gantt chart: forecast bars (progress filled), baseline bars underneath, critical work in red,
 * milestones as diamonds, dependency links, and lines for today and the contract delivery date.
 * Left labels and the timeline are separate SVGs so the timeline can scroll while labels stay put.
 */
import type { Task } from '../model';
import type { CpmResult } from '../cpm';
import { toMs, addDays } from '../calendar';
import { esc, date as fdate } from '../fmt';

export interface GanttRow { kind: 'group'; label: string; sub?: string }
export type Row = GanttRow | { kind: 'task'; task: Task };
interface Opts { rows: Row[]; fc: CpmResult; today: string; contract: string; scale: number; showBaseline: boolean; showLinks: boolean; status: (t: Task) => string; selected?: string | null }

const RH = 30, HEAD = 46;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function gantt(o: Opts) {
  const tasks = o.rows.filter((r): r is { kind: 'task'; task: Task } => r.kind === 'task').map((r) => r.task);
  const dates: string[] = [o.today, o.contract];
  for (const t of tasks) { const s = o.fc.map.get(t.id); if (s) dates.push(s.start, s.finish); if (t.baseline) dates.push(t.baseline.start, t.baseline.finish); }
  dates.sort();
  const start = addDays(dates[0], -7), end = addDays(dates[dates.length - 1], 14);
  const d0 = toMs(start), px = o.scale;                                   // px per calendar day
  const x = (iso: string) => ((toMs(iso) - d0) / 864e5) * px;
  const xEnd = (iso: string) => x(addDays(iso, 1));                       // end of that day
  const W = Math.ceil(xEnd(end)), H = HEAD + o.rows.length * RH + 8;
  const rowY = new Map<string, number>();
  o.rows.forEach((r, i) => { if (r.kind === 'task') rowY.set(r.task.id, HEAD + i * RH); });

  // header: months, and weeks when zoomed in
  const head: string[] = [];
  const s = new Date(d0); s.setUTCDate(1);
  for (let i = 0; i < 48; i++) {
    const m = Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + i, 1); if (m > toMs(end)) break;
    const xm = ((m - d0) / 864e5) * px, md = new Date(m);
    if (xm >= 0) head.push(`<line x1="${xm}" y1="0" x2="${xm}" y2="${H}" class="g-month" />`);
    head.push(`<text x="${Math.max(4, xm + 6)}" y="17" class="g-mon">${MON[md.getUTCMonth()]} ${md.getUTCFullYear()}</text>`);
  }
  if (px >= 5) for (let ms = d0; ms <= toMs(end); ms += 864e5) {
    const dd = new Date(ms); if (dd.getUTCDay() !== 1) continue;
    const xm = ((ms - d0) / 864e5) * px;
    head.push(`<line x1="${xm}" y1="26" x2="${xm}" y2="${H}" class="g-week" /><text x="${xm + 3}" y="39" class="g-wk">${dd.getUTCDate()}</text>`);
  }
  const bands = o.rows.map((r, i) => r.kind === 'group' ? `<rect x="0" y="${HEAD + i * RH}" width="${W}" height="${RH}" class="g-band" />` : '').join('');

  const bars = o.rows.map((r) => {
    if (r.kind !== 'task') return '';
    const t = r.task, sc = o.fc.map.get(t.id)!, y = rowY.get(t.id)!;
    const crit = sc.critical ? ' crit' : '', st = o.status(t);
    const tipTxt = `${t.code} · ${t.name}\nForecast ${fdate(sc.start)} → ${fdate(sc.finish)} · ${t.duration} working days\n${t.baseline ? `Baseline ${fdate(t.baseline.start)} → ${fdate(t.baseline.finish)}\n` : ''}Progress ${t.progress}% · total float ${sc.done ? '—' : sc.tf + ' d'}${sc.critical ? ' · CRITICAL' : ''}`;
    const base = o.showBaseline && t.baseline ? (t.duration === 0
      ? `<path d="M${x(t.baseline.start) + px / 2},${y + 23} l4,4 l-4,4 l-4,-4 z" class="g-base" />`
      : `<rect x="${x(t.baseline.start)}" y="${y + 22}" width="${Math.max(2, xEnd(t.baseline.finish) - x(t.baseline.start))}" height="4" rx="2" class="g-base" />`) : '';
    if (t.duration === 0) {
      const cx = x(sc.start) + px / 2;
      return `<g class="g-task${crit}${o.selected === t.id ? ' sel' : ''}" data-task="${t.id}" data-tip="${esc(tipTxt)}">${base}<path d="M${cx},${y + 5} l8,8 l-8,8 l-8,-8 z" class="g-ms ${t.progress >= 100 ? 'done' : ''}" /><text x="${cx + 12}" y="${y + 17}" class="g-lbl">${esc(t.code)}</text></g>`;
    }
    const bx = x(sc.start), bw = Math.max(3, xEnd(sc.finish) - bx);
    return `<g class="g-task${crit} st-${st}${o.selected === t.id ? ' sel' : ''}" data-task="${t.id}" data-tip="${esc(tipTxt)}">${base}
      <rect x="${bx}" y="${y + 6}" width="${bw}" height="14" rx="4" class="g-bar" />
      <rect x="${bx}" y="${y + 6}" width="${(bw * t.progress) / 100}" height="14" rx="4" class="g-done" />
      <text x="${bx + bw + 6}" y="${y + 17}" class="g-lbl">${t.progress ? t.progress + '%' : ''}${!sc.done && sc.tf > 0 && !sc.critical ? ` · ${sc.tf}d float` : ''}</text></g>`;
  }).join('');

  const links = o.showLinks ? tasks.flatMap((t) => t.preds.map((p) => {
    const a = o.fc.map.get(p.id), b = o.fc.map.get(t.id); if (!a || !b || !rowY.has(p.id)) return '';
    const ya = rowY.get(p.id)! + 13, yb = rowY.get(t.id)! + 13;
    const fromX = p.type === 'SS' ? x(a.start) : xEnd(a.finish) - (a.ef === a.es ? px / 2 : 0);
    const toX = p.type === 'FF' ? xEnd(b.finish) : x(b.start) + (b.ef === b.es ? px / 2 - 8 : 0);
    const crit = a.critical && b.critical ? ' crit' : '';
    const mid = p.type === 'FF' ? Math.max(fromX, toX) + 8 : p.type === 'SS' ? Math.min(fromX, toX) - 8 : fromX + 6;
    const path = p.type === 'FS' && toX - fromX > 12
      ? `M${fromX},${ya} H${mid} V${yb} H${toX - 2}`
      : `M${fromX},${ya} H${mid} V${(ya + yb) / 2} H${p.type === 'FF' ? mid : toX - 10} V${yb} H${toX - 2}`;
    return `<path d="${path}" class="g-link${crit}" marker-end="url(#g-arrow${crit ? '-c' : ''})" />`;
  })).join('') : '';

  const lineAt = (iso: string, cls: string, label: string) => `<line x1="${x(iso) + px / 2}" y1="${26}" x2="${x(iso) + px / 2}" y2="${H}" class="${cls}" /><text x="${x(iso) + px / 2 + 4}" y="${H - 6}" class="${cls}-l">${esc(label)}</text>`;
  const right = `<svg class="gantt-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gantt chart">
    <defs><marker id="g-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="g-arrowhead" /></marker>
    <marker id="g-arrow-c" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="g-arrowhead crit" /></marker></defs>
    ${bands}${head.join('')}<line x1="0" y1="${HEAD - 2}" x2="${W}" y2="${HEAD - 2}" class="g-month" />
    ${links}${bars}${lineAt(o.today, 'g-today', 'Today')}${lineAt(o.contract, 'g-contract', 'Contract delivery')}</svg>`;

  const left = o.rows.map((r, i) => {
    const y = HEAD + i * RH;
    if (r.kind === 'group') return `<div class="gl-group" style="top:${y}px;height:${RH}px"><span>${esc(r.label)}</span>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</div>`;
    const t = r.task, sc = o.fc.map.get(t.id)!;
    return `<button type="button" class="gl-row${sc.critical ? ' crit' : ''}${o.selected === t.id ? ' sel' : ''}" data-task="${t.id}" style="top:${y}px;height:${RH}px"><span class="code">${esc(t.code)}</span><span class="nm">${esc(t.name)}</span></button>`;
  }).join('');
  return { left: `<div class="gl" style="height:${H}px"><div class="gl-head" style="height:${HEAD}px">Work package</div>${left}</div>`, right, todayX: x(o.today) };
}
