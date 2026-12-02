import { load, mutate } from '../../lib/store';
import { derive } from '../../lib/derive';
import { lineChart } from '../../lib/draw/charts';
import { esc, date } from '../../lib/fmt';
import { addDays } from '../../lib/calendar';
import type { InspResult, Party, Punch, PunchCat } from '../../lib/model';
import { $, $$, onChange, openTask, toast } from '../ui';

const st = { pf: 'open', pc: '' };
const RESULTS: InspResult[] = ['Planned', 'Accepted', 'Accepted with comments', 'Rejected'];

function render() {
  const db = load(), v = derive(db), today = v.today;
  const open = db.punch.filter((p) => !p.closed), overdue = open.filter((p) => p.due < today);
  const held = db.inspections.filter((i) => i.result !== 'Planned'), rej = db.inspections.filter((i) => i.result === 'Rejected');
  const next7 = db.inspections.filter((i) => i.result === 'Planned' && i.date >= today && i.date <= addDays(today, 7));
  $('[data-q=kpis]').innerHTML = [
    `<div class="kpi ${open.some((p) => p.cat === 'A') ? 'bad' : ''}"><span>Open punch</span><strong>${open.length}</strong><small>A ${open.filter((p) => p.cat === 'A').length} · B ${open.filter((p) => p.cat === 'B').length} · C ${open.filter((p) => p.cat === 'C').length}</small></div>`,
    `<div class="kpi ${overdue.length ? 'warn' : ''}"><span>Overdue</span><strong>${overdue.length}</strong><small>past due date</small></div>`,
    `<div class="kpi"><span>Inspections held</span><strong>${held.length}/${db.inspections.length}</strong><small>${held.filter((i) => i.result === 'Accepted').length} accepted first time</small></div>`,
    `<div class="kpi ${rej.length ? 'warn' : ''}"><span>Rejected · next 7 days</span><strong>${rej.length} · ${next7.length}</strong><small>re-inspections · planned</small></div>`,
  ].join('');

  // burn-down: open count at the end of each week
  if (db.punch.length) {
    const first = db.punch.map((p) => p.raised).sort()[0];
    const pts: { date: string; open: number; raised: number }[] = [];
    for (let d = first; d <= today; d = addDays(d, 7)) pts.push({ date: d, open: db.punch.filter((p) => p.raised <= d && (!p.closed || p.closed > d)).length, raised: db.punch.filter((p) => p.raised <= d).length });
    pts.push({ date: today, open: open.length, raised: db.punch.length });
    $('[data-q=burn]').innerHTML = lineChart({ label: 'Punch burn-down', h: 220, yFmt: (y) => String(Math.round(y)),
      series: [{ key: 'raised', label: 'Raised to date', cls: 's-raised', dash: true, pts: pts.map((p) => ({ date: p.date, y: p.raised })) }, { key: 'open', label: 'Open', cls: 's-open', pts: pts.map((p) => ({ date: p.date, y: p.open })) }],
      marks: [{ date: v.contract, label: 'Contract delivery', cls: 'contract' }], xTo: v.contract });
  } else $('[data-q=burn]').innerHTML = '<p class="empty">No punch items yet.</p>';

  const zoneName = (id: string | null) => (id ? db.zones.find((z) => z.id === id)?.code ?? '' : 'Ship');
  $('[data-q=zones]').innerHTML = `<option value="">Whole ship</option>${db.zones.map((z) => `<option value="${z.id}">${esc(z.code)} · ${esc(z.name)}</option>`).join('')}`;
  $('[data-q=tasks]').innerHTML = `<option value="">—</option>${db.tasks.map((t) => `<option value="${t.id}">${esc(t.code)} · ${esc(t.name)}</option>`).join('')}`;
  ($('[data-q=pf]') as HTMLSelectElement).value = st.pf; ($('[data-q=pc]') as HTMLSelectElement).value = st.pc;
  const list = db.punch.filter((p) => (st.pf === 'all' || (st.pf === 'open' ? !p.closed : st.pf === 'closed' ? !!p.closed : !p.closed && p.due < today)) && (!st.pc || p.cat === st.pc))
    .sort((a, b) => (a.closed ? 1 : 0) - (b.closed ? 1 : 0) || a.cat.localeCompare(b.cat) || a.due.localeCompare(b.due));
  $('[data-q=punch]').innerHTML = `<thead><tr><th class="n">#</th><th>Cat</th><th>Deficiency</th><th>Zone</th><th>Raised</th><th>Due</th><th>Status</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>${list.map((p) => `<tr>
    <td class="n">${p.no}</td><td><span class="chip ${p.cat === 'A' ? 'bad' : p.cat === 'B' ? 'warn' : ''}">${p.cat}</span></td>
    <td><span class="nm">${esc(p.text)}</span><span class="sub">SFI ${esc(p.sfi)} · ${esc(p.raisedBy)} · responsible ${esc(p.owner)}</span></td>
    <td>${esc(zoneName(p.zoneId))}</td><td>${date(p.raised, false)}</td><td style="${!p.closed && p.due < today ? 'color:var(--fail);font-weight:600' : ''}">${date(p.due, false)}</td>
    <td>${p.closed ? `<span class="chip ok">closed ${date(p.closed, false)}</span>` : p.due < today ? '<span class="chip late">overdue</span>' : '<span class="chip">open</span>'}</td>
    <td><button type="button" class="btn sm" data-close="${p.id}">${p.closed ? 'Reopen' : 'Close'}</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No punch items match.</td></tr>'}</tbody>`;

  const ins = db.inspections.slice().sort((a, b) => a.date.localeCompare(b.date));
  $('[data-q=insp]').innerHTML = `<thead><tr><th>Date</th><th>Inspection</th><th>Attending</th><th>Work package</th><th>Result</th><th>Remarks</th></tr></thead><tbody>${ins.map((i) => {
    const t = db.tasks.find((x) => x.id === i.taskId);
    return `<tr><td style="${i.result === 'Planned' && i.date < today ? 'color:var(--warn);font-weight:600' : ''}">${date(i.date)}</td><td><span class="nm">${esc(i.title)}</span><span class="sub">${esc(i.ref)} · ${esc(zoneName(i.zoneId))}</span></td><td>${esc(i.party.join(', '))}</td>
      <td>${t ? `<button type="button" class="btn sm" data-task="${t.id}">${esc(t.code)}</button>` : '—'}</td>
      <td><select data-res="${i.id}" aria-label="Result of ${esc(i.title)}">${RESULTS.map((r) => `<option${r === i.result ? ' selected' : ''}>${r}</option>`).join('')}</select></td>
      <td><input type="text" value="${esc(i.remarks)}" data-rem="${i.id}" maxlength="200" aria-label="Remarks for ${esc(i.title)}" /></td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">No inspections.</td></tr>'}</tbody>`;
}

$('[data-q=pf]').addEventListener('change', (e) => { st.pf = (e.target as HTMLSelectElement).value; render(); });
$('[data-q=pc]').addEventListener('change', (e) => { st.pc = (e.target as HTMLSelectElement).value; render(); });
const toggle = (btn: string, form: string, show: boolean) => { const f = $(`[data-q=${form}]`) as HTMLFormElement; f.hidden = !show; $(`[data-q=${btn}]`).setAttribute('aria-expanded', String(show)); if (show) (f.querySelector('input') as HTMLInputElement).focus(); };
$('[data-q=addp]').addEventListener('click', () => { const f = $('[data-q=pform]') as HTMLFormElement; (f.elements.namedItem('due') as HTMLInputElement).value = addDays(derive(load()).today, 28); toggle('addp', 'pform', f.hidden); });
$('[data-q=pcancel]').addEventListener('click', () => toggle('addp', 'pform', false));
$('[data-q=addi]').addEventListener('click', () => { const f = $('[data-q=iform]') as HTMLFormElement; (f.elements.namedItem('date') as HTMLInputElement).value = addDays(derive(load()).today, 7); toggle('addi', 'iform', f.hidden); });
$('[data-q=icancel]').addEventListener('click', () => toggle('addi', 'iform', false));

$('[data-q=pform]').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement, fd = new FormData(f), g = (k: string) => String(fd.get(k) ?? '').trim();
  const err = $('[data-q=perr]');
  if (!g('text') || !g('due')) { err.textContent = 'Deficiency and due date are required.'; err.hidden = false; return; }
  if (!/^[1-8]\d{0,3}$/.test(g('sfi'))) { err.textContent = 'SFI code is 1–4 digits starting with 1–8.'; err.hidden = false; return; }
  err.hidden = true;
  const db0 = load();
  const p: Punch = { id: `PL${Date.now().toString(36)}`, no: Math.max(0, ...db0.punch.map((x) => x.no)) + 1, zoneId: g('zoneId') || null, sfi: g('sfi'), text: g('text'), cat: g('cat') as PunchCat, raisedBy: g('raisedBy') as Party, raised: derive(db0).today, due: g('due'), closed: null, owner: g('owner') || 'Production' };
  mutate((db) => { db.punch.push(p); }, `Punch #${p.no} (cat ${p.cat}) raised: ${p.text}`, 'quality');
  f.reset(); toggle('addp', 'pform', false); toast(`Punch item #${p.no} added`);
});
$('[data-q=iform]').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement, fd = new FormData(f), g = (k: string) => String(fd.get(k) ?? '').trim();
  const party = fd.getAll('party').map(String) as Party[];
  const err = $('[data-q=ierr]');
  if (!g('title') || !g('date') || !party.length) { err.textContent = 'Title, date and at least one attending party are required.'; err.hidden = false; return; }
  err.hidden = true;
  const db0 = load(), t = db0.tasks.find((x) => x.id === g('taskId'));
  mutate((db) => { db.inspections.push({ id: `I${Date.now().toString(36)}`, taskId: t?.id ?? null, zoneId: t?.zoneId ?? null, title: g('title'), party, date: g('date'), result: 'Planned', ref: g('ref'), remarks: '' }); }, `Inspection planned ${g('date')}: ${g('title')}`, 'quality');
  f.reset(); toggle('addi', 'iform', false); toast('Inspection added');
});
document.addEventListener('click', (e) => {
  const el = e.target as Element;
  const c = el.closest<HTMLElement>('[data-close]');
  if (c) {
    const p = load().punch.find((x) => x.id === c.dataset.close)!, today = derive(load()).today;
    mutate((db) => { const x = db.punch.find((y) => y.id === p.id)!; x.closed = x.closed ? null : today; }, `Punch #${p.no} ${p.closed ? 'reopened' : 'closed'}`, 'quality');
    return;
  }
  const t = el.closest<HTMLElement>('[data-task]'); if (t && !t.closest('.drawer')) openTask(t.dataset.task!);
});
document.addEventListener('change', (e) => {
  const el = e.target as HTMLElement;
  const r = el.closest<HTMLSelectElement>('[data-res]');
  if (r) {
    const i = load().inspections.find((x) => x.id === r.dataset.res)!;
    mutate((db) => {
      const x = db.inspections.find((y) => y.id === i.id)!; x.result = r.value as InspResult;
      const t = db.tasks.find((y) => y.id === x.taskId);
      if (t && x.result.startsWith('Accepted') && t.status === 'Awaiting inspection') t.status = 'Done';
    }, `Inspection "${i.title}": ${i.result} → ${r.value}`, 'quality');
    return;
  }
  const m = el.closest<HTMLInputElement>('[data-rem]');
  if (m) { const i = load().inspections.find((x) => x.id === m.dataset.rem)!; mutate((db) => { db.inspections.find((y) => y.id === i.id)!.remarks = m.value.trim(); }, `Inspection "${i.title}": remarks updated`, 'quality'); }
});
onChange(render);
void $$;
