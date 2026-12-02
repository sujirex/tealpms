import { load } from '../../lib/store';
import { derive } from '../../lib/derive';
import { gantt, type Row } from '../../lib/draw/gantt';
import { PHASES, SFI_MAIN } from '../../lib/model';
import { date, signed } from '../../lib/fmt';
import { $, $$, onChange, openTask } from '../ui';

const st = { group: 'phase', scale: 5, base: true, links: true, crit: false, scrolled: false };
try { Object.assign(st, JSON.parse(localStorage.getItem('tpms3-ui-gantt') || '{}')); } catch { /* defaults */ }
const persist = () => { try { localStorage.setItem('tpms3-ui-gantt', JSON.stringify({ ...st, scrolled: false })); } catch { /* ignore */ } };

function render() {
  const db = load(), v = derive(db);
  ($('[data-g=group]') as HTMLSelectElement).value = st.group;
  $$('[data-g=scale] button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.v! === st.scale)));
  $('[data-g=base]').setAttribute('aria-pressed', String(st.base)); $('[data-g=links]').setAttribute('aria-pressed', String(st.links)); $('[data-g=crit]').setAttribute('aria-pressed', String(st.crit));
  $('[data-g=cal]').textContent = `${db.project.workdays === 6 ? 'Monday–Saturday' : db.project.workdays === 5 ? 'Monday–Friday' : 'seven days'}${db.project.holidays.length ? `, ${db.project.holidays.length} holidays` : ''}`;
  $('[data-g=kpis]').innerHTML = [
    ['Forecast delivery', date(v.forecastFinish), v.slipDays > 0 ? 'bad' : '', `${v.slipDays > 0 ? signed(v.slipDays) + ' working days vs contract' : -v.slipDays + ' working days float to contract'}`],
    ['Contract delivery', date(v.contract), '', db.project.kind],
    ['Baseline finish', date(v.baselineFinish), '', v.vsBaseline == null ? 'no baseline' : `forecast ${signed(v.vsBaseline)} working days`],
    ['Critical path', `${v.fc.critical.filter((id) => !v.fc.map.get(id)!.done).length} open`, '', `${v.fc.critical.length} work packages with zero float`],
  ].map(([a, b, c, d]) => `<div class="kpi ${c}"><span>${a}</span><strong style="font-size:20px">${b}</strong><small>${d}</small></div>`).join('');

  let tasks = db.tasks.slice().sort((a, b) => (v.fc.map.get(a.id)!.es - v.fc.map.get(b.id)!.es) || a.code.localeCompare(b.code));
  if (st.crit) tasks = tasks.filter((t) => v.fc.map.get(t.id)!.critical);
  const rows: Row[] = [];
  const groups: [string, string, (t: typeof tasks[0]) => boolean][] =
    st.group === 'phase' ? PHASES.map((p) => [p, '', (t) => t.phase === p])
    : st.group === 'sfi' ? Object.entries(SFI_MAIN).map(([c, n]) => [`${c} · ${n}`, '', (t) => t.sfi.startsWith(c)])
    : st.group === 'zone' ? [...db.zones.map((z): [string, string, (t: typeof tasks[0]) => boolean] => [`${z.code} · ${z.name}`, '', (t) => t.zoneId === z.id]), ['Whole ship', '', (t) => !t.zoneId]]
    : [['', '', () => true]];
  for (const [label, sub, fn] of groups) {
    const ts = tasks.filter(fn); if (!ts.length) continue;
    if (label) { const done = ts.reduce((a, t) => a + t.progress * (t.budget || 1), 0) / Math.max(1, ts.reduce((a, t) => a + (t.budget || 1), 0)); rows.push({ kind: 'group', label, sub: sub || `${ts.length} · ${done.toFixed(0)}%` }); }
    for (const t of ts) rows.push({ kind: 'task', task: t });
  }
  if (!rows.length) { $('[data-g=left]').innerHTML = ''; $('[data-g=scroll]').innerHTML = '<p class="empty" style="padding:16px">No work packages yet. Add one, or load the demo on Set-up &amp; data.</p>'; return; }
  const g = gantt({ rows, fc: v.fc, today: v.today, contract: v.contract, scale: st.scale, showBaseline: st.base, showLinks: st.links, status: v.status });
  $('[data-g=left]').innerHTML = g.left;
  const sc = $('[data-g=scroll]'); const keep = sc.scrollLeft;
  sc.innerHTML = g.right;
  if (!st.scrolled) { sc.scrollLeft = Math.max(0, g.todayX - sc.clientWidth * 0.3); st.scrolled = true; } else sc.scrollLeft = keep;
}

$('[data-g=group]').addEventListener('change', (e) => { st.group = (e.target as HTMLSelectElement).value; persist(); render(); });
$('[data-g=scale]').addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-v]'); if (!b) return; st.scale = +b.dataset.v!; st.scrolled = false; persist(); render(); });
for (const k of ['base', 'links', 'crit'] as const) $(`[data-g=${k}]`).addEventListener('click', () => { st[k] = !st[k]; persist(); render(); });
$('[data-new]').addEventListener('click', () => openTask(null));
$('[data-g=chart]').addEventListener('click', (e) => { const t = (e.target as Element).closest<HTMLElement>('[data-task]'); if (t) openTask(t.dataset.task!); });
onChange(render);
