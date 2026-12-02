/**
 * Demo project: newbuild of a 5,200 DWT coastal product tanker.
 * Every date is generated relative to "today", so the demo is always mid-project and never stale:
 * the plan is laid out from a start about seven months ago, frozen as the baseline, then progress
 * and costs are set to what a yard part-way through such a build typically shows (steel on plan,
 * machinery piping and cabling behind, main engine delivered late).
 */
import type { Db, Task, Trade, Phase, Dep, Inspection, Punch, Crew, Zone, Snapshot, Party, PunchCat, InspResult } from './model';
import { makeCal, WorkIndex, addDays, nextWork, todayIso } from './calendar';
import { cpm } from './cpm';
import { pvAt } from './evm';
import { loading } from './resources';

const CR = 1e7; // one crore rupees

const ZONES: Zone[] = [
  { id: 'Z1', code: 'AFT', name: 'Aft peak, steering gear', x0: 0, x1: 0.08, level: 'hull', blocks: 'B101–B104' },
  { id: 'Z2', code: 'ER', name: 'Engine room', x0: 0.08, x1: 0.25, level: 'hull', blocks: 'B201–B212' },
  { id: 'Z3', code: 'ACC', name: 'Accommodation & wheelhouse', x0: 0.03, x1: 0.2, level: 'super', blocks: 'S301–S306' },
  { id: 'Z4', code: 'PR', name: 'Pump room & slop tanks', x0: 0.25, x1: 0.31, level: 'hull', blocks: 'B401–B404' },
  { id: 'Z5', code: 'CT56', name: 'Cargo tanks 5–6', x0: 0.31, x1: 0.49, level: 'hull', blocks: 'B501–B508' },
  { id: 'Z6', code: 'CT34', name: 'Cargo tanks 3–4', x0: 0.49, x1: 0.67, level: 'hull', blocks: 'B601–B608' },
  { id: 'Z7', code: 'CT12', name: 'Cargo tanks 1–2', x0: 0.67, x1: 0.85, level: 'hull', blocks: 'B701–B708' },
  { id: 'Z8', code: 'FWD', name: 'Fore peak, bow thruster, forecastle', x0: 0.85, x1: 1, level: 'hull', blocks: 'B801–B806' },
  { id: 'Z9', code: 'DECK', name: 'Main deck & cargo piping', x0: 0.25, x1: 0.85, level: 'deck', blocks: 'Deck units D901–D912' },
];

type Row = [code: string, name: string, sfi: string, zone: string | null, phase: Phase, trade: Trade, dur: number, cr: number, hours: number, preds: string];
// preds: "WP02 SS+10, WP05" → SS lag 10, FS lag 0
const ROWS: Row[] = [
  ['WP01', 'Basic design & class plan approval', '101', null, 'Engineering', 'Design', 30, 1.6, 4200, ''],
  ['WP02', 'Detail design — hull structure & block drawings', '102', null, 'Engineering', 'Design', 40, 1.4, 5600, 'WP01 SS+10'],
  ['WP03', 'Detail design — machinery & piping', '102', 'Z2', 'Engineering', 'Design', 50, 1.3, 5200, 'WP01 SS+15'],
  ['WP04', 'Detail design — electrical & automation', '102', null, 'Engineering', 'Design', 45, 0.9, 3800, 'WP01 SS+20'],
  ['WP05', 'Steel plates & profiles — order and delivery', '200', null, 'Procurement', 'Purchasing', 35, 18.0, 300, 'WP02 SS+10'],
  ['WP06', 'Main engine & gearbox — long-lead order', '601', 'Z2', 'Procurement', 'Purchasing', 125, 21.5, 260, 'WP01'],
  ['WP07', 'Generator sets — order and delivery', '611', 'Z2', 'Procurement', 'Purchasing', 95, 5.8, 180, 'WP01'],
  ['WP08', 'Cargo pumps & valves — order and delivery', '311', 'Z4', 'Procurement', 'Purchasing', 85, 6.4, 160, 'WP03 SS+10'],
  ['WP09', 'Main & emergency switchboards — order', '861', 'Z2', 'Procurement', 'Purchasing', 80, 3.9, 140, 'WP04 SS+15'],
  ['WP10', 'Deck machinery & mooring winches — order', '441', 'Z9', 'Procurement', 'Purchasing', 75, 3.1, 120, 'WP02'],
  ['WP11', 'Cutting & block fabrication — aft and engine room', '220', 'Z2', 'Steel', 'Steel', 45, 4.6, 26000, 'WP05 SS+15'],
  ['WP12', 'Block fabrication — cargo tank blocks', '230', 'Z6', 'Steel', 'Steel', 60, 6.9, 41000, 'WP11 SS+12'],
  ['WP13', 'Block fabrication — pump room and fore body', '240', 'Z8', 'Steel', 'Steel', 40, 2.8, 16500, 'WP11 SS+22'],
  ['WP14', 'Keel laying', '200', 'Z2', 'Steel', 'Steel', 0, 0, 0, 'WP11'],
  ['WP15', 'Block erection — aft and engine room', '220', 'Z2', 'Steel', 'Steel', 28, 2.2, 14000, 'WP14'],
  ['WP16', 'Block erection — cargo tanks and fore body', '230', 'Z6', 'Steel', 'Steel', 38, 3.3, 21000, 'WP15 SS+10, WP12, WP13'],
  ['WP17', 'Superstructure fabrication & landing', '250', 'Z3', 'Steel', 'Steel', 32, 2.4, 13500, 'WP15'],
  ['WP18', 'Tank testing, blasting & hull coating', '271', null, 'Steel', 'Painting', 22, 3.6, 12000, 'WP16'],
  ['WP19', 'Launching', '200', null, 'Steel', 'Steel', 0, 0.4, 600, 'WP18, WP20, WP21'],
  ['WP20', 'Shaft line, stern tube & propeller', '631', 'Z1', 'Outfitting', 'Mechanical', 14, 2.9, 3600, 'WP15'],
  ['WP21', 'Main engine & gearbox installation and alignment', '601', 'Z2', 'Outfitting', 'Mechanical', 16, 1.2, 4200, 'WP06, WP15'],
  ['WP22', 'Generator sets installation', '611', 'Z2', 'Outfitting', 'Mechanical', 10, 0.5, 1800, 'WP07, WP15'],
  ['WP23', 'Engine room piping — fuel, lube, cooling, air, exhaust', '700', 'Z2', 'Outfitting', 'Piping', 55, 4.8, 24000, 'WP21 SS+5, WP03'],
  ['WP24', 'Cargo piping, pumps & tank heating', '321', 'Z9', 'Outfitting', 'Piping', 45, 4.2, 19500, 'WP08, WP16'],
  ['WP25', 'Electrical cable pulling & termination', '881', null, 'Outfitting', 'Electrical', 55, 3.7, 21000, 'WP17 SS+10, WP04'],
  ['WP26', 'Switchboard installation', '861', 'Z2', 'Outfitting', 'Electrical', 8, 0.4, 1400, 'WP09, WP25 SS+15'],
  ['WP27', 'Accommodation outfitting, insulation & HVAC', '510', 'Z3', 'Outfitting', 'Accommodation', 50, 5.2, 18500, 'WP17'],
  ['WP28', 'Deck machinery, mooring & anchoring', '441', 'Z9', 'Outfitting', 'Mechanical', 16, 0.9, 3200, 'WP10, WP19'],
  ['WP29', 'Navigation & communication equipment', '431', 'Z3', 'Outfitting', 'Electrical', 16, 2.6, 2400, 'WP27 SS+20'],
  ['WP30', 'Life-saving & fire-fighting equipment', '501', 'Z3', 'Outfitting', 'Accommodation', 10, 1.5, 1500, 'WP27 SS+30'],
  ['WP31', 'Final painting & marking', '271', null, 'Outfitting', 'Painting', 15, 1.4, 6500, 'WP24, WP28'],
  ['WP32', 'Generator & switchboard commissioning', '861', 'Z2', 'Commissioning', 'Commissioning', 8, 0.3, 900, 'WP22, WP26'],
  ['WP33', 'Main engine commissioning & dock trial', '601', 'Z2', 'Commissioning', 'Commissioning', 10, 0.6, 1300, 'WP21, WP23, WP32, WP19'],
  ['WP34', 'Cargo system & inert gas tests', '321', 'Z9', 'Commissioning', 'Commissioning', 8, 0.4, 1000, 'WP24, WP32'],
  ['WP35', 'Inclining experiment', '131', null, 'Trials & delivery', 'Design', 2, 0.15, 180, 'WP31, WP27'],
  ['WP36', 'Sea trials', '131', null, 'Trials & delivery', 'Commissioning', 5, 0.9, 1600, 'WP33, WP34, WP29, WP30, WP35'],
  ['WP37', 'Rectification of trial findings', '131', null, 'Trials & delivery', 'Commissioning', 10, 0.5, 2400, 'WP36'],
  ['WP38', 'Delivery & handover documentation', '141', null, 'Trials & delivery', 'Design', 3, 0.3, 300, 'WP37'],
];

// how each trade is doing at the data date: progress factor (≤1 = behind) and cost factor (>1 = overspend)
const PERF: Record<Trade, [number, number]> = {
  Design: [1, 1.03], Purchasing: [0.97, 1.02], Steel: [0.98, 1.07], Piping: [0.78, 1.12], Mechanical: [0.9, 1.04],
  Electrical: [0.84, 0.98], Accommodation: [0.93, 1.01], Painting: [1, 1.05], Commissioning: [1, 1],
};
const LATE: Record<string, number> = { WP06: 0.93 };  // main engine delivery running late

/** Replay of the build: each task starts when its links allow (and not before its baseline start) and takes duration / pace */
function simulate(tasks: Task[], wi: WorkIndex) {
  const out = new Map<string, { es: number; dur: number }>();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const done = new Set<string>();
  while (done.size < tasks.length) {
    for (const t of tasks) {
      if (done.has(t.id) || t.preds.some((p) => !done.has(p.id))) continue;
      const pace = LATE[t.code] ?? PERF[t.trade][0];
      const dur = t.duration === 0 ? 0 : Math.ceil(t.duration / pace);
      let es = wi.index(t.baseline!.start);
      for (const p of t.preds) {
        const a = out.get(p.id)!, ef = a.es + a.dur;
        es = Math.max(es, p.type === 'SS' ? a.es + p.lag : p.type === 'FF' ? ef + p.lag - dur : ef + p.lag);
      }
      out.set(t.id, { es, dur }); done.add(t.id);
      void byId;
    }
  }
  return out;
}

function parsePreds(s: string): Dep[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = /^(WP\d+)(?:\s+(FS|SS|FF)([+-]\d+)?)?$/.exec(x)!;
    return { id: m[1], type: (m[2] as Dep['type']) || 'FS', lag: m[3] ? +m[3] : 0 };
  });
}

export function demoDb(today = todayIso()): Db {
  const cal = makeCal(6, []);
  const start = nextWork(cal, addDays(today, -150));
  const wi = new WorkIndex(cal, start);
  const tasks: Task[] = ROWS.map(([code, name, sfi, zone, phase, trade, dur, cr, hours, preds]) => ({
    id: code, code, name, sfi, zoneId: zone, phase, trade, duration: dur, preds: parsePreds(preds),
    budget: Math.round(cr * CR), hours, progress: 0, actualCost: 0, actualHours: 0, actualStart: null, actualFinish: null,
    status: 'Not started', notes: '',
  }));
  // plan → baseline
  const plan = cpm(tasks, wi, { mode: 'plan' });
  for (const t of tasks) { const s = plan.map.get(t.id)!; t.baseline = { start: s.start, finish: s.finish, budget: t.budget }; }
  const contractDelivery = wi.date(plan.finishIdx - 1 + 12);

  // What actually happened: replay the network with each trade's real pace (durations stretched by 1/factor)
  // and the same links, so progress, actual dates and history are consistent with the dependencies.
  const dIdx = wi.index(today);
  const act = simulate(tasks, wi);
  const progressAt = (t: Task, i: number) => {
    const a = act.get(t.id)!;
    if (a.dur === 0) return i >= a.es ? 1 : 0;
    return Math.min(1, Math.max(0, (i - a.es + 1) / a.dur));
  };
  for (const t of tasks) {
    const f = progressAt(t, dIdx), a = act.get(t.id)!;
    if (f <= 0) continue;
    const cf = PERF[t.trade][1];
    t.progress = Math.min(100, Math.round(f * 100));
    if (t.progress === 0) continue;
    t.actualStart = wi.date(a.es);
    if (t.progress >= 100) t.actualFinish = wi.date(Math.max(a.es, a.es + a.dur - 1));
    t.actualCost = Math.round(t.budget * (t.progress / 100) * cf);
    t.actualHours = Math.round(t.hours * (t.progress / 100) * (cf + 0.02));
    t.status = t.progress >= 100 ? 'Done' : 'In progress';
  }
  for (const id of ['WP15', 'WP17']) { const t = tasks.find((x) => x.id === id)!; if (t.progress >= 100) t.status = 'Awaiting inspection'; }

  // weekly EV/AC history from the same replay
  const history: Snapshot[] = [];
  const point = (i: number, date: string) => {
    let ev = 0, ac = 0;
    for (const t of tasks) { const e = progressAt(t, i); ev += t.budget * e; ac += t.budget * e * PERF[t.trade][1]; }
    history.push({ date, ev: Math.round(ev), ac: Math.round(ac), pv: Math.round(pvAt(tasks, wi, i)) });
  };
  for (let i = 5; i < dIdx; i += 6) point(i, wi.date(i));
  point(dIdx, today);

  return {
    version: 3,
    project: {
      id: 'P-2417', title: 'Hull 2417 — coastal product tanker', kind: 'Newbuild', yard: 'Demo shipyard, west coast of India',
      start, contractDelivery, workdays: 6, holidays: [], currency: 'INR', rate: 650,
      vessel: { name: 'MT Teal Horizon', hullNo: '2417', type: 'Coastal product / chemical tanker (IMO type 2)', owner: 'Demo owner',
        classSociety: 'IRS', flag: 'India', loa: 99.9, beam: 16.4, depth: 8.4, draught: 6.3, dwt: 5200, gt: 3900,
        mainEngine: '1 × 2,600 kW medium-speed diesel, reduction gearbox, CPP' },
      baselineSetAt: start,
    },
    zones: ZONES,
    tasks,
    inspections: inspections(tasks, wi, today),
    punch: punch(today),
    crews: sizeCrews(tasks, plan.map, wi),
    history,
    activity: [{ t: new Date().toISOString(), text: 'Demo project loaded: baseline frozen at the start, progress as of today', kind: 'data' }],
    demo: { seeded: today, touched: false },
  };
}

/**
 * Crew sizes from the baseline plan: enough people for the planned peak week of each trade
 * (pipe and electrical crews are deliberately a little short, as they often are on a real build).
 */
function sizeCrews(tasks: Task[], plan: Map<string, { es: number; ef: number }>, wi: WorkIndex): Crew[] {
  const planTasks = tasks.map((t) => ({ ...t, progress: 0 }));
  const sched = new Map([...plan].map(([id, s]) => [id, { ...s, done: false, critical: false, ls: 0, lf: 0, tf: 0, ff: 0, remaining: 0, start: '', finish: '' }]));
  const weeks = loading(planTasks, sched, [], wi, wi.date(0), 60);
  const factor: Partial<Record<Trade, number>> = { Piping: 0.8, Electrical: 0.85, Accommodation: 0.9 };
  return CREWS.map((c) => {
    const share = CREWS.filter((x) => x.trade === c.trade);
    const peakH = Math.max(...weeks.map((w) => w.load[c.trade] || 0));
    const total = Math.max(2, Math.round((peakH / (c.hoursPerDay * 6)) * (factor[c.trade] ?? 1.05)));
    const part = share.length > 1 ? Math.round(total * (share[0] === c ? 0.65 : 0.35)) : total;
    return { ...c, headcount: Math.max(2, part) };
  });
}

const CREWS: Crew[] = [
  { id: 'C1', trade: 'Design', name: 'Design office', headcount: 14, hoursPerDay: 8 },
  { id: 'C2', trade: 'Purchasing', name: 'Purchasing & expediting', headcount: 3, hoursPerDay: 8 },
  { id: 'C3', trade: 'Steel', name: 'Hull shop — fabrication', headcount: 60, hoursPerDay: 8 },
  { id: 'C4', trade: 'Steel', name: 'Berth — erection', headcount: 26, hoursPerDay: 8 },
  { id: 'C5', trade: 'Piping', name: 'Pipe shop & fitters', headcount: 26, hoursPerDay: 8 },
  { id: 'C6', trade: 'Mechanical', name: 'Machinery fitters', headcount: 12, hoursPerDay: 8 },
  { id: 'C7', trade: 'Electrical', name: 'Electrical contractor', headcount: 24, hoursPerDay: 8 },
  { id: 'C8', trade: 'Accommodation', name: 'Outfitting & HVAC subcontractor', headcount: 18, hoursPerDay: 8 },
  { id: 'C9', trade: 'Painting', name: 'Blasting & painting', headcount: 16, hoursPerDay: 8 },
  { id: 'C10', trade: 'Commissioning', name: 'Commissioning team', headcount: 8, hoursPerDay: 8 },
];

function inspections(tasks: Task[], wi: WorkIndex, today: string): Inspection[] {
  const T = (id: string) => tasks.find((t) => t.id === id)!;
  const rows: [string, string, Party[], (t: Task) => string, string][] = [
    ['WP01', 'Class plan approval — structural and machinery drawings', ['Class'], (t) => t.baseline!.finish, 'PA-101'],
    ['WP11', 'Steel material certificates and welder qualifications', ['Class', 'Yard QA'], (t) => t.baseline!.start, 'QA-201'],
    ['WP11', 'Block B204 fit-up and welding — engine room double bottom', ['Class', 'Owner'], (t) => wi.date(wi.index(t.baseline!.start) + 20), 'IN-204'],
    ['WP14', 'Keel laying — witness', ['Class', 'Owner'], (t) => t.baseline!.start, 'KL-001'],
    ['WP12', 'Block B603 dimensional and weld NDT', ['Class'], (t) => wi.date(wi.index(t.baseline!.start) + 25), 'IN-603'],
    ['WP15', 'Engine room erection — alignment and butt welds', ['Class', 'Owner'], (t) => wi.date(wi.index(t.baseline!.finish) + 1), 'IN-215'],
    ['WP17', 'Superstructure landing — weld visual and UT', ['Class'], (t) => wi.date(wi.index(t.baseline!.finish) + 1), 'IN-250'],
    ['WP16', 'Cargo tank erection joints — radiography', ['Class', 'Yard QA'], (t) => wi.date(wi.index(t.baseline!.start) + 20), 'IN-230'],
    ['WP18', 'Cargo tank hydrostatic / air test', ['Class', 'Owner'], (t) => t.baseline!.start, 'TT-301'],
    ['WP18', 'Hull coating — DFT and holiday test', ['Owner', 'Yard QA'], (t) => t.baseline!.finish, 'PT-271'],
    ['WP20', 'Stern tube boring and shaft alignment', ['Class', 'Owner'], (t) => t.baseline!.finish, 'IN-631'],
    ['WP21', 'Main engine chock alignment and crankshaft deflection', ['Class', 'Owner'], (t) => t.baseline!.finish, 'IN-601'],
    ['WP23', 'Fuel oil piping pressure test', ['Class', 'Yard QA'], (t) => wi.date(wi.index(t.baseline!.start) + 30), 'PT-700'],
    ['WP25', 'Cable insulation resistance — main runs', ['Owner', 'Yard QA'], (t) => wi.date(wi.index(t.baseline!.start) + 35), 'EL-881'],
    ['WP32', 'Generator load test and switchboard protection', ['Class', 'Owner'], (t) => t.baseline!.finish, 'CM-861'],
    ['WP33', 'Main engine dock trial', ['Class', 'Owner'], (t) => t.baseline!.finish, 'CM-601'],
    ['WP35', 'Inclining experiment', ['Class', 'Flag', 'Owner'], (t) => t.baseline!.start, 'ST-131'],
    ['WP36', 'Sea trials — speed, endurance, manoeuvring, steering', ['Class', 'Owner', 'Flag'], (t) => t.baseline!.start, 'ST-132'],
  ];
  let n = 0;
  return rows.map(([tid, title, party, when, ref]) => {
    const t = T(tid); const date = when(t);
    let result: InspResult = 'Planned', remarks = '';
    if (date < today) {
      result = n % 4 === 2 ? 'Accepted with comments' : 'Accepted';
      if (tid === 'WP23' || tid === 'WP16') { result = 'Rejected'; remarks = 'Repeat after repairs; report attached to the work package'; }
      if (result === 'Accepted with comments') remarks = 'Minor comments recorded in the punch list';
    }
    n++;
    return { id: `I${n}`, taskId: tid, zoneId: t.zoneId, title, party, date, result, ref, remarks };
  });
}

function punch(today: string): Punch[] {
  const rows: [string | null, string, string, PunchCat, Party, number, number | null][] = [
    ['Z2', '601', 'ME foundation: two holding-down bolts short of thread engagement', 'A', 'Class', -40, -30],
    ['Z2', '220', 'Double bottom manhole covers missing gaskets, tanks 7P/7S', 'B', 'Owner', -38, -20],
    ['Z6', '230', 'Weld undercut at longitudinal L14, tank 3S — grind and re-weld', 'A', 'Class', -35, -26],
    ['Z6', '230', 'Radiography repair at erection joint B603/B604', 'A', 'Class', -12, null],
    ['Z5', '230', 'Tank 5P access ladder rung spacing exceeds drawing', 'B', 'Owner', -30, -15],
    ['Z3', '250', 'Wheelhouse window frame misaligned 6 mm', 'B', 'Owner', -21, null],
    ['Z3', '510', 'Cabin 2.04 insulation gaps at deckhead penetrations', 'C', 'Yard QA', -18, null],
    ['Z2', '700', 'FO transfer line: two flanges without blanks during test', 'B', 'Yard QA', -16, -9],
    ['Z2', '700', 'Fuel piping pressure test failed at purifier suction — re-test required', 'A', 'Class', -9, null],
    ['Z9', '321', 'Cargo line supports at frames 62–66 not as per drawing', 'B', 'Owner', -14, null],
    ['Z8', '240', 'Bow thruster tunnel fairing incomplete', 'B', 'Owner', -27, -11],
    ['Z1', '631', 'Stern tube seal packing records missing', 'B', 'Class', -10, null],
    ['Z2', '881', 'Cable trays without support at frames 18–22', 'C', 'Yard QA', -8, null],
    [null, '271', 'Coating damage after block erection, port shell plating', 'B', 'Owner', -25, -12],
    [null, '271', 'DFT below specification on fore body, area 2 m²', 'B', 'Owner', -6, null],
    ['Z4', '311', 'Cargo pump flange gaskets — wrong material grade delivered', 'A', 'Owner', -5, null],
    ['Z7', '230', 'Tank 1S coaming bracket missing', 'C', 'Yard QA', -33, -22],
    ['Z3', '501', 'Lifeboat davit foundation doubler plate not fitted', 'A', 'Class', -4, null],
    ['Z2', '611', 'Generator 2 exhaust bellows misaligned', 'B', 'Yard QA', -3, null],
    ['Z9', '441', 'Mooring winch foundation chocks not ordered', 'C', 'Yard QA', -2, null],
    ['Z5', '230', 'Painting of tank 6S stringers incomplete', 'C', 'Owner', -19, -7],
    ['Z6', '230', 'Temporary lugs not removed, tank 4P', 'C', 'Owner', -15, -5],
  ];
  return rows.map(([zone, sfi, text, cat, by, raised, closed], i) => ({
    id: `PL${i + 1}`, no: i + 1, zoneId: zone, sfi, text, cat, raisedBy: by,
    raised: addDays(today, raised), due: addDays(today, raised + (cat === 'A' ? 14 : cat === 'B' ? 28 : 60)),
    closed: closed == null ? null : addDays(today, closed), owner: by === 'Class' ? 'Hull / QA' : 'Production',
  }));
}

/** An empty project the user can fill in */
export function emptyDb(today = todayIso()): Db {
  const d = demoDb(today);
  return {
    ...d,
    project: { ...d.project, id: 'P-NEW', title: 'New project', kind: 'Newbuild', yard: '', start: today, contractDelivery: addDays(today, 365), baselineSetAt: undefined,
      vessel: { name: 'New vessel', hullNo: '', type: '', owner: '', classSociety: '', flag: '', loa: 100, beam: 16, depth: 8, draught: 6, dwt: 0, gt: 0, mainEngine: '' } },
    tasks: [], inspections: [], punch: [], history: [], demo: undefined,
    activity: [{ t: new Date().toISOString(), text: 'Started an empty project', kind: 'data' }],
  };
}
