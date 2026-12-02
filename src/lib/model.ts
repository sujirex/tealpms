/** TealPMS data model: one ship project per browser. Dates are ISO yyyy-mm-dd (local calendar days). */

export type ProjectKind = 'Newbuild' | 'Conversion' | 'Refit' | 'Dry-dock';
export type Phase = 'Engineering' | 'Procurement' | 'Steel' | 'Outfitting' | 'Commissioning' | 'Trials & delivery';
export type Trade = 'Design' | 'Purchasing' | 'Steel' | 'Piping' | 'Mechanical' | 'Electrical' | 'Accommodation' | 'Painting' | 'Commissioning';
export type DepType = 'FS' | 'SS' | 'FF';
export type TaskStatus = 'Not started' | 'In progress' | 'Awaiting inspection' | 'On hold' | 'Done';
export type Party = 'Class' | 'Owner' | 'Yard QA' | 'Flag';
export type InspResult = 'Planned' | 'Accepted' | 'Accepted with comments' | 'Rejected';
export type PunchCat = 'A' | 'B' | 'C';

export interface Vessel {
  name: string; hullNo: string; type: string; owner: string; classSociety: string; flag: string;
  loa: number; beam: number; depth: number; draught: number; dwt: number; gt: number;
  mainEngine: string;
}
export interface Project {
  id: string; title: string; kind: ProjectKind; yard: string;
  start: string;              // first working day of the project
  contractDelivery: string;   // contractual delivery date
  workdays: number;           // working days per week: 5 = Mon–Fri, 6 = Mon–Sat
  holidays: string[];         // non-working dates
  currency: string;           // ISO 4217, e.g. INR
  rate: number;               // blended labour rate per man-hour, for budgets entered in hours
  vessel: Vessel;
  baselineSetAt?: string;     // when the baseline was frozen
}
/** Ship zone used for progress by location: a block or area on the profile/plan drawing */
export interface Zone {
  id: string; code: string; name: string;
  x0: number; x1: number;     // fraction of LOA from the aft perpendicular
  level: 'hull' | 'deck' | 'super';
  blocks: string;             // block numbers in the zone, free text
}
export interface Dep { id: string; type: DepType; lag: number }   // lag in working days
export interface Task {
  id: string; code: string; name: string;
  sfi: string;                // SFI group code, e.g. "601"
  zoneId: string | null;
  phase: Phase; trade: Trade;
  duration: number;           // working days (0 = milestone)
  preds: Dep[];
  budget: number;             // planned cost (BAC of the task), project currency
  hours: number;              // planned man-hours
  progress: number;           // 0–100, physical % complete
  actualCost: number;         // cost booked to date
  actualHours: number;
  actualStart: string | null;
  actualFinish: string | null;
  status: TaskStatus;
  notes: string;
  baseline?: { start: string; finish: string; budget: number };
}
export interface Inspection {
  id: string; taskId: string | null; zoneId: string | null; title: string; party: Party[];
  date: string; result: InspResult; ref: string; remarks: string;
}
export interface Punch {
  id: string; no: number; zoneId: string | null; sfi: string; text: string; cat: PunchCat;
  raisedBy: Party; raised: string; due: string; closed: string | null; owner: string;
}
export interface Crew { id: string; trade: Trade; name: string; headcount: number; hoursPerDay: number }
export interface Snapshot { date: string; ev: number; ac: number; pv: number }
export interface Activity { t: string; text: string; kind: 'progress' | 'edit' | 'add' | 'delete' | 'baseline' | 'data' | 'quality' }

export interface Db {
  version: 3;
  project: Project;
  zones: Zone[];
  tasks: Task[];
  inspections: Inspection[];
  punch: Punch[];
  crews: Crew[];
  history: Snapshot[];        // weekly EV/AC/PV for the S-curve
  activity: Activity[];
  /** Present while the project is the generated demo; `touched` once the user edits anything */
  demo?: { seeded: string; touched: boolean };
}

/** SFI Group System main groups and the sub-groups used in the app */
export const SFI_MAIN: Record<string, string> = {
  '1': 'Ship general', '2': 'Hull', '3': 'Equipment for cargo', '4': 'Ship equipment',
  '5': 'Equipment for crew & passengers', '6': 'Machinery main components',
  '7': 'Systems for machinery main components', '8': 'Ship common systems',
};
export const SFI_SUB: Record<string, string> = {
  '10': 'Specification, estimating, drawings', '11': 'Insurance, fees, certificates', '13': 'Trials and testing', '14': 'Delivery',
  '20': 'Hull materials', '21': 'Aft body', '22': 'Engine area', '23': 'Midship body', '24': 'Fore body', '25': 'Deckhouses & superstructure', '27': 'Hull outfitting, painting',
  '31': 'Cargo pumps', '32': 'Cargo piping & valves', '34': 'Cargo tank heating & cleaning',
  '40': 'Manoeuvring machinery (steering)', '43': 'Navigation & communication equipment', '44': 'Anchoring & mooring', '45': 'Lifting equipment',
  '50': 'Lifesaving equipment', '51': 'Insulation, panels, floors', '55': 'Galley & laundry', '57': 'Ventilation & air-conditioning',
  '60': 'Main engine', '61': 'Generator sets', '63': 'Propeller & transmission',
  '70': 'Fuel systems', '71': 'Lube oil systems', '72': 'Cooling systems', '73': 'Compressed air', '74': 'Exhaust systems',
  '80': 'Ballast & bilge systems', '81': 'Fire & lifeboat alarm, fire fighting', '86': 'Electrical power supply', '87': 'Common electrical distribution', '88': 'Electrical cable installation',
};
export const sfiLabel = (code: string) => SFI_SUB[code.slice(0, 2)] ?? SFI_MAIN[code[0]] ?? code;

export const PHASES: Phase[] = ['Engineering', 'Procurement', 'Steel', 'Outfitting', 'Commissioning', 'Trials & delivery'];
export const TRADES: Trade[] = ['Design', 'Purchasing', 'Steel', 'Piping', 'Mechanical', 'Electrical', 'Accommodation', 'Painting', 'Commissioning'];
export const STATUSES: TaskStatus[] = ['Not started', 'In progress', 'Awaiting inspection', 'On hold', 'Done'];
export const PUNCH_CAT: Record<PunchCat, string> = {
  A: 'A — must be closed before delivery', B: 'B — close before delivery or agree a date', C: 'C — may be closed after delivery',
};
