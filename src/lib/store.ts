/**
 * Browser store: the whole project is one JSON document in localStorage ("tpms3-db").
 * Every change goes through `mutate`, which records an activity line, refreshes this week's
 * EV/AC snapshot for the S-curve and tells open pages to re-render.
 */
import type { Db, Task, Activity } from './model';
import { demoDb, emptyDb } from './seed';
import { makeCal, WorkIndex, todayIso, diffDays } from './calendar';
import { cpm } from './cpm';
import { evm, pvAt } from './evm';

const KEY = 'tpms3-db';
export const today = () => todayIso();

function read(): Db | null {
  try { const raw = localStorage.getItem(KEY); if (!raw) return null; const d = JSON.parse(raw); return d && d.version === 3 ? d as Db : null; } catch { return null; }
}
let cache: Db | null = null;
export function load(): Db {
  if (cache) return cache;
  const d = read();
  // an untouched demo is regenerated weekly so its dates always sit around today
  if (d && !(d.demo && !d.demo.touched && diffDays(d.demo.seeded, today()) >= 7)) return (cache = d);
  cache = demoDb(today());
  write(cache);
  return cache;
}
function write(db: Db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('TealPMS: could not save', e); }
}
export function save(db: Db) { cache = db; write(db); dispatchEvent(new CustomEvent('tpms:change')); }

export const calOf = (db: Db) => makeCal(db.project.workdays, db.project.holidays);
export const indexOf = (db: Db) => new WorkIndex(calOf(db), db.project.start);

/** Apply a change, log it and refresh this week's S-curve point */
export function mutate(fn: (db: Db) => void, text: string, kind: Activity['kind'] = 'edit') {
  const db = structuredClone(load());
  fn(db);
  if (db.demo) db.demo.touched = true;
  snapshot(db);
  db.activity.unshift({ t: new Date().toISOString(), text, kind });
  db.activity = db.activity.slice(0, 300);
  save(db);
}
export function snapshot(db: Db) {
  if (!db.tasks.length) return;
  const wi = indexOf(db), d = today();
  const e = evm(db.tasks, wi, d);
  const pt = { date: d, ev: Math.round(e.ev), ac: Math.round(e.ac), pv: Math.round(pvAt(db.tasks, wi, wi.index(d))) };
  const last = db.history[db.history.length - 1];
  if (last && diffDays(last.date, d) < 6 && last.date <= d) db.history[db.history.length - 1] = pt;
  else db.history.push(pt);
}

/** Freeze the current forecast as the new baseline */
export function setBaseline(db: Db) {
  const wi = indexOf(db);
  const r = cpm(db.tasks, wi, { mode: 'forecast', dataDate: today() });
  for (const t of db.tasks) { const s = r.map.get(t.id)!; t.baseline = { start: s.start, finish: s.finish, budget: t.budget }; }
  db.project.baselineSetAt = today();
}

export function resetDemo() { cache = null; const d = demoDb(today()); save(d); }
export function resetEmpty() { cache = null; const d = emptyDb(today()); save(d); }
export function replaceDb(d: Db) { cache = null; save(d); }

export function nextCode(tasks: Task[]) {
  const n = Math.max(0, ...tasks.map((t) => +(/(\d+)$/.exec(t.code)?.[1] ?? 0)));
  return `WP${String(n + 1).padStart(2, '0')}`;
}

// another tab changed the project: drop the cache and re-render
addEventListener('storage', (e) => { if (e.key === KEY) { cache = null; dispatchEvent(new CustomEvent('tpms:change')); } });
