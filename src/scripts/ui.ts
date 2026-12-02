/** Shared page helpers: element lookup, toast, and the work-package editor drawer. */
import type { Db, Task, Dep } from '../lib/model';
import { PHASES, TRADES, STATUSES, SFI_SUB } from '../lib/model';
import { load, mutate, nextCode, today } from '../lib/store';
import { createsCycle } from '../lib/cpm';
import { esc } from '../lib/fmt';

export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[];

export function toast(msg: string) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
}
export function onChange(fn: () => void) { addEventListener('tpms:change', fn); addEventListener('tpms:theme', fn); fn(); }

/** Money inputs: INR in lakh, other currencies in thousands, so numbers stay short */
export const moneyUnit = (db: Db) => (db.project.currency === 'INR' ? { k: 1e5, label: '₹ lakh' } : { k: 1e3, label: `${db.project.currency} thousand` });

/** Keep status, actual dates and progress consistent */
export function normalise(t: Task, d = today()) {
  t.progress = Math.round(Math.min(100, Math.max(0, +t.progress || 0)));
  if (t.progress > 0 && !t.actualStart) t.actualStart = d;
  if (t.progress >= 100 && !t.actualFinish) t.actualFinish = d < (t.actualStart ?? d) ? t.actualStart : d;
  if (t.progress < 100) t.actualFinish = null;
  if (t.progress === 0 && t.status !== 'On hold') { t.actualStart = t.status === 'In progress' ? t.actualStart : null; }
  if (t.progress >= 100 && t.status !== 'Awaiting inspection') t.status = 'Done';
  else if (t.progress < 100 && t.status === 'Done') t.status = 'In progress';
  else if (t.progress > 0 && t.status === 'Not started') t.status = 'In progress';
}

/** Quick progress change from a table, board or chart */
export function setProgress(id: string, p: number) {
  const t0 = load().tasks.find((t) => t.id === id); if (!t0) return;
  mutate((db) => {
    const t = db.tasks.find((x) => x.id === id)!;
    const before = t.progress; t.progress = p;
    // cost and hours follow progress at the planned rate unless the user has booked actuals themselves
    if (t.actualCost === Math.round(t.budget * before / 100) || t.actualCost === 0) t.actualCost = Math.round(t.budget * t.progress / 100);
    normalise(t);
  }, `${t0.code}: progress ${t0.progress}% → ${p}%`, 'progress');
}

let drawerEl: HTMLElement | null = null;
export function openTask(id: string | null) {
  const db = load();
  const isNew = !id;
  const t: Task = id ? structuredClone(db.tasks.find((x) => x.id === id)!) : {
    id: `T${Date.now().toString(36)}`, code: nextCode(db.tasks), name: '', sfi: '100', zoneId: null, phase: 'Outfitting', trade: 'Mechanical', duration: 10, preds: [],
    budget: 0, hours: 0, progress: 0, actualCost: 0, actualHours: 0, actualStart: null, actualFinish: null, status: 'Not started', notes: '',
  };
  if (!t) return;
  const mu = moneyUnit(db);
  const opt = (v: string, l: string, sel: string) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`;
  const others = db.tasks.filter((x) => x.id !== t.id);
  const predRow = (p: Dep, i: number) => `<div class="pred-row" data-i="${i}">
    <select aria-label="Predecessor ${i + 1}" data-p="id">${others.map((o) => opt(o.id, `${o.code} · ${o.name}`, p.id)).join('')}</select>
    <select aria-label="Link type" data-p="type">${['FS', 'SS', 'FF'].map((k) => opt(k, k, p.type)).join('')}</select>
    <input type="number" step="1" aria-label="Lag (working days)" data-p="lag" value="${p.lag}" />
    <button type="button" class="icon-btn" data-del-pred="${i}" aria-label="Remove predecessor">×</button></div>`;
  drawerEl?.remove(); document.querySelector('.scrim')?.remove();
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const dr = document.createElement('aside'); dr.className = 'drawer'; dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-modal', 'true'); dr.setAttribute('aria-labelledby', 'dr-title');
  dr.innerHTML = `<div class="drawer-h"><h2 id="dr-title">${isNew ? 'New work package' : `${esc(t.code)} · edit`}</h2><button type="button" class="icon-btn" data-close aria-label="Close">×</button></div>
  <form class="drawer-b" novalidate>
    <div class="fgrid">
      <label class="f">Code<input type="text" name="code" value="${esc(t.code)}" required maxlength="12" /></label>
      <label class="f wide">Name<input type="text" name="name" value="${esc(t.name)}" required maxlength="120" /></label>
      <label class="f">Phase<select name="phase">${PHASES.map((p) => opt(p, p, t.phase)).join('')}</select></label>
      <label class="f">Trade<select name="trade">${TRADES.map((p) => opt(p, p, t.trade)).join('')}</select></label>
      <label class="f">SFI code<input type="text" name="sfi" value="${esc(t.sfi)}" list="sfi-list" maxlength="4" inputmode="numeric" pattern="[1-8][0-9]{0,3}" /></label>
      <label class="f">Zone<select name="zoneId">${opt('', 'Whole ship', t.zoneId ?? '')}${db.zones.map((z) => opt(z.id, `${z.code} · ${z.name}`, t.zoneId ?? '')).join('')}</select></label>
      <label class="f">Duration (working days)<input type="number" name="duration" min="0" step="1" value="${t.duration}" /></label>
      <label class="f">Budget (${mu.label})<input type="number" name="budget" min="0" step="0.01" value="${+(t.budget / mu.k).toFixed(2)}" /></label>
      <label class="f">Planned man-hours<input type="number" name="hours" min="0" step="1" value="${t.hours}" /></label>
    </div>
    <datalist id="sfi-list">${Object.entries(SFI_SUB).map(([k, v]) => `<option value="${k}0">${esc(v)}</option>`).join('')}</datalist>
    <fieldset class="card" style="box-shadow:none"><legend class="muted">Predecessors — this work starts or finishes after them</legend>
      <div class="preds" data-preds>${t.preds.map(predRow).join('')}</div>
      <div style="margin-top:8px"><button type="button" class="btn sm" data-add-pred ${others.length ? '' : 'disabled'}>+ Predecessor</button>
      <span class="fine" style="margin-left:8px">FS: start after it finishes · SS: start after it starts · FF: finish after it finishes · lag in working days</span></div>
      <p class="err" data-pred-err hidden></p></fieldset>
    <div class="fgrid">
      <label class="f wide">Progress: <output data-pv>${t.progress}%</output><input type="range" name="progress" min="0" max="100" step="5" value="${t.progress}" /></label>
      <label class="f">Status<select name="status">${STATUSES.map((p) => opt(p, p, t.status)).join('')}</select></label>
      <label class="f">Actual start<input type="date" name="actualStart" value="${t.actualStart ?? ''}" /></label>
      <label class="f">Actual finish<input type="date" name="actualFinish" value="${t.actualFinish ?? ''}" /></label>
      <label class="f">Actual cost (${mu.label})<input type="number" name="actualCost" min="0" step="0.01" value="${+(t.actualCost / mu.k).toFixed(2)}" /></label>
      <label class="f">Actual man-hours<input type="number" name="actualHours" min="0" step="1" value="${t.actualHours}" /></label>
      <label class="f wide">Notes<textarea name="notes" maxlength="2000">${esc(t.notes)}</textarea></label>
    </div>
    ${t.baseline ? `<p class="fine">Baseline: ${t.baseline.start} → ${t.baseline.finish}, budget ${(t.baseline.budget / mu.k).toFixed(2)} ${mu.label}. Changing the plan does not move the baseline; set a new one on Set-up &amp; data.</p>` : '<p class="fine">No baseline yet: planned value leaves this work out until a baseline is set on Set-up &amp; data.</p>'}
    <p class="err" data-err hidden></p>
  </form>
  <div class="drawer-f">${isNew ? '' : '<button type="button" class="btn danger" data-delete>Delete</button>'}<span class="sp"></span><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary" data-save>${isNew ? 'Add' : 'Save'}</button></div>`;
  document.body.append(scrim, dr); drawerEl = dr;
  requestAnimationFrame(() => dr.classList.add('open'));
  const prevFocus = document.activeElement as HTMLElement | null;
  ($('input[name=name]', dr) as HTMLInputElement).focus();
  const close = () => { dr.classList.remove('open'); scrim.remove(); setTimeout(() => dr.remove(), 250); drawerEl = null; prevFocus?.focus?.(); };
  scrim.addEventListener('click', close);
  dr.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { const f = $$<HTMLElement>('button, input, select, textarea', dr).filter((x) => !(x as HTMLButtonElement).disabled); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  });
  const form = $('form', dr) as HTMLFormElement;
  const preds = () => $$('.pred-row', dr).map((r) => ({ id: ($('[data-p=id]', r) as HTMLSelectElement).value, type: ($('[data-p=type]', r) as HTMLSelectElement).value as Dep['type'], lag: Math.round(+($('[data-p=lag]', r) as HTMLInputElement).value || 0) }));
  form.addEventListener('input', (e) => { if ((e.target as HTMLInputElement).name === 'progress') $('[data-pv]', dr).textContent = (e.target as HTMLInputElement).value + '%'; });
  dr.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-close]')) close();
    if (el.closest('[data-add-pred]')) { const cur = preds(); const cand = others.find((o) => !cur.some((p) => p.id === o.id)) ?? others[0]; $('[data-preds]', dr).insertAdjacentHTML('beforeend', predRow({ id: cand.id, type: 'FS', lag: 0 }, cur.length)); }
    const dp = el.closest<HTMLElement>('[data-del-pred]'); if (dp) dp.closest('.pred-row')!.remove();
    if (el.closest('[data-delete]')) {
      if (!confirm(`Delete ${t.code} · ${t.name}? Links from other work packages to it are removed too. This cannot be undone (export a backup first if unsure).`)) return;
      mutate((db) => { db.tasks = db.tasks.filter((x) => x.id !== t.id); for (const o of db.tasks) o.preds = o.preds.filter((p) => p.id !== t.id); for (const i of db.inspections) if (i.taskId === t.id) i.taskId = null; }, `${t.code} deleted`, 'delete');
      close(); toast(`${t.code} deleted`);
    }
    if (el.closest('[data-save]')) save();
  });
  function save() {
    const fd = new FormData(form), g = (k: string) => String(fd.get(k) ?? '').trim();
    const err = (m: string) => { const e = $('[data-err]', dr); e.textContent = m; e.hidden = false; };
    const n: Task = { ...t, code: g('code'), name: g('name'), phase: g('phase') as Task['phase'], trade: g('trade') as Task['trade'], sfi: g('sfi') || '100', zoneId: g('zoneId') || null,
      duration: Math.round(+g('duration')), budget: Math.round(+g('budget') * mu.k), hours: Math.round(+g('hours')), progress: +g('progress'), status: g('status') as Task['status'],
      actualStart: g('actualStart') || null, actualFinish: g('actualFinish') || null, actualCost: Math.round(+g('actualCost') * mu.k), actualHours: Math.round(+g('actualHours')), notes: g('notes'), preds: preds() };
    if (!n.code || !n.name) return err('Code and name are required.');
    if (db.tasks.some((x) => x.id !== n.id && x.code.toLowerCase() === n.code.toLowerCase())) return err(`Code ${n.code} is already used.`);
    if (!(n.duration >= 0) || !(n.budget >= 0) || !(n.hours >= 0)) return err('Duration, budget and hours must be zero or more.');
    if (!/^[1-8]\d{0,3}$/.test(n.sfi)) return err('SFI code is 1–4 digits starting with 1–8 (e.g. 601 for the main engine).');
    if (n.actualStart && n.actualFinish && n.actualFinish < n.actualStart) return err('Actual finish is before actual start.');
    if ((n.actualStart && n.actualStart > today()) || (n.actualFinish && n.actualFinish > today())) return err('Actual dates cannot be in the future.');
    const seen = new Set<string>();
    for (const p of n.preds) {
      if (seen.has(p.id)) return err('The same predecessor is listed twice.');
      seen.add(p.id);
      const probe = db.tasks.map((x) => (x.id === n.id ? { ...n, preds: [] } : x));
      if (createsCycle(isNew ? [...probe, { ...n, preds: [] }] : probe, n.id, p.id)) return err(`Linking to ${db.tasks.find((x) => x.id === p.id)?.code} would create a loop (it already depends on this work).`);
    }
    normalise(n);
    mutate((d) => { if (isNew) d.tasks.push(n); else d.tasks = d.tasks.map((x) => (x.id === n.id ? n : x)); }, `${n.code} ${isNew ? 'added' : 'updated'}: ${n.name}`, isNew ? 'add' : 'edit');
    close(); toast(`${n.code} ${isNew ? 'added' : 'saved'}`);
  }
}
