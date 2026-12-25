// Lockmere: the whole prison, with no drawing, so it can run by itself.
//
//  * Rooms are rectangles inside the fence. Each opens a door onto any path beside it; people only move along paths and through doors.
//  * Each room has a map of steps toward it, so anyone can find the way there by walking downhill.
//  * Inmates follow the day plan, and their needs drive their anger. Anger, crews and contraband drive the trouble.
import {
  BEFORE, CREW_FIRST, CREWS, DAY, FENCES, FIRST, HALVES, HOPES, LAND_COST, LAST, LEVELS, MID, N, PATH_COST, PLAN, PRODUCTS, RETOOL, ROOMS, S, SEASON, SEASONS, STAFF, SUPPLIERS, TICKS, TRAITS, UPGRADES,
  type Hour, type ProductId, type RoomId, type RuleId, type StaffId, type TraitId, type UpgradeId,
} from './data';
import { stands, stir, answer, urgent, TALES, type Ask } from './stories';
import { burning, calmer, dark, everyHour, everyTick, hunt, job, moveIn, power, shut, takes, tinker, unlocked, woes, type Dig, type Fire, type Loose, type Wing } from './works';

export interface Room { id: number; type: RoomId; x: number; y: number; w: number; h: number; watch: number; doors: number[]; makes?: ProductId;
  /** No power; a blown fuse, in ticks to go; wear on machines; how much has burned; tools hidden here; the day it was last searched; the last to lose power; and its wing. */
  dark?: boolean; fuse?: number; wear?: number; burnt?: number; hide?: number; shaken?: number; keep?: boolean; wing?: number }
export type Need = 'food' | 'rest' | 'clean' | 'air' | 'company' | 'family';
export const NEEDS: Need[] = ['food', 'rest', 'clean', 'air', 'company', 'family'];
export interface Person { id: number; x: number; y: number; px: number; py: number; room: number; goal: number; spot: number }
export interface Inmate extends Person {
  name: string; level: number; left: number; served: number; crew: number; needs: Record<Need, number>;
  anger: number; health: number; reform: number; habit: number; item: '' | 'tool' | 'blade' | 'pills'; cell: number;
  state: 'ok' | 'fight' | 'riot' | 'run'; clock: number; held: number; plot: number; doing: string; foe: number; fed: number;
  trait: TraitId; was: string; hope: string; ties: Record<number, number>; log: [number, string][]; sick: number; star: boolean; pals: number; tells?: boolean;
}
export interface Worker extends Person { type: StaffId; busy: number; name: string; skill: number; tired: number; away: number; rest: boolean; beat: number; leg: number; dog: boolean; wing?: number; post?: number }
/** Somebody passing through: a visitor, a person going home, or the press. */
export interface Guest extends Person { kind: 'visitor' | 'home' | 'press' | 'fire'; stay: number; coat: string }
export interface Beat { id: number; name: string; stops: number[] }
interface Mark { path: Uint8Array<ArrayBuffer>; rooms: Room[]; land: number; fence: number; money: number; after: number }
export interface Offer { id: number; from: string; level: number; n: number; pay: number; bonus: number; until: number }
export interface News { t: number; who: 'deputy' | 'books' | 'doctor' | 'inspector'; text: string; bad?: boolean; at?: [number, number] }
export interface Books { contract: number; work: number; bonus: number; wages: number; meals: number; rooms: number; pay: number; fines: number; supply: number }
const noBooks = (): Books => ({ contract: 0, work: 0, bonus: 0, wages: 0, meals: 0, rooms: 0, pay: 0, fines: 0, supply: 0 });
const clamp = (v: number, a = 0, b = 100) => (v < a ? a : v > b ? b : v);
const COUNTIES = ['Harrow County', 'the City of Brask', 'Pinemoor District', 'the Coast Court', 'Eldmark State', 'Tolland County'];
/** The same day always has the same weather. Rain falls for a few hours; in winter it is snow. */
export function weather(t: number): { wet: number; snow: boolean } {
  const h = (t / TICKS) % 24, day = Math.floor(t / DAY), q = (n: number) => ((Math.imul(day * 73 + n * 1931 + 5, 2654435761) >>> 0) % 1000) / 1000, season = Math.floor(day / SEASON) % 4, from = 6 + q(41) * 9;
  return { wet: q(17) < [0.28, 0.12, 0.36, 0.5][season] ? Math.max(0, Math.min(1, h - from, from + 6 - h)) : 0, snow: season === 3 };
}
const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Prison {
  name = 'Lockmere'; rng = 1; t = 7 * TICKS; money = 32000; next = 1;
  land = 0; fence = 0; path = new Uint8Array(N); rooms: Room[] = []; inmates: Inmate[] = []; workers: Worker[] = [];
  plan: Hour[][] = [[...PLAN], [...PLAN]];
  rules: Record<RuleId, number> = { search: 1, visits: 1, pay: 1, meals: 1, answer: 1, manner: 1, program: 1, crowd: 1 };
  offers: Offer[] = []; coming: Offer[] = []; lockdown = false; trouble = true; sandbox = false; scenario = ''; result: '' | 'won' | 'lost' = '';
  name_ = 50; care = 60; safety = 70; debtDays = 0; quietDays = 0;
  tally: { freed: number; back: number; escapes: number; deaths: number; riots: number; fights: number; earned: number; caught?: number; fires?: number; tunnels?: number; cuts?: number } = { freed: 0, back: 0, escapes: 0, deaths: 0, riots: 0, fights: 0, earned: 0 };
  today = noBooks(); yesterday = noBooks(); history: number[] = []; news: News[] = []; changed = true;
  /** People turned away from a kind of room today because it was full or missing. */
  short: Partial<Record<RoomId, number>> = {}; shortWas: Partial<Record<RoomId, number>> = {};
  // Stories, upgrades and everything that builds up over time.
  stories = true; asks: Ask[] = []; told: Record<string, number> = {}; spells: Record<string, number> = {}; upgrades: UpgradeId[] = []; wage = 1; linen = 0; crops = 0; place = 0; bus = -9999;
  market: Record<ProductId, number> = { plates: 1, furniture: 1, bread: 1, clothes: 1, toys: 0.9 }; sold: Partial<Record<ProductId, number>> = {}; beats: Beat[] = [];
  guests: Guest[] = [];
  // Power, water, stores, fires, tunnels and wings; see works.ts.
  mains = [0, 0]; load = { need: 0, have: 60, own: 0, water: 0, wet: 35 }; flow = 1; black = false; lit = 0; cutTold = 0;
  food = 150; goods = 40; fuel = 0; order = 1; supplier = 1; check = 1; truck = -9999; engine = -9999;
  fires: Fire[] = []; digs: Dig[] = []; holes: number[] = []; /** For scenarios: how many bad things had happened, and the day of the last. */ calmFrom: { n: number; day: number } | null = null; loose: Loose[] = []; wings: Wing[] = []; private own = new Map<number, Hour[]>();
  /** For the map views: where fights start, where things are found, and which ground officers have covered lately. */
  heat: Record<number, { fights: number; goods: number }> = {}; seen = new Float32Array(N);
  private marks: Mark[] = [];
  grid = new Int16Array(N).fill(-1); private links = new Set<number>(); private fields = new Map<number, Int16Array>();
  private uses = new Map<number, number>(); private mealsLeft = 0; private rioting = false;

  rand(): number { this.rng = (this.rng + 0x6d2b79f5) | 0; let t = Math.imul(this.rng ^ (this.rng >>> 15), 1 | this.rng); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  private pick<T>(a: readonly T[]): T { return a[Math.floor(this.rand() * a.length)]; }
  get day(): number { return Math.floor(this.t / DAY); }
  get hour(): number { return Math.floor(this.t / TICKS) % 24; }
  get half(): number { return HALVES[this.land]; }
  inside(x: number, y: number): boolean { const h = this.half; return x >= MID - h && y >= MID - h && x < MID + h && y < MID + h; }
  tell(who: News['who'], text: string, bad = false, at?: { x: number; y: number }): void { this.news.unshift({ t: this.t, who, text, bad, at: at && [at.x, at.y] }); if (this.news.length > 40) this.news.length = 40; }
  room(id: number): Room | undefined { return this.rooms.find((r) => r.id === id); }
  roomAt(x: number, y: number): Room | undefined { return x < 0 || y < 0 || x >= S || y >= S ? undefined : this.rooms.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h); }
  places(r: Room): number { return Math.max(1, Math.floor(r.w * r.h / ROOMS[r.type].per)); }
  total(type: RoomId): number { return this.rooms.reduce((s, r) => s + (r.type === type && r.doors.length && !shut(r) ? this.places(r) : 0), 0); }
  /** Staff on site; `roster` also counts those who are away. */
  staff(type: StaffId): number { return this.workers.reduce((s, w) => s + (w.type === type && !w.away ? 1 : 0), 0); }
  roster(type: StaffId): number { return this.workers.reduce((s, w) => s + (w.type === type ? 1 : 0), 0); }
  /** How good the people in this job are, around 1. */
  private craft(type: StaffId): number { let n = 0, k = 0; for (const w of this.workers) if (w.type === type && !w.away) { n++; k += w.skill; } return n ? 0.85 + k / n / 260 : 1; }
  has(id: UpgradeId): boolean { return this.upgrades.includes(id); }
  buy(id: UpgradeId): boolean { const u = UPGRADES.find((q) => q.id === id)!; if (this.has(id) || (this.name_ < u.name_ && !this.sandbox) || !this.spend(u.cost)) return false; this.upgrades.push(id); return true; }
  spell(id: string): boolean { return (this.spells[id] ?? 0) > this.t; }
  get season(): number { return Math.floor(this.day / SEASON) % 4; }
  note(i: Inmate, text: string): void { i.log.unshift([this.t, text]); if (i.log.length > 6) i.log.length = 6; }
  warm(room: number, what: 'fights' | 'goods', n: number): void { if (room >= 0) { const h = (this.heat[room] ??= { fights: 0, goods: 0 }); h[what] += n; } }
  answer(id: number, k: number): string | null { return answer(this, id, k); }
  /** Beds the sharing rule lets us use. */
  get beds(): number { return Math.floor(this.total('cells') * [0.75, 1, 1.5][this.rules.crowd]); }
  get spare(): number { return this.beds - this.inmates.length - this.coming.reduce((s, o) => s + o.n, 0); }
  get anger(): number { return this.inmates.length ? this.inmates.reduce((s, i) => s + i.anger, 0) / this.inmates.length : 0; }

  // ── Building ─────────────────────────────────────────────────
  checkRoom(type: RoomId, x: number, y: number, w: number, h: number, self = -9): { cost: number; why?: string } {
    const q = ROOMS[type], cost = q.cost * w * h, [a, b] = q.min;
    if (!((w >= a && h >= b) || (w >= b && h >= a))) return { cost, why: `At least ${a} by ${b}` };
    if (w > 14 || h > 14) return { cost, why: 'At most 14 by 14' };
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (!this.inside(i, j)) return { cost, why: 'Outside the fence' };
      if (this.grid[j * S + i] >= 0 && this.grid[j * S + i] !== self) return { cost, why: 'Another room is here' };
      if (this.path[j * S + i]) return { cost, why: 'A path is here' };
    }
    return { cost };
  }
  addRoom(type: RoomId, x: number, y: number, w: number, h: number, free = false): Room | null {
    const c = this.checkRoom(type, x, y, w, h);
    if (c.why || (!free && !this.spend(c.cost))) return null;
    const r: Room = { id: this.next++, type, x, y, w, h, watch: 1, doors: [] };
    this.rooms.push(r); this.relink(); return r;
  }
  /** Pushing one wall out by a tile: 0 up (y-1), 1 down, 2 left (x-1), 3 right. */
  checkGrow(r: Room, side: number): { cost: number; why?: string } {
    const wide = side < 2, cost = ROOMS[r.type].cost * (wide ? r.w : r.h);
    if (r.type === 'tower') return { cost, why: 'Lookouts come in one size' };
    if ((wide ? r.h : r.w) >= 14) return { cost, why: 'As big as it can be' };
    for (let k = 0; k < (wide ? r.w : r.h); k++) {
      const x = wide ? r.x + k : side === 2 ? r.x - 1 : r.x + r.w, y = wide ? (side === 0 ? r.y - 1 : r.y + r.h) : r.y + k;
      if (!this.inside(x, y)) return { cost, why: 'The fence is in the way' };
      if (this.grid[y * S + x] >= 0) return { cost, why: 'Another room is in the way' };
      if (this.path[y * S + x]) return { cost, why: 'A path is in the way' };
    }
    return { cost };
  }
  grow(r: Room, side: number): boolean {
    const c = this.checkGrow(r, side); if (c.why || !this.spend(c.cost)) return false;
    if (side === 0) r.y--; if (side === 2) r.x--; if (side < 2) r.h++; else r.w++;
    this.relink(); return true;
  }
  /** Picking a room up and putting it down elsewhere costs a tenth of its price. */
  checkMove(r: Room, x: number, y: number, w: number, h: number): { cost: number; why?: string } { return { ...this.checkRoom(r.type, x, y, w, h, r.id), cost: Math.round(ROOMS[r.type].cost * w * h * 0.1) }; }
  moveRoom(r: Room, x: number, y: number, w: number, h: number): boolean {
    const c = this.checkMove(r, x, y, w, h); if (c.why || !this.spend(c.cost)) return false;
    for (const p of [...this.inmates, ...this.workers, ...this.guests]) { if (p.room === r.id) { p.x = x + clamp(Math.round(p.x) - r.x, 0, w - 1); p.y = y + clamp(Math.round(p.y) - r.y, 0, h - 1); p.px = p.x; p.py = p.y; } if (p.goal === r.id) p.spot = -1; }
    Object.assign(r, { x, y, w, h }); this.relink(); return true;
  }
  /** Building can be undone step by step. Only the buildings and what they cost go back, not time. */
  mark(): void { this.marks.push({ path: this.path.slice(), rooms: this.rooms.map((r) => ({ ...r, doors: [] })), land: this.land, fence: this.fence, money: this.money, after: this.money }); if (this.marks.length > 25) this.marks.shift(); }
  /** Call after the change: keeps the step if anything happened. */
  marked(ok: boolean): boolean { const m = this.marks[this.marks.length - 1]; if (!m) return ok; if (ok) m.after = this.money; else this.marks.pop(); return ok; }
  get undos(): number { return this.marks.length; }
  undo(): boolean {
    const m = this.marks[this.marks.length - 1]; if (!m) return false; const back = m.money - m.after; if (!this.sandbox && this.money + back < 0) return false;
    this.marks.pop(); if (!this.sandbox) this.money += back; this.path = m.path; this.land = m.land; this.fence = m.fence;
    for (const r of m.rooms) { const now = this.room(r.id); if (now) { Object.assign(r, { ...now, x: r.x, y: r.y, w: r.w, h: r.h, doors: [] }); } } this.rooms = m.rooms;
    for (const p of [...this.inmates, ...this.workers, ...this.guests]) { p.spot = -1; if (!this.room(p.goal)) p.goal = -1; if (!this.room(p.room)) p.room = -1; } for (const i of this.inmates) if (!this.room(i.cell)) i.cell = -1;
    this.relink(); return true;
  }
  retool(r: Room, to: ProductId): boolean { if (r.type !== 'workshop' || (r.makes ?? 'plates') === to || !this.spend(RETOOL)) return false; r.makes = to; return true; }
  addPath(x: number, y: number, free = false): boolean {
    const i = y * S + x;
    if (!this.inside(x, y) || this.path[i] || this.grid[i] >= 0 || (!free && !this.spend(PATH_COST))) return false;
    this.path[i] = 1; this.changed = true; return true;
  }
  remove(x: number, y: number): boolean {
    const r = this.roomAt(x, y);
    if (r) {
      this.rooms.splice(this.rooms.indexOf(r), 1); this.money += Math.round(ROOMS[r.type].cost * r.w * r.h * 0.3);
      for (const p of [...this.inmates, ...this.workers, ...this.guests]) { if (p.goal === r.id) p.goal = -1; if (p.room === r.id) p.room = -1; }
      for (const i of this.inmates) if (i.cell === r.id) i.cell = -1;
      this.relink(); return true;
    }
    if (this.path[y * S + x] && !(x === MID && y === MID + this.half - 1)) { this.path[y * S + x] = 0; this.relink(); return true; }
    return false;
  }
  spend(n: number): boolean { if (!this.sandbox) { if (this.money < n) return false; this.money -= n; } return true; }
  expand(): boolean {
    if (this.land >= LAND_COST.length || !this.spend(LAND_COST[this.land])) return false;
    const old = MID + this.half - 1; this.land++;
    for (let y = old; y < MID + this.half; y++) this.addPath(MID, y, true);
    this.relink(); return true;
  }
  strengthen(): boolean { if (this.fence + 1 >= FENCES.length || !this.spend(FENCES[this.fence + 1][1])) return false; this.fence++; this.changed = true; return true; }
  /** Rebuild doors and forget the old ways through. Call after paths or rooms change. */
  relink(): void {
    this.changed = true; this.grid.fill(-1); this.links.clear(); this.fields.clear();
    for (const r of this.rooms) for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) this.grid[j * S + i] = r.id;
    for (const r of this.rooms) {
      r.doors = [];
      const sides: [number, number][][] = [[], [], [], []];
      for (let i = r.x; i < r.x + r.w; i++) { sides[0].push([i, r.y - 1]); sides[1].push([i, r.y + r.h]); }
      for (let j = r.y; j < r.y + r.h; j++) { sides[2].push([r.x - 1, j]); sides[3].push([r.x + r.w, j]); }
      sides.forEach((side, k) => {
        const open = side.filter(([x, y]) => x >= 0 && y >= 0 && x < S && y < S && this.path[y * S + x]);
        if (!open.length) return;
        const [x, y] = open[open.length >> 1], a = y * S + x, b = (y + (k === 0 ? 1 : k === 1 ? -1 : 0)) * S + x + (k === 2 ? 1 : k === 3 ? -1 : 0);
        this.links.add(a * N + b); this.links.add(b * N + a); r.doors.push(b * 4 + k);
      });
    }
    this.fires = this.fires.filter((f) => this.grid[f.y * S + f.x] === f.room); this.digs = this.digs.filter((d) => this.room(d.room)); this.holes = this.holes.filter((i) => !this.inside(i % S, (i / S) | 0)); this.plans(); power(this);
  }
  private open(a: number, b: number): boolean { const p = this.grid[a], q = this.grid[b]; return p >= 0 || q >= 0 ? p === q || this.links.has(a * N + b) : this.path[a] === 1 && this.path[b] === 1; }
  /** Steps to a room from everywhere that can reach it. */
  steps(id: number): Int16Array {
    let f = this.fields.get(id); if (f) return f;
    f = new Int16Array(N).fill(-1); const q: number[] = [], r = this.room(id);
    if (r) for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) { f[j * S + i] = 0; q.push(j * S + i); }
    for (let n = 0; n < q.length; n++) { const a = q[n], x = a % S, y = (a / S) | 0; for (const [dx, dy] of D4) { const i = x + dx, j = y + dy, b = j * S + i; if (i >= 0 && j >= 0 && i < S && j < S && f[b] < 0 && this.open(a, b)) { f[b] = f[a] + 1; q.push(b); } } }
    this.fields.set(id, f); return f;
  }
  /** Steps to one tile, for patrols and for people on their way out. */
  private stepsTo(tile: number): Int16Array {
    let f = this.fields.get(-10 - tile); if (f) return f; f = new Int16Array(N).fill(-1); const q = [tile]; f[tile] = 0;
    for (let n = 0; n < q.length; n++) { const a = q[n], x = a % S, y = (a / S) | 0; for (const [dx, dy] of D4) { const i = x + dx, j = y + dy, b = j * S + i; if (i >= 0 && j >= 0 && i < S && j < S && f[b] < 0 && this.open(a, b)) { f[b] = f[a] + 1; q.push(b); } } }
    this.fields.set(-10 - tile, f); return f;
  }
  /** True on arrival, or when there is no way there. */
  private walkTo(p: Person, tile: number, pace: number): boolean {
    const f = this.stepsTo(tile);
    for (let left = pace; left > 0.01;) {
      const at = this.tileOf(p); p.room = this.grid[at]; if (f[at] < 0) return true; let to = at; if (f[at] > 0) for (const [dx, dy] of D4) { const b = at + dy * S + dx; if (b >= 0 && b < N && f[b] === f[at] - 1 && this.open(at, b)) { to = b; break; } }
      const dx = to % S - p.x, dy = ((to / S) | 0) - p.y, d = Math.hypot(dx, dy); if (d < 0.02) return true; const go = Math.min(left, d); p.x += dx / d * go; p.y += dy / d * go; left -= go;
    }
    return false;
  }

  // ── Moving ───────────────────────────────────────────────────
  private tileOf(p: Person): number { return clamp(Math.round(p.y), 0, S - 1) * S + clamp(Math.round(p.x), 0, S - 1); }
  private send(p: Person, id: number): void { if (p.goal === id) return; p.goal = id; p.spot = -1; }
  private walk(p: Person, pace: number): void {
    const from = this.tileOf(p); // anyone left on open ground, by a chase or a demolished room, crosses to the gate
    if (this.grid[from] < 0 && !this.path[from]) { const g = this.gate(); p.room = -1; this.toward(p, g.x, g.y, 1.7); return; }
    for (let left = pace; left > 0.01;) {
      const at = this.tileOf(p), r = this.room(p.goal); if (!r) return;
      let to: number;
      if (this.grid[at] === p.goal) { p.room = p.goal; if (p.spot < 0) {
          // Inmates in a cell wing go to a bed of their own; beds stand on every other row.
          if (r.type === 'cells' && 'cell' in p) { const k = (p.id * 7) % (Math.ceil(r.h / 2) * r.w); p.spot = (r.y + Math.floor(k / r.w) * 2) * S + r.x + k % r.w; }
          else p.spot = (r.y + Math.floor(this.rand() * r.h)) * S + r.x + Math.floor(this.rand() * r.w);
        }
        to = p.spot; }
      else {
        p.room = this.grid[at]; const f = this.steps(p.goal); if (f[at] < 0) { p.goal = -1; return; }
        to = at; for (const [dx, dy] of D4) { const b = at + dy * S + dx; if (b >= 0 && b < N && f[b] === f[at] - 1 && this.open(at, b)) { to = b; break; } }
      }
      const dx = to % S - p.x, dy = ((to / S) | 0) - p.y, d = Math.hypot(dx, dy); if (d < 0.02) return;
      const go = Math.min(left, d); p.x += dx / d * go; p.y += dy / d * go; left -= go;
    }
  }
  private toward(p: Person, x: number, y: number, pace: number): boolean { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d <= pace) { p.x = x; p.y = y; return true; } p.x += dx / d * pace; p.y += dy / d * pace; return false; }
  /** The nearest room of a kind with space, claimed for this person; or -1. */
  private claim(p: Person, type: RoomId, limit = 1e9): number {
    let best = -1, bd = 1e9, used = 0; const at = this.tileOf(p);
    for (const r of this.rooms) if (r.type === type && !shut(r) && !burning(this, r.id)) { const u = this.uses.get(r.id) ?? 0; used += u; if (u >= this.places(r)) continue; const d = this.steps(r.id)[at]; if (d >= 0 && d < bd) { bd = d; best = r.id; } }
    if (used >= limit) best = -1;
    if (best < 0) this.short[type] = (this.short[type] ?? 0) + 1; else this.uses.set(best, (this.uses.get(best) ?? 0) + 1);
    return best;
  }

  // ── People arriving and leaving ──────────────────────────────
  gate(): { x: number; y: number } { return { x: MID, y: MID + this.half - 1 }; }
  hire(type: StaffId, free = false): boolean {
    if (!free && !this.spend(STAFF[type].hire)) return false;
    const g = this.gate(); this.workers.push({ id: this.next++, type, ...this.newFace(), room: -1, goal: -1, spot: -1, ...g, px: g.x, py: g.y }); return true;
  }
  private newFace() { return { busy: 0, name: `${this.pick(CREW_FIRST)} ${this.pick(LAST)}`, skill: 20 + Math.round(this.rand() * 35), tired: Math.round(this.rand() * 40), away: 0, rest: false, beat: -1, leg: 0, dog: false }; }
  /** Lets go of the least skilled person in a job. */
  fire(type: StaffId): boolean { const w = this.workers.filter((q) => q.type === type).sort((a, b) => a.skill - b.skill)[0]; return !!w && this.dismiss(w); }
  dismiss(w: Worker): boolean { const k = this.workers.indexOf(w); if (k < 0) return false; this.workers.splice(k, 1); return true; }
  sendAway(w: Worker, ticks: number): void { w.away = Math.max(w.away, ticks); w.room = w.goal = w.spot = -1; w.rest = false; w.x = w.px = w.y = w.py = -50; }
  /** Two days on a course. */
  course(w: Worker): boolean { if (w.away || w.skill >= 95 || !this.spend(400)) return false; w.skill = clamp(w.skill + 20); w.tired = clamp(w.tired - 30); this.sendAway(w, DAY * 2); return true; }
  private past() { return { trait: this.pick(Object.keys(TRAITS) as TraitId[]), was: this.pick(BEFORE), hope: this.pick(HOPES), ties: {}, log: [] as [number, string][], sick: 0, star: false, pals: 0 }; }
  admit(level: number): Inmate {
    const g = this.gate(), [a, b] = LEVELS[level].days, r = () => this.rand();
    const i: Inmate = {
      id: this.next++, name: `${this.pick(FIRST)} ${this.pick(LAST)}`, level, ...this.past(), left: Math.round((a + r() * (b - a))) * DAY, served: 0, crew: r() < 0.15 + level * 0.25 ? 1 + Math.floor(r() * 3) : 0,
      needs: { food: 30, rest: 30, clean: 40, air: 30, company: 20, family: 30 + r() * 30 }, anger: 25 + level * 10 + r() * 15, health: 80 + r() * 20, reform: 10 + r() * 20 - level * 5, habit: r() < 0.35 ? 30 + r() * 60 : 0,
      item: '', cell: -1, state: 'ok', clock: 0, held: 0, plot: 0, doing: 'Arriving', foe: -1, fed: -1, room: -1, goal: -1, spot: -1, ...g, px: g.x, py: g.y,
    };
    this.inmates.push(i); return i;
  }
  accept(id: number): boolean { const k = this.offers.findIndex((o) => o.id === id); if (k < 0 || this.offers[k].n > this.spare) return false; this.coming.push(this.offers.splice(k, 1)[0]); return true; }
  private offer(): void {
    const best = this.name_ > 65 ? 3 : this.name_ > 35 ? 2.4 : 1.7, level = Math.min(2, Math.floor(this.rand() * best)), n = 3 + Math.floor(this.rand() * (4 + this.name_ / 14));
    this.offers.push({ id: this.next++, from: this.pick(COUNTIES), level, n, pay: Math.round(LEVELS[level].pay * (0.85 + this.rand() * 0.3)), bonus: n * (60 + level * 40), until: this.day + 3 });
  }
  private soft = new Map<number, number>();
  leave(i: Inmate): void { const k = this.inmates.indexOf(i); if (k >= 0) this.inmates.splice(k, 1); for (const id of Object.keys(i.ties)) { const q = this.inmates.find((o) => o.id === +id); if (q) delete q.ties[i.id]; } }
  settle(): void { this.house(); for (const i of this.inmates) if (i.goal < 0) this.assign(i); }

  // ── Friends, rivals and crews ────────────────────────────────
  tie(a: Inmate, b: Inmate, by: number): void {
    const was = a.ties[b.id] ?? 0, now = Math.max(-100, Math.min(100, Math.round(was + by)));
    for (const [p, q] of [[a, b], [b, a]]) { p.ties[q.id] = now; const ids = Object.keys(p.ties); if (ids.length > 8) { const weak = ids.reduce((x, y) => (Math.abs(p.ties[+x]) < Math.abs(p.ties[+y]) ? x : y)); delete p.ties[+weak]; const o = this.inmates.find((w) => w.id === +weak); if (o) delete o.ties[p.id]; } }
    if (was < 50 && now >= 50) { this.note(a, `Became friends with ${b.name}.`); this.note(b, `Became friends with ${a.name}.`); } else if (was > -50 && now <= -50) { this.note(a, `Fell out badly with ${b.name}.`); this.note(b, `Fell out badly with ${a.name}.`); }
  }
  /** Once an hour, people who share a room get to know each other. */
  private mingle(): void {
    if (!this.stories) return; const by = new Map<number, Inmate[]>(); for (const i of this.inmates) if (i.goal >= 0 && i.state === 'ok') { const l = by.get(i.goal); if (l) l.push(i); else by.set(i.goal, [i]); }
    const asleep = this.plan[0][this.hour] === 'sleep';
    for (const l of by.values()) {
      for (const i of l) { let n = 0; for (const q of l) { const v = i.ties[q.id] ?? 0; if (v >= 50) n++; else if (v <= -50) n--; } i.pals = n; }
      if (asleep || l.length < 2) continue;
      for (let k = 0; k < l.length / 3; k++) {
        const a = this.pick(l), b = this.pick(l); if (a === b) continue; const known = a.ties[b.id] ?? 0;
        this.tie(a, b, 4 + this.rand() * 9 + known * 0.05 + (a.crew && a.crew === b.crew ? 6 : a.crew && b.crew ? -15 : 0) - Math.max(0, (a.anger + b.anger) / 2 - 42) * 0.55 + (a.trait === 'joker' || b.trait === 'joker' ? 3 : 0) - (a.trait === 'hot' || b.trait === 'hot' ? 7 : 0));
        const now = a.ties[b.id] ?? 0; // crews recruit through friends, and lose people who are turning things around
        if (now > 60) for (const [p, q] of [[a, b], [b, a]]) { if (!p.crew && q.crew && p.anger > 42 && p.trait !== 'loner' && this.rand() < 0.05) { p.crew = q.crew; this.note(p, `Joined ${CREWS[q.crew]}.`); this.tell('deputy', `${p.name} has started running with ${CREWS[q.crew]}.`, true, p); } else if (p.crew && !q.crew && p.reform > 55 && this.rand() < 0.06) { this.note(p, `Left ${CREWS[p.crew]}.`); p.crew = 0; } }
      }
    }
  }
  /** Officers search everyone they have been told about. */
  sweep(share: number): number { let n = 0; for (const i of this.inmates) if (i.item && this.rand() < share) { this.warm(i.room, 'goods', 1); i.item = ''; i.plot = 0; n++; } return n; }
  infect(n: number): void { for (const i of this.inmates) if (i.sick < 0) i.sick = 0; for (let k = 0; k < n; k++) { const i = this.inmates[Math.floor(this.rand() * this.inmates.length)]; if (i && !i.sick) i.sick = 72; } }
  guest(kind: Guest['kind'], at?: { x: number; y: number }): void {
    if (this.guests.length > 24 && kind !== 'fire') return; const g = at ?? this.gate(), id = this.next++; this.guests.push({ id, kind, stay: kind === 'home' ? 0 : kind === 'press' ? 30 : kind === 'fire' ? 400 : 11, coat: this.pick(['#6f7f9a', '#a2705a', '#7a8a58', '#9a6a86', '#c2a15e', '#5d8583']), room: -1, goal: -1, spot: -1, x: g.x, y: g.y, px: g.x, py: g.y });
  }
  private pass(g: Guest): void {
    const out = this.gate();
    if (g.kind === 'fire' && g.stay > 0 && this.fires.length) {
      const f = this.fires.reduce((a, b) => (Math.hypot(a.x - g.x, a.y - g.y) <= Math.hypot(b.x - g.x, b.y - g.y) ? a : b)); if (Math.hypot(f.x - g.x, f.y - g.y) < 2.4) return;
      if (g.room === f.room) this.toward(g, f.x, f.y, 1.7); else if (this.steps(f.room)[this.tileOf(g)] > 0) { this.send(g, f.room); this.walk(g, 3.6); } else this.toward(g, f.x, f.y, 1.7); return;
    }
    if (g.stay > 0) {
      if (!this.room(g.goal)) { const want = g.kind === 'press' ? this.rooms.filter((r) => r.type !== 'tower' && r.doors.length) : this.rooms.filter((r) => r.type === 'visiting' && r.doors.length); if (!want.length) { g.stay = 0; return; } this.send(g, this.pick(want).id); }
      this.walk(g, 2.4); if (g.room === g.goal) { g.stay--; if (g.kind === 'press' && g.stay % 8 === 0) g.goal = -1; } else if (g.goal < 0) g.stay--; return;
    }
    if (g.y >= out.y || this.walkTo(g, out.y * S + out.x, 2.4)) { g.room = -1; if (this.toward(g, out.x, Math.max(out.y + 7, g.y), 1.6)) this.guests.splice(this.guests.indexOf(g), 1); }
  }

  // ── Inmates ──────────────────────────────────────────────────
  private house(): void {
    const used = new Map<number, number>(); for (const i of this.inmates) if (i.cell >= 0) used.set(i.cell, (used.get(i.cell) ?? 0) + 1);
    const free = (r: Room) => r.type === 'cells' && r.doors.length > 0 && !shut(r) && (used.get(r.id) ?? 0) < Math.floor(this.places(r) * [0.75, 1, 1.5][this.rules.crowd]);
    // A wing kept for some risk levels only draws those people out of ordinary cells.
    const kept = (q: Room, l: number) => { const w = q.wing ? this.wings.find((v) => v.id === q.wing) : undefined; return !!w && w.levels[l] && !w.levels.every(Boolean); };
    for (const i of this.inmates) {
      const now = this.room(i.cell), better = now && !now.wing && this.wings.length ? this.rooms.find((q) => free(q) && kept(q, i.level)) : undefined, wrong = now && this.wings.length > 0 && !takes(this, now, i.level); if (now && !shut(now) && !wrong && !better) continue;
      const to = better ?? this.rooms.find((r) => free(r) && kept(r, i.level)) ?? this.rooms.find((r) => free(r) && takes(this, r, i.level)) ?? (now && !shut(now) ? undefined : this.rooms.find(free));
      if (to) { if (now) used.set(now.id, (used.get(now.id) ?? 1) - 1); i.cell = to.id; used.set(to.id, (used.get(to.id) ?? 0) + 1); } else if (now && shut(now)) i.cell = -1;
    }
  }
  /** Wings may keep their own hours; everybody else follows the two shared timetables. */
  planFor(i: Inmate): Hour[] { return this.own.get(i.cell) ?? this.plan[i.level === 2 ? 1 : 0]; }
  hourFor(i: Inmate): Hour { return this.planFor(i)[this.hour]; }
  plans(): void { this.own.clear(); for (const r of this.rooms) { const w = r.wing ? this.wings.find((q) => q.id === r.wing) : undefined; if (w?.plan) this.own.set(r.id, w.plan); } }
  private type(id: number): RoomId | undefined { return this.room(id)?.type; }
  private assign(i: Inmate): void {
    const h = this.lockdown ? 'lock' : this.hourFor(i), cell = i.cell; let to = -1, doing = 'In the cell';
    const go = (type: RoomId, what: string, limit?: number) => { if (to < 0) { to = this.claim(i, type, limit); if (to >= 0) doing = what; } };
    const wet = weather(this.t).wet > 0.3, mix = (list: [RoomId, string, number?][]) => { const k = Math.floor(this.rand() * list.length); for (let n = 0; n < list.length; n++) go(...list[(n + k) % list.length]); };
    if (i.held > 0) { go('quiet', 'In isolation'); if (to < 0) { to = cell; doing = 'Kept in'; } }
    else if (i.health < 45 && this.staff('nurse')) go('clinic', 'Being treated', this.staff('nurse') * 5);
    if (to < 0 && i.sick > 0 && this.spell('bedrest') && h !== 'meal') { to = cell; doing = 'Ill in bed'; }
    if (to < 0 && !i.held) switch (h) {
      case 'sleep': case 'lock': to = cell; doing = h === 'sleep' ? 'Asleep' : 'Locked in'; break;
      case 'meal': go('canteen', 'Eating'); break;
      case 'wash': go('showers', 'Washing'); break;
      case 'yard': if (wet) go('gym', 'In the gym'); go('yard', 'In the yard'); go('gym', 'In the gym'); break;
      case 'work': {
        const learn = [0.25, 0.5, 0.8][this.rules.program], r = this.rand();
        const treat = () => go('counsel', 'In counseling', this.staff('counselor') * 6), study = () => go('classroom', 'In class', this.staff('teacher') * 10), job = () => { const need = Math.ceil(this.inmates.length / 9), q = this.rand(); if (q < 0.25) go('laundry', 'In the laundry', need); else if (q < 0.5) go('farm', 'In the garden'); go('workshop', 'Working'); go('farm', 'In the garden'); go('laundry', 'In the laundry'); };
        if (r < learn) { if (i.habit > 25 || i.anger > 55) { treat(); study(); } else { study(); treat(); } job(); } else { job(); study(); }
        break;
      }
      case 'free': if (this.rules.visits && i.needs.family > 40 && (this.rules.visits === 2 || this.hour % 2)) go('visiting', 'With family'); { const list: [RoomId, string][] = [['library', 'Reading'], ['chapel', 'In the chapel'], ['gym', 'In the gym']]; if (!wet) list.push(['yard', 'In the yard']); mix(list); go('yard', 'In the yard'); } break;
    }
    if (to === cell && burning(this, cell)) { to = -1; go('yard', 'Out of the smoke'); go('canteen', 'Out of the smoke'); if (to < 0) to = cell; }
    else if (to === cell && (h === 'sleep' || h === 'lock') && this.trouble && i.anger > 34 && unlocked(this, this.room(cell)) && this.rand() < 0.3) { to = -1; const out: [RoomId, string][] = [['canteen', 'Out of the cell'], ['yard', 'Out of the cell'], ['workshop', 'Out of the cell'], ['kitchen', 'Out of the cell']]; mix(out); if (this.type(to) === 'workshop' && !i.item && this.rand() < 0.3) i.item = 'tool'; }
    if (to < 0) to = cell;
    i.doing = to < 0 ? 'Nowhere to go' : doing; if (to < 0) to = this.rooms.find((r) => r.type === 'reception')?.id ?? -1;
    this.send(i, to);
  }
  private live(i: Inmate): void {
    const dt = 1 / TICKS, n = i.needs, r = this.room(i.room), at = r?.type, manner = this.rules.manner;
    const up = (k: Need, v: number) => { n[k] = clamp(n[k] + v * dt); };
    const sleeping = at === 'cells' && this.hourFor(i) === 'sleep';
    const w = this.now, fit = at === 'yard' ? (w.wet ? 0.5 : 1) : at === 'gym' ? 0.65 : at === 'farm' ? 0.4 : 0, met = at === 'yard' || at === 'canteen' || at === 'gym' || at === 'chapel';
    up('food', 3.2); up('rest', sleeping ? (this.has('beds') ? -17 : -14) : 4); up('clean', (1.9 + (1 - this.flow) * 1.4) * (1 - 0.45 * this.linen) + (at === 'gym' ? 1.5 : 0) + (at === 'yard' && w.wet ? 3 : 0)); up('air', fit ? -24 * fit : 2.6); up('company', met ? -14 : at === 'quiet' ? 6 : (i.trait === 'loner' ? 0.7 : 1.6) - Math.max(0, i.pals) * 1.5); up('family', at === 'visiting' ? -45 : (0.45 * (i.trait === 'home' ? 1.6 : 1) * (this.has('phones') ? 0.65 : 1)) - (at === 'chapel' ? 3 : 0));
    if (at === 'gym') i.anger = clamp(i.anger - 2.2 * dt); if (at === 'chapel') { i.anger = clamp(i.anger - 2 * dt); i.reform = clamp(i.reform + 0.35 * dt); }
    if (at === 'laundry' || at === 'farm') i.reform = clamp(i.reform + 0.3 * dt); if (at === 'farm') this.crops += (this.season === 3 ? 0.4 : 3.4) * dt;
    if (at === 'showers') up('clean', -90 * this.flow); if (at === 'library') { up('company', -5); i.anger = clamp(i.anger - 1.5 * dt); }
    if (at === 'canteen' && i.fed !== this.hour && this.hourFor(i) === 'meal' && this.mealsLeft > 0 && this.food >= 1) { i.fed = this.hour; this.mealsLeft--; this.food--; n.food = clamp(n.food - 42 - this.rules.meals * 6); const c = [4, 7, 12][this.rules.meals]; this.today.meals += c; }
    if (at === 'workshop') { const full = 0.6 + (this.rules.pay * 0.2) + i.reform / 300; const make = r!.makes ?? 'plates', v = 5.5 * full * dt * PRODUCTS[make].worth * this.market[make] * (i.trait === 'worker' ? 1.3 : 1) * (r!.dark ? 0.2 : 1) * (this.goods > 0 ? 1 : 0.35); this.today.work += v; this.sold[make] = (this.sold[make] ?? 0) + v; i.reform = clamp(i.reform + (0.12 * (1 + this.rules.pay) + (this.has('training') ? 0.6 : 0)) * dt); if (this.trouble && !i.item && i.anger > 40 && this.rand() < 0.002 * (this.has('detectors') ? 0.33 : 1) * (i.trait === 'schemer' ? 2 : 1) * (make === 'furniture' ? 1.6 : 1)) { i.item = this.rand() < 0.6 ? 'tool' : 'blade'; this.warm(r!.id, 'goods', 0.4); } }
    if (at === 'classroom') i.reform = clamp(i.reform + 1.15 * dt * this.skills.teacher * (this.has('learning') ? 1.5 : 1) * (i.trait === 'reader' ? 1.4 : 1)); if (at === 'library' && i.trait === 'reader') i.reform = clamp(i.reform + 0.5 * dt);
    if (at === 'counsel') { i.reform = clamp(i.reform + 0.8 * dt * this.skills.counselor); i.habit = clamp(i.habit - 2.6 * dt * this.skills.counselor); i.anger = clamp(i.anger - 3 * dt); }
    if (at === 'visiting') { i.reform = clamp(i.reform + 0.5 * dt); if (this.trouble && !i.item && this.rand() < 0.004 * (this.has('scanner') ? 0.2 : 1) * (this.spell('deal') ? 2 : 1) * (i.trait === 'schemer' ? 2 : 1)) { i.item = this.rand() < 0.7 ? 'pills' : 'tool'; this.warm(r!.id, 'goods', 0.4); } }
    if (at === 'clinic') i.health = clamp(i.health + 9 * dt * this.skills.nurse * (this.has('medicine') ? 1.5 : 1)); else i.health = clamp(i.health + (n.food > 92 ? -0.4 : n.clean > 90 ? -0.4 : 0.15) * dt);
    if (i.item === 'pills' && i.habit) { i.habit = clamp(i.habit + 0.6 * dt); i.health = clamp(i.health - 0.5 * dt); }
    const worst = Math.max(...NEEDS.map((k) => n[k])), mean = NEEDS.reduce((s, k) => s + n[k], 0) / 6;
    const aim = mean * 0.6 + worst * 0.2 + i.level * 6 + [0, 2, 6, 14][this.rules.search] + [-4, 0, 10][manner] + [6, 0, -4][this.rules.pay] + [6, 0, -5][this.rules.meals] + [-3, 0, 9][this.rules.crowd] + (this.rules.visits ? 0 : 6) + (this.lockdown ? 14 : 0) + (at === 'quiet' ? 14 : 0) + i.habit * 0.08 - i.reform * 0.12 + (this.spell('heat') ? 10 : w.snow && !this.has('climate') ? 2 : 0) - (this.has('beds') ? 2 : 0) + (this.total('armory') ? 3 : 0) - Math.max(-2, Math.min(2, i.pals)) * 2.5 + (i.sick > 0 ? 6 : 0) - (this.soft.get(i.cell) ?? 0) + (r?.dark && at !== 'cells' ? 3 : 0);
    i.anger = clamp(i.anger + (aim - i.anger) * 0.035 * dt * 4);
    i.left--; i.served++;
  }
  private trouble_(i: Inmate, crowd: Inmate[]): void {
    if (i.state === 'fight') { const f = this.inmates.find((q) => q.id === i.foe); if (!f || --i.clock <= 0) { this.calm(i); return; } i.health = clamp(i.health - (f.item === 'blade' ? 1.8 : 0.6) * this.rand()); return; }
    if (i.state === 'run') return;
    if (i.state === 'riot') { if (this.rand() < 0.006 && i.anger < 60) this.calm(i); return; }
    if (i.held > 0) { i.held--; return; }
    if (crowd.length > 1 && i.anger > 48 && this.rand() < (i.anger - 44) * 0.00005 * (i.trait === 'hot' ? 1.8 : i.trait === 'peace' ? 0.35 : 1)) {
      const foe = crowd.find((q) => (i.ties[q.id] ?? 0) <= -50 && q.state === 'ok'), f = foe ?? this.pick(crowd); if (f === i || f.state !== 'ok' || (i.ties[f.id] ?? 0) >= 50) return;
      const crews = i.crew && f.crew && i.crew !== f.crew, rivals = crews || !!foe, eyes = !dark(this, i.room) && (this.has('cameras') || this.workers.some((w) => w.type === 'officer' && w.room === i.room));
      if (this.rand() > (rivals ? 0.7 : 0.4) * (eyes ? 0.45 : 1)) return;
      for (const [a, b] of [[i, f], [f, i]]) { a.state = 'fight'; a.foe = b.id; a.clock = 14; }
      this.tally.fights++; this.quietDays = 0; this.safety = clamp(this.safety - 0.9); this.warm(i.room, 'fights', 1); if (this.stories) this.tie(i, f, -40);
      this.tell('deputy', `${i.name} and ${f.name} are fighting${crews ? `: ${CREWS[i.crew]} against ${CREWS[f.crew]}` : ''}.`, true, i);
    }
    // A way out: a stolen tool, a grudge, and long unwatched nights.
    if (i.item === 'tool' && i.anger > 30 && this.hourFor(i) === 'sleep' && i.room === i.cell) {
      i.plot += 0.4 * (dark(this, i.room) ? 2.5 : this.has('cameras') ? 0.5 : 1) / (1 + (this.spell('breach') ? 0 : this.fence) * 0.6) * (this.workers.some((w) => w.type === 'officer' && w.room === i.room) ? 0.2 : 1);
      // Nobody tries it with an officer close by.
      if (i.plot > 60 && !this.workers.some((w) => w.type === 'officer' && Math.hypot(w.x - i.x, w.y - i.y) < 7)) { i.state = 'run'; i.plot = 0; i.item = ''; this.tell('deputy', `${i.name} is out of the wing and heading for the fence!`, true, i); }
    }
  }
  private calm(i: Inmate): void {
    const fought = i.state !== 'ok'; i.state = 'ok'; i.foe = -1; i.goal = -1;
    if (!fought) return;
    if (this.rules.answer === 0) i.anger = clamp(i.anger - 14); else if (this.rules.answer === 1) { i.anger = clamp(i.anger - 6); i.held = DAY / 2; } else { i.anger = clamp(i.anger - 4); i.held = DAY * 2; i.reform = clamp(i.reform - 3); }
    this.assign(i);
  }
  private run(i: Inmate): void {
    const h = this.half, dx = i.x - MID, dy = i.y - MID, side = Math.abs(dx) > Math.abs(dy);
    const x = side ? MID + Math.sign(dx || 1) * (h + 4) : i.x, y = side ? i.y : MID + Math.sign(dy || 1) * (h + 4);
    i.room = -1;
    const seen = this.workers.some((w) => w.type === 'officer' && Math.hypot(w.x - i.x, w.y - i.y) < 2), spotted = this.rooms.some((r) => r.type === 'tower' && Math.hypot(r.x + 1 - i.x, r.y + 1 - i.y) < 11);
    if ((seen && this.rand() < 0.25) || (spotted && this.rand() < 0.1)) { this.tell('deputy', `${i.name} was caught before the fence.`, false, i); i.held = DAY * 2; i.state = 'ok'; const c = this.room(i.cell) ?? this.rooms[0]; if (c) { i.x = c.x; i.y = c.y; } i.goal = -1; return; }
    if (this.toward(i, x, y, !this.inside(Math.round(i.x), Math.round(i.y)) ? 1.5 : 1.5 / (1 + (this.spell('breach') ? 0 : this.fence) * 0.45))) {
      this.escaped(i, 'has escaped');
    }
  }
  escaped(i: Inmate, how: string): void {
    this.leave(i); this.tally.escapes++; this.quietDays = 0; const more = this.loose.length > 0; this.today.fines -= 3000; this.name_ = clamp(this.name_ - (more ? 5 : 9)); this.safety = clamp(this.safety - (more ? 7 : 14));
    this.tell('inspector', `${i.name} ${how}. The state fines you 3,000.`, true);
    this.loose.push({ who: i, until: this.t + 72 * TICKS, rate: 0.006 }); if (this.stories) urgent(this, 'hunt', i.name); else hunt(this, 0);
  }

  // ── Officers and other staff ─────────────────────────────────
  private work(w: Worker): void {
    if (w.away > 0) { if (--w.away === 0) { const g = this.gate(); w.x = w.px = g.x; w.y = w.py = g.y; w.busy = 0; } return; }
    w.skill = Math.min(100, w.skill + 0.3 / DAY);
    if (w.type === 'mechanic') {
      const f = this.fires[0], j = f ? this.room(f.room) : job(this); if (j && this.steps(j.id)[this.tileOf(w)] >= 0) { this.send(w, j.id); if (f && w.room === j.id) this.toward(w, f.x, f.y, 1.7); else this.walk(w, 2.8); if (w.room === j.id && !f) tinker(this, w, j); return; }
      const home = this.rooms.find((q) => (q.type === 'plant' || q.type === 'pump' || q.type === 'staff') && this.steps(q.id)[this.tileOf(w)] >= 0); if (home) { this.send(w, home.id); this.walk(w, 2.4); } return;
    }
    if (w.type !== 'officer') { const type = (Object.keys(ROOMS) as RoomId[]).find((k) => ROOMS[k].needs === w.type)!; if (!this.room(w.goal)) { const r = this.rooms.filter((q) => q.type === type && this.steps(q.id)[this.tileOf(w)] >= 0); if (r.length) this.send(w, r[w.id % r.length].id); } if (this.rand() < 0.02) w.spot = -1; this.walk(w, 2.4); return; }
    // A runner is only noticed close by, or from a lookout.
    const spied = (i: Inmate) => Math.hypot(i.x - w.x, i.y - w.y) < (w.dog ? 14 : 8) || this.rooms.some((r) => r.type === 'tower' && Math.hypot(r.x + 1 - i.x, r.y + 1 - i.y) < 14);
    const hot = this.inmates.filter((i) => i.state !== 'ok' && (i.state !== 'run' || spied(i)));
    // Officers tire on duty and recover in the staff room, a third of them at a time.
    if (w.rest) {
      if (hot.length && w.tired < 90) w.rest = false;
      else if (this.room(w.goal)?.type !== 'staff') { const r = this.rooms.find((q) => q.type === 'staff' && this.steps(q.id)[this.tileOf(w)] >= 0); if (r) this.send(w, r.id); else w.rest = false; }
      if (w.rest) { this.walk(w, 2.4); if (w.room === w.goal) w.tired = clamp(w.tired - 1.8); if (w.tired < 15) { w.rest = false; w.busy = 0; } return; }
    }
    w.tired = clamp(w.tired + 0.33);
    if (!hot.length && w.tired > 72 && this.total('staff') && this.workers.filter((q) => q.rest).length < Math.max(1, this.staff('officer') * 0.34)) { w.rest = true; w.goal = -1; return; }
    if (hot.length) {
      const near = hot.reduce((a, b) => (Math.hypot(a.x - w.x, a.y - w.y) <= Math.hypot(b.x - w.x, b.y - w.y) ? a : b)), d = Math.hypot(near.x - w.x, near.y - w.y);
      if (d < 1.3) { const able = (1.15 - w.tired * 0.006) * (0.75 + w.skill / 160) * (w.dog ? 1.3 : 1) * (this.total('armory') ? 1.4 : 1); if (this.rand() < [0.2, 0.28, 0.42][this.rules.manner] * able / (near.state === 'riot' ? 2.5 : 1)) { const f = this.inmates.find((q) => q.id === near.foe); if (f && f.foe === near.id) this.calm(f); if (near.state === 'run') { near.state = 'fight'; this.tell('deputy', `${near.name} was caught.`, false, near); const c = this.room(near.cell); if (c) { near.x = c.x; near.y = c.y; } } this.calm(near); near.anger = clamp(near.anger - 12); } return; }
      if (near.room >= 0 && near.state !== 'run' && this.steps(near.room)[this.tileOf(w)] > 0) { this.send(w, near.room); this.walk(w, 3.6); } else this.toward(w, near.x, near.y, 1.7);
      w.busy = 6; return;
    }
    const here = this.tileOf(w);
    // Fire: the nearest few run to it. The rest keep watch.
    if (this.fires.length) {
      const f = this.fires.reduce((a, b) => (Math.hypot(a.x - w.x, a.y - w.y) <= Math.hypot(b.x - w.x, b.y - w.y) ? a : b)), d = Math.hypot(f.x - w.x, f.y - w.y), near = this.workers.filter((q) => q !== w && q.type === 'officer' && !q.away && !q.rest && Math.hypot(q.x - f.x, q.y - f.y) < d).length;
      if (near < Math.min(5, 2 + this.fires.length)) { w.busy = 4; if (d < 1.5) return; if (w.room === f.room) this.toward(w, f.x + (w.id % 3 - 1) * 0.7, f.y + (w.id % 2 ? 0.8 : -0.8), 1.7); else if (this.steps(f.room)[here] > 0) { this.send(w, f.room); this.walk(w, 3.6); } return; }
    }
    if ((w.post ?? 0) > this.t && (this.grid[here] >= 0 || this.path[here])) { const g = this.gate(); w.goal = -1; this.walkTo(w, g.y * S + g.x, 2.4); return; }
    const beat = this.beats.find((q) => q.id === w.beat);
    if (beat && (this.grid[here] >= 0 || this.path[here])) { w.goal = -1; if (this.walkTo(w, beat.stops[w.leg % beat.stops.length], 2.4) && --w.busy <= 0) { w.leg++; w.busy = 3; } }
    else if (--w.busy <= 0 || !this.room(w.goal)) {
      w.busy = 10 + Math.floor(this.rand() * 14); let best = -1, top = -1;
      for (const r of this.rooms) { if (r.type === 'tower' || r.type === 'kitchen' || r.type === 'plant' || r.type === 'pump' || r.type === 'store' || !r.doors.length || this.steps(r.id)[here] < 0) continue; let people = 0, guards = 0; for (const i of this.inmates) if (i.goal === r.id && (!w.wing || this.room(i.cell)?.wing === w.wing)) people++; if (w.wing && !people && r.wing !== w.wing) continue; for (const o of this.workers) if (o !== w && o.type === 'officer' && o.goal === r.id) guards++; const s = (people + 0.5) * [0.35, 1, 2.6][r.watch] / (1 + guards * 1.4) * (0.7 + this.rand() * 0.6); if (s > top) { top = s; best = r.id; } }
      if (best >= 0) this.send(w, best);
    }
    if (!beat || (this.grid[here] < 0 && !this.path[here])) this.walk(w, 2.4);
    const rate = dark(this, w.room) ? 0 : [0, 0.006, 0.018, 0.045][this.rules.search] * (w.dog ? 1.7 : 1) * (this.spell('deal') ? 0.5 : 1); // a search finds what people carry
    if (w.room >= 0 && this.rand() < rate) { const c = this.inmates.filter((i) => i.room === w.room); if (c.length) { const i = this.pick(c); if (i.item && this.rand() < 0.7) { this.tell('deputy', `Officers took ${i.item === 'pills' ? 'smuggled pills' : i.item === 'blade' ? 'a hidden blade' : 'a stolen tool'} from ${i.name}.`, false, i); this.warm(i.room, 'goods', 1); i.item = ''; i.plot = 0; } } }
  }

  // ── The day ──────────────────────────────────────────────────
  budget(): number { const l = this.yesterday; return l.contract + l.work + l.bonus + l.wages + l.meals + l.rooms + l.pay + l.fines + l.supply; }
  /** What tomorrow should bring if nothing changes. */
  forecast(): Books {
    const b = noBooks(); for (const i of this.inmates) b.contract += LEVELS[i.level].pay + (i.star ? 350 : 0); for (const w of this.workers) b.wages -= STAFF[w.type].wage * this.wage;
    for (const r of this.rooms) b.rooms -= ROOMS[r.type].upkeep * r.w * r.h;
    if (this.has('solar')) b.rooms *= 0.75;
    b.meals = -this.inmates.length * 3 * [4, 7, 12][this.rules.meals]; const jobs = Math.min(this.total('workshop') + this.total('farm') + this.total('laundry'), this.inmates.length); b.pay = -jobs * [0, 10, 25][this.rules.pay]; b.work = this.yesterday.work; b.supply = this.yesterday.supply; b.meals *= SUPPLIERS[this.supplier].price; return b;
  }
  /** Prices wander around their usual level, and sink when you flood the market. */
  private trade(): void {
    for (const k of Object.keys(PRODUCTS) as ProductId[]) { const aim = k === 'toys' ? [0.8, 0.95, 1.35, 1.2][this.season] : 1; this.market[k] = clamp(this.market[k] + (aim - this.market[k]) * 0.15 + (this.rand() - 0.5) * 2 * PRODUCTS[k].swing - (this.sold[k] ?? 0) / 25000, 0.5, 1.8); } this.sold = {};
    for (const [k, h] of Object.entries(this.heat)) { h.fights *= 0.85; h.goods *= 0.85; if (!this.room(+k) || h.fights + h.goods < 0.05) delete this.heat[+k]; }
  }
  private midnight(): void {
    const b = this.today, f = this.forecast(); b.contract = f.contract; b.wages = f.wages; b.rooms = f.rooms; b.pay = f.pay; b.meals *= (this.has('ovens') ? 0.8 : 1) * (this.rooms.some((r) => r.type === 'workshop' && r.makes === 'bread') ? 0.9 : 1); b.meals *= SUPPLIERS[this.supplier].price; b.meals = -(b.meals - Math.min(this.crops, b.meals * 0.45)); this.crops = 0; this.trade();
    this.yesterday = b; this.today = noBooks(); if (!this.sandbox) this.money += this.budget(); this.tally.earned += this.budget(); this.history.push(Math.round(this.money)); if (this.history.length > 200) this.history.shift();
    this.shortWas = this.short; this.short = {}; this.quietDays++;
    let needs = 0, hp = 0; for (const i of this.inmates) { needs += NEEDS.reduce((s, k) => s + i.needs[k], 0) / 6; hp += i.health; }
    const n = this.inmates.length;
    if (n) { const c = clamp(108 - needs / n * 1.15 - (100 - hp / n) * 0.4 - [0, 0, 10][this.rules.manner] - [0, 0, 12][this.rules.crowd] - this.inmates.filter((i) => i.held > DAY / 2).length / n * 60); this.care += (c - this.care) * 0.3; this.safety = clamp(this.safety + 2.2); }
    if (this.money < 0 && !this.sandbox) { this.debtDays++; if (this.debtDays === 1) this.tell('books', 'We are overdrawn. Cut costs or take more inmates within ten days.', true); if (this.debtDays >= 10 && !this.result) { this.result = 'lost'; } } else this.debtDays = 0;
    this.offers = this.offers.filter((o) => o.until > this.day); if (this.offers.length < 4 && this.rand() < 0.85) this.offer(); if (this.offers.length < 2) this.offer();
    if (this.day % 10 === 0 && n) {
      const score = (this.care + this.safety) / 2, sum = Math.round(n * (score - 45) * 3.2);
      this.name_ = clamp(this.name_ + (score - 50) / 5); if (!this.sandbox) this.money += sum;
      this.tell('inspector', `Inspection: care ${Math.round(this.care)}, safety ${Math.round(this.safety)}. ${sum >= 0 ? `A bonus of ${sum.toLocaleString('en-US')}.` : `A fine of ${(-sum).toLocaleString('en-US')}.`}`, sum < 0);
    } else if (this.day % 2 === 0) this.advise();
  }
  /** What is wrong, worst first, in plain words. */
  worries(): string[] {
    const o: string[] = [], n = this.inmates.length, s = this.shortWas; if (!n) return o;
    const cut = this.rooms.filter((r) => !r.doors.length && r.type !== 'tower'); if (cut.length) o.push(`${ROOMS[cut[0].type].name} has no path beside it, so nobody can get in.`);
    if (!this.total('kitchen') || !this.staff('cook')) o.push('Nobody is cooking. You need a kitchen and a cook.'); else if (Math.min(this.total('kitchen'), this.staff('cook') * 20) < n) o.push('The kitchen cannot feed everyone. Add cooks or kitchen space.');
    if (this.staff('officer') < n / 7) o.push('Too few officers for this many inmates.');
    if (this.beds < n) o.push('There are more inmates than beds.');
    for (const [k, t] of [['canteen', 'The canteen is too small.'], ['showers', 'The showers are too small.'], ['yard', 'The yard is too small.'], ['workshop', 'There is not enough work or class space, so people sit in their cells.']] as [RoomId, string][]) if ((s[k] ?? 0) > n * 0.3) o.push(t);
    if (this.inmates.filter((i) => i.sick > 0).length > n * 0.15) o.push('A lot of people are ill. Nurses and a clinic will help.');
    { const f = this.workers.filter((w) => w.type === 'officer'); if (f.length && f.reduce((q, w) => q + w.tired, 0) / f.length > 65) o.push('Officers are worn out. Hire more, or build a staff room.'); }
    if (this.total('staff') * 4 < this.workers.length) o.push('Staff have nowhere to rest, and it shows.');
    o.unshift(...woes(this));
    const avg = (k: Need) => this.inmates.reduce((q, i) => q + i.needs[k], 0) / n;
    for (const [k, t] of [['food', 'People are hungry.'], ['rest', 'People are not getting enough sleep.'], ['clean', 'People need more wash hours.'], ['air', 'People need more yard time.'], ['company', 'People are too much alone.'], ['family', 'People miss their families. Visiting rooms help.']] as [Need, string][]) if (avg(k) > 62) o.push(t);
    if (this.anger > 58) o.push('Anger is dangerously high. Ease the rules or meet their needs.');
    return o;
  }
  private advise(): void { const w = this.worries()[0]; if (w) this.tell('deputy', w, true); else if (this.spare > 4 && this.offers.length) this.tell('books', `We have ${this.spare} empty beds, and counties are asking for places.`); }
  release(i: Inmate): void {
    if (i.room >= 0) this.guest('home', { x: Math.round(i.x), y: Math.round(i.y) });
    for (const id of Object.keys(i.ties)) { const q = this.inmates.find((o) => o.id === +id); if (q && i.ties[+id] >= 50) this.note(q, `Said goodbye to ${i.name}, who went home.`); }
    this.leave(i); this.tally.freed++; const back = this.rand() < clamp(0.8 - i.reform / 85, 0.05, 0.85);
    if (back) { this.tally.back++; this.name_ = clamp(this.name_ - 0.8); } else { const b = 250 + i.level * 200; this.today.bonus += b; this.name_ = clamp(this.name_ + 1); }
    if (this.tally.freed % 5 === 0) this.tell('books', `${this.tally.freed} released so far, and ${Math.round(100 - this.tally.back / this.tally.freed * 100)}% have stayed out.`);
  }
  private now = { wet: 0, snow: false }; private skills = { teacher: 1, counselor: 1, nurse: 1 };
  private hourly(): void {
    this.skills = { teacher: this.craft('teacher'), counselor: this.craft('counselor'), nurse: this.craft('nurse') }; this.mingle();
    if (this.plan[0][this.hour] === 'work' && !this.lockdown) { let n = 0; for (const i of this.inmates) if (this.room(i.goal)?.type === 'laundry') n++; this.linen = this.linen * 0.85 + 0.15 * Math.min(1, n * 9 / Math.max(1, this.inmates.length)); }
    let dogs = this.total('kennel'); for (const w of this.workers) w.dog = w.type === 'officer' && !w.away && dogs-- > 0;
    for (const i of this.inmates) if (i.sick > 0) { // flu
      i.sick--; if (i.health > 20) i.health = clamp(i.health - (this.has('medicine') ? 0.2 : 0.5)); if (!i.sick) i.sick = -1;
      if (!this.spell('bedrest') || this.rand() < 0.25) for (const q of this.inmates) if (!q.sick && q.goal === i.goal && this.rand() < 0.012) q.sick = 72;
    }
    if (this.common('free') && this.rules.visits && this.total('visiting')) { const n = Math.min(6, this.inmates.filter((i) => i.doing === 'With family').length); for (let k = 0; k < n; k++) this.guest('visitor'); }
    for (const a of [...this.asks]) if (!stands(this, a)) this.asks.splice(this.asks.indexOf(a), 1); else if (a.until <= this.t) this.answer(a.id, TALES[a.kind].choices.length - 1);
    if (this.hour === 9) stir(this, false); if (this.hour === 14) stir(this, true);
    if (this.hour === 1 && this.day % SEASON === 0 && this.day) { this.changed = true; this.tell('deputy', `${SEASONS[this.season]} is here.`); }
  }
  private common(h: Hour): boolean { return this.plan[0][this.hour] === h; }
  tick(): void {
    if (this.result === 'lost') return;
    this.t++; for (const p of this.inmates) { p.px = p.x; p.py = p.y; } for (const p of [...this.workers, ...this.guests]) { p.px = p.x; p.py = p.y; }
    this.now = weather(this.t);
    if (this.t % TICKS === 0) {
      this.uses.clear(); this.house(); this.mealsLeft = Math.min(this.rooms.reduce((q, r) => q + (r.type === 'kitchen' && r.doors.length && !shut(r) ? this.places(r) * (r.dark ? 0.5 : 1) : 0), 0), this.staff('cook') * 20) * (this.has('ovens') ? 1.5 : 1) * (0.55 + 0.45 * this.flow);
      for (const i of [...this.inmates].sort((a, b) => ((a.id * 7919 + this.t) % 997) - ((b.id * 7919 + this.t) % 997))) if (i.state === 'ok') this.assign(i);
      this.soft.clear(); for (const r of this.rooms) if (r.wing) this.soft.set(r.id, calmer(this, r)); everyHour(this); this.hourly();
      if (this.hour === 8 && this.coming.length) { for (const o of this.coming) { for (let k = 0; k < o.n; k++) this.admit(o.level); this.today.bonus += o.bonus; this.tell('deputy', `The bus from ${o.from} is in with ${o.n} people.`); } this.coming = []; this.bus = this.t; this.settle(); }
      if (this.hour === 0) this.midnight();
      if (this.hour === 10) for (const i of this.inmates.filter((q) => q.left <= 0 && q.state === 'ok')) this.release(i);
    }
    const by = new Map<number, Inmate[]>(); for (const i of this.inmates) if (i.room >= 0) { const l = by.get(i.room); if (l) l.push(i); else by.set(i.room, [i]); }
    everyTick(this); if (this.fires.length) for (const i of this.inmates) if (i.state === 'ok' && burning(this, i.goal)) this.assign(i);
    let mad = 0;
    for (const i of [...this.inmates]) {
      this.live(i); if (i.state === 'riot') mad++;
      if (this.trouble) this.trouble_(i, i.room >= 0 ? by.get(i.room) ?? [] : []);
      if (i.health <= 0) { this.leave(i); this.tally.deaths++; this.today.fines -= 5000; this.name_ = clamp(this.name_ - 8); this.safety = clamp(this.safety - 12); this.tell('doctor', `${i.name} has died in our care. The state fines you 5,000.`, true); continue; }
      if (i.state === 'run') this.run(i); else if (i.state !== 'fight') { if (i.state === 'riot' && this.rand() < 0.08) i.spot = -1; this.walk(i, 3); }
    }
    for (const w of this.workers) this.work(w); for (const g of [...this.guests]) this.pass(g);
    if (this.t % 3 === 0) { // which ground have officers covered lately?
      for (let k = 0; k < N; k++) this.seen[k] *= 0.985;
      for (const w of this.workers) if (w.type === 'officer' && !w.away) { const x = Math.round(w.x), y = Math.round(w.y), d = w.dog ? 5 : 4; for (let j = Math.max(0, y - d); j <= Math.min(S - 1, y + d); j++) for (let i = Math.max(0, x - d); i <= Math.min(S - 1, x + d); i++) if (Math.hypot(i - x, j - y) <= d) this.seen[j * S + i] = Math.min(1, this.seen[j * S + i] + 0.09); }
    }
    if (this.trouble && !this.rioting && this.inmates.length >= 12 && this.anger > 60 && this.rand() < (this.anger - 58) * 0.00006) {
      this.rioting = true; this.tally.riots++; this.quietDays = 0; this.name_ = clamp(this.name_ - 7); this.safety = clamp(this.safety - 18); this.today.fines -= 2500;
      for (const i of this.inmates) if (i.anger > 58 && this.rand() < 0.7) i.state = 'riot';
      this.tell('deputy', 'A riot has broken out! Lock down, or call in the state.', true, this.inmates.find((i) => i.state === 'riot'));
    } else if (this.rioting) { if (!mad) { this.rioting = false; this.tell('deputy', 'The riot is over.'); } else if (this.t % 6 === 0) for (const i of this.inmates) if (i.state === 'ok' && i.anger > 68 && !this.lockdown && this.rand() < 0.05) i.state = 'riot'; }
  }
  get riot(): boolean { return this.rioting; }
  /** Outside help ends a riot at once, for a price. */
  callState(): boolean { if (!this.rioting || !this.spend(4000)) return false; for (const i of this.inmates) if (i.state === 'riot') { this.calm(i); i.anger = clamp(i.anger - 18); } this.name_ = clamp(this.name_ - 4); return true; }

  // ── Saving ───────────────────────────────────────────────────
  static KEEP = ['name', 'rng', 't', 'money', 'next', 'land', 'fence', 'rooms', 'inmates', 'workers', 'plan', 'rules', 'offers', 'coming', 'lockdown', 'trouble', 'sandbox', 'scenario', 'result', 'name_', 'care', 'safety', 'debtDays', 'quietDays', 'tally', 'today', 'yesterday', 'history', 'news', 'shortWas', 'stories', 'asks', 'told', 'spells', 'upgrades', 'wage', 'linen', 'crops', 'place', 'bus', 'market', 'sold', 'beats', 'heat', 'mains', 'food', 'goods', 'fuel', 'order', 'supplier', 'check', 'truck', 'engine', 'fires', 'digs', 'holes', 'loose', 'wings', 'cutTold', 'calmFrom'] as const;
  save(): string { const o: Record<string, unknown> = { v: 1, path: Array.from(this.path).join('') }; for (const k of Prison.KEEP) o[k] = this[k]; return JSON.stringify(o, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v)); }
  static load(from: string | Record<string, unknown>): Prison {
    const o = (typeof from === 'string' ? JSON.parse(from) : from) as Record<string, unknown> & { path: string }, p = new Prison(); if (o.v !== 1) throw new Error('This save is from a newer version of Lockmere');
    for (const k of Prison.KEEP) if (o[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = o[k];
    for (let i = 0; i < N; i++) p.path[i] = +o.path[i];
    // Prisons saved before stories existed: give everybody a past.
    for (const i of p.inmates) if (!i.trait) Object.assign(i, p.past()); for (const w of p.workers) if (!w.name) Object.assign(w, p.newFace());
    p.today = { ...noBooks(), ...p.today }; p.yesterday = { ...noBooks(), ...p.yesterday };
    if (!o.mains) p.mains = [3, 3]; p.rioting = p.inmates.some((i) => i.state === 'riot'); p.relink(); if (!o.mains) { moveIn(p); power(p); } return p;
  }
}
