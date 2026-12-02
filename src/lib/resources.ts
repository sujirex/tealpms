/**
 * Labour loading: each task's remaining man-hours spread evenly over its remaining forecast working days,
 * summed per trade per week and compared with crew capacity (headcount × hours per day × working days).
 */
import type { Task, Crew, Trade } from './model';
import type { WorkIndex } from './calendar';
import { TRADES } from './model';
import type { Sched } from './cpm';

export interface Week { start: string; days: number; load: Record<string, number>; cap: Record<string, number> }

export function loading(tasks: Task[], sched: Map<string, Sched>, crews: Crew[], wi: WorkIndex, from: string, weeks: number): Week[] {
  const f = wi.index(from);
  // bucket = 6 consecutive working-day indices, aligned to the data date
  const out: Week[] = Array.from({ length: weeks }, (_, k) => {
    const days = 6;
    const cap: Record<string, number> = {};
    for (const tr of TRADES) cap[tr] = crews.filter((c) => c.trade === tr).reduce((a, c) => a + c.headcount * c.hoursPerDay, 0) * days;
    return { start: wi.date(f + k * days), days, load: Object.fromEntries(TRADES.map((t) => [t, 0])), cap };
  });
  for (const t of tasks) {
    const s = sched.get(t.id); if (!s || s.done || t.duration <= 0) continue;
    const remHours = Math.max(0, t.hours * (1 - t.progress / 100));
    const a = Math.max(s.es, f), b = s.ef;                 // remaining working days [a, b)
    if (b <= a || remHours <= 0) continue;
    const perDay = remHours / (b - a);
    for (let i = a; i < b; i++) {
      const k = Math.floor((i - f) / 6);
      if (k >= 0 && k < weeks) out[k].load[t.trade] = (out[k].load[t.trade] || 0) + perDay;
    }
  }
  return out;
}

export function peak(weeks: Week[], trade: Trade) {
  let max = 0, at = '', over = 0;
  for (const w of weeks) {
    const l = w.load[trade] || 0;
    if (l > max) { max = l; at = w.start; }
    if (w.cap[trade] > 0 && l > w.cap[trade] * 1.0001) over++;
  }
  return { max, at, over };
}
