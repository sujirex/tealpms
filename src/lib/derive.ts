/** Everything a page needs, computed once from the stored project. */
import type { Db, Task, Zone } from './model';
import { SFI_MAIN } from './model';
import { cpm, type CpmResult } from './cpm';
import { evm, plannedFraction, type Evm } from './evm';
import { indexOf, today } from './store';
import type { WorkIndex } from './calendar';
import { diffDays } from './calendar';

export interface ZoneStat { zone: Zone; budget: number; ev: number; pv: number; pct: number; planned: number; openA: number; openPunch: number; rejected: number; tasks: Task[] }
export interface Alert { level: 'bad' | 'warn' | 'info'; text: string; href: string }
export interface View {
  db: Db; wi: WorkIndex; today: string;
  fc: CpmResult;                 // forecast schedule from today
  e: Evm;
  forecastFinish: string; contract: string; slipDays: number;   // working days, + = late against contract
  baselineFinish: string | null; vsBaseline: number | null;
  zones: ZoneStat[]; bySfi: { code: string; name: string; budget: number; ev: number; pv: number; ac: number }[];
  noBaseline: number; alerts: Alert[];
  status: (t: Task) => 'done' | 'late' | 'behind' | 'ok' | 'future';
}

export function derive(db: Db): View {
  const wi = indexOf(db), d = today();
  const fc = cpm(db.tasks, wi, { mode: 'forecast', dataDate: d });
  const e = evm(db.tasks, wi, d);
  const contract = db.project.contractDelivery;
  const forecastFinish = db.tasks.length ? fc.finish : contract;
  const slipDays = db.tasks.length ? wi.index(forecastFinish) - wi.index(contract) : 0;
  const bFin = db.tasks.filter((t) => t.baseline).map((t) => t.baseline!.finish).sort().pop() ?? null;
  const dIdx = wi.index(d);

  const zones: ZoneStat[] = db.zones.map((z) => {
    const tasks = db.tasks.filter((t) => t.zoneId === z.id);
    const budget = tasks.reduce((a, t) => a + (t.baseline?.budget ?? t.budget), 0);
    const ev = tasks.reduce((a, t) => a + (t.baseline?.budget ?? t.budget) * t.progress / 100, 0);
    const pv = tasks.reduce((a, t) => a + (t.baseline?.budget ?? t.budget) * plannedFraction(t, wi, dIdx), 0);
    const punch = db.punch.filter((p) => p.zoneId === z.id && !p.closed);
    return { zone: z, budget, ev, pv, pct: budget ? (ev / budget) * 100 : 0, planned: budget ? (pv / budget) * 100 : 0,
      openA: punch.filter((p) => p.cat === 'A').length, openPunch: punch.length,
      rejected: db.inspections.filter((i) => i.zoneId === z.id && i.result === 'Rejected').length, tasks };
  });
  const bySfi = Object.entries(SFI_MAIN).map(([code, name]) => {
    const ts = db.tasks.filter((t) => t.sfi.startsWith(code));
    const b = (t: Task) => t.baseline?.budget ?? t.budget;
    return { code, name, budget: ts.reduce((a, t) => a + b(t), 0), ev: ts.reduce((a, t) => a + b(t) * t.progress / 100, 0),
      pv: ts.reduce((a, t) => a + b(t) * plannedFraction(t, wi, dIdx), 0), ac: ts.reduce((a, t) => a + t.actualCost, 0) };
  }).filter((x) => x.budget > 0);

  const status = (t: Task) => {
    if (t.progress >= 100) return 'done' as const;
    const s = fc.map.get(t.id);
    if (t.baseline && s && s.finish > t.baseline.finish && t.baseline.finish < d) return 'late' as const;
    const pf = plannedFraction(t, wi, dIdx) * 100;
    if (pf > 0 && t.progress < pf - 10) return 'behind' as const;
    return pf > 0 || t.progress > 0 ? 'ok' as const : 'future' as const;
  };

  const alerts: Alert[] = [];
  if (fc.cycle) alerts.push({ level: 'bad', text: `Dependency loop between ${fc.cycle.map((id) => db.tasks.find((t) => t.id === id)?.code).join(', ')} — the schedule ignores those links until it is fixed`, href: '/work/' });
  if (slipDays > 0) alerts.push({ level: 'bad', text: `Forecast delivery is ${slipDays} working days after the contract date`, href: '/schedule/' });
  const late = db.tasks.filter((t) => status(t) === 'late');
  if (late.length) alerts.push({ level: 'warn', text: `${late.length} work package${late.length > 1 ? 's' : ''} past baseline finish: ${late.slice(0, 3).map((t) => t.code).join(', ')}${late.length > 3 ? '…' : ''}`, href: '/work/?f=late' });
  const openA = db.punch.filter((p) => !p.closed && p.cat === 'A').length;
  if (openA) alerts.push({ level: 'warn', text: `${openA} open category A punch item${openA > 1 ? 's' : ''} (must close before delivery)`, href: '/quality/#punch' });
  const rej = db.inspections.filter((i) => i.result === 'Rejected');
  if (rej.length) alerts.push({ level: 'warn', text: `${rej.length} inspection${rej.length > 1 ? 's' : ''} rejected and awaiting re-inspection`, href: '/quality/' });
  const overdue = db.punch.filter((p) => !p.closed && p.due < d).length;
  if (overdue) alerts.push({ level: 'info', text: `${overdue} punch item${overdue > 1 ? 's' : ''} past due date`, href: '/quality/#punch' });
  const noBaseline = db.tasks.filter((t) => !t.baseline).length;
  if (noBaseline) alerts.push({ level: 'info', text: `${noBaseline} work package${noBaseline > 1 ? 's have' : ' has'} no baseline: planned value leaves them out until you set a new baseline`, href: '/data/#baseline' });

  return {
    db, wi, today: d, fc, e, forecastFinish, contract, slipDays,
    baselineFinish: bFin, vsBaseline: bFin && db.tasks.length ? wi.index(forecastFinish) - wi.index(bFin) : null,
    zones, bySfi, noBaseline, alerts, status,
  };
}
export const daysTo = (from: string, to: string) => diffDays(from, to);
