import { load, mutate } from '../../lib/store';
import { derive } from '../../lib/derive';
import { STATUSES, TRADES, PHASES, type TaskStatus } from '../../lib/model';
import { esc, date } from '../../lib/fmt';
import { addDays } from '../../lib/calendar';
import { $, onChange, openTask, normalise, toast } from '../ui';

const st = { trade: '', phase: '', hide: true };
function render() {
  const db = load(), v = derive(db), cut = addDays(v.today, -30);
  const sel = (el: HTMLSelectElement, first: string, items: readonly string[], val: string) => { el.innerHTML = `<option value="">${first}</option>` + items.map((x) => `<option${x === val ? ' selected' : ''}>${esc(x)}</option>`).join(''); };
  sel($('[data-b=trade]'), 'All trades', TRADES, st.trade); sel($('[data-b=phase]'), 'All phases', PHASES, st.phase);
  const ts = db.tasks.filter((t) => (!st.trade || t.trade === st.trade) && (!st.phase || t.phase === st.phase) && !(st.hide && t.status === 'Done' && (t.actualFinish ?? '') < cut));
  $('[data-b=board]').innerHTML = STATUSES.map((s) => {
    const cards = ts.filter((t) => t.status === s).sort((a, b) => v.fc.map.get(a.id)!.finish.localeCompare(v.fc.map.get(b.id)!.finish));
    return `<section class="col" data-col="${s}" aria-label="${s}"><div class="col-h">${s}<span class="n">${cards.length}</span></div>${cards.map((t) => {
      const sc = v.fc.map.get(t.id)!, h = v.status(t);
      return `<article class="kcard${sc.critical ? ' crit' : ''}" draggable="true" data-id="${t.id}">
        <div class="row"><button type="button" class="btn sm" data-task="${t.id}">${esc(t.code)}</button><span class="chip">${esc(t.trade)}</span>${sc.critical ? '<span class="chip crit">critical</span>' : ''}${h === 'late' ? '<span class="chip late">late</span>' : h === 'behind' ? '<span class="chip behind">behind</span>' : ''}</div>
        <div class="t">${esc(t.name)}</div>
        <div class="row muted" style="font-size:12px">${t.progress}% · finish ${date(sc.finish, false)}${sc.done ? '' : ` · float ${sc.tf} d`}</div>
        <select aria-label="Status of ${esc(t.code)}" data-status="${t.id}">${STATUSES.map((x) => `<option${x === t.status ? ' selected' : ''}>${x}</option>`).join('')}</select></article>`;
    }).join('') || '<p class="empty" style="padding:0 4px">Empty</p>'}</section>`;
  }).join('');
}
function move(id: string, to: TaskStatus) {
  const t0 = load().tasks.find((t) => t.id === id); if (!t0 || t0.status === to) return;
  mutate((db) => {
    const t = db.tasks.find((x) => x.id === id)!;
    t.status = to;
    if (to === 'Done' || to === 'Awaiting inspection') {
      // cost follows progress at the planned rate unless the user booked actuals themselves
      if (t.actualCost === 0 || t.actualCost === Math.round(t.budget * t.progress / 100)) t.actualCost = t.budget;
      t.progress = 100;
    }
    else if ((to === 'In progress' || to === 'On hold') && t.progress >= 100) t.progress = 95;
    else if (to === 'Not started') { t.progress = 0; t.actualStart = null; }
    else if (to === 'In progress' && t.progress === 0) t.progress = 5;
    normalise(t);
    if (to === 'Awaiting inspection') t.status = 'Awaiting inspection';
  }, `${t0.code}: ${t0.status} → ${to}`, 'progress');
  toast(`${t0.code} moved to ${to}`);
}
const board = $('[data-b=board]');
let dragId = '';   // kept here too: some browsers hide dataTransfer data from the drop handler
board.addEventListener('dragstart', (e) => { const c = (e.target as Element).closest<HTMLElement>('.kcard'); if (!c) return; dragId = c.dataset.id!; e.dataTransfer!.setData('text/plain', dragId); e.dataTransfer!.effectAllowed = 'move'; c.classList.add('dragging'); });
board.addEventListener('dragend', (e) => (e.target as Element).closest('.kcard')?.classList.remove('dragging'));
board.addEventListener('dragover', (e) => { const col = (e.target as Element).closest('.col'); if (col) { e.preventDefault(); board.querySelectorAll('.col.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); } });
board.addEventListener('dragleave', (e) => { const col = (e.target as Element).closest('.col'); if (col && !col.contains(e.relatedTarget as Node)) col.classList.remove('over'); });
board.addEventListener('drop', (e) => { const col = (e.target as Element).closest<HTMLElement>('.col'); if (!col) return; e.preventDefault(); col.classList.remove('over'); move(e.dataTransfer!.getData('text/plain') || dragId, col.dataset.col as TaskStatus); dragId = ''; });
board.addEventListener('change', (e) => { const s = (e.target as Element).closest<HTMLSelectElement>('[data-status]'); if (s) move(s.dataset.status!, s.value as TaskStatus); });
board.addEventListener('click', (e) => { const t = (e.target as Element).closest<HTMLElement>('[data-task]'); if (t) openTask(t.dataset.task!); });
$('[data-b=trade]').addEventListener('change', (e) => { st.trade = (e.target as HTMLSelectElement).value; render(); });
$('[data-b=phase]').addEventListener('change', (e) => { st.phase = (e.target as HTMLSelectElement).value; render(); });
$('[data-b=hide]').addEventListener('change', (e) => { st.hide = (e.target as HTMLInputElement).checked; render(); });
onChange(render);
