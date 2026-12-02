import { load, mutate } from '../../lib/store';
import { derive } from '../../lib/derive';
import { loading, peak } from '../../lib/resources';
import { histogram } from '../../lib/draw/charts';
import { TRADES } from '../../lib/model';
import { esc, date, num } from '../../lib/fmt';
import { $, onChange, toast } from '../ui';

let weeks = 16;
function render() {
  const db = load(), v = derive(db);
  const W = loading(db.tasks, v.fc.map, db.crews, v.wi, v.today, weeks);
  const active = TRADES.filter((t) => W.some((w) => (w.load[t] || 0) > 0 || w.cap[t] > 0));
  $('[data-r=charts]').innerHTML = active.map((tr) => {
    const pk = peak(W, tr);
    return `<section class="card"><div class="ch"><h2>${esc(tr)}</h2><span class="r">${pk.over ? `<span class="chip bad">${pk.over} week${pk.over > 1 ? 's' : ''} over</span>` : '<span class="chip ok">within capacity</span>'}</span></div>
      <div class="hist">${histogram({ title: `${tr} loading`, weeks: W.map((w) => ({ label: date(w.start, false), load: w.load[tr] || 0, cap: w.cap[tr] || 0, tip: `${tr}, week from ${date(w.start)}\nPlanned ${num(w.load[tr] || 0)} h · capacity ${num(w.cap[tr] || 0)} h${w.cap[tr] ? ` (${Math.round(((w.load[tr] || 0) / w.cap[tr]) * 100)}%)` : ''}` })) })}</div></section>`;
  }).join('') || '<p class="empty">No remaining work.</p>';
  $('[data-r=table]').innerHTML = `<thead><tr><th>Trade</th><th class="n">Crews</th><th class="n">Capacity / week</th><th class="n">Peak load / week</th><th>Peak week</th><th class="n">Weeks over</th><th class="n">Remaining hours</th></tr></thead><tbody>${active.map((tr) => {
    const pk = peak(W, tr), crews = db.crews.filter((c) => c.trade === tr), cap = W[0]?.cap[tr] ?? 0;
    const rem = db.tasks.filter((t) => t.trade === tr).reduce((a, t) => a + t.hours * (1 - t.progress / 100), 0);
    return `<tr><td>${esc(tr)}</td><td class="n">${crews.reduce((a, c) => a + c.headcount, 0)}</td><td class="n">${num(cap)} h</td><td class="n" style="${pk.max > cap && cap ? 'color:var(--fail)' : ''}">${num(pk.max)} h</td><td>${pk.at ? date(pk.at) : '—'}</td><td class="n">${pk.over}</td><td class="n">${num(rem)} h</td></tr>`;
  }).join('')}</tbody>`;
  $('[data-r=crews]').innerHTML = `<thead><tr><th>Crew</th><th>Trade</th><th class="n">Headcount</th><th class="n">Hours / day</th><th class="n">Capacity / week</th></tr></thead><tbody>${db.crews.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.trade)}</td>
    <td class="n"><input type="number" min="0" max="999" step="1" value="${c.headcount}" data-crew="${c.id}" data-k="headcount" aria-label="Headcount of ${esc(c.name)}" style="width:80px" /></td>
    <td class="n"><input type="number" min="1" max="16" step="0.5" value="${c.hoursPerDay}" data-crew="${c.id}" data-k="hoursPerDay" aria-label="Hours per day of ${esc(c.name)}" style="width:80px" /></td>
    <td class="n">${num(c.headcount * c.hoursPerDay * 6)} h</td></tr>`).join('')}</tbody>`;
}
$('[data-r=weeks]').addEventListener('change', (e) => { weeks = +(e.target as HTMLSelectElement).value; render(); });
$('[data-r=crews]').addEventListener('change', (e) => {
  const i = (e.target as Element).closest<HTMLInputElement>('[data-crew]'); if (!i) return;
  const val = +i.value, k = i.dataset.k as 'headcount' | 'hoursPerDay';
  if (!(val >= 0) || (k === 'hoursPerDay' && (val < 1 || val > 16))) { toast(k === 'hoursPerDay' ? 'Hours per day: 1–16' : 'Headcount must be 0 or more'); render(); return; }
  const c = load().crews.find((x) => x.id === i.dataset.crew)!;
  mutate((db) => { const x = db.crews.find((y) => y.id === c.id)!; x[k] = k === 'headcount' ? Math.round(val) : val; }, `${c.name}: ${k === 'headcount' ? 'headcount' : 'hours per day'} ${c[k]} → ${val}`);
});
onChange(render);
