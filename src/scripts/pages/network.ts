import { load } from '../../lib/store';
import { derive } from '../../lib/derive';
import { network, nodeKey } from '../../lib/draw/network';
import { esc, date } from '../../lib/fmt';
import { $, onChange, openTask } from '../ui';

const st = { crit: false, dates: true };
function render() {
  const db = load(), v = derive(db);
  $('[data-n=key]').innerHTML = nodeKey();
  $('[data-n=all]').setAttribute('aria-pressed', String(!st.crit)); $('[data-n=crit]').setAttribute('aria-pressed', String(st.crit));
  $('[data-n=dates]').setAttribute('aria-pressed', String(st.dates)); $('[data-n=days]').setAttribute('aria-pressed', String(!st.dates));
  const chain = v.fc.critical.map((id) => db.tasks.find((t) => t.id === id)!).filter((t) => t.progress < 100);
  $('[data-n=chain]').innerHTML = (v.fc.cycle ? `<p class="err">Dependency loop: ${v.fc.cycle.map((id) => esc(db.tasks.find((t) => t.id === id)?.code)).join(' → ')}. Fix it on Work packages; the schedule ignores those links meanwhile.</p>` : '')
    + (chain.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">${chain.map((t, i) => `${i ? '<span class="muted">→</span>' : ''}<button type="button" class="btn sm" data-task="${t.id}" data-tip="${esc(`${t.code} · ${t.name}\nfinish ${date(v.fc.map.get(t.id)!.finish)} · ${t.progress}% done`)}"><span class="code" style="color:var(--fail)">${esc(t.code)}</span> ${esc(t.name.length > 32 ? t.name.slice(0, 31) + '…' : t.name)}</button>`).join('')}</div>
      <p class="fine">Ends ${date(v.forecastFinish)} · contract ${date(v.contract)} · ${v.slipDays > 0 ? `${v.slipDays} working days late` : `${-v.slipDays} working days to spare`}.</p>` : '<p class="empty">No open critical work.</p>');
  $('[data-n=wrap]').innerHTML = db.tasks.length ? network(db.tasks, v.fc, v.wi, { criticalOnly: st.crit, dates: st.dates }) : '<p class="empty" style="padding:16px">No work packages.</p>';
  const rows = db.tasks.slice().sort((a, b) => v.fc.map.get(a.id)!.tf - v.fc.map.get(b.id)!.tf || v.fc.map.get(a.id)!.es - v.fc.map.get(b.id)!.es);
  $('[data-n=table]').innerHTML = `<thead><tr><th>Code</th><th>Work package</th><th class="n">Dur</th><th>Early start</th><th>Early finish</th><th>Late start</th><th>Late finish</th><th class="n">Total float</th><th class="n">Free float</th></tr></thead><tbody>${rows.map((t) => {
    const s = v.fc.map.get(t.id)!;
    return `<tr class="${s.critical ? 'crit' : ''}"><td><button type="button" class="btn sm" data-task="${t.id}">${esc(t.code)}</button></td><td>${esc(t.name)}</td><td class="n">${t.duration}</td><td class="d">${date(s.start)}</td><td class="d">${date(s.finish)}</td><td class="d">${s.done ? '—' : date(v.wi.date(s.ls))}</td><td class="d">${s.done ? '—' : date(v.wi.date(Math.max(s.ls, s.lf - 1)))}</td><td class="n">${s.done ? 'done' : s.tf}</td><td class="n">${s.done ? '—' : s.ff}</td></tr>`;
  }).join('')}</tbody>`;
}
for (const [k, fn] of [['all', () => (st.crit = false)], ['crit', () => (st.crit = true)], ['dates', () => (st.dates = true)], ['days', () => (st.dates = false)]] as const)
  $(`[data-n=${k}]`).addEventListener('click', () => { fn(); render(); });
document.addEventListener('click', (e) => { const t = (e.target as Element).closest<HTMLElement>('[data-task]'); if (t && !t.closest('.drawer')) openTask(t.dataset.task!); });
document.addEventListener('keydown', (e) => { const n = (e.target as Element).closest?.('.n-node[data-task]') as HTMLElement | null; if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTask(n.dataset.task!); } });
onChange(render);
