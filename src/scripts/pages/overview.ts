import { load } from '../../lib/store';
import { derive } from '../../lib/derive';
import { profile } from '../../lib/draw/ship';
import { lineChart, progressBars } from '../../lib/draw/charts';
import { esc, date, money, pct, idx, plural, signed } from '../../lib/fmt';
import { addDays, diffDays } from '../../lib/calendar';
import { sCurve } from '../../lib/evm';
import { $, onChange } from '../ui';

onChange(() => {
  const db = load(), v = derive(db), p = db.project, cur = p.currency, e = v.e;
  $('[data-o=title]').textContent = `${p.vessel.name}`;
  $('[data-o=sub]').textContent = `${p.title} · ${p.kind} at ${p.yard || 'the yard'} · ${p.vessel.type || ''}`.replace(/ · $/, '');
  $('[data-o=alerts]').innerHTML = v.alerts.length ? v.alerts.map((a) => `<li class="${a.level}"><a href="${a.href}">${esc(a.text)}</a></li>`).join('') : '<li><a href="/schedule/">No schedule, cost or quality alerts.</a></li>';

  const late = v.slipDays > 0;
  $('[data-o=kpis]').innerHTML = [
    `<div class="kpi" data-tip="Earned value ÷ budget at completion: the share of the budgeted work that is physically done.\nPlanned today: ${pct(e.pctPlanned, 1)}"><span>Physical progress</span><strong>${pct(e.pctComplete, 1)}</strong><small>planned ${pct(e.pctPlanned, 1)} · ${signed(e.pctComplete - e.pctPlanned, 1)} pts</small></div>`,
    `<div class="kpi ${late ? 'bad' : v.slipDays > -6 ? 'warn' : 'good'}" data-tip="Finish of the critical path, scheduled from today with remaining durations.\nContract delivery ${date(v.contract)}"><span>Forecast delivery</span><strong>${date(v.forecastFinish)}</strong><small>${late ? `${v.slipDays} working days late` : `${-v.slipDays} working days ahead of contract`}</small></div>`,
    `<div class="kpi ${e.spi != null && e.spi < 0.95 ? 'warn' : ''}" data-tip="SPI = EV ÷ PV (cost-weighted schedule efficiency). SPI(t) = earned schedule ÷ actual time, which stays valid late in the project."><span>SPI · SPI(t)</span><strong>${idx(e.spi)} · ${idx(e.spit)}</strong><small>${e.svt < 0 ? `${Math.abs(e.svt).toFixed(1)} working days behind plan` : `${e.svt.toFixed(1)} days ahead`}</small></div>`,
    `<div class="kpi ${e.cpi != null && e.cpi < 0.95 ? 'warn' : ''}" data-tip="CPI = EV ÷ AC. EAC = BAC ÷ CPI: final cost if the cost efficiency so far continues."><span>CPI · cost forecast</span><strong>${idx(e.cpi)}</strong><small>EAC ${money(e.eac, cur)} vs budget ${money(e.bac, cur)}</small></div>`,
  ].join('');

  $('[data-o=ship]').innerHTML = profile(p.vessel, v.zones);
  $('[data-o=shiplegend]').innerHTML = `<span>Progress<span class="ramp"></span>0 → 100%</span><span><span class="bx bad"></span>open category A punch or rejected inspection</span><span><span class="bx warn"></span>more than 5 points behind plan</span><span class="muted">Click a zone on the Ship page for its work and punch list.</span>`;

  const end = [v.forecastFinish, v.contract, v.baselineFinish ?? v.contract].sort().pop()!;
  const sc = sCurve(db.tasks, v.wi, p.start, end, db.history);
  $('[data-o=scurve]').innerHTML = lineChart({
    label: 'S-curve', yFmt: (y) => money(y, cur, 0), h: 260,
    series: [
      { key: 'pv', label: 'Planned value (baseline)', cls: 's-pv', pts: sc.pv.map((x) => ({ date: x.date, y: x.pv })), dash: true },
      { key: 'ev', label: 'Earned value', cls: 's-ev', pts: sc.actual.map((x) => ({ date: x.date, y: x.ev })) },
      { key: 'ac', label: 'Actual cost', cls: 's-ac', pts: sc.actual.map((x) => ({ date: x.date, y: x.ac })) },
    ],
    marks: [{ date: v.today, label: 'Today', cls: 'today' }, { date: v.contract, label: 'Contract', cls: 'contract' }],
    hlines: [{ y: e.bac, label: `BAC ${money(e.bac, cur)}`, cls: 'one' }],
  });

  const crit = v.fc.critical.map((id) => db.tasks.find((t) => t.id === id)!).filter((t) => t.progress < 100);
  $('[data-o=crit]').innerHTML = crit.length ? crit.map((t) => { const s = v.fc.map.get(t.id)!; return `<li><span class="when">${date(s.finish, false)}</span><span><span class="code">${esc(t.code)}</span> ${esc(t.name)}<span class="sub muted"> ${t.progress}% · ${t.duration} d${t.baseline && s.finish > t.baseline.finish ? ` · ${v.wi.span(t.baseline.finish, s.finish)} d past baseline` : ''}</span></span></li>`; }).join('') : '<li class="muted">No remaining critical work.</li>';

  $('[data-o=sfi]').innerHTML = v.bySfi.length ? progressBars(v.bySfi.map((s) => ({ label: `${s.code} · ${s.name}`, done: s.budget ? (s.ev / s.budget) * 100 : 0, planned: s.budget ? (s.pv / s.budget) * 100 : 0,
    tip: `SFI ${s.code} · ${s.name}\nBudget ${money(s.budget, cur)} · earned ${money(s.ev, cur)} · planned ${money(s.pv, cur)}\nSPI ${s.pv ? (s.ev / s.pv).toFixed(2) : '—'} · CPI ${s.ac ? (s.ev / s.ac).toFixed(2) : '—'}`, href: `/work/?sfi=${s.code}` }))) : '<p class="empty">No work packages yet.</p>';

  const to = addDays(v.today, 14), ahead: { d: string; t: string }[] = [];
  for (const t of db.tasks) {
    const s = v.fc.map.get(t.id)!; if (s.done) continue;
    if (!t.actualStart && s.start >= v.today && s.start <= to) ahead.push({ d: s.start, t: `<span class="chip info">start</span> <span class="code">${esc(t.code)}</span> ${esc(t.name)}${s.critical ? ' <span class="chip crit">critical</span>' : ''}` });
    if (s.finish >= v.today && s.finish <= to) ahead.push({ d: s.finish, t: `<span class="chip ok">finish</span> <span class="code">${esc(t.code)}</span> ${esc(t.name)} · ${t.progress}%` });
  }
  for (const i of db.inspections) if (i.result === 'Planned' && i.date >= v.today && i.date <= to) ahead.push({ d: i.date, t: `<span class="chip wip">inspection</span> ${esc(i.title)} · ${esc(i.party.join(', '))}` });
  ahead.sort((a, b) => a.d.localeCompare(b.d));
  $('[data-o=ahead]').innerHTML = ahead.length ? ahead.slice(0, 12).map((a) => `<li><span class="when">${date(a.d, false)}</span><span>${a.t}</span></li>`).join('') : '<li class="muted">Nothing starts, finishes or is inspected in the next 14 days.</li>';

  const open = db.punch.filter((x) => !x.closed), next = db.inspections.filter((i) => i.result === 'Planned' && i.date >= v.today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const rej = db.inspections.filter((i) => i.result === 'Rejected').length;
  $('[data-o=quality]').innerHTML = `<div class="grid g3">
    <div class="kpi ${open.some((x) => x.cat === 'A') ? 'bad' : ''}"><span>Open punch</span><strong>${open.length}</strong><small>A ${open.filter((x) => x.cat === 'A').length} · B ${open.filter((x) => x.cat === 'B').length} · C ${open.filter((x) => x.cat === 'C').length}</small></div>
    <div class="kpi"><span>Inspections</span><strong>${db.inspections.filter((i) => i.result !== 'Planned').length}/${db.inspections.length}</strong><small>held · ${plural(rej, 'rejection')}</small></div>
    <div class="kpi"><span>Next inspection</span><strong style="font-size:18px">${next ? date(next.date, false) : '—'}</strong><small>${next ? esc(next.title) : 'none planned'}</small></div></div>`;
  $('[data-o=activity]').innerHTML = db.activity.slice(0, 8).map((a) => `<li><span class="when">${esc(ago(a.t))}</span><span>${esc(a.text)}</span></li>`).join('') || '<li class="muted">Nothing yet.</li>';
});

function ago(t: string) {
  const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; if (m < 1440) return `${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440); return d < 30 ? `${d} d ago` : new Date(t).toISOString().slice(0, 10);
}
void diffDays;
