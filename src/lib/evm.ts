/**
 * Earned Value Management (ANSI/EIA-748 terms) with Earned Schedule.
 *
 *   BAC  budget at completion          = Σ baseline budget
 *   PV   planned value at the data date = Σ budget × planned fraction (baseline, linear over working days)
 *   EV   earned value                  = Σ budget × physical % complete
 *   AC   actual cost                   = Σ cost booked
 *   SV = EV − PV, CV = EV − AC, SPI = EV / PV, CPI = EV / AC
 *   EAC = BAC / CPI (cost performance continues),  ETC = EAC − AC,  VAC = BAC − EAC
 *   TCPI = (BAC − EV) / (BAC − AC)  efficiency needed on the remaining work to finish on budget
 *
 * Earned Schedule (Lipke): ES is the time at which PV first equalled today's EV. Unlike SPI,
 * SPI(t) = ES / AT keeps its meaning to the end of the project (SPI always returns to 1 at completion).
 */
import type { Task, Snapshot } from './model';
import type { WorkIndex } from './calendar';

export function plannedFraction(t: Task, wi: WorkIndex, dateIdx: number) {
  const b = t.baseline; if (!b) return 0;
  const s = wi.index(b.start), f = wi.index(b.finish);
  if (t.duration <= 0 || f < s) return dateIdx >= s ? 1 : 0;
  const n = f - s + 1;                                   // working days in the baseline bar
  return Math.min(1, Math.max(0, (dateIdx - s + 1) / n)); // value accrued by the end of day dateIdx
}
export const pvAt = (tasks: Task[], wi: WorkIndex, dateIdx: number) =>
  tasks.reduce((a, t) => a + (t.baseline?.budget ?? t.budget) * plannedFraction(t, wi, dateIdx), 0);

export interface Evm {
  bac: number; pv: number; ev: number; ac: number;
  sv: number; cv: number; spi: number | null; cpi: number | null;
  eac: number | null; etc: number | null; vac: number | null; tcpi: number | null;
  pctPlanned: number; pctComplete: number; pctSpent: number;
  es: number; at: number; svt: number; spit: number | null;  // earned schedule, working days
  plannedDays: number; ieacDays: number | null;              // baseline duration and duration forecast from SPI(t)
}

export function evm(tasks: Task[], wi: WorkIndex, dataDate: string): Evm {
  const d = wi.index(dataDate);
  const bac = tasks.reduce((a, t) => a + (t.baseline?.budget ?? t.budget), 0);
  const pv = pvAt(tasks, wi, d);
  const ev = tasks.reduce((a, t) => a + (t.baseline?.budget ?? t.budget) * (t.progress / 100), 0);
  const ac = tasks.reduce((a, t) => a + (t.actualCost || 0), 0);
  const spi = pv > 0 ? ev / pv : null, cpi = ac > 0 ? ev / ac : null;
  const eac = cpi ? bac / cpi : null;
  // earned schedule: find the (fractional) day at which baseline PV reached EV
  const plannedEnd = Math.max(0, ...tasks.filter((t) => t.baseline).map((t) => wi.index(t.baseline!.finish)));
  let es = 0;
  if (ev > 0) {
    let prev = 0;
    for (let i = 0; i <= plannedEnd; i++) {
      const p = pvAt(tasks, wi, i);
      if (p >= ev - 1e-6) { es = i + (p > prev ? (ev - prev) / (p - prev) : 1); break; }
      prev = p; es = i + 1;
    }
  }
  const at = d + 1;
  const spit = at > 0 && ev > 0 ? es / at : null;
  const plannedDays = plannedEnd + 1;
  return {
    bac, pv, ev, ac, sv: ev - pv, cv: ev - ac, spi, cpi, eac, etc: eac != null ? eac - ac : null, vac: eac != null ? bac - eac : null,
    tcpi: bac - ac !== 0 ? (bac - ev) / (bac - ac) : null,
    pctPlanned: bac ? (pv / bac) * 100 : 0, pctComplete: bac ? (ev / bac) * 100 : 0, pctSpent: bac ? (ac / bac) * 100 : 0,
    es, at, svt: es - at, spit, plannedDays, ieacDays: spit ? plannedDays / spit : null,
  };
}

/** Weekly S-curve: baseline PV for the whole project, EV and AC from recorded snapshots */
export function sCurve(tasks: Task[], wi: WorkIndex, start: string, end: string, history: Snapshot[]) {
  const pts: { date: string; pv: number }[] = [];
  void start;                                   // the curve starts at working day 0 = project start
  const e = wi.index(end);
  for (let i = 0; i <= e + 5; i += 6) pts.push({ date: wi.date(i), pv: pvAt(tasks, wi, i) });
  const last = wi.date(e); if (pts[pts.length - 1].date < last) pts.push({ date: last, pv: pvAt(tasks, wi, e) });
  return { pv: pts, actual: [...history].sort((a, b) => a.date.localeCompare(b.date)) };
}
