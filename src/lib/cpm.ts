/**
 * Critical Path Method on a precedence (activity-on-node) network.
 *
 * Time is counted in working-day indices from the project start. A task with early start ES and
 * duration d occupies days ES … ES+d−1; its early finish EF = ES + d is the first free day after it.
 * Milestones have d = 0 (EF = ES).
 *
 * Constraints (L = lag in working days):
 *   FS  successor starts after the predecessor finishes:   ES_s ≥ EF_p + L
 *   SS  successor starts after the predecessor starts:     ES_s ≥ ES_p + L
 *   FF  successor finishes after the predecessor finishes: EF_s ≥ EF_p + L
 * Backward pass mirrors them on LS/LF. Total float TF = LS − ES; TF ≤ 0 marks the critical path.
 *
 * Forecast mode schedules from a data date: finished work keeps its actual dates, started work keeps
 * its actual start and needs its remaining duration from the data date, and nothing not yet started
 * can start before the data date.
 */
import type { Task, DepType } from './model';
import type { WorkIndex } from './calendar';

export interface Sched {
  es: number; ef: number; ls: number; lf: number; tf: number; ff: number;
  critical: boolean; done: boolean; remaining: number;
  start: string; finish: string;   // calendar dates: first and last working day (milestone: its day)
}
export interface CpmResult {
  map: Map<string, Sched>;
  order: string[];                 // topological order
  finishIdx: number;               // project early finish (index, exclusive)
  finish: string;                  // last working day of the project
  critical: string[];              // critical tasks in topological order
  cycle: string[] | null;          // tasks on a dependency loop, if any (schedule then ignores those links)
  levels: Map<string, number>;     // longest-path depth, for drawing the network
}
interface Opts { mode: 'plan' | 'forecast'; dataDate?: string }

export function topo(tasks: Task[]) {
  const ids = new Set(tasks.map((t) => t.id));
  const indeg = new Map(tasks.map((t) => [t.id, 0]));
  const succ = new Map<string, string[]>(tasks.map((t) => [t.id, []]));
  for (const t of tasks) for (const p of t.preds) if (ids.has(p.id) && p.id !== t.id) { indeg.set(t.id, indeg.get(t.id)! + 1); succ.get(p.id)!.push(t.id); }
  const q = tasks.filter((t) => indeg.get(t.id) === 0).map((t) => t.id), order: string[] = [];
  while (q.length) { const id = q.shift()!; order.push(id); for (const s of succ.get(id)!) { indeg.set(s, indeg.get(s)! - 1); if (indeg.get(s) === 0) q.push(s); } }
  const cycle = order.length < tasks.length ? tasks.filter((t) => !order.includes(t.id)).map((t) => t.id) : null;
  return { order: cycle ? [...order, ...cycle] : order, cycle, succ };
}

/** Would adding predecessor `pred` to task `taskId` close a loop? */
export function createsCycle(tasks: Task[], taskId: string, pred: string) {
  if (taskId === pred) return true;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const seen = new Set<string>(), stack = [pred];
  while (stack.length) {                       // walk pred's ancestors; reaching taskId means a loop
    const id = stack.pop()!; if (id === taskId) return true;
    if (seen.has(id)) continue; seen.add(id);
    for (const p of byId.get(id)?.preds ?? []) stack.push(p.id);
  }
  return false;
}

export function cpm(tasks: Task[], wi: WorkIndex, opts: Opts): CpmResult {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const { order, cycle } = topo(tasks);
  const bad = new Set(cycle ?? []);
  const dataIdx = opts.mode === 'forecast' && opts.dataDate ? wi.index(opts.dataDate) : 0;
  const map = new Map<string, Sched>();
  const linkOk = (t: Task, p: { id: string }) => byId.has(p.id) && p.id !== t.id && !(bad.has(t.id) && bad.has(p.id));

  // forward pass
  for (const id of order) {
    const t = byId.get(id)!;
    const d = Math.max(0, Math.round(t.duration));
    const fc = opts.mode === 'forecast';
    const done = fc && t.progress >= 100 && !!t.actualStart;
    const started = fc && !!t.actualStart && t.progress > 0;
    let es = 0;
    for (const p of t.preds) {
      if (!linkOk(t, p)) continue;
      const ps = map.get(p.id); if (!ps) continue;
      const L = Math.round(p.lag || 0);
      es = Math.max(es, req(p.type, ps, L, d));
    }
    let ef: number, remaining = d;
    if (done) {
      es = wi.index(t.actualStart!);
      ef = t.actualFinish ? wi.index(t.actualFinish) + (d > 0 ? 1 : 0) : es + d;
      remaining = 0;
    } else if (started) {
      es = wi.index(t.actualStart!);
      remaining = d === 0 ? 0 : Math.max(1, Math.ceil(d * (1 - t.progress / 100)));
      ef = Math.max(dataIdx, es) + remaining;
    } else {
      if (fc) es = Math.max(es, dataIdx);
      ef = es + d;
    }
    map.set(id, { es, ef, ls: 0, lf: 0, tf: 0, ff: 0, critical: false, done, remaining, start: '', finish: '' });
  }
  const finishIdx = Math.max(0, ...[...map.values()].map((s) => s.ef));

  // backward pass
  const succs = new Map<string, { id: string; type: DepType; lag: number }[]>(tasks.map((t) => [t.id, []]));
  for (const t of tasks) for (const p of t.preds) if (linkOk(t, p)) succs.get(p.id)!.push({ id: t.id, type: p.type, lag: Math.round(p.lag || 0) });
  for (const id of [...order].reverse()) {
    const s = map.get(id)!, d = s.ef - s.es;
    let lf = finishIdx;
    for (const k of succs.get(id)!) {
      const ss = map.get(k.id)!;
      if (k.type === 'FS') lf = Math.min(lf, ss.ls - k.lag);
      else if (k.type === 'SS') lf = Math.min(lf, ss.ls - k.lag + d);
      else lf = Math.min(lf, ss.lf - k.lag);
    }
    s.lf = lf; s.ls = lf - d; s.tf = s.ls - s.es;
    // free float: delay possible without delaying any successor's early dates
    let ff = finishIdx - s.ef;
    for (const k of succs.get(id)!) {
      const ss = map.get(k.id)!;
      ff = Math.min(ff, k.type === 'FS' ? ss.es - k.lag - s.ef : k.type === 'SS' ? ss.es - k.lag - s.es : ss.ef - k.lag - s.ef);
    }
    s.ff = Math.max(0, ff);
    s.critical = !s.done && s.tf <= 0;
    s.start = wi.date(s.es);
    s.finish = wi.date(Math.max(s.es, s.ef - 1));
  }
  // network depth for the drawing
  const levels = new Map<string, number>();
  for (const id of order) {
    const t = byId.get(id)!;
    levels.set(id, Math.max(0, ...t.preds.filter((p) => linkOk(t, p) && levels.has(p.id)).map((p) => levels.get(p.id)! + 1)));
  }
  return { map, order, finishIdx, finish: wi.date(Math.max(0, finishIdx - 1)), critical: order.filter((id) => map.get(id)!.critical), cycle, levels };
}

function req(type: DepType, p: Sched, L: number, d: number) {
  if (type === 'SS') return p.es + L;
  if (type === 'FF') return p.ef + L - d;
  return p.ef + L;
}
