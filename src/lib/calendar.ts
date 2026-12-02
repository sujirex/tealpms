/**
 * Working-day calendar. Dates are ISO strings (yyyy-mm-dd) handled in UTC so that no time zone
 * or daylight-saving shift can move a date. A working day is Mon–Fri (5) or Mon–Sat (6), minus holidays.
 */
export interface Cal { workdays: number; holidays: Set<string> }
export const makeCal = (workdays = 6, holidays: string[] = []): Cal => ({ workdays: workdays === 5 ? 5 : workdays === 7 ? 7 : 6, holidays: new Set(holidays) });

const DAY = 86400000;
export const toMs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => toIso(toMs(iso) + n * DAY);
export const diffDays = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
export function todayIso(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function isWork(c: Cal, iso: string) {
  if (c.holidays.has(iso)) return false;
  const dow = new Date(toMs(iso)).getUTCDay(); // 0 Sun … 6 Sat
  if (c.workdays === 7) return true;
  if (dow === 0) return false;
  return !(c.workdays === 5 && dow === 6);
}
/** The given day if it is a working day, otherwise the next one */
export function nextWork(c: Cal, iso: string) { let d = iso; for (let i = 0; i < 30 && !isWork(c, d); i++) d = addDays(d, 1); return d; }
export function prevWork(c: Cal, iso: string) { let d = iso; for (let i = 0; i < 30 && !isWork(c, d); i++) d = addDays(d, -1); return d; }

/**
 * Index-based calendar for scheduling: day 0 is the project start; index i is the i-th working day.
 * Converting to and from indices keeps CPM arithmetic as plain integer addition.
 */
export class WorkIndex {
  private days: string[] = [];
  private pos = new Map<string, number>();
  constructor(private cal: Cal, readonly start: string) { this.extend(400); }
  private extend(n: number) {
    let d = this.days.length ? addDays(this.days[this.days.length - 1], 1) : nextWork(this.cal, this.start);
    while (this.days.length < n) {
      if (isWork(this.cal, d)) { this.pos.set(d, this.days.length); this.days.push(d); }
      d = addDays(d, 1);
    }
  }
  /** ISO date of working day i (i may be negative: days before the start) */
  date(i: number): string {
    if (i < 0) { let d = this.days[0], k = 0; while (k > i) { d = addDays(d, -1); if (isWork(this.cal, d)) k--; } return d; }
    if (i >= this.days.length) this.extend(Math.max(i + 200, this.days.length * 2));
    return this.days[i];
  }
  /** Index of a date; a non-working date maps to the next working day */
  index(iso: string): number {
    if (iso < this.days[0]) { let k = 0, d = this.days[0]; while (d > iso) { d = addDays(d, -1); if (isWork(this.cal, d)) k--; } return isWork(this.cal, iso) ? k : k + 1; }
    const w = nextWork(this.cal, iso);
    while (!this.pos.has(w) && w > this.days[this.days.length - 1]) this.extend(this.days.length * 2);
    return this.pos.get(w) ?? 0;
  }
  /** Working days from a to b (b − a in working-day indices) */
  span(a: string, b: string) { return this.index(b) - this.index(a); }
}
