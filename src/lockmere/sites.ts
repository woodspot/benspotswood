// Starting sites, ready-made prisons and the scenarios.
import { LEVELS, MID } from './data';
import { Prison } from './sim';
export function empty(seed: number): Prison {
  const p = new Prison(); p.rng = seed | 0;
  for (let y = MID - 4; y < MID + 12; y++) p.addPath(MID, y, true);
  p.relink(); p.addRoom('reception', 25, 31, 4, 4, true); p.hire('officer', true); p.hire('officer', true); starter(p); return p;
}
function starter(p: Prison): void { for (const [level, n] of [[0, 6], [0, 4], [1, 5]]) p.offers.push({ id: p.next++, from: ['Harrow County', 'Pinemoor District', 'the City of Brask'][p.offers.length % 3], level, n, pay: LEVELS[level].pay, bonus: n * 90, until: 6 }); }
/** A sensible prison for about 20, or about 50 when large. */
export function ready(seed: number, large = false, extras = true): Prison {
  const p = new Prison(); p.rng = seed | 0; if (large) p.land = 1; const h = p.half;
  const row = (y: number, a: number, b: number) => { for (let x = a; x <= b; x++) p.addPath(x, y, true); };
  for (let y = MID - 12; y < MID + h; y++) p.addPath(MID, y, true); for (let y = 12; y < 36; y++) p.addPath(23, y, true);
  row(19, large ? 8 : 13, 22); row(20, 25, large ? 39 : 34); row(30, 25, 34); p.relink();
  const add = (t: Parameters<Prison['addRoom']>[0], x: number, y: number, w: number, k: number) => { if (!p.addRoom(t, x, y, w, k, true)) throw new Error(`${t} does not fit`); };
  add('reception', 25, 31, 4, 4); add('cells', 17, 26, 6, 5); add('cells', 17, 20, 6, 5); add('kitchen', 25, 21, 4, 3); add('canteen', 25, 25, 6, 5); add('showers', 19, 32, 4, 3); add('yard', 25, 13, 9, 7); add('workshop', 17, 14, 6, 5); add('staff', 13, 20, 4, 3);
  if (extras) { add('classroom', 13, 15, 4, 4); add('clinic', 30, 21, 4, 3); add('visiting', 29, 31, 5, 4); }
  if (large) { add('cells', 8, 20, 5, 5); add('cells', 8, 14, 5, 5); add('cells', 35, 21, 5, 5); add('cells', 35, 15, 5, 5); add('canteen', 25, 36, 8, 4); add('kitchen', 19, 36, 5, 2); add('showers', 19, 38, 5, 2); }
  return p;
}
function fill(p: Prison, levels: number[], staff: Partial<Record<Parameters<Prison['hire']>[0], number>>): void {
  levels.forEach((n, l) => { for (let k = 0; k < n; k++) p.admit(l); }); for (const [t, n] of Object.entries(staff)) for (let k = 0; k < n!; k++) p.hire(t as 'officer', true); starter(p);
}
export interface Scenario { id: string; name: string; tale: string; goal: string; days: number; setup(): Prison; won(p: Prison): boolean; progress(p: Prison): string }
const stayed = (p: Prison) => (p.tally.freed ? Math.round(100 - p.tally.back / p.tally.freed * 100) : 100);
export const SCENARIOS: Scenario[] = [
  { id: 'open', name: 'Opening Day', tale: 'A field, a fence and a bus due on Thursday.', goal: 'Hold 18 inmates with care and safety both at 60 or more.', days: 40, setup: () => empty(11), won: (p) => p.inmates.length >= 18 && p.care >= 60 && p.safety >= 60, progress: (p) => `${p.inmates.length} of 18 inmates, care ${Math.round(p.care)}, safety ${Math.round(p.safety)}` },
  { id: 'handover', name: 'The Handover', tale: 'The last owners left in a hurry. They took the coffee machine and most of the officers.', goal: 'Bring care to 65 and hold 15,000.', days: 40,
    setup: () => { const p = ready(22, false, false); fill(p, [6, 10, 6], { officer: 2, cook: 1 }); p.money = 5000; p.care = 25; p.safety = 30; p.name_ = 25; p.rules = { search: 3, visits: 0, pay: 0, meals: 0, answer: 2, manner: 2, program: 0, crowd: 2 }; for (const i of p.inmates) i.anger = 58; return p; }, won: (p) => p.care >= 65 && p.money >= 15000, progress: (p) => `Care ${Math.round(p.care)}, ${Math.round(p.money).toLocaleString('en-US')} in the bank` },
  { id: 'chances', name: 'Second Chances', tale: 'The governor has promised that prison works. The governor would like you to make that true.', goal: 'Release 40 people with at least 70% staying out.', days: 60, setup: () => { const p = ready(33); fill(p, [12, 8, 0], { officer: 4, cook: 1, teacher: 1, nurse: 1 }); p.money = 15000; return p; }, won: (p) => p.tally.freed >= 40 && stayed(p) >= 70, progress: (p) => `${p.tally.freed} of 40 released, ${stayed(p)}% stayed out` },
  { id: 'hard', name: 'Hard Cases', tale: 'Three crews, one yard, and everybody remembers what happened last spring.', goal: 'Hold 25 high-risk inmates through 12 days without an escape or riot.', days: 45, setup: () => { const p = ready(44, true); fill(p, [0, 6, 25], { officer: 7, cook: 2, nurse: 1, teacher: 1 }); p.money = 22000; p.fence = 1; p.quietDays = 0; return p; },
    won: (p) => p.day - lastBad(p) >= 12 && p.inmates.filter((i) => i.level === 2).length >= 25, progress: (p) => `${p.inmates.filter((i) => i.level === 2).length} high risk, ${p.day - lastBad(p)} of 12 days` },
  { id: 'shares', name: 'The Shareholders', tale: 'They have never visited. They would like more money, and no headlines.', goal: 'Reach 90,000 in the bank with care at 50 or more.', days: 60, setup: () => { const p = ready(55, true); fill(p, [14, 12, 4], { officer: 6, cook: 2, nurse: 1, teacher: 1 }); p.money = 12000; return p; }, won: (p) => p.money >= 90000 && p.care >= 50, progress: (p) => `${Math.round(p.money).toLocaleString('en-US')} of 90,000, care ${Math.round(p.care)}` },
];
const marks = new WeakMap<Prison, { n: number; day: number }>();
function lastBad(p: Prison): number { const n = p.tally.escapes + p.tally.riots, m = marks.get(p); if (!m || m.n !== n) { marks.set(p, { n, day: m ? p.day : 0 }); return m ? p.day : 0; } return m.day; }
/** Once a day: has the scenario been won, or run out of time? */
export function judge(p: Prison): void { const s = SCENARIOS.find((q) => q.id === p.scenario); if (!s || p.result) return; if (s.won(p)) p.result = 'won'; else if (p.day >= s.days) p.result = 'lost'; }
