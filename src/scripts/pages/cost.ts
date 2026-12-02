import { load } from '../../lib/store';
import { derive } from '../../lib/derive';
import { sCurve } from '../../lib/evm';
import { lineChart } from '../../lib/draw/charts';
import { esc, money, idx, pct, date } from '../../lib/fmt';
import { $, onChange, openTask } from '../ui';

function render() {
  const db = load(), v = derive(db), e = v.e, cur = db.project.currency, m = (x: number | null) => money(x, cur);
  const tile = (label: string, val: string, sub: string, cls = '', tip = '') => `<div class="kpi ${cls}"${tip ? ` data-tip="${esc(tip)}"` : ''}><span>${label}</span><strong style="font-size:21px">${val}</strong><small>${sub}</small></div>`;
  $('[data-c=kpis]').innerHTML = [
    tile('Budget (BAC)', m(e.bac), `${db.tasks.length} work packages`, '', 'Budget at completion: sum of baseline budgets'),
    tile('Planned value (PV)', m(e.pv), `${pct(e.pctPlanned, 1)} of BAC planned by today`),
    tile('Earned value (EV)', m(e.ev), `${pct(e.pctComplete, 1)} of the work done`),
    tile('Actual cost (AC)', m(e.ac), `${pct(e.pctSpent, 1)} of BAC spent`),
    tile('Schedule (SV · SPI)', `${idx(e.spi)}`, `SV ${m(e.sv)}`, e.spi != null && e.spi < 0.95 ? 'warn' : e.spi != null && e.spi >= 1 ? 'good' : '', 'SPI < 1: less work done than planned'),
    tile('Cost (CV · CPI)', `${idx(e.cpi)}`, `CV ${m(e.cv)}`, e.cpi != null && e.cpi < 0.95 ? 'warn' : e.cpi != null && e.cpi >= 1 ? 'good' : '', 'CPI < 1: the work done cost more than its budget'),
    tile('Forecast at completion (EAC)', m(e.eac), `VAC ${m(e.vac)} · ETC ${m(e.etc)}`, e.vac != null && e.vac < 0 ? 'bad' : 'good', 'EAC = BAC ÷ CPI; VAC = BAC − EAC (negative = overrun)'),
    tile('Earned schedule', `${e.svt >= 0 ? '+' : '−'}${Math.abs(e.svt).toFixed(1)} d`, `SPI(t) ${idx(e.spit)} · duration forecast ${e.ieacDays ? Math.round(e.ieacDays) : '—'} of ${e.plannedDays} d`, e.svt < -2 ? 'warn' : '', 'ES = time at which baseline PV equalled today’s EV; SV(t) = ES − AT in working days'),
  ].join('');
  const end = [v.forecastFinish, v.contract, v.baselineFinish ?? v.contract].sort().pop()!;
  const sc = sCurve(db.tasks, v.wi, db.project.start, end, db.history);
  $('[data-c=scurve]').innerHTML = lineChart({
    label: 'S-curve', h: 320, yFmt: (y) => money(y, cur, 0),
    series: [
      { key: 'pv', label: 'Planned value (baseline)', cls: 's-pv', dash: true, pts: sc.pv.map((x) => ({ date: x.date, y: x.pv })) },
      { key: 'ev', label: 'Earned value', cls: 's-ev', pts: sc.actual.map((x) => ({ date: x.date, y: x.ev })), tip: (p) => `Earned value ${date(p.date)}\n${m(p.y)}` },
      { key: 'ac', label: 'Actual cost', cls: 's-ac', pts: sc.actual.map((x) => ({ date: x.date, y: x.ac })), tip: (p) => `Actual cost ${date(p.date)}\n${m(p.y)}` },
    ],
    marks: [{ date: v.today, label: 'Today', cls: 'today' }, { date: v.contract, label: 'Contract delivery', cls: 'contract' }, ...(v.forecastFinish !== v.contract ? [{ date: v.forecastFinish, label: 'Forecast', cls: 'fc' }] : [])],
    hlines: [{ y: e.bac, label: `BAC ${m(e.bac)}`, cls: 'one' }, ...(e.eac ? [{ y: e.eac, label: `EAC ${m(e.eac)}`, cls: 'fc' }] : [])],
  });
  const hist = db.history.filter((h) => h.pv > 0 && h.ac > 0);
  $('[data-c=trend]').innerHTML = hist.length > 1 ? lineChart({
    label: 'SPI and CPI over time', h: 240, yFmt: (y) => y.toFixed(2), yMin: 0.7, yMax: 1.2,
    series: [
      { key: 'spi', label: 'SPI = EV / PV', cls: 's-spi', pts: hist.map((h) => ({ date: h.date, y: Math.max(0.7, Math.min(1.2, h.ev / h.pv)) })), tip: (p) => `SPI ${date(p.date)}: ${p.y.toFixed(2)}` },
      { key: 'cpi', label: 'CPI = EV / AC', cls: 's-cpi', pts: hist.map((h) => ({ date: h.date, y: Math.max(0.7, Math.min(1.2, h.ev / h.ac)) })), tip: (p) => `CPI ${date(p.date)}: ${p.y.toFixed(2)}` },
    ],
    hlines: [{ y: 1, label: '1.00', cls: 'one' }],
  }) + '<p class="fine">Values clipped to 0.70–1.20. Early weeks swing widely because PV and EV are small.</p>' : '<p class="empty">Needs at least two weekly snapshots. One is recorded each week when progress is updated.</p>';
  const f = (x: number | null, d = 2) => (x == null ? '—' : x.toFixed(d));
  const cr = (x: number) => (cur === 'INR' ? (x / 1e7).toFixed(2) + ' cr' : money(x, cur));
  $('[data-c=formula]').innerHTML = [
    `SV  = EV − PV = ${cr(e.ev)} − ${cr(e.pv)} = <b>${cr(e.sv)}</b>`,
    `SPI = EV ÷ PV = <b>${f(e.spi, 3)}</b>`,
    `CV  = EV − AC = ${cr(e.ev)} − ${cr(e.ac)} = <b>${cr(e.cv)}</b>`,
    `CPI = EV ÷ AC = <b>${f(e.cpi, 3)}</b>`,
    `EAC = BAC ÷ CPI = ${cr(e.bac)} ÷ ${f(e.cpi, 3)} = <b>${e.eac ? cr(e.eac) : '—'}</b>`,
    `ETC = EAC − AC = <b>${e.etc != null ? cr(e.etc) : '—'}</b>   VAC = BAC − EAC = <b>${e.vac != null ? cr(e.vac) : '—'}</b>`,
    `TCPI = (BAC − EV) ÷ (BAC − AC) = <b>${f(e.tcpi, 3)}</b>  efficiency needed from now on to finish on budget`,
    `ES = ${e.es.toFixed(1)} d, AT = ${e.at} d → SV(t) = <b>${e.svt.toFixed(1)} d</b>, SPI(t) = <b>${f(e.spit, 3)}</b>`,
  ].join('<br>');
  $('[data-c=sfi]').innerHTML = `<thead><tr><th>SFI group</th><th class="n">BAC</th><th class="n">PV</th><th class="n">EV</th><th class="n">AC</th><th class="n">SV</th><th class="n">CV</th><th class="n">SPI</th><th class="n">CPI</th><th class="n">EAC</th></tr></thead><tbody>${v.bySfi.map((s) => {
    const spi = s.pv ? s.ev / s.pv : null, cpi = s.ac ? s.ev / s.ac : null;
    const c = (x: number | null) => (x == null ? '' : x < 0.95 ? 'color:var(--fail)' : x >= 1 ? 'color:var(--pass)' : '');
    return `<tr><td><a href="/work/?sfi=${s.code}">${s.code} · ${esc(s.name)}</a></td><td class="n">${m(s.budget)}</td><td class="n">${m(s.pv)}</td><td class="n">${m(s.ev)}</td><td class="n">${m(s.ac)}</td><td class="n">${m(s.ev - s.pv)}</td><td class="n">${m(s.ev - s.ac)}</td><td class="n" style="${c(spi)}">${idx(spi)}</td><td class="n" style="${c(cpi)}">${idx(cpi)}</td><td class="n">${cpi ? m(s.budget / cpi) : '—'}</td></tr>`;
  }).join('')}<tr><td><b>Project</b></td><td class="n"><b>${m(e.bac)}</b></td><td class="n">${m(e.pv)}</td><td class="n">${m(e.ev)}</td><td class="n">${m(e.ac)}</td><td class="n">${m(e.sv)}</td><td class="n">${m(e.cv)}</td><td class="n">${idx(e.spi)}</td><td class="n">${idx(e.cpi)}</td><td class="n">${m(e.eac)}</td></tr></tbody>`;
  const vars = db.tasks.filter((t) => t.actualCost > 0).map((t) => ({ t, ev: (t.baseline?.budget ?? t.budget) * t.progress / 100 })).map((x) => ({ ...x, cv: x.ev - x.t.actualCost })).sort((a, b) => a.cv - b.cv).slice(0, 8);
  $('[data-c=var]').innerHTML = `<thead><tr><th>Code</th><th>Work package</th><th class="n">EV</th><th class="n">AC</th><th class="n">CV</th><th class="n">CPI</th></tr></thead><tbody>${vars.map((x) => `<tr><td><button type="button" class="btn sm" data-task="${x.t.id}">${esc(x.t.code)}</button></td><td>${esc(x.t.name)} <span class="sub">${esc(x.t.trade)} · ${x.t.progress}%</span></td><td class="n">${m(x.ev)}</td><td class="n">${m(x.t.actualCost)}</td><td class="n" style="color:${x.cv < 0 ? 'var(--fail)' : 'var(--pass)'}">${m(x.cv)}</td><td class="n">${idx(x.ev / x.t.actualCost)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No costs booked yet.</td></tr>'}</tbody>`;
}
document.addEventListener('click', (e) => { const t = (e.target as Element).closest<HTMLElement>('[data-task]'); if (t && !t.closest('.drawer')) openTask(t.dataset.task!); });
onChange(render);
