/**
 * Precedence (activity-on-node) network diagram. Each node is the standard CPM box:
 *   ES | duration | EF        early start, duration, early finish
 *   code · name
 *   LS | total float | LF     late start, total float, late finish
 * Columns are the longest-path depth from the start, so every link points to the right.
 * Critical nodes and links are red; finished work is greyed out.
 */
import type { Task } from '../model';
import type { CpmResult } from '../cpm';
import type { WorkIndex } from '../calendar';
import { esc, date as fdate } from '../fmt';

const NW = 176, NH = 78, CG = 54, RG = 16, PAD = 20;

export function network(tasks: Task[], r: CpmResult, wi: WorkIndex, opts: { criticalOnly: boolean; dates: boolean; selected?: string | null }) {
  const shown = tasks.filter((t) => !opts.criticalOnly || r.map.get(t.id)?.critical || (r.map.get(t.id)?.done && opts.criticalOnly && false));
  const ids = new Set(shown.map((t) => t.id));
  // columns by depth; compact the depth numbers of the shown set
  const depth = new Map<string, number>();
  for (const id of r.order) if (ids.has(id)) depth.set(id, r.levels.get(id) ?? 0);
  const used = [...new Set(depth.values())].sort((a, b) => a - b), col = new Map(used.map((d, i) => [d, i]));
  const cols: string[][] = used.map(() => []);
  for (const t of shown) cols[col.get(depth.get(t.id)!)!].push(t.id);
  for (const c of cols) c.sort((a, b) => (r.map.get(a)!.critical === r.map.get(b)!.critical ? r.map.get(a)!.es - r.map.get(b)!.es : r.map.get(a)!.critical ? -1 : 1));
  const pos = new Map<string, { x: number; y: number }>();
  cols.forEach((c, i) => c.forEach((id, j) => pos.set(id, { x: PAD + i * (NW + CG), y: PAD + 18 + j * (NH + RG) })));
  const W = PAD * 2 + cols.length * (NW + CG) - CG, H = PAD * 2 + 18 + Math.max(1, ...cols.map((c) => c.length)) * (NH + RG);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const val = (i: number, fin = false) => (opts.dates ? fdate(wi.date(fin ? Math.max(0, i - 1) : i), false) : String(i));

  const edges = shown.flatMap((t) => t.preds.filter((p) => ids.has(p.id)).map((p) => {
    const a = pos.get(p.id)!, b = pos.get(t.id)!;
    const crit = r.map.get(p.id)!.critical && r.map.get(t.id)!.critical;
    const x1 = p.type === 'SS' ? a.x : a.x + NW, y1 = a.y + NH / 2;
    const x2 = p.type === 'FF' ? b.x + NW : b.x, y2 = b.y + NH / 2;
    const dx = Math.max(30, Math.abs(x2 - x1) / 2);
    const c1 = p.type === 'SS' ? x1 - dx : x1 + dx, c2 = p.type === 'FF' ? x2 + dx : x2 - dx;
    const lbl = p.type !== 'FS' || p.lag ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 5}" class="n-lag mid">${p.type}${p.lag ? (p.lag > 0 ? '+' : '') + p.lag : ''}</text>` : '';
    return `<path d="M${x1},${y1} C${c1},${y1} ${c2},${y2} ${x2 + (p.type === 'FF' ? 2 : -2)},${y2}" class="n-edge${crit ? ' crit' : ''}" marker-end="url(#n-arrow${crit ? '-c' : ''})" />${lbl}`;
  })).join('');

  const nodes = shown.map((t) => {
    const s = r.map.get(t.id)!, p = pos.get(t.id)!;
    const cls = `n-node${s.critical ? ' crit' : ''}${s.done ? ' done' : ''}${opts.selected === t.id ? ' sel' : ''}`;
    const name = t.name.length > 26 ? t.name.slice(0, 25) + '…' : t.name;
    const tip = `${t.code} · ${t.name}\nES ${fdate(s.start)} · EF ${fdate(s.finish)}\nLS ${fdate(wi.date(s.ls))} · LF ${fdate(wi.date(Math.max(s.ls, s.lf - 1)))}\nTotal float ${s.done ? '— (finished)' : s.tf + ' working days'} · free float ${s.done ? '—' : s.ff}\nProgress ${t.progress}%`;
    const w3 = NW / 3;
    return `<g class="${cls}" data-task="${t.id}" transform="translate(${p.x},${p.y})" tabindex="0" role="button" aria-label="${esc(tip.replace(/\n/g, '. '))}" data-tip="${esc(tip)}">
      <rect width="${NW}" height="${NH}" rx="8" class="n-box" />
      <line x1="0" y1="22" x2="${NW}" y2="22" class="n-div" /><line x1="0" y1="${NH - 22}" x2="${NW}" y2="${NH - 22}" class="n-div" />
      <line x1="${w3}" y1="0" x2="${w3}" y2="22" class="n-div" /><line x1="${2 * w3}" y1="0" x2="${2 * w3}" y2="22" class="n-div" />
      <line x1="${w3}" y1="${NH - 22}" x2="${w3}" y2="${NH}" class="n-div" /><line x1="${2 * w3}" y1="${NH - 22}" x2="${2 * w3}" y2="${NH}" class="n-div" />
      <text x="${w3 / 2}" y="15" class="n-v mid">${val(s.es)}</text><text x="${NW / 2}" y="15" class="n-v mid strong">${t.duration}d</text><text x="${NW - w3 / 2}" y="15" class="n-v mid">${val(s.ef, true)}</text>
      <text x="8" y="38" class="n-code">${esc(t.code)}${s.done ? ' ✓' : t.progress ? ` · ${t.progress}%` : ''}</text><text x="8" y="51" class="n-name">${esc(name)}</text>
      <text x="${w3 / 2}" y="${NH - 7}" class="n-v mid">${val(s.ls)}</text><text x="${NW / 2}" y="${NH - 7}" class="n-v mid strong ${s.critical ? 'crit' : ''}">${s.done ? '—' : 'TF ' + s.tf}</text><text x="${NW - w3 / 2}" y="${NH - 7}" class="n-v mid">${val(s.lf, true)}</text>
    </g>`;
  }).join('');
  const colHead = cols.map((_, i) => `<text x="${PAD + i * (NW + CG) + NW / 2}" y="${PAD + 4}" class="n-col mid">step ${i + 1}</text>`).join('');
  void byId;
  return `<svg class="net" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Precedence network diagram">
    <defs><marker id="n-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="n-head" /></marker>
    <marker id="n-arrow-c" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="n-head crit" /></marker></defs>
    ${colHead}${edges}${nodes}</svg>`;
}

/** Legend box explaining the node layout */
export function nodeKey() {
  const w3 = NW / 3;
  return `<svg viewBox="0 0 ${NW + 4} ${NH + 4}" width="${NW + 4}" height="${NH + 4}" class="net" role="img" aria-label="How to read a node">
    <g transform="translate(2,2)" class="n-node"><rect width="${NW}" height="${NH}" rx="8" class="n-box" />
    <line x1="0" y1="22" x2="${NW}" y2="22" class="n-div" /><line x1="0" y1="${NH - 22}" x2="${NW}" y2="${NH - 22}" class="n-div" />
    <line x1="${w3}" y1="0" x2="${w3}" y2="22" class="n-div" /><line x1="${2 * w3}" y1="0" x2="${2 * w3}" y2="22" class="n-div" />
    <line x1="${w3}" y1="${NH - 22}" x2="${w3}" y2="${NH}" class="n-div" /><line x1="${2 * w3}" y1="${NH - 22}" x2="${2 * w3}" y2="${NH}" class="n-div" />
    <text x="${w3 / 2}" y="15" class="n-v mid">ES</text><text x="${NW / 2}" y="15" class="n-v mid">Duration</text><text x="${NW - w3 / 2}" y="15" class="n-v mid">EF</text>
    <text x="8" y="38" class="n-code">Code · % done</text><text x="8" y="51" class="n-name">Work package name</text>
    <text x="${w3 / 2}" y="${NH - 7}" class="n-v mid">LS</text><text x="${NW / 2}" y="${NH - 7}" class="n-v mid">Total float</text><text x="${NW - w3 / 2}" y="${NH - 7}" class="n-v mid">LF</text></g></svg>`;
}
