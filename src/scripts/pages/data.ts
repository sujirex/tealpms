import { load, mutate, setBaseline, resetDemo, resetEmpty, replaceDb, today } from '../../lib/store';
import { derive } from '../../lib/derive';
import { PHASES, TRADES, type Db, type Task, type Dep } from '../../lib/model';
import { esc, date } from '../../lib/fmt';
import { createsCycle } from '../../lib/cpm';
import { $, onChange, toast, normalise } from '../ui';

const form = $('[data-d=proj]') as HTMLFormElement;
function fill() {
  const p = load().project;
  const set = (n: string, val: unknown) => { const el = form.elements.namedItem(n) as HTMLInputElement | null; if (el) el.value = String(val ?? ''); };
  for (const k of ['title', 'kind', 'yard', 'start', 'contractDelivery', 'workdays', 'currency', 'rate'] as const) set(k, p[k]);
  set('holidays', p.holidays.join('\n'));
  for (const [k, val] of Object.entries(p.vessel)) set('v.' + k, val);
}
function render() {
  const db = load(), v = derive(db);
  if (!form.contains(document.activeElement)) fill();
  $('[data-d=zones]').innerHTML = `<thead><tr><th>Code</th><th>Name</th><th>Blocks</th><th>Position (fraction of LOA)</th><th>Level</th></tr></thead><tbody>${db.zones.map((z) => `<tr><td class="mono">${esc(z.code)}</td>
    <td><input type="text" value="${esc(z.name)}" data-zone="${z.id}" data-k="name" maxlength="60" aria-label="Name of zone ${esc(z.code)}" /></td>
    <td><input type="text" value="${esc(z.blocks)}" data-zone="${z.id}" data-k="blocks" maxlength="60" aria-label="Blocks of zone ${esc(z.code)}" /></td>
    <td class="mono">${z.x0.toFixed(2)} – ${z.x1.toFixed(2)}</td><td>${z.level}</td></tr>`).join('')}</tbody>`;
  $('[data-d=base]').innerHTML = `<p class="muted">The baseline is the frozen plan that progress and planned value are measured against. ${db.project.baselineSetAt ? `Current baseline set on <b>${date(db.project.baselineSetAt)}</b>; it finishes ${date(v.baselineFinish)}.` : 'No baseline is set yet.'}${v.noBaseline ? ` <b>${v.noBaseline}</b> work package(s) have no baseline.` : ''}</p>
    <p class="muted">Setting a new baseline copies today's forecast dates and current budgets. Do it once the plan is agreed, and again only for an approved change (for example a variation order). Earned value history before today stays as recorded.</p>
    <button type="button" class="btn" data-d="setbase">Set baseline from today's forecast</button>`;
  $('[data-d=act]').innerHTML = db.activity.slice(0, 40).map((a) => `<li><span class="when">${esc(a.t.slice(0, 10))}</span><span>${esc(a.text)}</span></li>`).join('') || '<li class="muted">Nothing yet.</li>';
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(form), g = (k: string) => String(fd.get(k) ?? '').trim(), n = (k: string) => +g(k);
  const err = (m: string) => { const el = $('[data-d=perr]'); el.textContent = m; el.hidden = !m; };
  const hol = g('holidays').split(/[\s,;]+/).filter(Boolean);
  if (!g('title') || !g('v.name')) return err('Project title and vessel name are required.');
  if (!g('start') || !g('contractDelivery') || g('contractDelivery') <= g('start')) return err('Contract delivery must be after the project start.');
  if (hol.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) return err('Holidays must be dates like 2027-01-26, one per line.');
  if (!(n('v.loa') > 0 && n('v.beam') > 0 && n('v.depth') > 0 && n('v.draught') > 0)) return err('LOA, breadth, depth and draught must be positive.');
  if (n('v.draught') >= n('v.depth')) return err('Draught must be less than depth.');
  err('');
  mutate((db) => {
    Object.assign(db.project, { title: g('title'), kind: g('kind'), yard: g('yard'), start: g('start'), contractDelivery: g('contractDelivery'), workdays: n('workdays'), currency: g('currency'), rate: n('rate') || 0, holidays: [...new Set(hol)].sort() });
    Object.assign(db.project.vessel, { name: g('v.name'), hullNo: g('v.hullNo'), type: g('v.type'), owner: g('v.owner'), classSociety: g('v.classSociety'), flag: g('v.flag'), loa: n('v.loa'), beam: n('v.beam'), depth: n('v.depth'), draught: n('v.draught'), dwt: n('v.dwt') || 0, gt: n('v.gt') || 0, mainEngine: g('v.mainEngine') });
  }, 'Project particulars updated', 'data');
  toast('Project saved');
});
document.addEventListener('change', (e) => {
  const i = (e.target as Element).closest<HTMLInputElement>('[data-zone]'); if (!i) return;
  const z = load().zones.find((x) => x.id === i.dataset.zone)!;
  mutate((db) => { (db.zones.find((x) => x.id === z.id)! as unknown as Record<string, string>)[i.dataset.k!] = i.value.trim(); }, `Zone ${z.code}: ${i.dataset.k} updated`, 'data');
});
document.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-d]'); if (!el) return;
  const k = el.dataset.d;
  if (k === 'setbase') {
    if (!confirm('Replace the baseline with today\'s forecast dates and budgets? Schedule and cost variances will then be measured from the new plan.')) return;
    mutate((db) => setBaseline(db), 'New baseline set from the forecast', 'baseline'); toast('Baseline set');
  }
  if (k === 'exp') {
    const db = load(), blob = new Blob([JSON.stringify({ app: 'TealPMS', exported: new Date().toISOString(), ...db }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `TealPMS_${db.project.vessel.name.replace(/[^\w-]+/g, '_')}_${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  if (k === 'tpl') {
    const csv = 'code,name,sfi,zone,phase,trade,duration_wd,predecessors,budget,planned_hours,progress_pct\nWP90,Example — sea chest gratings,221,ER,Outfitting,Steel,6,WP15,450000,320,0\n';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'TealPMS_work-packages_template.csv'; a.click();
  }
  if (k === 'demo' && confirm('Replace the current project with the demo tanker? This cannot be undone.')) { resetDemo(); toast('Demo project loaded'); fill(); }
  if (k === 'empty' && confirm('Start an empty project? All work packages, costs, inspections and punch items are removed. This cannot be undone.')) { resetEmpty(); toast('Empty project started'); fill(); }
});

$('[data-d=imp]').addEventListener('change', async (e) => {
  const inp = e.target as HTMLInputElement, f = inp.files?.[0]; inp.value = ''; if (!f) return;
  const msg = $('[data-d=impmsg]');
  try {
    const d = JSON.parse(await f.text()) as Db & { app?: string };
    if (d.version !== 3 || !d.project || !Array.isArray(d.tasks) || !Array.isArray(d.zones)) throw new Error('This is not a TealPMS v3 backup.');
    const ids = new Set(d.tasks.map((t) => t.id));
    for (const t of d.tasks) if (typeof t.id !== 'string' || !Array.isArray(t.preds) || t.preds.some((p) => !ids.has(p.id))) throw new Error(`Work package ${t.code ?? '?'} is malformed or links to a missing package.`);
    if (!confirm(`Restore "${d.project.title}" (${d.tasks.length} work packages)? It replaces the current project.`)) return;
    delete d.app; d.inspections ??= []; d.punch ??= []; d.crews ??= []; d.history ??= []; d.activity ??= [];
    d.activity.unshift({ t: new Date().toISOString(), text: `Restored from ${f.name}`, kind: 'data' });
    replaceDb(d); fill(); msg.textContent = `Restored ${d.tasks.length} work packages from ${f.name}.`;
  } catch (er) { msg.textContent = `Restore failed: ${(er as Error).message}`; }
});

$('[data-d=csv]').addEventListener('change', async (e) => {
  const inp = e.target as HTMLInputElement, f = inp.files?.[0]; inp.value = ''; if (!f) return;
  const msg = $('[data-d=impmsg]');
  try {
    const rows = parseCsv(await f.text());
    const head = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
    const col = (n: string) => head.indexOf(n);
    for (const need of ['code', 'name', 'duration_wd']) if (col(need) < 0) throw new Error(`Missing column "${need}".`);
    const db0 = load(), byCode = new Map(db0.tasks.map((t) => [t.code.toLowerCase(), t]));
    const incoming: { row: string[]; line: number }[] = rows.filter((r) => r.some((c) => c.trim())).map((row, i) => ({ row, line: i + 2 }));
    const cell = (r: string[], n: string) => (col(n) >= 0 ? (r[col(n)] ?? '').trim() : '');
    const zoneId = (code: string) => db0.zones.find((z) => z.code.toLowerCase() === code.toLowerCase())?.id ?? null;
    const next: Task[] = structuredClone(db0.tasks);
    const all = new Map(next.map((t) => [t.code.toLowerCase(), t]));
    let added = 0, updated = 0;
    for (const { row, line } of incoming) {
      const code = cell(row, 'code'); if (!code) throw new Error(`Line ${line}: code is empty.`);
      const dur = Math.round(+cell(row, 'duration_wd')); if (!(dur >= 0)) throw new Error(`Line ${line}: duration must be a number of working days.`);
      const phase = cell(row, 'phase'), trade = cell(row, 'trade');
      if (phase && !PHASES.includes(phase as Task['phase'])) throw new Error(`Line ${line}: phase must be one of ${PHASES.join(', ')}.`);
      if (trade && !TRADES.includes(trade as Task['trade'])) throw new Error(`Line ${line}: trade must be one of ${TRADES.join(', ')}.`);
      let t = all.get(code.toLowerCase());
      if (!t) { t = { id: `T${Date.now().toString(36)}${added}`, code, name: '', sfi: '100', zoneId: null, phase: 'Outfitting', trade: 'Mechanical', duration: 0, preds: [], budget: 0, hours: 0, progress: 0, actualCost: 0, actualHours: 0, actualStart: null, actualFinish: null, status: 'Not started', notes: '' }; next.push(t); all.set(code.toLowerCase(), t); added++; } else updated++;
      t.name = cell(row, 'name') || t.name; t.duration = dur;
      if (cell(row, 'sfi')) t.sfi = cell(row, 'sfi');
      if (cell(row, 'zone')) t.zoneId = zoneId(cell(row, 'zone'));
      if (phase) t.phase = phase as Task['phase']; if (trade) t.trade = trade as Task['trade'];
      if (cell(row, 'budget')) t.budget = Math.round(+cell(row, 'budget') || 0);
      if (cell(row, 'planned_hours')) t.hours = Math.round(+cell(row, 'planned_hours') || 0);
      if (cell(row, 'progress_pct')) { t.progress = +cell(row, 'progress_pct') || 0; normalise(t); }
      (t as Task & { _preds?: string })._preds = cell(row, 'predecessors');
    }
    for (const t of next) {
      const raw = (t as Task & { _preds?: string })._preds; delete (t as Task & { _preds?: string })._preds;
      if (raw == null) continue;
      t.preds = raw.split(/[;,]/).map((x) => x.trim()).filter(Boolean).map((x): Dep => {
        const m = /^(\S+)(?:\s+(FS|SS|FF)\s*([+-]\d+)?)?$/i.exec(x); if (!m) throw new Error(`${t.code}: cannot read predecessor "${x}".`);
        const p = all.get(m[1].toLowerCase()); if (!p) throw new Error(`${t.code}: predecessor ${m[1]} does not exist.`);
        return { id: p.id, type: ((m[2] || 'FS').toUpperCase()) as Dep['type'], lag: m[3] ? +m[3] : 0 };
      });
    }
    for (const t of next) for (const p of t.preds) if (createsCycle(next.map((x) => (x.id === t.id ? { ...x, preds: x.preds.filter((q) => q !== p) } : x)), t.id, p.id)) throw new Error(`${t.code}: its predecessors form a loop.`);
    mutate((db) => { db.tasks = next; }, `Imported ${f.name}: ${added} added, ${updated} updated`, 'data');
    msg.textContent = `Imported ${added} new and ${updated} updated work packages from ${f.name}.${added ? ' New packages have no baseline until you set one.' : ''}`;
    void byCode;
  } catch (er) { msg.textContent = `Import failed: ${(er as Error).message} Nothing was changed.`; }
});

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF */
function parseCsv(s: string) {
  const out: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
}
onChange(render);
