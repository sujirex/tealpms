import { load } from '../../lib/store';
import { derive } from '../../lib/derive';
import { PHASES, TRADES, SFI_MAIN, sfiLabel, type Task } from '../../lib/model';
import { esc, date, money, signed } from '../../lib/fmt';
import { plannedFraction } from '../../lib/evm';
import { addDays } from '../../lib/calendar';
import { $, $$, onChange, openTask, setProgress, toast } from '../ui';

const q = new URLSearchParams(location.search);
const st = { q: '', phase: '', trade: '', sfi: q.get('sfi') ?? '', zone: q.get('zone') ?? '', f: q.get('f') ?? '', sort: 'start', dir: 1 };
const opts = (sel: HTMLSelectElement, first: string, items: [string, string][], val: string) => { sel.innerHTML = `<option value="">${first}</option>` + items.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join(''); };

function rows() {
  const db = load(), v = derive(db), dIdx = v.wi.index(v.today), to = addDays(v.today, 14);
  return { db, v, list: db.tasks.filter((t) => {
    const s = v.fc.map.get(t.id)!, h = v.status(t);
    if (st.q && !`${t.code} ${t.name} ${t.notes}`.toLowerCase().includes(st.q.toLowerCase())) return false;
    if (st.phase && t.phase !== st.phase) return false;
    if (st.trade && t.trade !== st.trade) return false;
    if (st.sfi && !t.sfi.startsWith(st.sfi)) return false;
    if (st.zone && (st.zone === '-' ? t.zoneId : t.zoneId !== st.zone)) return false;
    if (st.f === 'open' && t.progress >= 100) return false;
    if (st.f === 'crit' && !s.critical) return false;
    if (st.f === 'late' && h !== 'late') return false;
    if (st.f === 'behind' && h !== 'behind' && h !== 'late') return false;
    if (st.f === 'ahead' && !(t.progress === 0 && s.start >= v.today && s.start <= to)) return false;
    void dIdx; return true;
  }) };
}

function render() {
  const { db, v, list } = rows(), cur = db.project.currency, dIdx = v.wi.index(v.today);
  opts($('[data-w=phase]'), 'All phases', PHASES.map((p) => [p, p]), st.phase);
  opts($('[data-w=trade]'), 'All trades', TRADES.map((p) => [p, p]), st.trade);
  opts($('[data-w=sfi]'), 'All SFI groups', Object.entries(SFI_MAIN).map(([c, n]) => [c, `${c} · ${n}`]), st.sfi);
  opts($('[data-w=zone]'), 'All zones', [...db.zones.map((z): [string, string] => [z.id, `${z.code} · ${z.name}`]), ['-', 'Whole ship']], st.zone);
  ($('[data-w=f]') as HTMLSelectElement).value = st.f;
  const key = (t: Task): string | number => {
    const s = v.fc.map.get(t.id)!;
    return st.sort === 'code' ? t.code : st.sort === 'name' ? t.name : st.sort === 'finish' ? s.finish : st.sort === 'float' ? (s.done ? 1e6 : s.tf) : st.sort === 'progress' ? t.progress : st.sort === 'budget' ? t.budget : st.sort === 'var' ? (t.baseline ? v.wi.span(t.baseline.finish, s.finish) : -1e6) : s.start;
  };
  list.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.code.localeCompare(b.code)) * st.dir; });
  $('[data-w=count]').textContent = `${list.length} of ${db.tasks.length}`;
  const th = (k: string, l: string, n = false) => `<th class="${n ? 'n' : ''}" aria-sort="${st.sort === k ? (st.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${k}">${l}${st.sort === k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
  $('[data-w=table]').innerHTML = `<thead><tr>${th('code', 'Code')}${th('name', 'Work package')}<th>Trade</th>${th('start', 'Start')}${th('finish', 'Finish')}${th('var', 'vs baseline', true)}${th('float', 'Float', true)}${th('progress', 'Progress')}${th('budget', 'Budget', true)}<th>Status</th></tr></thead><tbody>${list.map((t) => {
    const s = v.fc.map.get(t.id)!, h = v.status(t), pf = plannedFraction(t, v.wi, dIdx) * 100;
    const varD = t.baseline ? v.wi.span(t.baseline.finish, s.finish) : null;
    const z = db.zones.find((x) => x.id === t.zoneId);
    return `<tr class="${s.critical ? 'crit' : ''}"><td><button type="button" class="btn sm" data-task="${t.id}">${esc(t.code)}</button></td>
      <td><span class="nm">${esc(t.name)}</span><span class="sub">SFI ${esc(t.sfi)} ${esc(sfiLabel(t.sfi))} · ${z ? esc(z.code) : 'whole ship'} · ${t.duration} d</span></td>
      <td>${esc(t.trade)}</td><td class="d">${date(s.start)}</td><td class="d">${date(s.finish)}</td>
      <td class="n">${varD == null ? '—' : varD === 0 ? '0' : `<span style="color:${varD > 0 ? 'var(--fail)' : 'var(--pass)'}">${signed(varD)}</span>`}</td>
      <td class="n">${s.done ? '—' : s.critical ? '<span class="chip crit">0</span>' : s.tf}</td>
      <td><span class="mini" data-tip="${esc(`${t.code}: ${t.progress}% done, ${pf.toFixed(0)}% planned today`)}"><span class="tr"><span class="fi" style="width:${t.progress}%"></span><span class="pk" style="left:${Math.min(100, pf)}%"></span></span>
        <input type="number" min="0" max="100" step="5" value="${t.progress}" data-prog="${t.id}" aria-label="Progress of ${esc(t.code)} in percent" style="width:64px;padding:4px 6px" /></span></td>
      <td class="n">${money(t.budget, cur, 1)}</td>
      <td><span class="chip ${h === 'done' ? 'done' : h === 'late' ? 'late' : h === 'behind' ? 'behind' : t.status === 'In progress' ? 'info' : ''}">${h === 'late' ? 'late' : h === 'behind' ? 'behind' : esc(t.status)}</span></td></tr>`;
  }).join('') || '<tr><td colspan="10" class="muted">No work packages match.</td></tr>'}</tbody>`;
}

const bind = (k: keyof typeof st, ev = 'change') => $(`[data-w=${k}]`).addEventListener(ev, (e) => { (st as Record<string, unknown>)[k] = (e.target as HTMLInputElement).value; render(); });
bind('q', 'input'); bind('phase'); bind('trade'); bind('sfi'); bind('zone'); bind('f');
$('[data-new]').addEventListener('click', () => openTask(null));
$('[data-w=table]').addEventListener('click', (e) => {
  const el = e.target as Element;
  const s = el.closest<HTMLElement>('[data-sort]'); if (s) { st.dir = st.sort === s.dataset.sort ? -st.dir : 1; st.sort = s.dataset.sort!; render(); return; }
  const t = el.closest<HTMLElement>('[data-task]'); if (t) openTask(t.dataset.task!);
});
$('[data-w=table]').addEventListener('change', (e) => {
  const inp = (e.target as Element).closest<HTMLInputElement>('[data-prog]'); if (!inp) return;
  const p = Math.round(+inp.value);
  if (!(p >= 0 && p <= 100)) { toast('Progress must be 0–100'); render(); return; }
  setProgress(inp.dataset.prog!, p); toast('Progress saved');
});
$('[data-w=csv]').addEventListener('click', () => {
  const { db, v, list } = rows();
  const qv = (x: unknown) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const out = [['code', 'name', 'sfi', 'zone', 'phase', 'trade', 'duration_wd', 'predecessors', 'forecast_start', 'forecast_finish', 'baseline_start', 'baseline_finish', 'total_float', 'critical', 'progress_pct', 'budget', 'actual_cost', 'planned_hours', 'actual_hours', 'status'].join(','),
    ...list.map((t) => { const s = v.fc.map.get(t.id)!; return [t.code, t.name, t.sfi, db.zones.find((z) => z.id === t.zoneId)?.code ?? '', t.phase, t.trade, t.duration, t.preds.map((p) => `${db.tasks.find((x) => x.id === p.id)?.code}${p.type !== 'FS' || p.lag ? ' ' + p.type + (p.lag ? (p.lag > 0 ? '+' : '') + p.lag : '') : ''}`).join('; '), s.start, s.finish, t.baseline?.start ?? '', t.baseline?.finish ?? '', s.done ? '' : s.tf, s.critical ? 'yes' : 'no', t.progress, t.budget, t.actualCost, t.hours, t.actualHours, t.status].map(qv).join(','); })].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'text/csv' })); a.download = `TealPMS_work-packages_${v.today}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
onChange(render);
void $$;
