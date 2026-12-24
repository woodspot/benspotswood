// Lockmere: the whole prison, with no drawing, so it can run by itself.
//
//  * Rooms are rectangles inside the fence. Each opens a door onto any path beside it; people only move along paths and through doors.
//  * Each room has a map of steps toward it, so anyone can find the way there by walking downhill.
//  * Inmates follow the day plan, and their needs drive their anger. Anger, crews and contraband drive the trouble.
import {
  CREWS, DAY, FENCES, FIRST, HALVES, LAND_COST, LAST, LEVELS, MID, N, PATH_COST, PLAN, ROOMS, S, STAFF, TICKS, type Hour, type RoomId, type RuleId, type StaffId,
} from './data';

export interface Room { id: number; type: RoomId; x: number; y: number; w: number; h: number; watch: number; doors: number[] }
export type Need = 'food' | 'rest' | 'clean' | 'air' | 'company' | 'family';
export const NEEDS: Need[] = ['food', 'rest', 'clean', 'air', 'company', 'family'];
export interface Person { id: number; x: number; y: number; px: number; py: number; room: number; goal: number; spot: number }
export interface Inmate extends Person {
  name: string; level: number; left: number; served: number; crew: number; needs: Record<Need, number>;
  anger: number; health: number; reform: number; habit: number; item: '' | 'tool' | 'blade' | 'pills'; cell: number;
  state: 'ok' | 'fight' | 'riot' | 'run'; clock: number; held: number; plot: number; doing: string; foe: number; fed: number;
}
export interface Worker extends Person { type: StaffId; busy: number }
export interface Offer { id: number; from: string; level: number; n: number; pay: number; bonus: number; until: number }
export interface News { t: number; who: 'deputy' | 'books' | 'doctor' | 'inspector'; text: string; bad?: boolean; at?: [number, number] }
export interface Books { contract: number; work: number; bonus: number; wages: number; meals: number; rooms: number; pay: number; fines: number }
const noBooks = (): Books => ({ contract: 0, work: 0, bonus: 0, wages: 0, meals: 0, rooms: 0, pay: 0, fines: 0 });
const clamp = (v: number, a = 0, b = 100) => (v < a ? a : v > b ? b : v);
const COUNTIES = ['Harrow County', 'the City of Brask', 'Pinemoor District', 'the Coast Court', 'Eldmark State', 'Tolland County'];
const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Prison {
  name = 'Lockmere'; rng = 1; t = 7 * TICKS; money = 32000; next = 1;
  land = 0; fence = 0; path = new Uint8Array(N); rooms: Room[] = []; inmates: Inmate[] = []; workers: Worker[] = [];
  plan: Hour[][] = [[...PLAN], [...PLAN]];
  rules: Record<RuleId, number> = { search: 1, visits: 1, pay: 1, meals: 1, answer: 1, manner: 1, program: 1, crowd: 1 };
  offers: Offer[] = []; coming: Offer[] = []; lockdown = false; trouble = true; sandbox = false; scenario = ''; result: '' | 'won' | 'lost' = '';
  name_ = 50; care = 60; safety = 70; debtDays = 0; quietDays = 0;
  tally = { freed: 0, back: 0, escapes: 0, deaths: 0, riots: 0, fights: 0, earned: 0 };
  today = noBooks(); yesterday = noBooks(); history: number[] = []; news: News[] = []; changed = true;
  /** People turned away from a kind of room today because it was full or missing. */
  short: Partial<Record<RoomId, number>> = {}; shortWas: Partial<Record<RoomId, number>> = {};
  private grid = new Int16Array(N).fill(-1); private links = new Set<number>(); private fields = new Map<number, Int16Array>();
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
  total(type: RoomId): number { return this.rooms.reduce((s, r) => s + (r.type === type && r.doors.length ? this.places(r) : 0), 0); }
  staff(type: StaffId): number { return this.workers.reduce((s, w) => s + (w.type === type ? 1 : 0), 0); }
  /** Beds the sharing rule lets us use. */
  get beds(): number { return Math.floor(this.total('cells') * [0.75, 1, 1.5][this.rules.crowd]); }
  get spare(): number { return this.beds - this.inmates.length - this.coming.reduce((s, o) => s + o.n, 0); }
  get anger(): number { return this.inmates.length ? this.inmates.reduce((s, i) => s + i.anger, 0) / this.inmates.length : 0; }

  // ── Building ─────────────────────────────────────────────────
  checkRoom(type: RoomId, x: number, y: number, w: number, h: number): { cost: number; why?: string } {
    const q = ROOMS[type], cost = q.cost * w * h, [a, b] = q.min;
    if (!((w >= a && h >= b) || (w >= b && h >= a))) return { cost, why: `At least ${a} by ${b}` };
    if (w > 14 || h > 14) return { cost, why: 'At most 14 by 14' };
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (!this.inside(i, j)) return { cost, why: 'Outside the fence' };
      if (this.grid[j * S + i] >= 0) return { cost, why: 'Another room is here' };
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
  addPath(x: number, y: number, free = false): boolean {
    const i = y * S + x;
    if (!this.inside(x, y) || this.path[i] || this.grid[i] >= 0 || (!free && !this.spend(PATH_COST))) return false;
    this.path[i] = 1; this.changed = true; return true;
  }
  remove(x: number, y: number): boolean {
    const r = this.roomAt(x, y);
    if (r) {
      this.rooms.splice(this.rooms.indexOf(r), 1); this.money += Math.round(ROOMS[r.type].cost * r.w * r.h * 0.3);
      for (const p of [...this.inmates, ...this.workers]) { if (p.goal === r.id) p.goal = -1; if (p.room === r.id) p.room = -1; }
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

  // ── Moving ───────────────────────────────────────────────────
  private tileOf(p: Person): number { return clamp(Math.round(p.y), 0, S - 1) * S + clamp(Math.round(p.x), 0, S - 1); }
  private send(p: Person, id: number): void { if (p.goal === id) return; p.goal = id; p.spot = -1; }
  private walk(p: Person, pace: number): void {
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
    for (const r of this.rooms) if (r.type === type) { const u = this.uses.get(r.id) ?? 0; used += u; if (u >= this.places(r)) continue; const d = this.steps(r.id)[at]; if (d >= 0 && d < bd) { bd = d; best = r.id; } }
    if (used >= limit) best = -1;
    if (best < 0) this.short[type] = (this.short[type] ?? 0) + 1; else this.uses.set(best, (this.uses.get(best) ?? 0) + 1);
    return best;
  }

  // ── People arriving and leaving ──────────────────────────────
  gate(): { x: number; y: number } { return { x: MID, y: MID + this.half - 1 }; }
  hire(type: StaffId, free = false): boolean {
    if (!free && !this.spend(STAFF[type].hire)) return false;
    const g = this.gate(); this.workers.push({ id: this.next++, type, busy: 0, room: -1, goal: -1, spot: -1, ...g, px: g.x, py: g.y }); return true;
  }
  fire(type: StaffId): boolean { const k = this.workers.findIndex((w) => w.type === type); if (k < 0) return false; this.workers.splice(k, 1); return true; }
  admit(level: number): Inmate {
    const g = this.gate(), [a, b] = LEVELS[level].days, r = () => this.rand();
    const i: Inmate = {
      id: this.next++, name: `${this.pick(FIRST)} ${this.pick(LAST)}`, level, left: Math.round((a + r() * (b - a))) * DAY, served: 0, crew: r() < 0.15 + level * 0.25 ? 1 + Math.floor(r() * 3) : 0,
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
  private leave(i: Inmate): void { const k = this.inmates.indexOf(i); if (k >= 0) this.inmates.splice(k, 1); }

  // ── Inmates ──────────────────────────────────────────────────
  private house(): void {
    const used = new Map<number, number>(); for (const i of this.inmates) if (i.cell >= 0) used.set(i.cell, (used.get(i.cell) ?? 0) + 1);
    for (const i of this.inmates) if (i.cell < 0) for (const r of this.rooms) if (r.type === 'cells' && r.doors.length && (used.get(r.id) ?? 0) < Math.floor(this.places(r) * [0.75, 1, 1.5][this.rules.crowd])) { i.cell = r.id; used.set(r.id, (used.get(r.id) ?? 0) + 1); break; }
  }
  hourFor(i: Inmate): Hour { return this.plan[i.level === 2 ? 1 : 0][this.hour]; }
  private assign(i: Inmate): void {
    const h = this.lockdown ? 'lock' : this.hourFor(i), cell = i.cell; let to = -1, doing = 'In the cell';
    const go = (type: RoomId, what: string, limit?: number) => { if (to < 0) { to = this.claim(i, type, limit); if (to >= 0) doing = what; } };
    if (i.held > 0) { go('quiet', 'In isolation'); if (to < 0) { to = cell; doing = 'Kept in'; } }
    else if (i.health < 45 && this.staff('nurse')) go('clinic', 'Being treated', this.staff('nurse') * 5);
    if (to < 0 && !i.held) switch (h) {
      case 'sleep': case 'lock': to = cell; doing = h === 'sleep' ? 'Asleep' : 'Locked in'; break;
      case 'meal': go('canteen', 'Eating'); break;
      case 'wash': go('showers', 'Washing'); break;
      case 'yard': go('yard', 'In the yard'); break;
      case 'work': {
        const learn = [0.25, 0.5, 0.8][this.rules.program], r = this.rand();
        const treat = () => go('counsel', 'In counseling', this.staff('counselor') * 6), study = () => go('classroom', 'In class', this.staff('teacher') * 10), job = () => go('workshop', 'Working');
        if (r < learn) { if (i.habit > 25 || i.anger > 55) { treat(); study(); } else { study(); treat(); } job(); } else { job(); study(); }
        break;
      }
      case 'free': if (this.rules.visits && i.needs.family > 40 && (this.rules.visits === 2 || this.hour % 2)) go('visiting', 'With family'); if (this.rand() < 0.5) go('library', 'Reading'); go('yard', 'In the yard'); go('library', 'Reading'); break;
    }
    if (to < 0) to = cell;
    i.doing = to < 0 ? 'Nowhere to go' : doing; if (to < 0) to = this.rooms.find((r) => r.type === 'reception')?.id ?? -1;
    this.send(i, to);
  }
  private live(i: Inmate): void {
    const dt = 1 / TICKS, n = i.needs, r = this.room(i.room), at = r?.type, manner = this.rules.manner;
    const up = (k: Need, v: number) => { n[k] = clamp(n[k] + v * dt); };
    const sleeping = at === 'cells' && this.hourFor(i) === 'sleep';
    up('food', 3.2); up('rest', sleeping ? -14 : 4); up('clean', 1.9); up('air', at === 'yard' ? -24 : 2.6); up('company', at === 'yard' || at === 'canteen' ? -14 : at === 'quiet' ? 6 : 1.6); up('family', at === 'visiting' ? -45 : 0.45);
    if (at === 'showers') up('clean', -90); if (at === 'library') { up('company', -5); i.anger = clamp(i.anger - 1.5 * dt); }
    if (at === 'canteen' && i.fed !== this.hour && this.hourFor(i) === 'meal' && this.mealsLeft > 0) { i.fed = this.hour; this.mealsLeft--; n.food = clamp(n.food - 42 - this.rules.meals * 6); const c = [4, 7, 12][this.rules.meals]; this.today.meals += c; }
    if (at === 'workshop') { const full = 0.6 + (this.rules.pay * 0.2) + i.reform / 300; const v = 5.5 * full * dt; this.today.work += v; i.reform = clamp(i.reform + 0.12 * dt * (1 + this.rules.pay)); if (this.trouble && !i.item && i.anger > 40 && this.rand() < 0.002) i.item = this.rand() < 0.6 ? 'tool' : 'blade'; }
    if (at === 'classroom') i.reform = clamp(i.reform + 1.15 * dt);
    if (at === 'counsel') { i.reform = clamp(i.reform + 0.8 * dt); i.habit = clamp(i.habit - 2.6 * dt); i.anger = clamp(i.anger - 3 * dt); }
    if (at === 'visiting') { i.reform = clamp(i.reform + 0.5 * dt); if (this.trouble && !i.item && this.rand() < 0.004) i.item = this.rand() < 0.7 ? 'pills' : 'tool'; }
    if (at === 'clinic') i.health = clamp(i.health + 9 * dt); else i.health = clamp(i.health + (n.food > 92 ? -0.4 : n.clean > 90 ? -0.4 : 0.15) * dt);
    if (i.item === 'pills' && i.habit) { i.habit = clamp(i.habit + 0.6 * dt); i.health = clamp(i.health - 0.5 * dt); }
    const worst = Math.max(...NEEDS.map((k) => n[k])), mean = NEEDS.reduce((s, k) => s + n[k], 0) / 6;
    const aim = mean * 0.6 + worst * 0.2 + i.level * 6 + [0, 2, 6, 14][this.rules.search] + [-4, 0, 10][manner] + [6, 0, -4][this.rules.pay] + [6, 0, -5][this.rules.meals] + [-3, 0, 9][this.rules.crowd] + (this.rules.visits ? 0 : 6) + (this.lockdown ? 14 : 0) + (at === 'quiet' ? 14 : 0) + i.habit * 0.08 - i.reform * 0.12;
    i.anger = clamp(i.anger + (aim - i.anger) * 0.035 * dt * 4);
    i.left--; i.served++;
  }
  private trouble_(i: Inmate, crowd: Inmate[]): void {
    if (i.state === 'fight') { const f = this.inmates.find((q) => q.id === i.foe); if (!f || --i.clock <= 0) { this.calm(i); return; } i.health = clamp(i.health - (f.item === 'blade' ? 1.8 : 0.6) * this.rand()); return; }
    if (i.state === 'run') return;
    if (i.state === 'riot') { if (this.rand() < 0.006 && i.anger < 60) this.calm(i); return; }
    if (i.held > 0) { i.held--; return; }
    if (crowd.length > 1 && i.anger > 48 && this.rand() < (i.anger - 44) * 0.00005) {
      const f = this.pick(crowd); if (f === i || f.state !== 'ok') return;
      const rivals = i.crew && f.crew && i.crew !== f.crew, eyes = this.workers.some((w) => w.type === 'officer' && w.room === i.room);
      if (this.rand() > (rivals ? 1 : 0.45) * (eyes ? 0.45 : 1)) return;
      for (const [a, b] of [[i, f], [f, i]]) { a.state = 'fight'; a.foe = b.id; a.clock = 14; }
      this.tally.fights++; this.quietDays = 0; this.safety = clamp(this.safety - 0.9);
      this.tell('deputy', `${i.name} and ${f.name} are fighting${rivals ? `: ${CREWS[i.crew]} against ${CREWS[f.crew]}` : ''}.`, true, i);
    }
    // A way out: a stolen tool, a grudge, and long unwatched nights.
    if (i.item === 'tool' && i.anger > 30 && this.hourFor(i) === 'sleep' && i.room === i.cell) {
      i.plot += 0.6 / (1 + this.fence * 0.6) * (this.workers.some((w) => w.type === 'officer' && w.room === i.room) ? 0.2 : 1);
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
    if (this.toward(i, x, y, !this.inside(Math.round(i.x), Math.round(i.y)) ? 1.5 : 1.5 / (1 + this.fence * 0.45))) {
      this.leave(i); this.tally.escapes++; this.quietDays = 0; this.today.fines -= 3000; this.name_ = clamp(this.name_ - 9); this.safety = clamp(this.safety - 14);
      this.tell('inspector', `${i.name} has escaped. The state fines you 3,000.`, true);
    }
  }

  // ── Officers and other staff ─────────────────────────────────
  private work(w: Worker): void {
    if (w.type !== 'officer') { const type = (Object.keys(ROOMS) as RoomId[]).find((k) => ROOMS[k].needs === w.type)!; if (!this.room(w.goal)) { const r = this.rooms.filter((q) => q.type === type && this.steps(q.id)[this.tileOf(w)] >= 0); if (r.length) this.send(w, r[w.id % r.length].id); } if (this.rand() < 0.02) w.spot = -1; this.walk(w, 2.4); return; }
    // A runner is only noticed close by, or from a lookout.
    const spied = (i: Inmate) => Math.hypot(i.x - w.x, i.y - w.y) < 8 || this.rooms.some((r) => r.type === 'tower' && Math.hypot(r.x + 1 - i.x, r.y + 1 - i.y) < 14);
    const hot = this.inmates.filter((i) => i.state !== 'ok' && (i.state !== 'run' || spied(i)));
    if (hot.length) {
      const near = hot.reduce((a, b) => (Math.hypot(a.x - w.x, a.y - w.y) <= Math.hypot(b.x - w.x, b.y - w.y) ? a : b)), d = Math.hypot(near.x - w.x, near.y - w.y);
      if (d < 1.3) { const rest = clamp(this.total('staff') * 4 / Math.max(1, this.workers.length), 0.5, 1); if (this.rand() < [0.2, 0.28, 0.42][this.rules.manner] * rest / (near.state === 'riot' ? 2.5 : 1)) { const f = this.inmates.find((q) => q.id === near.foe); if (f && f.foe === near.id) this.calm(f); if (near.state === 'run') { near.state = 'fight'; this.tell('deputy', `${near.name} was caught.`, false, near); const c = this.room(near.cell); if (c) { near.x = c.x; near.y = c.y; } } this.calm(near); near.anger = clamp(near.anger - 12); } return; }
      if (near.room >= 0 && near.state !== 'run' && this.steps(near.room)[this.tileOf(w)] > 0) { this.send(w, near.room); this.walk(w, 3.6); } else this.toward(w, near.x, near.y, 1.7);
      w.busy = 6; return;
    }
    const here = this.tileOf(w);
    if (this.grid[here] < 0 && !this.path[here]) { const g = this.gate(); this.toward(w, g.x, g.y, 1.7); return; } // back from a chase over open ground
    if (--w.busy <= 0 || !this.room(w.goal)) {
      w.busy = 10 + Math.floor(this.rand() * 14); let best = -1, top = -1;
      for (const r of this.rooms) { if (r.type === 'tower' || r.type === 'kitchen' || !r.doors.length || this.steps(r.id)[here] < 0) continue; let people = 0, guards = 0; for (const i of this.inmates) if (i.goal === r.id) people++; for (const o of this.workers) if (o !== w && o.type === 'officer' && o.goal === r.id) guards++; const s = (people + 0.5) * [0.35, 1, 2.6][r.watch] / (1 + guards * 1.4) * (0.7 + this.rand() * 0.6); if (s > top) { top = s; best = r.id; } }
      if (best >= 0) this.send(w, best);
    }
    this.walk(w, 2.4);
    const rate = [0, 0.006, 0.018, 0.045][this.rules.search]; // a search finds what people carry
    if (w.room >= 0 && this.rand() < rate) { const c = this.inmates.filter((i) => i.room === w.room); if (c.length) { const i = this.pick(c); if (i.item && this.rand() < 0.7) { this.tell('deputy', `Officers took ${i.item === 'pills' ? 'smuggled pills' : i.item === 'blade' ? 'a hidden blade' : 'a stolen tool'} from ${i.name}.`, false, i); i.item = ''; i.plot = 0; } } }
  }

  // ── The day ──────────────────────────────────────────────────
  budget(): number { const l = this.yesterday; return l.contract + l.work + l.bonus + l.wages + l.meals + l.rooms + l.pay + l.fines; }
  /** What tomorrow should bring if nothing changes. */
  forecast(): Books {
    const b = noBooks(); for (const i of this.inmates) b.contract += LEVELS[i.level].pay; for (const w of this.workers) b.wages -= STAFF[w.type].wage;
    for (const r of this.rooms) b.rooms -= ROOMS[r.type].upkeep * r.w * r.h;
    b.meals = -this.inmates.length * 3 * [4, 7, 12][this.rules.meals]; const jobs = Math.min(this.total('workshop'), this.inmates.length); b.pay = -jobs * [0, 10, 25][this.rules.pay]; b.work = this.yesterday.work; return b;
  }
  private midnight(): void {
    const b = this.today, f = this.forecast(); b.contract = f.contract; b.wages = f.wages; b.rooms = f.rooms; b.pay = f.pay; b.meals = -b.meals;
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
    if (this.total('staff') * 4 < this.workers.length) o.push('Staff have nowhere to rest, and it shows.');
    const avg = (k: Need) => this.inmates.reduce((q, i) => q + i.needs[k], 0) / n;
    for (const [k, t] of [['food', 'People are hungry.'], ['rest', 'People are not getting enough sleep.'], ['clean', 'People need more wash hours.'], ['air', 'People need more yard time.'], ['company', 'People are too much alone.'], ['family', 'People miss their families. Visiting rooms help.']] as [Need, string][]) if (avg(k) > 62) o.push(t);
    if (this.anger > 58) o.push('Anger is dangerously high. Ease the rules or meet their needs.');
    return o;
  }
  private advise(): void { const w = this.worries()[0]; if (w) this.tell('deputy', w, true); else if (this.spare > 4 && this.offers.length) this.tell('books', `We have ${this.spare} empty beds, and counties are asking for places.`); }
  private release(i: Inmate): void {
    this.leave(i); this.tally.freed++; const back = this.rand() < clamp(0.8 - i.reform / 85, 0.05, 0.85);
    if (back) { this.tally.back++; this.name_ = clamp(this.name_ - 0.8); } else { const b = 250 + i.level * 200; this.today.bonus += b; this.name_ = clamp(this.name_ + 1); }
    if (this.tally.freed % 5 === 0) this.tell('books', `${this.tally.freed} released so far, and ${Math.round(100 - this.tally.back / this.tally.freed * 100)}% have stayed out.`);
  }
  tick(): void {
    if (this.result === 'lost') return;
    this.t++; for (const p of this.inmates) { p.px = p.x; p.py = p.y; } for (const p of this.workers) { p.px = p.x; p.py = p.y; }
    if (this.t % TICKS === 0) {
      this.uses.clear(); this.house(); this.mealsLeft = Math.min(this.total('kitchen'), this.staff('cook') * 20);
      for (const i of [...this.inmates].sort((a, b) => ((a.id * 7919 + this.t) % 997) - ((b.id * 7919 + this.t) % 997))) if (i.state === 'ok') this.assign(i);
      if (this.hour === 8 && this.coming.length) { for (const o of this.coming) { for (let k = 0; k < o.n; k++) this.admit(o.level); this.today.bonus += o.bonus; this.tell('deputy', `The bus from ${o.from} is in with ${o.n} people.`); } this.coming = []; this.house(); for (const i of this.inmates) if (i.goal < 0) this.assign(i); }
      if (this.hour === 0) this.midnight();
      if (this.hour === 10) for (const i of this.inmates.filter((q) => q.left <= 0 && q.state === 'ok')) this.release(i);
    }
    const by = new Map<number, Inmate[]>(); for (const i of this.inmates) if (i.room >= 0) { const l = by.get(i.room); if (l) l.push(i); else by.set(i.room, [i]); }
    let mad = 0;
    for (const i of [...this.inmates]) {
      this.live(i); if (i.state === 'riot') mad++;
      if (this.trouble) this.trouble_(i, i.room >= 0 ? by.get(i.room) ?? [] : []);
      if (i.health <= 0) { this.leave(i); this.tally.deaths++; this.today.fines -= 5000; this.name_ = clamp(this.name_ - 8); this.safety = clamp(this.safety - 12); this.tell('doctor', `${i.name} has died in our care. The state fines you 5,000.`, true); continue; }
      if (i.state === 'run') this.run(i); else if (i.state !== 'fight') { if (i.state === 'riot' && this.rand() < 0.08) i.spot = -1; this.walk(i, 3); }
    }
    for (const w of this.workers) this.work(w);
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
  static KEEP = ['name', 'rng', 't', 'money', 'next', 'land', 'fence', 'rooms', 'inmates', 'workers', 'plan', 'rules', 'offers', 'coming', 'lockdown', 'trouble', 'sandbox', 'scenario', 'result', 'name_', 'care', 'safety', 'debtDays', 'quietDays', 'tally', 'today', 'yesterday', 'history', 'news', 'shortWas'] as const;
  save(): string { const o: Record<string, unknown> = { v: 1, path: Array.from(this.path).join('') }; for (const k of Prison.KEEP) o[k] = this[k]; return JSON.stringify(o, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v)); }
  static load(text: string): Prison {
    const o = JSON.parse(text), p = new Prison(); if (o.v !== 1) throw new Error('This save is from a newer version of Lockmere');
    for (const k of Prison.KEEP) if (o[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = o[k];
    for (let i = 0; i < N; i++) p.path[i] = +o.path[i]; p.rioting = p.inmates.some((i) => i.state === 'riot'); p.relink(); return p;
  }
}
