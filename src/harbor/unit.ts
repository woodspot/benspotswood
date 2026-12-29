// The traffic unit: no calls and no cases. Watch the road, stop bad driving, and decide what it deserves.
import { MPH, clamp, pick, type OffenseId } from './data';
import type { Person } from './folk';
import type { Game, Mark, Talk } from './game';
import type { Stop } from './stop';
import type { Car } from './traffic';

type Fault = 'speed' | 'red' | 'stop' | 'phone' | 'belt' | 'strap';
/** A street people have complained about. More of the same goes on there until somebody does something. */
export interface Street { a: number; b: number; x: number; z: number; name: string; why: Fault; got: number; need: number }
export interface Goal { id: string; text: string; of: number; pay: number; done: boolean }
export interface UnitCareer { shifts: number; /** The most good stops in one shift. */ best: number; streets: number }
const GRIPE: Record<Fault, string> = { speed: 'speeding', red: 'running the lights', stop: 'rolling the stop signs', phone: 'driving with a phone', belt: 'no seat belts', strap: 'loads that are not tied down' };
/** Which offenses count for a street: people who roll stop signs also run lights. */
const SAME: Record<Fault, OffenseId[]> = { speed: ['speed'], red: ['red', 'stop'], stop: ['stop', 'red'], phone: ['phone'], belt: ['belt'], strap: ['strap'] };
const GOALS: Omit<Goal, 'done'>[] = [
  { id: 'stops', text: 'Make 5 stops', of: 5, pay: 30 }, { id: 'tickets', text: 'Write 4 good tickets', of: 4, pay: 30 }, { id: 'speed', text: 'Ticket 2 speeders', of: 2, pay: 30 }, { id: 'signs', text: 'Ticket 2 drivers for red lights or stop signs', of: 2, pay: 35 }, { id: 'phone', text: 'Catch a driver on the phone', of: 1, pay: 25 },
  { id: 'trap', text: 'Catch 2 speeders with the radar while parked', of: 2, pay: 40 }, { id: 'warn', text: 'Let 2 people off with a fair warning', of: 2, pay: 20 }, { id: 'arrest', text: 'Make an arrest', of: 1, pay: 35 }, { id: 'row', text: 'Make 4 good stops in a row', of: 4, pay: 40 }, { id: 'street', text: 'Clean up a problem street', of: 1, pay: 45 },
  { id: 'dark', text: 'Stop somebody driving with no lights on', of: 1, pay: 30 }, { id: 'strap', text: 'Stop somebody whose load is not tied down', of: 1, pay: 30 },
];
const CLEAN = ['The neighbors wave from their windows. One has made a sign.', 'A child on the pavement salutes. It is quiet enough to hear it.', 'Somebody comes out with a lemonade for you, and does not even want a favor.'];

export class Unit {
  streets: Street[] = []; goals: Goal[] = []; n: Record<string, number> = {}; /** Good stops in a row. */ row = 0; good = 0; /** The car the radar has picked out, and for how long it stays picked. */ mark: Car | null = null; private held = 0; private still = 0; private every = 0; private from: { stops: number; tickets: number; arrests: number }; private told = false;
  constructor(public g: Game, /** Dispatch may still ring with calls. Nobody has to go. */ public calls = false) {
    const c = g.city, r = g.r, night = g.sh.kind === 2, want: Fault[] = ['speed', pick(r, ['red', 'stop'] as const), pick(r, ['phone', 'belt', 'strap'] as const)], es = c.roadsNear(g.tr.here.x, g.tr.here.z, 750).filter((e) => e.len > 70 && !e.bridge), here = g.tr.here;
    for (const why of want) { const l = es.filter((e) => { const N = c.nodes[e.b], x = (c.nodes[e.a].x + N.x) / 2, z = (c.nodes[e.a].z + N.z) / 2, d = Math.hypot(x - here.x, z - here.z); return d > 130 && d < 750 && !this.streets.some((s) => s.name === e.name || Math.hypot(s.x - x, s.z - z) < 180) && (why === 'speed' ? e.limit >= 35 && e.len > 100 : why === 'red' ? !!N.signal : why === 'stop' ? !N.signal && N.to.length > 2 : e.wide || e.limit >= 30); }); if (!l.length) continue; const e = pick(r, l), A = c.nodes[e.a], B = c.nodes[e.b]; this.streets.push({ a: e.a, b: e.b, x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, name: e.name, why, got: 0, need: 2 }); }
    const pool = GOALS.filter((q) => (q.id !== 'dark' || night) && (q.id !== 'street' || this.streets.length)); for (let k = 0; k < 3; k++) { const q = pick(r, pool.filter((o) => !this.goals.some((h) => h.id === o.id) && (k || o.of > 1))); this.goals.push({ ...q, done: false }); }
    this.from = { ...g.c.stats }; g.talk = this.rollcall();
  }
  private rollcall(): Talk { const s = this.streets; return { title: 'Traffic Unit: roll call', text: `Sergeant Pike has a mug that says SLOW DOWN. "${this.calls ? 'If dispatch rings, that is up to you. The road is the job.' : 'No calls today. Just you and the road.'} ${s.length ? 'People have been complaining about these streets, so they are on your map. Go where you like.' : 'Go where you like.'}"`, facts: [...s.map((q) => `${q.name}: ${GRIPE[q.why]}`), ...this.goals.map((q) => `Goal: ${q.text}, ${q.pay} merit`)], opts: [{ label: 'On the road', note: 'Park beside a road, and your radar reads every car that passes. Tap or click any car to watch that one', kind: 'go', go: () => null }] }; }
  get stops(): number { return this.g.c.stats.stops - this.from.stops; } get tickets(): number { return this.g.c.stats.tickets - this.from.tickets; } get arrests(): number { return this.g.c.stats.arrests - this.from.arrests; }
  get line(): string { const s = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`; return `${s(this.stops, 'stop')}, ${s(this.tickets, 'ticket')}, ${s(this.arrests, 'arrest')}`; }
  /** The radar works while the car stands still. */
  get radar(): boolean { return this.still > 1; }
  has(id: string): number { return id === 'stops' ? this.stops : id === 'tickets' ? this.n.good ?? 0 : id === 'arrest' ? this.arrests : id === 'row' ? this.n.row ?? 0 : this.n[id] ?? 0; }
  marks(): Mark[] { return this.streets.filter((s) => s.got < s.need).map((s) => ({ x: s.x, z: s.z, kind: 'street', name: `${s.name}: ${GRIPE[s.why]}` })); }

  // ── Who is on the road ─────────────────────────────────────────
  /** Somebody worth stopping, near a street with a problem or anywhere. */
  driver(l: Person[]): { p: Person; more: Partial<Car>; goal?: number } | null {
    const g = this.g, r = g.r, h = g.tr.here, dark = (g.hour > 19 || g.hour < 6) && r() < 0.07; const s = this.streets.find((q) => q.got < q.need && Math.hypot(q.x - h.x, q.z - h.z) < 330), near = !!s && r() < 0.45; if (!near && r() > 0.42) return dark ? { p: pick(r, l), more: { dark: true } } : null;
    const why = near ? s!.why : pick(r, ['speed', 'speed', 'red', 'stop', 'phone', 'belt', 'strap'] as const), pool = why === 'speed' ? l.filter((p) => p.fast > 1.3) : why === 'red' ? l.filter((p) => p.rush > 0.5) : why === 'stop' ? l.filter((p) => p.rush > 0.25) : why === 'strap' ? l.filter((p) => p.car.type in ROOF) : l; if (!pool.length) return null;
    return { p: pick(r, pool), more: { ...(why === 'phone' ? { onPhone: true } : why === 'belt' ? { bare: true } : why === 'strap' ? { strap: true } : {}), ...(dark ? { dark: true } : {}) }, goal: near ? (r() < 0.5 ? s!.a : s!.b) : undefined };
  }

  // ── Watching ───────────────────────────────────────────────────
  /** Things only this unit looks for. */
  look(c: Car, d: number): void { const see = (k: 'dark' | 'belt' | 'strap') => { if (c.seen[k]) return; c.seen[k] = this.g.tr.t; this.g.fx.push('ping'); }; if (c.dark && d < 90 && c.watch > 0.7) see('dark'); if (c.strap && d < 60 && c.watch > 1) see('strap'); if (c.bare && d < 20 && c.watch > 1.2) see('belt'); }
  /** The car in front, or the one the radar has caught. */
  aim(ahead: Car | null): Car | null { const m = this.mark, t = this.g.tr; if (!m) return ahead; if (m.doing !== 'go' || t.far(m) > 190 || this.held <= 0) { this.mark = null; return ahead; } return ahead && ahead !== m && Object.keys(ahead.seen).length && t.far(ahead) < 40 && t.far(m) > 60 ? ahead : m; }
  tick(dt: number): void {
    const g = this.g, t = g.tr, m = t.me, idle = !m.foot && !m.air && Math.abs(m.v) < 1.2 && !g.stop && !g.chase && !g.auto.on; this.still = idle ? this.still + dt : 0; this.held -= dt; if (this.radar) this.held = Math.max(this.held, 0.5);
    if (!this.told && this.radar) { this.told = true; g.say('Radar on. It reads both ways, as long as you stay parked.'); } if ((this.every -= dt) > 0) return; this.every = 0.2; this.check(); if (!this.radar) return;
    const reach = g.has('radar') ? 170 : 115; let best: Car | null = null, top = 0; for (const c of t.cars) { if (c.police || c.doing !== 'go' || c.turn || c.urgent && c.seen.speed) continue; const d = t.far(c), lim = (g.city.edge(c.a, c.b)?.limit ?? 30) / MPH; if (d > reach || g.city.clear(m.x, m.z, c.x, c.z) < 0.97) continue; const over = c.v / lim; if (c.v > lim * 1.17 + 0.4) { if (!c.seen.speed) { g.fx.push('ping'); c.trap = true; g.say(`Radar: ${Math.round(c.v * MPH)} in a ${Math.round(lim * MPH)}.`); } if (!c.seen.speed || c.v > c.seen.speed) { c.seen.speed = c.v; c.zone = Math.round(lim * MPH); } c.watch = Math.max(c.watch, 1); } if (d < 45) { c.watch = Math.max(c.watch, 1.3) + 0.2; this.look(c, d); if (c.onPhone && !c.seen.phone && d < 30) { c.seen.phone = t.t; g.fx.push('ping'); } if (c.ride.light && !c.seen.light && d < 34) c.seen.light = t.t; } const bad = Object.keys(c.seen).length, v = (bad ? 2 + bad : 0) + over + (c === this.mark ? 0.6 : 0) - d / 200; if (bad && v > top) { top = v; best = c; } }
    if (best) { this.mark = best; this.held = 26; }
  }

  // ── What came of it ────────────────────────────────────────────
  /** A stop has ended. */
  ended(s: Stop, how: 'warn' | 'ticket' | 'arrest', real: OffenseId[], wrong: number): void {
    const n = this.n, g = this.g, seen = Object.keys(s.seen) as OffenseId[], good = how === 'arrest' ? !!s.arrest : how === 'ticket' ? real.length > 0 && !wrong : seen.length > 0, add = (k: string) => { n[k] = (n[k] ?? 0) + 1; }; if (this.mark === s.c) this.mark = null; if (!good) { this.row = 0; this.check(); return; }
    this.good++; this.row++; n.row = Math.max(n.row ?? 0, this.row); const l = how === 'ticket' ? real : seen; if (how === 'ticket') add('good'); if (how === 'warn') add('warn'); if (how !== 'warn') { if (l.includes('speed')) { add('speed'); if (s.c.trap) add('trap'); } if (l.includes('red') || l.includes('stop')) add('signs'); if (l.includes('phone')) add('phone'); } if (l.includes('dark')) add('dark'); if (l.includes('strap')) add('strap');
    if (this.row % 5 === 0) g.award(15, `${this.row} good stops in a row`); const q = this.streets.find((o) => o.got < o.need && Math.hypot(o.x - s.c.x, o.z - s.c.z) < 330 && SAME[o.why].some((k) => l.includes(k))); if (q && ++q.got >= q.need) { add('street'); g.award(25, `Cleaned up ${q.name}`); g.trust(6, q); g.say(`${q.name} has calmed down. ${pick(g.r, CLEAN)}`); (g.c.unit ??= { shifts: 0, best: 0, streets: 0 }).streets++; } else if (q) g.say(`One down on ${q.name}. One more like that, and word will get round.`); this.check();
  }
  private check(): void { const g = this.g; for (const q of this.goals) if (!q.done && this.has(q.id) >= q.of) { q.done = true; g.award(q.pay, `Goal: ${q.text.charAt(0).toLowerCase()}${q.text.slice(1)}`); g.fx.push('note'); if (this.goals.every((o) => o.done)) { g.award(40, 'Every goal for the shift'); g.say('Sergeant Pike: "All three? Come in when you like. There is cake. There was cake."'); } } }
  /** For the paper, at the end of the shift. */
  sum(): string { const c = this.g.c.unit ??= { shifts: 0, best: 0, streets: 0 }, best = this.good > c.best; c.shifts++; c.best = Math.max(c.best, this.good); return `Traffic Unit: ${this.line}. ${this.goals.filter((q) => q.done).length} of ${this.goals.length} goals.${best && c.shifts > 1 ? ' More good stops than on any shift before.' : ''}`; }
}
/** Cars with a roof a mattress would sit on, and how high it is. */
export const ROOF: Record<string, number> = { sedan: 1.45, hatch: 1.5, wagon: 1.5, suv: 1.8 };
/** How far along a goal is, for the menu. */
export const progress = (u: Unit, q: Goal): string => (q.done ? 'Done' : `${clamp(u.has(q.id), 0, q.of)} of ${q.of}`);
