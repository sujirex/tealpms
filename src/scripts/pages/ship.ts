import { load } from '../../lib/store';
import { derive } from '../../lib/derive';
import { profile, plan } from '../../lib/draw/ship';
import { esc, date, money, pct } from '../../lib/fmt';
import { sfiLabel } from '../../lib/model';
import { $, onChange, openTask } from '../ui';

let sel: string | null = new URLSearchParams(location.search).get('z');

function render() {
  const db = load(), v = derive(db), cur = db.project.currency;
  if (!sel || !db.zones.some((z) => z.id === sel)) sel = v.zones.slice().sort((a, b) => (b.openA + b.rejected) - (a.openA + a.rejected) || (a.pct - a.planned) - (b.pct - b.planned))[0]?.zone.id ?? null;
  $('[data-s=profile]').innerHTML = profile(db.project.vessel, v.zones, sel);
  $('[data-s=plan]').innerHTML = plan(db.project.vessel, v.zones, sel);
  $('[data-s=legend]').innerHTML = `<span>Progress<span class="ramp"></span>0 → 100%</span><span><span class="bx bad"></span>category A punch / rejected inspection</span><span><span class="bx warn"></span>behind plan</span><span class="muted">Schematic: proportions from LOA ${db.project.vessel.loa} m, B ${db.project.vessel.beam} m, D ${db.project.vessel.depth} m; heights exaggerated.</span>`;
  $('[data-s=zones]').innerHTML = `<thead><tr><th>Zone</th><th class="n">Done</th><th class="n">Plan</th><th class="n">Punch</th></tr></thead><tbody>${v.zones.map((z) =>
    `<tr class="${z.zone.id === sel ? 'sel' : ''}"><td><button type="button" class="btn sm" data-pick="${z.zone.id}" aria-pressed="${z.zone.id === sel}">${esc(z.zone.code)}</button> <span class="sub" style="display:inline">${esc(z.zone.name)}</span></td><td class="n">${pct(z.pct)}</td><td class="n">${pct(z.planned)}</td><td class="n">${z.openPunch}${z.openA ? ` <span class="chip bad">${z.openA} A</span>` : ''}</td></tr>`).join('')}</tbody>`;
  const z = v.zones.find((x) => x.zone.id === sel);
  if (!z) { $('[data-s=detail]').innerHTML = '<p class="empty">No zones defined.</p>'; return; }
  const punch = db.punch.filter((p) => p.zoneId === z.zone.id).sort((a, b) => (a.closed ? 1 : 0) - (b.closed ? 1 : 0) || a.cat.localeCompare(b.cat));
  const insp = db.inspections.filter((i) => i.zoneId === z.zone.id).sort((a, b) => a.date.localeCompare(b.date));
  $('[data-s=detail]').innerHTML = `<div class="ch"><h2>${esc(z.zone.code)} · ${esc(z.zone.name)}</h2><span class="r"><span class="chip ${z.pct < z.planned - 5 ? 'behind' : 'ok'}">${pct(z.pct)} done · plan ${pct(z.planned)}</span></span></div>
    <p class="muted" style="margin:0 0 10px">Blocks ${esc(z.zone.blocks)} · budget ${money(z.budget, cur)} · earned ${money(z.ev, cur)}</p>
    <h3 style="font-size:13px;margin:8px 0">Work packages</h3>
    ${z.tasks.length ? `<div class="tw"><table class="t"><tbody>${z.tasks.map((t) => { const s = v.fc.map.get(t.id)!; return `<tr class="${s.critical ? 'crit' : ''}"><td><button type="button" class="btn sm" data-task="${t.id}">${esc(t.code)}</button></td><td><span class="nm">${esc(t.name)}</span><span class="sub">SFI ${esc(t.sfi)} ${esc(sfiLabel(t.sfi))} · ${esc(t.trade)} · finish ${date(s.finish)}</span></td><td class="n">${t.progress}%</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="empty">No work packages assigned to this zone.</p>'}
    <h3 style="font-size:13px;margin:14px 0 8px">Punch list</h3>
    ${punch.length ? `<ul class="list">${punch.map((p) => `<li><span class="chip ${p.closed ? 'ok' : p.cat === 'A' ? 'bad' : 'warn'}">${p.closed ? 'closed' : 'cat ' + p.cat}</span><span>#${p.no} ${esc(p.text)} <span class="sub muted">${esc(p.raisedBy)} · raised ${date(p.raised, false)}${p.closed ? '' : ' · due ' + date(p.due, false)}</span></span></li>`).join('')}</ul>` : '<p class="empty">No punch items.</p>'}
    <h3 style="font-size:13px;margin:14px 0 8px">Inspections</h3>
    ${insp.length ? `<ul class="list">${insp.map((i) => `<li><span class="when">${date(i.date, false)}</span><span>${esc(i.title)} <span class="chip ${i.result === 'Rejected' ? 'bad' : i.result === 'Planned' ? 'info' : 'ok'}">${esc(i.result)}</span></span></li>`).join('')}</ul>` : '<p class="empty">No inspections linked.</p>'}`;
}
document.addEventListener('click', (e) => {
  const el = e.target as Element;
  const z = el.closest<HTMLElement>('[data-zone],[data-pick]');
  if (z) { sel = z.dataset.zone ?? z.dataset.pick ?? null; history.replaceState(null, '', `?z=${sel}`); render(); return; }
  const t = el.closest<HTMLElement>('[data-task]'); if (t && t.dataset.task) openTask(t.dataset.task);
});
document.addEventListener('keydown', (e) => { const z = (e.target as Element).closest?.('[data-zone]') as HTMLElement | null; if (z && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); z.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
onChange(render);
