import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCal, WorkIndex, isWork, addDays } from '../src/lib/calendar';
import { cpm, createsCycle } from '../src/lib/cpm';
import { evm, plannedFraction } from '../src/lib/evm';
import { demoDb } from '../src/lib/seed';
import type { Task } from '../src/lib/model';

const T = (id: string, duration: number, preds: Task['preds'] = [], extra: Partial<Task> = {}): Task => ({
  id, code: id, name: id, sfi: '100', zoneId: null, phase: 'Steel', trade: 'Steel', duration, preds,
  budget: 100, hours: 10, progress: 0, actualCost: 0, actualHours: 0, actualStart: null, actualFinish: null, status: 'Not started', notes: '', ...extra,
});

test('calendar: 6-day week skips Sundays and holidays', () => {
  const c = makeCal(6, ['2026-01-07']);
  assert.equal(isWork(c, '2026-01-04'), false);            // Sunday
  assert.equal(isWork(c, '2026-01-03'), true);             // Saturday
  assert.equal(isWork(c, '2026-01-07'), false);            // holiday
  const wi = new WorkIndex(c, '2026-01-05');               // Monday
  assert.equal(wi.date(0), '2026-01-05');
  assert.equal(wi.date(2), '2026-01-08');                  // 7th is a holiday
  assert.equal(wi.index('2026-01-11'), 5);                 // Sunday → next working day (Mon 12th)
  assert.equal(wi.span('2026-01-05', '2026-01-12'), 5);
  const c5 = makeCal(5), w5 = new WorkIndex(c5, '2026-01-05');
  assert.equal(w5.date(5), '2026-01-12');
});

test('CPM: textbook network — durations, floats and critical path', () => {
  // A(3) → B(4) → D(2);  A → C(2) → D.   Critical: A-B-D (9 days); C has 2 days float
  const tasks = [T('A', 3), T('B', 4, [{ id: 'A', type: 'FS', lag: 0 }]), T('C', 2, [{ id: 'A', type: 'FS', lag: 0 }]),
    T('D', 2, [{ id: 'B', type: 'FS', lag: 0 }, { id: 'C', type: 'FS', lag: 0 }])];
  const wi = new WorkIndex(makeCal(7), '2026-03-02');
  const r = cpm(tasks, wi, { mode: 'plan' });
  assert.equal(r.finishIdx, 9);
  assert.deepEqual(r.critical, ['A', 'B', 'D']);
  const C = r.map.get('C')!;
  assert.deepEqual([C.es, C.ef, C.ls, C.lf, C.tf, C.ff], [3, 5, 5, 7, 2, 2]);
  assert.equal(r.map.get('D')!.start, '2026-03-09');
  assert.equal(r.finish, '2026-03-10');
});

test('CPM: SS and FF links with lag, and milestones', () => {
  const tasks = [T('A', 10), T('B', 6, [{ id: 'A', type: 'SS', lag: 3 }]), T('C', 2, [{ id: 'A', type: 'FF', lag: 4 }]), T('M', 0, [{ id: 'C', type: 'FS', lag: 0 }])];
  const r = cpm(tasks, new WorkIndex(makeCal(7), '2026-03-02'), { mode: 'plan' });
  assert.equal(r.map.get('B')!.es, 3);
  assert.equal(r.map.get('C')!.ef, 14);       // finishes 4 days after A finishes (10)
  assert.equal(r.map.get('C')!.es, 12);
  assert.equal(r.map.get('M')!.es, 14);
  assert.equal(r.map.get('M')!.ef, 14);
  assert.equal(r.finishIdx, 14);
  assert.equal(r.map.get('B')!.tf, 5);        // B can end on day 14
});

test('CPM: forecast mode respects data date, actuals and remaining duration', () => {
  const wi = new WorkIndex(makeCal(7), '2026-03-02');
  const tasks = [
    T('A', 4, [], { progress: 100, actualStart: '2026-03-02', actualFinish: '2026-03-06' }),   // finished a day late
    T('B', 10, [{ id: 'A', type: 'FS', lag: 0 }], { progress: 30, actualStart: '2026-03-07' }),
    T('C', 3, [{ id: 'A', type: 'FS', lag: 0 }]),
  ];
  const r = cpm(tasks, wi, { mode: 'forecast', dataDate: '2026-03-12' });   // index 10
  assert.equal(r.map.get('A')!.ef, 5);
  assert.equal(r.map.get('A')!.done, true);
  assert.equal(r.map.get('B')!.remaining, 7);
  assert.equal(r.map.get('B')!.ef, 17);       // 10 + 7
  assert.equal(r.map.get('C')!.es, 10);       // not started: cannot start before the data date
});

test('CPM: loops are detected and refused', () => {
  const tasks = [T('A', 2, [{ id: 'C', type: 'FS', lag: 0 }]), T('B', 2, [{ id: 'A', type: 'FS', lag: 0 }]), T('C', 2, [{ id: 'B', type: 'FS', lag: 0 }])];
  const r = cpm(tasks, new WorkIndex(makeCal(6), '2026-03-02'), { mode: 'plan' });
  assert.deepEqual(r.cycle?.sort(), ['A', 'B', 'C']);
  const ok = [T('A', 2), T('B', 2, [{ id: 'A', type: 'FS', lag: 0 }])];
  assert.equal(createsCycle(ok, 'A', 'B'), true);
  assert.equal(createsCycle(ok, 'B', 'A'), false);
  assert.equal(createsCycle(ok, 'A', 'A'), true);
});

test('EVM: planned value, indices, EAC and earned schedule', () => {
  const wi = new WorkIndex(makeCal(7), '2026-03-02');
  const tasks = [
    T('A', 10, [], { budget: 1000, progress: 100, actualCost: 1200, baseline: { start: '2026-03-02', finish: '2026-03-11', budget: 1000 } }),
    T('B', 10, [], { budget: 1000, progress: 20, actualCost: 300, baseline: { start: '2026-03-12', finish: '2026-03-21', budget: 1000 } }),
  ];
  assert.equal(plannedFraction(tasks[1], wi, 14), 0.5);
  const e = evm(tasks, wi, '2026-03-16');     // day 14: PV = 1000 + 500
  assert.equal(e.bac, 2000); assert.equal(e.pv, 1500); assert.equal(e.ev, 1200); assert.equal(e.ac, 1500);
  assert.equal(e.sv, -300); assert.equal(e.cv, -300);
  assert.equal(e.spi, 0.8); assert.equal(e.cpi, 0.8);
  assert.equal(e.eac, 2500);
  assert.equal(e.tcpi, 1.6);
  assert.ok(Math.abs(e.es - 12) < 1e-9);       // PV reached 1200 at the end of day 11 (12 days)
  assert.equal(e.at, 15);
  assert.ok(Math.abs(e.spit! - 0.8) < 1e-9);
});

test('demo project: always mid-build, consistent and loop-free', () => {
  const today = '2026-12-02';
  const db = demoDb(today);
  const wi = new WorkIndex(makeCal(db.project.workdays, db.project.holidays), db.project.start);
  const plan = cpm(db.tasks, wi, { mode: 'plan' });
  assert.equal(plan.cycle, null);
  assert.ok(db.project.start < today && db.project.contractDelivery > today);
  const e = evm(db.tasks, wi, today);
  assert.ok(e.pctComplete > 25 && e.pctComplete < 70, `progress ${e.pctComplete}`);
  assert.ok(e.spi! < 1 && e.spi! > 0.8, `SPI ${e.spi}`);
  assert.ok(e.cpi! < 1 && e.cpi! > 0.85, `CPI ${e.cpi}`);
  const fc = cpm(db.tasks, wi, { mode: 'forecast', dataDate: today });
  assert.ok(fc.finish > db.project.contractDelivery || fc.finish <= db.project.contractDelivery);
  for (const t of db.tasks) {
    if (t.progress > 0) assert.ok(t.actualStart && t.actualStart <= today, t.code);
    if (t.progress >= 100) assert.ok(t.actualFinish && t.actualFinish <= today, t.code);
  }
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
