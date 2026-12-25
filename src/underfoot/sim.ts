// The colony, with no drawing: every ant, every enemy, the soil, the scent and the weather. Seeded, so a run can be replayed.
import { DAY, DUSK, EATS, EGG, FOES, FRONT, FindKind, FoeKind, Food, GROW, GROWTH, HALL_AT, HZ, LANDS, Land, MD, ND, PlaceKind, PRINCESSES, PRINCESS_COST, ROOMS, RoomKind, SEASONS, UPS, UP_COST, UP_TIME, WINTER_EATS, BARNS, DEARER, YEAR, SCENT_COST, SCENT_LIFE, SCENT_R, SOURCES, SourceKind, TRAITS, Trait, W } from './data';
import { Buried, Ground, ROOT, SOIL, STONE, crop, dice, makeGround } from './land';
import { Pale, Place, fallPale, isGuest, joined, plough, setPale, setPlaces, termite, wild } from './wild';
import { MOMENTS } from './moments';

export const NEST = 0, MEADOW = 1, CELLS = W * ND + W * MD, FAR = 1e9;
export type Job = 'idle' | 'forage' | 'haul' | 'scout' | 'dig' | 'nurse' | 'guard' | 'rally' | 'home' | 'post';
export type Load = '' | 'nectar' | 'protein' | 'soil' | 'egg';
export interface Body { id: number; place: number; x: number; y: number; px: number; py: number; hp: number; max: number; cool: number; bite: number }
export interface Ant extends Body { kind: 0 | 1 | 2; red: boolean; major: boolean; job: Job; phase: number; target: number; load: Load; amt: number; wait: number; off: number; foe: number; stuck: number; way: number; clock: number }
export interface Foe extends Body { kind: FoeKind; role: 'raid' | 'guard' | 'forage' | 'hunt' | 'visit' | 'graze' | 'boss' | 'keep' | 'sack' | 'plough'; tx: number; ty: number; way: number; clock: number; prey: number; load: '' | 'brood'; leave: boolean; hx: number; hy: number; off: number }
export interface Source { id: number; kind: SourceKind; x: number; z: number; amount: number; full: number; seen: boolean; r: number; busy: number; held: number; seed: number }
export interface Room { id: number; kind: RoomKind; x: number; y: number; rx: number; ry: number; cells: number[]; ready: boolean; wet: number; up?: '' | 'a' | 'b'; next?: 'a' | 'b'; work?: number; sap?: number; paid?: [number, number] }
export interface Brood { id: number; kind: 0 | 1 | 2; grown: number; x: number; y: number; room: number; slot: number; held: number }
export interface Marker { id: number; kind: 'gather' | 'rally'; x: number; z: number; until: number; place: number }
export interface Note { kind: string; text?: string; x?: number; y?: number; place?: number; tone?: 'good' | 'bad' | 'plain'; n?: number }
export type Focus = 'even' | 'food' | 'dig' | 'young';
interface Field { d: Int32Array; at: number; ver: number }

const NB = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]] as const;
const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b);

export class Colony {
  t = 0; seed: number; land: Land; ground: Ground; solid: Uint8Array; block: Uint8Array;
  plan = new Uint8Array(W * ND); cut = new Float32Array(W * ND); water = new Float32Array(W * ND); seen = new Uint8Array(W * MD); trail = new Float32Array(W * MD);
  ants: Ant[] = []; foes: Foe[] = []; sources: Source[] = []; rooms: Room[] = []; brood: Brood[] = []; markers: Marker[] = [];
  nectar = 55; protein = 45; scent = 100; scentMax = 100; dug = 0; eggMix = 0; focus: Focus = 'even'; alarm = false;
  queen = { x: 0, y: 0, px: 0, py: 0, hp: 220, max: 220, lay: 40, tx: 0, ty: 0 };
  red = { x: 0, z: 0, hp: 300, max: 300, str: 14, alive: true, spawn: 0 };
  traits: string[] = []; offer: string[] = []; picks = 0; grown = 0; best = 0; rerolls = 1;
  rain = 0; storm = { from: -1, until: -1 }; bird = { x: 0, z: 0, at: -1 }; springs: { x: number; y: number; left: number }[] = [];
  boss = true; over: '' | 'won' | 'lost' = ''; endless = false; goal = 0; raids = 0; raidsBeaten = 0; ease = 1;
  tally = { hatched: 0, lost: 0, killed: 0, nectar: 0, protein: 0, dug: 0, floods: 0 };
  // The year and what comes with it.
  rank = 1; epoch = 0; classic = false; places: Place[] = []; pale: Pale = { x: 0, y: 0, hp: 0, max: 1, alive: false, seen: false, path: [], next: 0, raids: 0, beaten: 0, spawn: 0 }; claims = 0;
  moment = ''; told: string[] = []; truce = 0; fast = 0; slow = 0; digs = 0; warmth = 0; thrift = false; bee = false; perk = { bite: 0, hp: 0 };
  notes: Note[] = []; topo = 1; planVer = 1; soilVer = 1; seenVer = 1; next = 1; full = false; hungry = false;
  fields = new Map<string, Field>(); rnd: () => number; private spent = 0; private jobs: Record<Job, number> = { idle: 0, forage: 0, haul: 0, scout: 0, dig: 0, nurse: 0, guard: 0, rally: 0, home: 0, post: 0 }; private wetNow = false; private have = new Set<string>();

  constructor(land: Land, seed: number, blank = false, rank = 1, heir: string[] = []) {
    this.land = rank >= 5 ? { ...land, food: land.food * 0.84, protein: land.protein * 0.84 } : land; this.seed = seed; this.rank = rank; this.ease = land.tough * (rank >= 6 ? 1.2 : 1); this.rnd = dice(seed * 7 + 3); this.ground = makeGround(land, seed); this.solid = this.ground.solid; this.block = this.ground.block;
    this.red.x = this.ground.red.x; this.red.z = this.ground.red.z; this.red.max = this.red.hp = Math.round(1000 * land.red); this.red.str = Math.round(12 * land.red);
    if (blank) return;
    const g = this.ground.gate; for (let y = 0; y < 8; y++) for (let x = g - 1; x <= g; x++) this.solid[y * W + x + (y > 3 ? 1 : 0)] = 0;
    this.solid[4 * W + g - 1] = 0;
    const royal = this.addRoom('royal', g + 1, 10); for (const c of royal.cells) { this.solid[c] = 0; this.plan[c] = 0; } royal.ready = true;
    this.queen.x = this.queen.px = this.queen.tx = royal.x; this.queen.y = this.queen.py = this.queen.ty = royal.y + 0.6;
    for (let n = 0; n < 9; n++) this.hatch(0, royal.x + this.r(-3, 3), royal.y + this.r(-1, 1.5));
    this.tally.hatched = 0; for (let n = 0; n < 3; n++) this.lay(0);
    this.see(g, 4, 13); setPlaces(this); setPale(this); for (const id of heir) { this.traits.push(id); this.have.add(id); }
    const spot = (kind: SourceKind, d0: number, d1: number) => { for (let k = 0; k < 90; k++) { const a = this.r(0.25, Math.PI - 0.25), d = this.r(d0, d1), x = g + Math.cos(a) * d, z = 3 + Math.sin(a) * d; if (this.open(MEADOW, x, z) && this.roomFor(x, z)) { this.addSource(kind, x, z); return; } } };
    spot('seeds', 9, 11); spot('mushroom', 10, 12.5); spot('blossom', 14, 20); spot('aphids', 18, 27); for (let n = 0; n < 5; n++) spot(crop(land, this.rnd()), 17, 36); spot('aphids', 32, 46); for (let n = 0; n < 5; n++) spot(crop(land, this.rnd()), 34, 58);
    const l = this.ground.lair; this.addSource('resin', l.x, l.z); this.addFoe(land.boss, 'boss', MEADOW, l.x + 2, l.z - 1);
    for (let n = 0; n < 2; n++) this.stray('caterpillar', 16, 30);
    this.revealAll();
  }

  // ---------- small helpers
  r(a: number, b: number): number { return a + this.rnd() * (b - a); }
  has(id: string): boolean { return this.have.has(id); }
  get day(): number { return Math.floor(this.t / DAY) + 1; }
  get hour(): number { return (this.t % DAY) / DAY; }
  /** The day of the colony's own calendar. */
  get cal(): number { return this.day - this.epoch; }
  get yearDays(): number { return YEAR[0] + YEAR[1] + YEAR[2] + this.winterDays; }
  get winterDays(): number { return YEAR[3] + (this.rank >= 3 ? 1 : 0); }
  /** Which season it is, how many days of it have gone, and how many are left counting today. */
  yearAt(cal = this.cal): { season: number; into: number; left: number; year: number } { const n = this.yearDays; let d = (cal - 1) % n; const year = Math.floor((cal - 1) / n) + 1; for (let k = 0; k < 4; k++) { const len = k === 3 ? this.winterDays : YEAR[k]; if (d < len) return { season: k, into: d, left: len - d, year }; d -= len; } return { season: 0, into: 0, left: 1, year }; }
  get season(): number { return this.yearAt().season; }
  get seasonName(): string { return SEASONS[this.season]; }
  get winter(): boolean { return this.season === 3; }
  holds(kind: PlaceKind): boolean { return this.places.some((p) => p.mine && p.kind === kind); }
  ups(kind: RoomKind, way: 'a' | 'b'): number { let n = 0; for (const q of this.rooms) if (q.kind === kind && q.ready && q.up === way) n++; return n; }
  get scentCap(): number { return this.scentMax + this.roomsOf('perfume').length * 30; }
  price(kind: 'gather' | 'rally'): number { return kind === 'rally' && this.ups('perfume', 'a') ? SCENT_COST.rally / 2 : SCENT_COST[kind]; }
  get appetite(): number { return this.ants.length * EATS * (this.has('frugal') ? 0.7 : 1) * (1 + this.land.heat * 0.3 * this.light) * (this.winter ? WINTER_EATS : 1) * (this.thrift ? 0.8 : 1); }
  /** What the gardens, barns and places give in a second. */
  grows(q: Room): { nectar: number; protein: number } {
    if (q.kind === 'garden') { const k = (1 + Math.min(1, Math.max(0, (q.y - 8) / 26))) * (this.has('fungus') ? 2 : 1) * (this.winter ? 0.2 : 1); return { nectar: 0.15 * k * (q.up === 'a' ? 2 : 1), protein: 0.1 * k * (q.up === 'b' ? 2.5 : 1) }; }
    if (q.kind === 'barn') { const k = (0.1 + 0.32 * (q.sap ?? 0)) * (this.has('shepherds') ? 1.6 : 1) * (this.winter ? 0.5 : 1); return { nectar: k * (q.up === 'a' ? 1.5 : 1), protein: q.up === 'b' ? k * 0.5 : 0 }; } return { nectar: 0, protein: 0 };
  }
  /** Nectar the colony will eat this winter beyond what it makes at home. */
  winterNeed(): number { const eat = this.ants.length * EATS * (this.has('frugal') ? 0.7 : 1) * WINTER_EATS * (this.thrift ? 0.8 : 1); let make = this.holds('gall') ? 0.3 : 0; for (const q of this.rooms) if (q.ready) make += this.grows(q).nectar * (this.winter ? 1 : q.kind === 'garden' ? 0.2 : 0.5); const y = this.yearAt(), days = y.season === 3 ? y.left - this.hour : this.winterDays; return Math.max(0, Math.round((eat - make) * days * DAY / HZ)); }
  get dark(): boolean { return this.hour > DUSK; }
  /** 1 at noon, 0 in the middle of the night, with soft edges. */
  get light(): number { const h = this.hour, a = 0.05; return h < a ? h / a : h < DUSK - a ? 1 : h < DUSK + a ? (DUSK + a - h) / (2 * a) : h > 1 - a / 2 ? 0 : 0; }
  say(kind: string, text?: string, tone: Note['tone'] = 'plain', x?: number, y?: number, place?: number, n?: number): void { if (this.notes.length < 400) this.notes.push({ kind, text, tone, x, y, place, n }); }
  open(place: number, x: number, y: number): boolean { if (x < 0 || y < 0 || x >= W) return false; const c = Math.floor(y) * W + Math.floor(x); return place ? y < MD && !this.block[c] : y < ND && !this.solid[c]; }
  cell(b: { place: number; x: number; y: number }): number { const x = Math.max(0, Math.min(W - 1, Math.floor(b.x))); return b.place ? W * ND + Math.max(0, Math.min(MD - 1, Math.floor(b.y))) * W + x : Math.max(0, Math.min(ND - 1, Math.floor(b.y))) * W + x; }
  roomsOf(kind: RoomKind): Room[] { return this.rooms.filter((q) => q.kind === kind && q.ready); }
  get cap(): { nectar: number; protein: number } { const l = 130 + this.roomsOf('larder').length * 120 + this.ups('larder', 'b') * 90, k = this.has('bellies') ? 1.6 : 1; return { nectar: Math.round((l + this.ups('larder', 'a') * 200) * k), protein: Math.round(l * k) }; }
  get space(): number { return Math.min(520, this.rooms.reduce((s, q) => s + (q.ready ? ROOMS[q.kind].space : 0), 0) + (this.holds('shell') ? 35 : 0) + this.ups('royal', 'b') * 25); }
  get workers(): number { let n = 0; for (const a of this.ants) if (!a.kind) n++; return n; }
  get soldiers(): number { let n = 0; for (const a of this.ants) if (a.kind === 1) n++; return n; }
  get princesses(): number { let n = 0; for (const a of this.ants) if (a.kind === 2) n++; return n; }
  get broodRoom(): number { return 6 + this.roomsOf('nursery').length * 10 + this.ups('nursery', 'b') * 6; }
  jobsNow(): Record<Job, number> { return this.jobs; }
  roomFor(x: number, z: number): boolean { return this.sources.every((s) => hyp(s.x - x, s.z - z) > 4.5) && this.places.every((p) => hyp(p.x - x, p.z - z) > 6) && hyp(x - this.red.x, z - this.red.z) > 6 && hyp(x - this.ground.gate, z - 3) > 7; }

  // ---------- paths
  private goals(key: string): number[] {
    const out: number[] = [], [k, id] = key.split(':'), M = W * ND, near = (x: number, z: number, r: number) => { for (let j = Math.floor(z - r); j <= z + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (this.open(MEADOW, i + 0.5, j + 0.5) && hyp(i + 0.5 - x, j + 0.5 - z) <= r) out.push(M + j * W + i); }, under = (x: number, y: number, r: number) => { for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (this.open(NEST, i + 0.5, j + 0.5) && hyp(i + 0.5 - x, j + 0.5 - y) <= r) out.push(j * W + i); };
    if (k === 'store') { for (const q of this.rooms) if (q.ready && (q.kind === 'larder' || q.kind === 'royal')) out.push(...q.cells); }
    else if (k === 'royal') { for (const q of this.rooms) if (q.kind === 'royal') out.push(...q.cells); }
    else if (k === 'room') { const q = this.rooms.find((v) => v.id === +id); if (q) out.push(...q.cells); }
    else if (k === 'gate') { for (let x = 0; x < W; x++) if (!this.solid[x]) out.push(M + FRONT * W + x); }
    else if (k === 'src') { const s = this.sources.find((v) => v.id === +id); if (s) near(s.x, s.z, 1.2); }
    else if (k === 'mark') { const m = this.markers.find((v) => v.id === +id); if (m && m.place === MEADOW) near(m.x, m.z, 2.4); else if (m) under(m.x, m.z, 2.2); }
    else if (k === 'place') { const p = this.places.find((v) => v.id === +id); if (p) near(p.x, p.z, 2.2); }
    else if (k === 'pale') under(this.pale.x, this.pale.y, 2.6);
    else if (k === 'redhome') near(this.red.x, this.red.z, 3.6);
    else if (k === 'threat') { for (const f of this.foes) if (this.menace(f)) out.push(this.cell(f)); }
    else if (k === 'dig') for (let y = 0; y < ND; y++) for (let x = 1; x < W - 1; x++) { const c = y * W + x; if (this.solid[c]) continue; if ((this.plan[c + 1] && this.solid[c + 1]) || (this.plan[c - 1] && this.solid[c - 1]) || (y < ND - 1 && this.plan[c + W] && this.solid[c + W]) || (y > 0 && this.plan[c - W] && this.solid[c - W])) out.push(c); }
    return out;
  }
  private get invaded(): boolean { if (this.inAt !== this.t) { this.inAt = this.t; this.inNow = this.foes.some((f) => f.place === NEST && f.hp > 0 && f.kind !== 'caterpillar' && f.role !== 'keep' && f.role !== 'plough'); } return this.inNow; }
  private inAt = -1; private inNow = false;
  private menace(f: Foe): boolean { return f.kind !== 'caterpillar' && f.kind !== 'ladybird' && f.role !== 'boss' && f.role !== 'keep' && f.role !== 'plough' && (f.place === NEST || hyp(f.x - this.ground.gate, f.y - 3) < 13); }
  field(key: string): Int32Array {
    let f = this.fields.get(key); const quick = key === 'dig' || key === 'threat', stale = f && (quick ? this.t - f.at > 6 : f.ver !== this.topo && this.t - f.at > 12);
    if (f && !stale) return f.d; if (f && this.spent > 3) return f.d;
    this.spent++; if (!f) { f = { d: new Int32Array(CELLS), at: 0, ver: 0 }; this.fields.set(key, f); } f.at = this.t; f.ver = this.topo; this.flood(f.d, this.goals(key)); return f.d;
  }
  private flood(d: Int32Array, from: number[]): void {
    d.fill(FAR); const ring: number[][] = Array.from({ length: 15 }, () => []), M = W * ND, { solid, block } = this; let left = 0; for (const c of from) { d[c] = 0; ring[0].push(c); left++; }
    for (let v = 0; left > 0; v++) {
      const q = ring[v % 15]; for (let k = 0; k < q.length; k++) {
        const c = q[k]; left--; if (d[c] !== v) continue; const top = c >= M, i = top ? c - M : c, x = i % W, y = (i - x) / W, grid = top ? block : solid, rows = top ? MD : ND, base = top ? M : 0;
        for (const [dx, dy, w] of NB) { const nx = x + dx, ny = y + dy; if (nx < 0 || nx >= W || ny < 0 || ny >= rows || grid[ny * W + nx]) continue; if (dx && dy && (grid[y * W + nx] || grid[ny * W + x])) continue; const n = base + ny * W + nx; if (d[n] > v + w) { d[n] = v + w; ring[(v + w) % 15].push(n); left++; } }
        const link = !top && y === 0 ? M + FRONT * W + x : top && y === FRONT && !solid[x] ? x : -1;
        if (link >= 0 && !(link >= M && block[link - M]) && d[link] > v + 10) { d[link] = v + 10; ring[(v + 10) % 15].push(link); left++; }
      } q.length = 0;
    }
  }
  /** One step along a field. True once it has arrived. */
  go(b: Body & { off: number }, key: string, speed: number): boolean {
    const d = this.field(key), c = this.cell(b); if (d[c] === 0) return true;
    const a = this.lowest(d, c); if (a < 0) { this.drift(b, speed * 0.6); return false; }
    const M = W * ND, at = b.place, to = a >= M ? MEADOW : NEST; let tx: number, ty: number;
    if (to !== at) { tx = (a >= M ? a - M : a) % W + 0.5; ty = at ? FRONT - 0.3 : -0.3; }
    else { const e = this.lowest(d, a), i = at ? a - M : a; tx = i % W + 0.5; ty = Math.floor(i / W) + 0.5; if (e >= 0 && (e >= M) === !!at) { const j = at ? e - M : e, ex = j % W + 0.5, ey = Math.floor(j / W) + 0.5; if (this.open(at, (b.x + ex) / 2, (b.y + ey) / 2) && this.open(at, b.x * 0.75 + ex * 0.25, b.y * 0.75 + ey * 0.25)) { tx = ex; ty = ey; } }
      const lane = !at && Math.abs(ty - b.y) > 0.8 && this.open(at, tx + b.off * 1.25, ty) && this.open(at, tx + b.off * 1.25, b.y) ? 1.25 : 0.4, ox = tx + b.off * lane, oy = ty + ((b.id * 7) % 11 - 5) * 0.06; if (this.open(at, ox, oy)) { tx = ox; ty = oy; } }
    this.walk(b, tx, ty, speed); return false;
  }
  private lowest(d: Int32Array, c: number): number {
    const M = W * ND, top = c >= M, i = top ? c - M : c, x = i % W, y = (i - x) / W, grid = top ? this.block : this.solid, rows = top ? MD : ND, base = top ? M : 0; let b = -1, v = d[c];
    for (const [dx, dy, w] of NB) { const nx = x + dx, ny = y + dy; if (nx < 0 || nx >= W || ny < 0 || ny >= rows || grid[ny * W + nx]) continue; if (dx && dy && (grid[y * W + nx] || grid[ny * W + x])) continue; const n = base + ny * W + nx; if (d[n] < FAR && d[n] + w * 0.5 < v + w * 0.5 && d[n] < v) { v = d[n]; b = n; } }
    const link = !top && y === 0 ? M + FRONT * W + x : top && y === FRONT && !this.solid[x] ? x : -1; if (link >= 0 && d[link] < v) b = link; return b;
  }
  private walk(b: Body, tx: number, ty: number, speed: number): boolean {
    const dx = tx - b.x, dy = ty - b.y, l = hyp(dx, dy); if (l < 0.02) return true; const s = Math.min(1, speed / l), nx = b.x + dx * s, ny = b.y + dy * s;
    if (b.place === NEST && ny < 0.02 && !this.solid[Math.floor(b.x)]) { b.place = MEADOW; b.y = b.py = FRONT + 0.02; b.px = b.x; return true; }
    if (b.place === MEADOW && ny < FRONT + 0.02 && !this.solid[Math.floor(b.x)]) { b.place = NEST; b.y = b.py = 0.04; b.px = b.x; return true; }
    if (this.open(b.place, nx, ny)) { b.x = nx; b.y = ny; return true; } if (this.open(b.place, nx, b.y) && Math.abs(dx) > 0.05) { b.x = nx; return true; } if (this.open(b.place, b.x, ny) && Math.abs(dy) > 0.05) { b.y = ny; return true; }
    if (!this.open(b.place, b.x, b.y)) { b.x += (Math.floor(b.x) + 0.5 - b.x) * 0.2 + dx * s; b.y += dy * s; } return false;
  }
  drift(b: Body & { way?: number }, speed: number): void {
    let w = b.way ?? 0; w += this.r(-0.35, 0.35); let nx = b.x + Math.cos(w) * speed, ny = b.y + Math.sin(w) * speed;
    for (let k = 0; k < 5 && !this.open(b.place, nx, ny); k++) { w += this.r(1, 2.4); nx = b.x + Math.cos(w) * speed; ny = b.y + Math.sin(w) * speed; } if (this.open(b.place, nx, ny)) { b.x = nx; b.y = ny; } b.way = w;
  }

  // ---------- making things
  addSource(kind: SourceKind, x: number, z: number, amount?: number): Source { const d = SOURCES[kind], n = Math.round(amount ?? d.amount * (kind === 'resin' || kind === 'aphids' ? 1 : (d.food === 'nectar' ? this.land.food : this.land.protein) * this.r(0.85, 1.2))); const s: Source = { id: this.next++, kind, x, z, amount: n, full: n, seen: !!this.seen[Math.floor(z) * W + Math.floor(x)], r: { seeds: 1.4, blossom: 1.2, mushroom: 1.3, aphids: 1.3, berry: 1.3, crumb: 1.3, carcass: 1.5, bodies: 0.6, resin: 1.6 }[kind], busy: 0, held: 0, seed: this.rnd() }; this.sources.push(s); return s; }
  addFoe(kind: FoeKind, role: Foe['role'], place: number, x: number, y: number): Foe { const d = FOES[kind], boss = role === 'boss', hp = Math.round(isGuest(kind) ? (d.hp + Math.min(12, this.day * 0.8)) * this.ease : d.hp * (boss || kind === 'mole' ? 1 : 1 + Math.min(1.2, (this.day - 1) * 0.07)) * this.ease); const f: Foe = { id: this.next++, kind, role, place, x, y, px: x, py: y, hp, max: hp, cool: 0, bite: 0, tx: x, ty: y, way: this.r(0, 6.3), clock: 0, prey: 0, load: '', leave: false, hx: x, hy: y, off: this.r(-1, 1) }; this.foes.push(f); return f; }
  private stray(kind: FoeKind, d0: number, d1: number): void { const g = this.ground.gate; for (let k = 0; k < 80; k++) { const a = this.r(0.3, Math.PI - 0.3), d = this.r(d0, d1), x = g + Math.cos(a) * d, z = 3 + Math.sin(a) * d; if (this.open(MEADOW, x, z) && this.roomFor(x, z) && this.places.every((p) => p.mine || hyp(p.x - x, p.z - z) > 13)) { this.addFoe(kind, 'graze', MEADOW, x, z); return; } } }
  hatch(kind: 0 | 1 | 2, x: number, y: number, red = false, place = NEST): Ant {
    const major = kind === 1 && this.has('majors'), max = [10, 36, 40][kind] * (this.has('plates') ? 1.4 : 1) * (major ? 1.7 : 1) * (1 + this.perk.hp) * (kind === 1 && this.ups('barracks', 'b') ? 1.3 : 1);
    const a: Ant = { id: this.next++, kind, red, major, place, x, y, px: x, py: y, hp: max, max, cool: 0, bite: 0, job: 'idle', phase: 0, target: 0, load: '', amt: 0, wait: 0, off: this.r(-1, 1), foe: 0, stuck: 0, way: this.r(0, 6.3), clock: 0 }; if (!this.open(place, x, y)) { a.x = a.px = this.queen.x; a.y = a.py = this.queen.y; a.place = NEST; } this.ants.push(a); this.tally.hatched++; return a;
  }
  private lay(kind: 0 | 1): void { this.brood.push({ id: this.next++, kind, grown: 0, x: this.queen.x + this.r(-2.6, 2.6), y: this.queen.y + this.r(0.2, 1), room: 0, slot: 0, held: 0 }); }

  // ---------- what the player can do
  roomShape(kind: RoomKind, x: number, y: number): number[] { const { rx, ry } = ROOMS[kind], out: number[] = []; for (let j = Math.floor(y - ry); j <= y + ry; j++) for (let i = Math.floor(x - rx); i <= x + rx; i++) if (i > 0 && i < W - 1 && j > 0 && j < ND && ((i + 0.5 - x) / rx) ** 2 + ((j + 0.5 - y) / ry) ** 2 <= 1) out.push(j * W + i); return out; }
  addRoom(kind: RoomKind, x: number, y: number): Room { const d = ROOMS[kind], q: Room = { id: this.next++, kind, x, y, rx: d.rx, ry: d.ry, cells: this.roomShape(kind, x, y), ready: false, wet: 0, up: '', sap: kind === 'barn' ? this.sapAt(x, y) : 0 }; this.rooms.push(q); return q; }
  /** How many roots stand around a spot, from 0 to 1. */
  sapAt(x: number, y: number): number { const d = ROOMS.barn; let n = 0; for (let j = Math.floor(y - d.ry - 4); j <= y + d.ry + 4; j++) for (let i = Math.floor(x - d.rx - 4); i <= x + d.rx + 4; i++) if (i >= 0 && i < W && j >= 0 && j < ND && this.ground.roots[j * W + i] && ((i + 0.5 - x) / (d.rx + 4)) ** 2 + ((j + 0.5 - y) / (d.ry + 4)) ** 2 < 1) n++; return Math.min(1, n / 22); }
  improveNo(q: Room): string { return !UPS[q.kind] || q.up || !q.ready ? 'Nothing to improve' : q.work ? 'Work is under way' : this.nectar < UP_COST || this.protein < UP_COST ? `Needs ${UP_COST} nectar and ${UP_COST} protein` : ''; }
  improve(id: number, way: 'a' | 'b'): string { const q = this.rooms.find((v) => v.id === id); if (!q) return ''; const no = this.improveNo(q); if (no) return no; this.nectar -= UP_COST; this.protein -= UP_COST; q.next = way; q.work = UP_TIME; this.say('plan'); return ''; }
  /** A finished chamber can become the flight hall, so that a crowded nest always has somewhere to put it. */
  hallNo(q: Room): string { return !q.ready || q.work || !['larder', 'garden', 'barracks'].includes(q.kind) || this.rooms.some((r) => r.kind === 'hall') ? 'Not this one' : this.ants.length < HALL_AT ? `A flight hall needs ${HALL_AT} ants` : this.nectar < ROOMS.hall.nectar || this.protein < ROOMS.hall.protein ? `Needs ${ROOMS.hall.nectar} nectar and ${ROOMS.hall.protein} protein` : ''; }
  turnHall(id: number): string { const q = this.rooms.find((r) => r.id === id); if (!q) return ''; const no = this.hallNo(q); if (no) return no; this.nectar -= ROOMS.hall.nectar; this.protein -= ROOMS.hall.protein; q.kind = 'hall'; q.up = ''; this.topo++; this.soilVer++; this.say('room', 'The flight hall is ready', 'good', q.x, q.y, NEST); return ''; }
  /** What the next chamber of this kind costs. */
  cost(kind: RoomKind): { nectar: number; protein: number } { const d = ROOMS[kind], k = 1 + DEARER * (kind === 'garden' ? 2 : 1) * this.rooms.filter((q) => q.kind === kind).length; return kind === 'hall' ? d : { nectar: Math.round(d.nectar * k), protein: Math.round(d.protein * k) }; }
  checkRoom(kind: RoomKind, x: number, y: number): string {
    const d = ROOMS[kind]; if (kind === 'hall' && this.ants.length < HALL_AT && !this.rooms.some((q) => q.kind === 'hall')) return `A flight hall needs ${HALL_AT} ants`; if (kind === 'hall' && this.rooms.some((q) => q.kind === 'hall')) return 'One flight hall is enough'; if (kind === 'barn' && this.rooms.filter((q) => q.kind === 'barn').length >= BARNS) return `You have aphids for ${BARNS} barns`;
    if (y - d.ry < 2.5) return 'Too close to the surface'; if (y + d.ry > ND - 0.5 || x - d.rx < 1.5 || x + d.rx > W - 1.5) return 'Too close to the edge';
    const cells = this.roomShape(kind, x, y); if (this.pale.alive && ((this.pale.x - x) / (7.5 + d.rx)) ** 2 + ((this.pale.y - y) / (4 + d.ry)) ** 2 < 1) return 'Something lives there already'; if (cells.some((c) => this.solid[c] === STONE)) return 'A stone is in the way';
    if (this.rooms.some((q) => ((q.x - x) / (q.rx + d.rx + 1)) ** 2 + ((q.y - y) / (q.ry + d.ry + 1)) ** 2 < 1)) return 'Too close to another chamber';
    const cost = this.cost(kind); if (this.nectar < cost.nectar || this.protein < cost.protein) return `Needs ${cost.nectar} nectar${cost.protein ? ` and ${cost.protein} protein` : ''}`; if (!this.link(cells)) return 'No way to reach it'; return '';
  }
  /** The tunnel that would join these cells to the nest: cells to dig, or null if nothing can reach. */
  link(cells: number[]): number[] | null {
    const d = new Int32Array(W * ND).fill(FAR), from = new Int32Array(W * ND).fill(-1), ring: number[][] = Array.from({ length: 60 }, () => []), others = new Uint8Array(W * ND); for (const q of this.rooms) for (const c of q.cells) others[c] = 1; let left = 0; const own = new Set(cells);
    for (const c of cells) { d[c] = 0; ring[0].push(c); left++; if (!this.solid[c] && joined(this, c)) return []; }
    for (let v = 0; left > 0; v++) { const q = ring[v % 60]; for (let k = 0; k < q.length; k++) { const c = q[k]; left--; if (d[c] !== v) continue; if ((!this.solid[c] && !own.has(c) && joined(this, c)) || (this.plan[c] && !own.has(c))) { const out: number[] = []; for (let p = c; p >= 0 && !own.has(p); p = from[p]) if (this.solid[p]) { out.push(p); for (const e of [p + 1, p + W]) if (e < W * ND && e % W > 1 && this.solid[e] && this.solid[e] !== STONE) out.push(e); } return out; }
      const x = c % W, y = (c - x) / W; for (let n = 0; n < 4; n++) { const nx = x + NB[n][0], ny = y + NB[n][1]; if (nx < 2 || nx > W - 3 || ny < 2 || ny >= ND - 1) continue; const e = ny * W + nx; if (this.solid[e] === STONE) continue; const w = this.solid[e] ? 10 + (NB[n][0] ? 0 : 3) + (this.solid[e] === ROOT ? 6 : 0) + (others[e] && !own.has(e) && this.solid[e] ? 12 : 0) : 1; if (d[e] > v + w) { d[e] = v + w; from[e] = c; ring[(v + w) % 60].push(e); left++; } } } q.length = 0; if (v > 4000) break; }
    return null;
  }
  build(kind: RoomKind, x: number, y: number): string { const no = this.checkRoom(kind, x, y); if (no) return no; const paid = this.cost(kind), cells = this.roomShape(kind, x, y), way = this.link(cells)!; this.nectar -= paid.nectar; this.protein -= paid.protein; this.addRoom(kind, x, y).paid = [paid.nectar, paid.protein]; for (const c of [...cells, ...way]) if (this.solid[c] && this.solid[c] !== STONE) this.plan[c] = 1; this.planVer++; this.say('plan'); return ''; }
  /** Give up on a chamber that has not been finished: the cost comes back. */
  cancelRoom(id: number): void { const q = this.rooms.find((v) => v.id === id); if (!q || q.ready) return; for (const c of q.cells) this.plan[c] = 0; const d = ROOMS[q.kind], [n, p] = q.paid ?? [d.nectar, d.protein]; this.nectar += n; this.protein += p; this.rooms = this.rooms.filter((v) => v !== q); this.planVer++; }
  markDig(x: number, y: number, on = true): boolean { let hit = false; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const cx = Math.floor(x - 0.5) + i, cy = Math.floor(y - 0.5) + j, c = cy * W + cx; if (cx < 1 || cx >= W - 1 || cy < 0 || cy >= ND - 1) continue; if (on ? this.solid[c] && this.solid[c] !== STONE && !this.plan[c] : this.plan[c] && !this.rooms.some((q) => q.cells.includes(c))) { this.plan[c] = on ? 1 : 0; hit = true; } } if (hit) this.planVer++; return hit; }
  get planned(): number { let n = 0; for (let c = 0; c < W * ND; c++) if (this.plan[c] && this.solid[c]) n++; return n; }
  mark(kind: 'gather' | 'rally', x: number, z: number, place = MEADOW): string {
    const near = this.markers.find((m) => m.kind === kind && m.place === place && hyp(m.x - x, m.z - z) < 5), cost = this.price(kind) / (near ? 2 : 1), life = SCENT_LIFE * (kind === 'gather' && this.ups('perfume', 'b') ? 2 : 1); if (this.scent < cost) return 'Not enough scent yet';
    if (place === NEST) { if (kind !== 'rally') return 'Gather goes on the meadow above'; let b = 5, bx = -1, by = 0; for (let j = Math.max(0, Math.floor(z - 4)); j < Math.min(ND, z + 4); j++) for (let i = Math.max(1, Math.floor(x - 4)); i < Math.min(W, x + 4); i++) { const d = hyp(i + 0.5 - x, j + 0.5 - z); if (!this.solid[j * W + i] && d < b && joined(this, j * W + i)) { b = d; bx = i + 0.5; by = j + 0.5; } } if (bx < 0) return 'No tunnel leads there. Dig to it first'; x = bx; z = by; }
    else if (z < FRONT) z = FRONT + 0.5;
    if (place === MEADOW && !this.open(MEADOW, x, z)) { let b = 99, bx = 0, bz = 0; for (let j = Math.max(FRONT, Math.floor(z - 6)); j < Math.min(MD, z + 6); j++) for (let i = Math.max(1, Math.floor(x - 6)); i < Math.min(W, x + 6); i++) if (!this.block[j * W + i]) { const d = hyp(i + 0.5 - x, j + 0.5 - z); if (d < b) { b = d; bx = i + 0.5; bz = j + 0.5; } } if (b > 90) return 'No ant can reach that'; x = bx; z = bz; }
    this.scent -= cost; if (near) { near.until = this.t + life; near.x = x; near.z = z; this.fields.delete('mark:' + near.id); } else { if (kind === 'rally') this.markers = this.markers.filter((m) => m.kind !== 'rally'); this.markers.push({ id: this.next++, kind, x, z, until: this.t + life, place }); } if (kind === 'rally') this.alarm = false; this.say(kind, undefined, 'plain', x, z, place); return '';
  }
  unmark(id: number): void { this.markers = this.markers.filter((m) => m.id !== id); this.fields.delete('mark:' + id); }
  setAlarm(on: boolean): void { this.alarm = on; if (on) this.markers = []; this.say(on ? 'alarm' : 'calm'); }
  raise(): string { const hall = this.roomsOf('hall')[0]; if (!hall) return 'Dig a flight hall first'; const n = this.princesses + this.brood.filter((b) => b.kind === 2).length; if (n >= PRINCESSES) return 'All five are raised or growing'; if (this.brood.some((b) => b.kind === 2)) return 'One princess is already growing'; if (this.nectar < PRINCESS_COST || this.protein < PRINCESS_COST) return `Needs ${PRINCESS_COST} nectar and ${PRINCESS_COST} protein`; this.nectar -= PRINCESS_COST; this.protein -= PRINCESS_COST; this.brood.push({ id: this.next++, kind: 2, grown: 0, x: hall.x - 4 + n * 2, y: hall.y + 1.6, room: hall.id, slot: n, held: 0 }); this.say('egg', undefined, 'good'); return ''; }
  flightNo(): string { return this.princesses < PRINCESSES ? `${this.princesses} of ${PRINCESSES} princesses are grown` : !this.classic && this.cal <= this.yearDays ? 'They fly in spring, after the winter' : !this.classic && this.winter ? 'They wait for spring' : this.light < 0.9 ? 'They only fly by day' : this.rain > 0.1 ? 'Nobody flies in the rain' : ''; }
  launch(): string { const no = this.flightNo(); if (no) return no; this.over = 'won'; this.say('flight', undefined, 'good'); return ''; }
  decide(k: number): string { const m = MOMENTS.find((q) => q.id === this.moment), o = m?.choices[k]; if (!o || (o.can && !o.can(this))) return ''; this.moment = ''; return o.do(this); }
  carryOn(): void { this.over = ''; this.endless = true; this.ants = this.ants.filter((a) => a.kind !== 2); }
  deal(): void { const pool = TRAITS.filter((t) => !this.traits.includes(t.id)), out: string[] = []; while (out.length < (this.rank >= 7 ? 2 : 3) && pool.length) { const w = (t: Trait) => t.rarity === 'common' ? 10 : t.rarity === 'rare' ? 5 + this.traits.length * 0.4 : 1.2 + this.traits.length * 0.35; let r = this.rnd() * pool.reduce((s, t) => s + w(t), 0), k = 0; while (k < pool.length - 1 && (r -= w(pool[k])) > 0) k++; out.push(pool.splice(k, 1)[0].id); } this.offer = out; }
  reroll(): boolean { if (!this.rerolls) return false; this.rerolls--; this.deal(); return true; }
  choose(id: string): void { if (!this.offer.includes(id)) return; this.take(id); this.offer = []; this.picks--; if (this.picks > 0) this.deal(); }
  take(id: string): void { this.traits.push(id); this.have.add(id); if (id === 'plates') for (const a of this.ants) { a.max *= 1.4; a.hp *= 1.4; } this.say('trait', undefined, 'good'); }
  gift(n = 1): void { if (this.traits.length + this.picks >= TRAITS.length) return; this.picks += n; if (!this.offer.length) this.deal(); this.say('offer', undefined, 'good'); }

  // ---------- the clock
  tick(): void {
    if (this.over) return; this.t++; this.spent = 0; const j = this.jobs; for (const k of Object.keys(j) as Job[]) j[k] = 0; for (const a of this.ants) { a.px = a.x; a.py = a.y; if (!a.kind) j[a.job]++; } for (const f of this.foes) { f.px = f.x; f.py = f.y; }
    if (this.t % 10 === 0) this.second(); if (this.t % 2 === 0 && this.wetNow) this.pour(); this.weather();
    for (const s of this.sources) { s.busy = 0; s.held = 0; } for (const a of this.ants) if (a.job === 'forage' && a.phase === 0 || a.job === 'haul') { const s = this.sources.find((v) => v.id === a.target); if (s) { s.busy++; if (a.job === 'haul' && a.phase === 1) s.held++; } }
    this.haul(); this.reign();
    for (const a of this.ants) this.ant(a); for (const f of this.foes) this.foe(f);
    if (this.ants.some((a) => a.hp <= 0)) this.bury(); if (this.foes.some((f) => f.hp <= 0 || f.leave)) this.clearFoes();
    for (const m of this.markers) if (this.t > m.until) this.unmark(m.id);
    if (this.queen.hp <= 0 && !this.over) { this.over = 'lost'; this.say('lost', undefined, 'bad'); }
  }
  private second(): void {
    const n = this.ants.length; if (n > this.best) this.best = n; while (this.grown < GROWTH.length && n >= GROWTH[this.grown]) { this.grown++; this.gift(); }
    this.scent = Math.min(this.scentCap, this.scent + (this.has('scent') ? 3.5 : 2.2) * (1 + this.roomsOf('perfume').length * 0.33) * (this.holds('feather') ? 1.5 : 1));
    this.nectar -= this.appetite; if (this.holds('gall')) this.add('nectar', 0.3); if (this.holds('ring')) this.add('protein', 0.2); if (this.thrift && this.season === 0) this.thrift = false; this.hungry = this.nectar <= 0;
    if (this.nectar < 0) { this.nectar = 0; if (this.t % 40 === 0 && n) { const a = this.ants[Math.floor(this.rnd() * n)]; if (a.kind < 2) { a.hp = 0; } } if (this.t % 300 === 0) this.say('starve', 'The colony is starving', 'bad'); if (n < 4) this.queen.hp -= 4; }
    else if (this.queen.hp < this.queen.max) this.queen.hp += 0.8;
    for (const q of this.rooms) { let w = 0, shut = 0; for (const c of q.cells) { w += this.water[c]; if (this.solid[c]) shut++; } q.wet = w / q.cells.length; if (!q.ready && shut === 0) { q.ready = true; this.topo++; for (const k of ['store', 'royal']) this.fields.delete(k); this.say('room', `${ROOMS[q.kind].name} finished`, 'good', q.x, q.y, NEST); }
      if (q.ready && (q.kind === 'garden' || q.kind === 'barn')) { const g = this.grows(q); this.add('nectar', g.nectar); this.add('protein', g.protein); }
      if (q.work && --q.work === 0) { q.up = q.next ?? 'a'; const u = UPS[q.kind]![q.up === 'a' ? 0 : 1]; if (q.kind === 'royal' && q.up === 'b') { this.queen.max *= 2; this.queen.hp *= 2; } this.say('room', `${u.name}: ${u.what.toLowerCase()}`, 'good', q.x, q.y, NEST); }
      if (q.ready && q.kind === 'larder' && q.up !== 'b' && q.wet > 0.35) { this.nectar *= 0.995; this.protein *= 0.995; } }
    const slow = this.nurses(); for (const b of this.brood) { if (b.held) continue; const q = this.rooms.find((v) => v.id === b.room), warm = q?.kind === 'nursery' ? 1.15 + 0.35 * Math.max(0, 1 - (q.y - 5) / 14) + (q.up === 'a' ? 0.45 : 0) : b.kind === 2 ? 1 : 0.8, all = b.kind === 1 ? GROW.soldier : b.kind === 2 ? GROW.princess : GROW.worker; b.grown += (10 / all) * warm * slow * (this.has('warm') ? 1.35 : 1) * (this.holds('ember') ? 1.25 : 1) * (this.winter && this.t > this.warmth && b.kind < 2 ? 0.6 : 1); const c = Math.floor(b.y) * W + Math.floor(b.x); if (this.water[c] > 0.5 && !this.has('rafts') && this.rnd() < 0.06) { b.grown = -9; this.say('drown', undefined, 'bad', b.x, b.y, NEST); } }
    for (const b of this.brood) if (b.grown >= 1) { const a = this.hatch(b.kind, b.x, b.y); this.say('hatch', undefined, 'good', b.x, b.y, NEST, a.kind); if (b.kind === 2) this.say('princess', `Princess ${this.princesses} of ${PRINCESSES} has her wings`, 'good', b.x, b.y, NEST); } this.brood = this.brood.filter((b) => b.grown >= 0 && b.grown < 1);
    for (const s of this.sources) if (s.kind === 'aphids' && s.amount < s.full && !this.winter) s.amount = Math.min(s.full, s.amount + (this.has('shepherds') ? 1.5 : 0.5)); this.sources = this.sources.filter((s) => { if (s.kind === 'carcass' || s.kind === 'bodies' || s.kind === 'crumb') s.amount -= s.full * 0.0035; if (s.amount >= 0.5 || s.kind === 'aphids' || s.kind === 'blossom') return true; this.fields.delete('src:' + s.id); if (s.seen && s.kind !== 'bodies') this.say('empty', undefined, 'plain', s.x, s.z, MEADOW); return false; });
    for (let c = 0; c < this.trail.length; c++) if (this.trail[c] > 0) this.trail[c] = this.trail[c] < 0.02 ? 0 : this.trail[c] * 0.955;
    if (this.winter) for (const a of this.ants) if (a.place === MEADOW && a.job !== 'post') a.hp -= 0.45;
    this.nature(); wild(this);
  }
  private nurses(): number { const young = this.brood.length; if (!young) return 1; return Math.min(1, 0.45 + 0.55 * (this.jobs.nurse * 5) / young); }
  add(food: Food, n: number, got = false): number { const cap = this.cap[food], was = this[food]; this[food] = Math.max(was, Math.min(cap, was + n)); if (got) this.tally[food] += n; return this[food] - was; }
  /** The queen: moves a little, lays when there is food, room and space. */
  private reign(): void {
    const q = this.queen, home = this.rooms[0]; q.px = q.x; q.py = q.y; if (this.rnd() < 0.006) { q.tx = home.x + this.r(-2, 2); q.ty = home.y + this.r(-0.4, 0.9); } const dx = q.tx - q.x, dy = q.ty - q.y, l = hyp(dx, dy); if (l > 0.05) { q.x += dx / l * 0.035; q.y += dy / l * 0.035; }
    if (--q.lay > 0) return; const kind: 0 | 1 = this.rnd() < this.eggMix ? 1 : 0, young = this.brood.filter((b) => b.kind < 2).length, cost = (kind ? EGG.soldier : EGG.worker) * (this.has('golden') ? 0.5 : 1); this.full = this.ants.length + this.brood.length >= this.space;
    if (young >= this.broodRoom || this.full || this.protein < cost || this.nectar < 4) { q.lay = 8; return; }
    this.protein -= cost; this.lay(kind); if (this.has('golden') && this.rnd() < 0.25) this.lay(kind); q.lay = Math.round(66 * (this.winter ? 1.8 : 1) / (this.ups('royal', 'a') ? 1.25 : 1) / ((1 + 0.12 * this.roomsOf('nursery').length + Math.min(0.6, this.ants.length * 0.004)) * (this.has('fertile') ? 1.3 : 1))); this.say('egg', undefined, 'plain', q.x, q.y, NEST);
  }

  // ---------- ants
  private speed(a: Ant): number { let v = (a.kind === 1 ? 0.4 : 0.44) * (this.has('feet') ? 1.18 : 1) * (this.t < this.slow ? 0.6 : this.t < this.fast ? 1.25 : 1); if (a.place === MEADOW) { if (this.dark) v *= this.has('night') ? 1.15 : 0.82; if (this.rain > 0.3) v *= 0.85; const t = this.trail[Math.floor(a.y) * W + Math.floor(a.x)]; if (t > 0.6) v *= this.has('trails') ? 1.45 : 1.12; } else if (this.wetNow && this.water[Math.floor(a.y) * W + Math.floor(a.x)] > 0.45) v *= 0.55; if (a.load && a.load !== 'egg') v *= 0.88; return v; }
  private bitePower(a: Ant): number { return (a.kind === 1 ? 4.2 * (a.major ? 1.4 : 1) * (1 + 0.1 * this.roomsOf('barracks').length + 0.15 * this.ups('barracks', 'a') + this.perk.bite) : a.kind === 2 ? 2 : 1.1 * (this.has('swarm') ? 2.4 : 1)) * (this.has('jaws') ? 1.35 : 1); }
  private ant(a: Ant): void {
    if (a.hp <= 0) return; if (a.cool > 0) a.cool--; if (a.bite > 0) a.bite--;
    if (a.place === NEST) { const c = Math.floor(a.y) * W + Math.floor(a.x); if (this.wetNow && this.water[c] > 0.7 && !this.has('rafts')) { a.hp -= 0.03; if (a.hp <= 0) return; } if (a.hp < a.max) a.hp = Math.min(a.max, a.hp + (this.has('nurses') ? 0.09 : 0.012) + (a.kind === 1 && this.rooms.some((q) => q.kind === 'barracks' && q.ready && Math.abs(q.x - a.x) < q.rx && Math.abs(q.y - a.y) < q.ry) ? (this.ups('barracks', 'b') ? 0.14 : 0.07) : 0)); }
    else if ((this.t + a.id) % 4 === 0) this.see(a.x, a.y, a.job === 'scout' ? (this.has('feelers') ? 9 : 6) : this.has('feelers') ? 6 : 4);
    if (a.kind === 2) { const h = this.roomsOf('hall')[0]; if (h && this.go(a, 'room:' + h.id, 0.2) && this.rnd() < 0.3) this.drift(a, 0.09); return; }
    if ((this.t + a.id) % 3 === 0) this.look(a); if (a.foe && this.fight(a)) return;
    if (a.wait > 0) { a.wait--; return; } const v = this.speed(a); a.clock++;
    if (this.alarm) { if (a.job !== 'home') { this.drop(a); a.job = 'home'; } if (a.kind === 1) { if (this.go(a, 'gate', v) || (a.place === MEADOW && hyp(a.x - this.ground.gate, a.y - 3) < 6)) this.drift(a, 0.12); } else if (a.place === MEADOW || Math.floor(a.y) < 3) this.go(a, 'royal', v * 1.1); else this.drift(a, 0.1); return; }
    if (a.job === 'home') { a.job = 'idle'; a.phase = 0; }
    // Soldiers in or near the nest turn back when something gets inside, whatever the rally says.
    const home = a.kind === 1 && this.invaded && (a.place === NEST || hyp(a.x - this.ground.gate, a.y - 3) < 14); if (home && a.job === 'rally') { a.job = 'guard'; a.phase = 0; }
    const rally = this.markers.find((m) => m.kind === 'rally'); if (rally && !home && a.job !== 'rally' && a.job !== 'post' && !a.load && (a.kind === 1 || (a.job !== 'nurse' && this.jobs.rally < Math.max(5, this.workers * 0.4) && this.rnd() < 0.08))) { a.job = 'rally'; this.jobs.rally++; a.phase = 0; }
    switch (a.job) {
      case 'idle': this.assign(a, v); break;
      case 'forage': this.forage(a, v); break;
      case 'haul': { const s = this.sources.find((q) => q.id === a.target); if (!s) { a.job = 'idle'; break; } const d = hyp(a.x - s.x, a.y - s.z); if (a.place === MEADOW && d < s.r + 0.9) { a.phase = 1; a.clock = 0; } else { a.phase = 0; if (a.place === MEADOW && d < 5) this.walk(a, s.x, s.z, v); else this.go(a, 'src:' + s.id, v); if (a.clock > 700) a.job = 'idle'; } break; }
      case 'scout': this.scout(a, v); break;
      case 'dig': this.dig(a, v); break;
      case 'nurse': this.nurse(a, v); break;
      case 'rally': { if (!rally) { a.job = 'idle'; break; } const near = a.place === rally.place && hyp(a.x - rally.x, a.y - rally.z) < 4.5; if (near) { if (a.place === NEST) { const p = this.pale; if (p.alive && hyp(a.x - p.x, a.y - p.y) < 8) { if (hyp(a.x - p.x, a.y - p.y) > 2.6) this.walk(a, p.x, p.y, v); if (!a.cool) { a.cool = 9; a.bite = 4; p.hp -= this.bitePower(a) * 0.5; if (p.hp <= 0) fallPale(this); } } else this.drift(a, 0.12); } else if (this.red.alive && hyp(a.x - this.red.x, a.y - this.red.z) < 6.5) { if (hyp(a.x - this.red.x, a.y - this.red.z) > 3.4) this.walk(a, this.red.x, this.red.z, v); if (!a.cool) { a.cool = 9; a.bite = 4; this.red.hp -= this.bitePower(a) * 0.5; if (this.red.hp <= 0) this.fallRed(); } } else this.drift(a, 0.2); } else this.go(a, 'mark:' + rally.id, v * 1.12); break; }
      case 'post': { const p = this.places.find((q) => q.id === a.target); if (!p || !p.mine || a.clock > 900) { a.job = 'idle'; break; } if (a.place === MEADOW && hyp(a.x - p.x, a.y - p.z) < 3.4) this.drift(a, 0.13); else this.go(a, 'place:' + p.id, v); break; }
      case 'guard': this.guard(a, v); break;
      default: a.job = 'idle';
    }
  }
  private drop(a: Ant): void { if (a.load === 'egg') { const b = this.brood.find((q) => q.id === a.target); if (b) { b.held = 0; b.x = a.x; b.y = a.y; } a.load = ''; } a.phase = a.load ? 1 : 0; }
  private look(a: Ant): void {
    if (a.stuck < 0) { a.stuck = Math.min(0, a.stuck + 3); a.foe = 0; return; } // gave up on something it cannot reach
    const nest = a.place === NEST, brave = a.kind === 1 || a.job === 'rally', reach = a.kind === 1 ? (a.job === 'rally' ? 9 : a.job === 'post' ? 7 : 8) : a.job === 'rally' ? 6 : nest ? 4 : this.has('swarm') ? 5 : 2.2; let best = reach, hit = 0;
    for (const f of this.foes) { if (f.place !== a.place || f.hp <= 0) continue; const d = hyp(f.x - a.x, f.y - a.y) - FOES[f.kind].size * 0.5; if (d >= best) continue; if (f.role === 'boss' && d > 2.5 && (a.job !== 'rally' || !this.called(f, 11))) continue; if (f.role === 'keep' && f.place === MEADOW && !this.roused(f)) continue; if (f.role === 'plough' && a.job !== 'rally') continue; if (f.kind === 'caterpillar' && !brave) continue; if (f.kind === 'ladybird' && !brave && d > 1) continue; best = d; hit = f.id; }
    if (hit && this.alarm && a.kind === 0 && !nest) hit = 0; if (hit !== a.foe) a.stuck = 0; a.foe = hit;
  }
  private fight(a: Ant): boolean {
    const f = this.foes.find((q) => q.id === a.foe); if (!f || f.hp <= 0 || f.place !== a.place) { a.foe = 0; return false; }
    const d = hyp(f.x - a.x, f.y - a.y), reach = FOES[f.kind].size * 0.75 + 0.55 + (a.kind === 1 && this.has('spray') ? 3.2 : 0);
    if (a.load === 'egg') return false;
    if (d > reach) { const ox = a.x, oy = a.y, ang = a.off * 1.2; const tx = f.x + Math.cos(ang + a.id) * 0.5, ty = f.y + Math.sin(ang + a.id) * 0.5; if (!this.walk(a, tx, ty, this.speed(a) * 1.15) || hyp(a.x - ox, a.y - oy) < 0.05) { if (++a.stuck > 12) { a.foe = 0; a.stuck = -90; return false; } } return true; }
    if (!a.cool) { a.cool = 8; a.bite = 4; const p = this.bitePower(a); f.hp -= p; if (a.kind === 1 && this.has('spray')) this.say('spray', undefined, 'plain', a.x, a.y, a.place, f.id); else this.say('bite', undefined, 'plain', (a.x + f.x) / 2, (a.y + f.y) / 2, a.place); if (!f.prey) f.prey = a.id; if (f.role === 'graze' && f.kind === 'caterpillar') f.clock = 30; } else if (d < reach * 0.4 && a.place === NEST) this.drift(a, 0.05);
    // Out in the open they spread around the enemy, each to its own place in the ring.
    if (a.place === MEADOW) { const at = Math.atan2(a.y - f.y, a.x - f.x), want = (a.id * 2.39996) % 6.28318; let turn = want - at; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); const r = reach * (0.66 + (a.id % 4) * 0.1); if (Math.abs(turn) > 0.12 || Math.abs(d - r) > 0.25) { const k = at + Math.max(-0.45, Math.min(0.45, turn)); this.walk(a, f.x + Math.cos(k) * r, f.y + Math.sin(k) * r, this.speed(a) * 0.8); } } return true;
  }
  private assign(a: Ant, v: number): void {
    if (a.load) { a.job = a.load === 'soil' ? 'dig' : 'forage'; a.phase = a.load === 'soil' ? 2 : 1; return; }
    if (a.kind === 1 && this.nectar < this.cap.nectar * 0.12 && a.id % 3 && !this.foes.some((f) => this.menace(f))) { const s = this.pick(a); if (s && !SOURCES[s.kind].need) { a.job = 'forage'; a.phase = 0; a.clock = 0; a.target = s.id; s.busy++; return; } }
    if (a.kind === 1) { const p = this.places.find((q) => q.mine && q.post && this.ants.reduce((n, b) => n + (b.job === 'post' && b.target === q.id ? 1 : 0), 0) < q.post); if (p) { a.job = 'post'; a.target = p.id; a.phase = 0; a.clock = 0; return; } }
    if (a.kind === 1) { a.job = 'guard'; a.phase = 0; a.clock = 0; return; }
    const j = this.jobs, all = Math.max(1, this.workers), young = this.brood.length, f = this.focus, loose = this.brood.some((b) => !b.room && !b.held);
    const take = (job: Job) => { j[a.job]--; a.job = job; j[job]++; a.phase = 0; a.clock = 0; a.stuck = 0; };
    const nurses = Math.min(all * (f === 'young' ? 0.45 : 0.3), Math.max(1, (young / (f === 'young' ? 3.5 : 5)) + this.roomsOf('garden').length * 0.7)); if (j.nurse < nurses && (young || loose)) return take('nurse');
    const planned = this.planned; if (planned && this.reachDig()) { const most = Math.max(1, all * (f === 'dig' ? 0.65 : f === 'even' ? 0.34 : 0.16)); if (j.dig < Math.min(most, planned / 1.5 + 1)) return take('dig'); }
    const scouts = Math.max(1, Math.min(this.has('feelers') ? 9 : 6, all * (this.has('feelers') ? 0.16 : 0.09))); if (j.scout < scouts && this.dark === false && this.rain < 0.3 && !this.winter) return take('scout');
    const s = this.pick(a); if (s) { take(SOURCES[s.kind].need ? 'haul' : 'forage'); a.target = s.id; s.busy++; return; }
    if (j.scout < scouts * 2.2 && this.rain < 0.3 && !this.dark && !this.winter) return take('scout'); if (a.place === MEADOW) this.go(a, 'store', v * 0.8); else this.drift(a, 0.13); a.wait = this.rnd() < 0.03 ? 12 : 0;
  }
  private reachDig(): boolean { const d = this.field('dig'); return d[Math.floor(this.queen.y) * W + Math.floor(this.queen.x)] < FAR; }
  /** Which food to fetch: near, plenty, wanted, on a busy trail, and above all where the scent says. */
  private pick(a: Ant): Source | null {
    if (this.rain > 0.5 || (this.winter && a.hp < a.max * 0.9)) return null; const cap = this.cap, need = { nectar: 1.35 - this.nectar / cap.nectar, protein: 1.2 - this.protein / cap.protein }, g = this.ground.gate; let sum = 0; const list: [Source, number][] = [];
    for (const s of this.sources) { if (!s.seen || s.amount < 1) continue; const def = SOURCES[s.kind], m = this.markers.some((q) => q.kind === 'gather' && hyp(q.x - s.x, q.z - s.z) < SCENT_R + 1), room = def.need ? def.need * 2 : Math.ceil(s.amount / 3) + (m ? 12 : 3); if (s.busy >= room) continue; if (def.need && this.workers < def.need + 3) continue; if (s.kind === 'resin' && this.boss && !m) continue; const d = hyp(s.x - g, s.z - 3); if (!m && d > 26 + this.ants.length * 0.3) continue; let w = Math.max(0.03, need[def.food]) ** 2 / (d + 8) * (def.need && s.busy ? 5 : def.need ? 2 : 1); if (m) w *= 14; list.push([s, w]); sum += w; }
    let r = this.rnd() * sum; for (const [s, w] of list) if ((r -= w) <= 0) return s; void a; return null;
  }
  private forage(a: Ant, v: number): void {
    if (a.phase === 0) { const s = this.sources.find((q) => q.id === a.target); if (!s || (s.amount < 1 && !a.load)) { a.job = 'idle'; return; } if (a.clock > 900) { a.job = 'idle'; return; } const d = hyp(a.x - s.x, a.y - s.z); if (a.place !== MEADOW || d > s.r + 0.35) { if (a.place === MEADOW && d < 4) { if (!this.walk(a, s.x, s.z, v)) this.go(a, 'src:' + s.id, v); } else this.go(a, 'src:' + s.id, v); return; }
      const def = SOURCES[s.kind], n = Math.min(s.amount, this.has('backs') ? 2.4 : 1.6); s.amount -= n; a.load = def.food; a.amt = n * (s.kind === 'aphids' || s.kind === 'resin' ? 1 : def.food === 'nectar' ? (this.has('tooth') ? 1.3 : 1) : this.has('butchers') ? 1.35 : 1); a.phase = 1; a.wait = 5; a.clock = 0; return; }
    if (a.place === MEADOW) { const c = Math.floor(a.y) * W + Math.floor(a.x); this.trail[c] = Math.min(4, this.trail[c] + 0.22); } if (this.go(a, 'store', v)) { this.add(a.load as Food, a.amt, true); this.say('store', undefined, 'plain', a.x, a.y, NEST, a.load === 'nectar' ? 0 : 1); a.load = ''; a.amt = 0; a.job = 'idle'; a.phase = 0; a.wait = 2; }
  }
  private haul(): void {
    for (const s of this.sources) { const need = SOURCES[s.kind].need; if (!need || s.held < need) continue; const b = { id: s.id, place: MEADOW, x: s.x, y: s.z, px: 0, py: 0, hp: 1, max: 1, cool: 0, bite: 0, off: 0 }, v = 0.13 * Math.min(1.8, s.held / need) * (this.has('backs') ? 1.4 : 1), ox = s.x, oy = s.z; this.go(b, 'store', v);
      if (b.place === NEST || (s.z < FRONT + 2.4 && Math.abs(s.x - this.ground.gate) < 3)) { const food = SOURCES[s.kind].food, n = Math.round(s.amount * (food === 'nectar' ? (this.has('tooth') ? 1.3 : 1) : this.has('butchers') ? 1.35 : 1)); this.add(food, n, true); this.say('haul', `+${n} ${food}`, 'good', s.x, s.z, MEADOW, n); s.amount = 0; for (const a of this.ants) if (a.job === 'haul' && a.target === s.id) { a.job = 'idle'; a.phase = 0; } continue; }
      s.x = b.x; s.z = b.y; this.fields.delete('src:' + s.id); const c = Math.floor(s.z) * W + Math.floor(s.x); this.trail[c] = Math.min(4, this.trail[c] + 0.3); for (const a of this.ants) if (a.job === 'haul' && a.phase === 1 && a.target === s.id) { const nx = a.x + s.x - ox, ny = a.y + s.z - oy; if (this.open(MEADOW, nx, ny)) { a.x = nx; a.y = ny; } else this.walk(a, s.x, s.z, 0.3); } }
  }
  private scout(a: Ant, v: number): void {
    if (a.phase === 2 || this.dark) { if (a.place === NEST && a.y > 2 || this.go(a, 'store', v)) a.job = 'idle'; return; } if (a.place === NEST) { this.go(a, 'gate', v); return; }
    if (a.phase === 0) { const m = this.markers.find((q) => q.kind === 'gather'); let best = 1e9, c = -1; for (let k = 0; k < 16; k++) { const x = m && k < 8 ? Math.floor(m.x + this.r(-9, 9)) : 1 + Math.floor(this.rnd() * (W - 2)), z = m && k < 8 ? Math.floor(m.z + this.r(-9, 9)) : FRONT + Math.floor(this.rnd() * (MD - FRONT - 1)); if (x < 1 || z < FRONT || x >= W - 1 || z >= MD - 1) continue; const i = z * W + x; if (this.seen[i] || this.block[i]) continue; const d = hyp(x - a.x, z - a.y) + hyp(x - this.ground.gate, z) * 0.5 - (m && k < 8 ? 40 : 0) + this.r(0, 9); if (d < best) { best = d; c = i; } } if (c < 0) { a.phase = 2; return; } a.target = c; a.phase = 1; a.clock = 0; a.stuck++; }
    const tx = a.target % W + 0.5, tz = Math.floor(a.target / W) + 0.5; if (this.seen[a.target] || a.clock > 260) { a.phase = a.stuck > 4 ? 2 : 0; return; } if (!this.walk(a, tx + this.r(-3, 3), tz + this.r(-3, 3), v)) { a.way = Math.atan2(tz - a.y, tx - a.x) + (a.id % 2 ? 1.3 : -1.3); for (let k = 0; k < 3; k++) this.drift(a, v / 3); }
  }
  private dig(a: Ant, v: number): void {
    if (a.phase === 2) { if (this.go(a, 'gate', v)) { a.phase = 3; a.clock = 0; a.way = this.r(0.3, 2.84); } return; }
    if (a.phase === 3) { this.walk(a, a.x + Math.cos(a.way), a.y + Math.sin(a.way), v); if (a.clock > 7 + a.id % 5) { this.dug += a.amt; a.load = ''; a.amt = 0; a.job = 'idle'; a.phase = 0; } return; }
    if (a.phase === 0) { if (!this.planned) { this.doneDig(a); return; } const d = this.field('dig'); if (d[this.cell(a)] === 0) a.phase = 1; else { if (this.lowest(d, this.cell(a)) < 0) { this.doneDig(a); return; } this.go(a, 'dig', v); if (a.clock > 600) this.doneDig(a); return; } }
    const x = Math.floor(a.x), y = Math.floor(a.y), c = y * W + x; let t = -1; if (a.place === NEST) for (const e of [c + W, c + 1, c - 1, c - W]) if (e >= 0 && e < W * ND && this.plan[e] && this.solid[e] && (t < 0 || (e + a.id) % 2)) t = e;
    if (t < 0) { a.phase = 0; a.clock = 0; return; } const tx = t % W + 0.5, ty = Math.floor(t / W) + 0.5; this.walk(a, (x + 0.5) * 0.7 + tx * 0.3, (y + 0.5) * 0.7 + ty * 0.3, 0.08); a.bite = 2; a.target = t;
    this.cut[t] += (this.has('diggers') ? 1.7 : 1) * (this.t < this.digs ? 2 : 1); if (this.t % 6 === a.id % 6) this.say('scrape', undefined, 'plain', tx, ty, NEST); const deep = Math.floor(t / W), hard = (9 + deep * 0.42) * this.land.hard * (this.solid[t] === ROOT ? 1.6 : 1);
    if (this.cut[t] >= hard) { this.break(t); a.amt += 1; if (a.amt >= 4) { a.load = 'soil'; a.phase = 2; } else { a.phase = 0; a.clock = 0; } }
  }
  private doneDig(a: Ant): void { if (a.amt > 0) { a.load = 'soil'; a.phase = 2; } else { a.job = 'idle'; a.phase = 0; } }
  private break(c: number): void {
    if (this.solid[c] === ROOT) { this.add('nectar', 4, true); } this.solid[c] = 0; this.plan[c] = 0; this.cut[c] = 0; this.topo++; this.soilVer++; this.tally.dug++; const x = c % W + 0.5, y = Math.floor(c / W) + 0.5; this.say('break', undefined, 'plain', x, y, NEST);
    for (const b of this.ground.buried) if (!b.found && hyp(b.x - x, b.y - y) < 1.3) this.unearth(b);
  }
  private unearth(b: Buried): void {
    b.found = true; const tell = (k: FindKind, s: string) => this.say('find', s, k === 'spring' ? 'bad' : 'good', b.x, b.y, NEST);
    if (b.kind === 'amber') { tell(b.kind, 'Amber! Choose a new trait'); this.gift(); } else if (b.kind === 'cache') { this.add('nectar', 90, true); tell(b.kind, 'A lost acorn: +90 nectar'); } else if (b.kind === 'grub') { this.add('protein', 80, true); tell(b.kind, 'A fat grub: +80 protein'); }
    else if (b.kind === 'fossil') { this.scentMax += 25; this.scent = this.scentCap; tell(b.kind, 'An old shell: more scent, for good'); } else { this.springs.push({ x: b.x, y: b.y, left: 150 }); this.wetNow = true; tell(b.kind, 'Water! The tunnel is flooding'); }
  }
  private slot(q: Room, k: number): [number, number] { if (k >= 10) return [q.x + (k - 12.5) * 1.1, q.y - 0.85]; const row = k % 2, n = Math.floor(k / 2); return [q.x + (n - 2) * 1.35 + (row ? 0.6 : 0), q.y + 0.2 + row * 0.95]; }
  private nurse(a: Ant, v: number): void {
    if (a.load === 'egg') { const b = this.brood.find((q) => q.id === a.target); if (!b) { a.load = ''; a.job = 'idle'; return; } b.x = a.x; b.y = a.y; if (this.go(a, 'room:' + b.room, v)) { const q = this.rooms.find((r) => r.id === b.room)!, [sx, sy] = this.slot(q, b.slot); if (hyp(sx - a.x, sy - a.y) > 0.5 && a.clock < 500) { if (!this.walk(a, sx, sy, v * 0.8)) a.clock = 999; return; } b.x = sx; b.y = sy; b.held = 0; a.load = ''; a.phase = 0; a.clock = 0; } return; }
    if (a.phase === 0) { const free = this.roomsOf('nursery').map((q) => ({ q, k: [...Array(q.up === 'b' ? 16 : 10).keys()].find((n) => !this.brood.some((b) => b.room === q.id && b.slot === n)) })).find((o) => o.k !== undefined), b = free && this.brood.find((q) => !q.room && !q.held); if (free && b) { b.room = free.q.id; b.slot = free.k!; b.held = -1; a.target = b.id; a.phase = 1; a.clock = 0; } else { a.phase = 2; a.clock = 0; const w = [...this.roomsOf('nursery'), ...this.roomsOf('garden'), this.rooms[0]]; a.target = w[Math.floor(this.rnd() * w.length)].id; } }
    if (a.phase === 1) { const b = this.brood.find((q) => q.id === a.target); if (!b || a.clock > 600) { if (b && b.held) { b.held = 0; b.room = 0; } a.phase = 0; a.job = 'idle'; return; } if (hyp(b.x - a.x, b.y - a.y) < 0.8 && a.place === NEST) { b.held = a.id; a.load = 'egg'; a.clock = 0; return; } if (this.go(a, 'royal', v)) this.walk(a, b.x, b.y, v); return; }
    if (!this.rooms.some((q) => q.id === a.target)) a.target = this.rooms[0].id; if (this.go(a, 'room:' + a.target, v)) this.drift(a, 0.1); if (a.clock > 130) { a.job = 'idle'; a.phase = 0; }
  }
  private guard(a: Ant, v: number): void {
    const alert = this.foes.some((f) => this.menace(f)); if (alert && a.hp > a.max * 0.25) { this.go(a, 'threat', v * 1.15); return; }
    const tired = a.hp < a.max * 0.55, bed = this.roomsOf('barracks')[0]; if (tired || a.id % 5 < 2) { if (this.go(a, bed ? 'room:' + bed.id : 'royal', v * 0.8)) this.drift(a, 0.07); return; }
    const d = a.place === MEADOW ? hyp(a.x - this.ground.gate, a.y - 3) : 99; if (d > 8 + a.id % 4) this.go(a, 'gate', v * 0.8); else this.drift(a, 0.19); if (a.clock > 400) { a.job = 'idle'; a.clock = 0; }
  }
  private bury(): void {
    for (const a of this.ants) if (a.hp <= 0) { this.tally.lost++; this.drop(a); this.say('die', undefined, 'bad', a.x, a.y, a.place, a.kind); if (this.has('martyrs') && a.foe) { for (const f of this.foes) if (f.place === a.place && hyp(f.x - a.x, f.y - a.y) < 2.6) f.hp -= 9; this.say('burst', undefined, 'plain', a.x, a.y, a.place); } } this.ants = this.ants.filter((a) => a.hp > 0);
  }
  see(x: number, z: number, r: number): void {
    let any = false; for (let j = Math.max(0, Math.floor(z - r)); j <= Math.min(MD - 1, z + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(W - 1, x + r); i++) { const c = j * W + i; if (!this.seen[c] && (i + 0.5 - x) ** 2 + (j + 0.5 - z) ** 2 < r * r) { this.seen[c] = 1; any = true; } } if (any) { this.seenVer++; this.revealAll(); }
  }
  private revealAll(): void { for (const s of this.sources) if (!s.seen && this.seen[Math.floor(s.z) * W + Math.floor(s.x)]) { s.seen = true; if (this.t > 5 && s.kind !== 'bodies') this.say('spot', `${SOURCES[s.kind].name} found`, 'good', s.x, s.z, MEADOW); } }
  seenAt(x: number, z: number): boolean { return !!this.seen[Math.max(0, Math.min(MD - 1, Math.floor(z))) * W + Math.max(0, Math.min(W - 1, Math.floor(x)))]; }
  get known(): number { let n = 0; for (const c of this.seen) n += c; return n / this.seen.length; }

  // ---------- enemies
  /** Whoever guards a place lets passers-by alone, until a rally is called on it. */
  private called(f: Foe, r: number): boolean { return this.markers.some((m) => m.kind === 'rally' && m.place === f.place && hyp(m.x - f.hx, m.z - f.hy) < r); }
  private roused(f: Foe): boolean { return this.called(f, 3.5) || this.places.some((p) => p.mine && hyp(p.x - f.hx, p.z - f.hy) < 2); }
  private foe(f: Foe): void {
    if (f.hp <= 0) return; const d = FOES[f.kind]; if (f.cool > 0) f.cool--; if (f.bite > 0) f.bite--; f.clock--; const v = d.speed / HZ * (this.dark && f.kind === 'red' ? 0.9 : 1), dist = (a: Body) => hyp(a.x - f.x, a.y - f.y);
    if (d.sight && !f.load && (this.t + f.id) % 4 === 0) { const sight = f.role === 'raid' ? 3.4 : d.sight; let b = sight, id = 0; if (f.role !== 'keep' || f.place === NEST || this.roused(f)) for (const a of this.ants) if (a.place === f.place && a.hp > 0) { const l = dist(a); if (l < b) { b = l; id = a.id; } } f.prey = id; }
    if (f.role === 'plough') { plough(this, f); return; }
    const asleep = f.role === 'hunt' && !this.dark, home = hyp(f.x - f.hx, f.y - f.hy); if ((f.role === 'boss' || f.role === 'keep') && home > 11) { f.prey = 0; f.clock = 40; } if ((f.role === 'boss' || f.role === 'keep') && !f.prey && f.hp < f.max) f.hp += 0.6;
    if (f.place === NEST && f.kind !== 'caterpillar' && !f.load) { const q = this.queen; if (hyp(q.x - f.x, q.y - f.y) < d.size * 0.5 + 1.6 && !f.cool) { f.cool = d.pause; f.bite = 4; q.hp -= d.bite; this.say('hurt', undefined, 'bad', q.x, q.y, NEST); return; } }
    if (f.prey && !f.load && !((f.role === 'boss' || f.role === 'keep') && f.clock > 0) && !(asleep && home > 1 && f.hp === f.max)) { const a = this.ants.find((q) => q.id === f.prey); if (a && a.hp > 0 && a.place === f.place) { const l = dist(a), reach = d.size * 0.75 + 0.6; if (l < reach) { if (!f.cool) { f.cool = d.pause; f.bite = 5; const big = f.role === 'boss'; for (const b of big ? this.ants : [a]) if (b.place === f.place && (b === a || dist(b) < d.size + 0.9)) { b.hp -= (b === a ? d.bite : d.bite * 0.45) * (this.holds('resin') ? 0.83 : 1); if (!b.foe) b.foe = f.id; } this.say('hit', undefined, 'bad', a.x, a.y, a.place); } return; } if (d.sight) { this.walk(f, a.x, a.y, v * 1.1); if (hyp(f.x - f.px, f.y - f.py) > 0.04) return; } } else f.prey = 0; }
    switch (f.role) {
      case 'keep': if (home > 4) { if (!this.walk(f, f.hx, f.hy, v * 0.8)) this.drift(f, v); } else this.drift(f, v * (f.kind === 'red' || f.kind === 'termite' ? 0.35 : 0.12)); return;
      case 'sack': { const p = this.places.find((q) => q.id === f.tx); if (!p || !this.red.alive) { f.role = 'forage'; return; } if (hyp(f.x - p.x, f.y - p.z) < 3) this.drift(f, v * 0.4); else this.go(f, 'place:' + p.id, v); if (!p.mine && f.clock < -1500) f.role = 'forage'; return; }
      case 'raid': if (f.kind === 'termite') { termite(this, f, v); return; } if (f.load) { if (this.go(f, 'redhome', v * 1.05)) { this.red.str += 1; f.leave = true; } return; } if (f.place === NEST) { const b = this.brood.find((q) => q.kind < 2 && q.held <= 0 && q.held !== -1 && hyp(q.x - f.x, q.y - f.y) < 1.8); if (b) { this.brood.splice(this.brood.indexOf(b), 1); f.load = 'brood'; f.tx = b.kind; f.ty = b.grown; this.say('steal', 'A red ant is carrying off your young', 'bad', f.x, f.y, NEST); return; } } if (this.go(f, this.raidGoal(f), v)) this.drift(f, v * 0.5); return;
      case 'guard': if (hyp(f.x - this.red.x, f.y - this.red.z) > 7) this.walk(f, this.red.x, this.red.z, v); this.drift(f, v * 0.5); return;
      case 'forage': if (f.clock < -260) { if (this.go(f, 'redhome', v)) f.clock = 60; } else this.drift(f, v * 0.75); return;
      case 'boss': if (home > 1.6) this.walk(f, f.hx, f.hy, v * 0.8); return;
      case 'hunt': if (asleep) { if (home > 1) { if (!this.walk(f, f.hx, f.hy, v)) this.drift(f, v); } return; } if (f.clock < 0 || hyp(f.tx - f.x, f.ty - f.y) < 1.5) { f.clock = 90; const near = this.day > 2 && this.rnd() < 0.45, g = this.ground.gate; f.tx = near ? g + this.r(-9, 9) : f.hx + this.r(-22, 22); f.ty = near ? this.r(5, 13) : f.hy + this.r(-24, 8); } if (!this.walk(f, f.tx, f.ty, v * 0.6)) this.drift(f, v); return;
      case 'visit': if (f.kind === 'centipede') { if (this.go(f, 'royal', v)) this.drift(f, 0.1); return; } if (f.clock > -900) { if (hyp(f.x - this.ground.gate, f.y - 5) > 7) this.go(f, 'gate', v); else this.drift(f, v * 0.5); } else { if (!this.walk(f, f.hx, f.hy, v)) this.drift(f, v); if (home < 2) f.leave = true; } return;
      case 'graze': if (f.kind === 'ladybird') { const s = this.sources.filter((q) => q.kind === 'aphids' && q.amount > 1).sort((a, b) => hyp(a.x - f.x, a.z - f.y) - hyp(b.x - f.x, b.z - f.y))[0]; if (!s || f.clock < -1100) { f.leave = true; return; } if (hyp(s.x - f.x, s.z - f.y) < 2) s.amount = Math.max(0, s.amount - 0.12); else if (!this.walk(f, s.x, s.z, v)) this.drift(f, v); return; } this.drift(f, v * (f.clock > 0 ? 1.8 : 0.5)); if (hyp(f.x - f.hx, f.y - f.hy) > 9) f.way = Math.atan2(f.hy - f.y, f.hx - f.x); return;
    }
  }
  private raidGoal(f: Foe): string { const n = this.roomsOf('nursery').filter((q) => this.brood.some((b) => b.room === q.id)); return n.length ? 'room:' + n[f.id % n.length].id : 'royal'; }
  private clearFoes(): void {
    for (const f of this.foes) { if (f.leave || f.hp > 0) continue; this.tally.killed++; const d = FOES[f.kind]; this.say('kill', undefined, 'good', f.x, f.y, f.place, d.size);
      if (f.load) { const q = this.rooms[0]; this.brood.push({ id: this.next++, kind: f.tx as 0 | 1, grown: f.ty, x: q.x + this.r(-2, 2), y: q.y + 0.8, room: 0, slot: 0, held: 0 }); this.say('rescue', 'Your young were rescued', 'good', f.x, f.y, f.place); }
      if (f.kind === 'red') { this.red.str = Math.max(0, this.red.str - 1); if (this.has('arms') && this.rnd() < 0.34 && this.ants.length < this.space + 20) this.hatch(this.rnd() < 0.3 ? 1 : 0, f.x, f.y, true, f.place); }
      if (f.role === 'boss') { this.boss = false; this.say('bossdead', `${d.name} has fallen. Her hoard is yours`.replace('Her', f.kind === 'widow' ? 'Her' : 'The'), 'good', f.x, f.y, MEADOW); this.gift(); } else if (!isGuest(f.kind)) this.say('beaten', `${d.name} beaten`, 'good', f.x, f.y, f.place);
      if (f.place === NEST) this.add('protein', d.meat * (f.role === 'keep' ? 0.3 : 0.8), true); else if (f.kind === 'red') { const s = this.sources.find((q) => q.kind === 'bodies' && hyp(q.x - f.x, q.z - f.y) < 5); if (s) { s.amount += d.meat; s.full = Math.max(s.full, s.amount); } else this.addSource('bodies', f.x, f.y, d.meat); } else { const s = this.addSource('carcass', f.x, f.y, d.meat); s.seen = true; } }
    this.foes = this.foes.filter((f) => f.hp > 0 && !f.leave);
  }
  private fallRed(): void { this.red.alive = false; this.red.hp = 0; this.say('redfall', 'The red nest has fallen', 'good', this.red.x, this.red.z, MEADOW); this.add('protein', 150, true); this.add('nectar', 150, true); this.gift(); for (const f of this.foes) if (f.kind === 'red') { f.role = 'forage'; f.hp = Math.min(f.hp, 4); } }
  raidSize(day = this.day): number { const great = this.yearAt(day - this.epoch); return Math.round((great.season === 2 && great.left === 1 ? 1.5 : 1) * (this.rank >= 2 ? 1.25 : 1) * Math.min(80, (2.5 + (day - this.land.raidFrom) * 2.1 + this.ants.length * 0.045 + Math.max(0, this.ants.length - 80) * 0.06 + this.places.reduce((n, p) => n + (p.mine ? 1 : 0), 0) * 0.8) * (0.75 + this.land.red * 0.3) * this.ease)); }
  raidDay(day: number): boolean { const y = this.yearAt(day - this.epoch); return this.red.alive && day >= this.land.raidFrom && day >= this.truce && y.season < 3 && ((y.season === 2 && y.left === 1) || (day - this.land.raidFrom) % this.land.raidEvery === 0); }
  /** Once a second: what the world does by itself. */
  private nature(): void {
    const s = this.t % DAY / HZ, day = this.day, cold = this.winter, year = this.yearAt(), R = this.red, reds = this.foes.filter((f) => f.kind === 'red'), M = this.land;
    if (s === 2 && year.into === 0 && this.cal > 1) this.say('season', ['Spring. The snow is melting, and the princesses can fly', 'Summer. The days are long, and everything is hungry', 'Autumn. Fill the stores: winter is close', 'Winter. The meadow is bare. Stay below and live on what you have'][year.season], year.season === 3 ? 'bad' : 'good');
    if (cold && s === 4 && year.into === 0) { for (const q of this.sources) if (q.kind === 'aphids' || q.kind === 'blossom') q.amount = 0; this.sources = this.sources.filter((q) => { if (['aphids', 'blossom', 'resin', 'carcass'].includes(q.kind)) return true; this.fields.delete('src:' + q.id); return false; }); for (let k = 0; k < 5; k++) this.wildFood('seeds', 11, 24); }
    if (s === 20 && this.bee && year.season === 0) this.say('haul', `+${Math.round(this.add('nectar', 40, true))} nectar`, 'good', this.ground.gate, 4, MEADOW);
    if (R.alive) { if (s === 1 && day > 1) R.str += 2.4 * M.red + day * 0.5; const near = this.ants.some((a) => a.place === MEADOW && hyp(a.x - R.x, a.y - R.z) < 9), guards = reds.filter((f) => f.role === 'guard').length, out = reds.filter((f) => f.role === 'forage').length; if (R.hp < R.max && !near) R.hp += 0.6; if (--R.spawn <= 0) { if (guards < Math.min(3 + day * 1.1, R.str * 0.7) && reds.length < R.str) { this.addFoe('red', 'guard', MEADOW, R.x + this.r(-2, 2), R.z + this.r(-2, 2)); R.spawn = near ? 3 : 7; } else if (out < Math.min(5, 1 + day) && reds.length < R.str) { this.addFoe('red', 'forage', MEADOW, R.x + this.r(-2, 2), R.z - 3); R.spawn = 12; } }
      if (this.raidDay(day)) { if (s === 62) this.say('warn', 'Red ants are gathering for a raid', 'bad', R.x, R.z, MEADOW); if (s === 80) { const n = this.raidSize(); for (let k = 0; k < n; k++) this.addFoe('red', 'raid', MEADOW, R.x + this.r(-3, 3), R.z + this.r(-3, 2)); R.str = Math.max(R.str, n * 0.6); this.raids++; this.say('raid', `${n} red ants are marching on your nest`, 'bad', R.x, R.z, MEADOW, n); } } }
    if (this.raids > this.raidsBeaten && !reds.some((f) => f.role === 'raid')) { this.raidsBeaten = this.raids; this.say('raidover', 'The raid is over', 'good', this.ground.gate, 5, MEADOW); }
    const night = Math.round(DUSK * 180) + 6; if (s === night && day >= 2 && !cold) { const n = Math.min(3, 1 + Math.floor((day - 2) / 5)); while (this.foes.filter((f) => f.kind === 'spider' && f.role === 'hunt').length < n) { const d = this.ground.den, f = this.addFoe('spider', 'hunt', MEADOW, d.x + this.r(-2, 2), d.z + this.r(-2, 2)); f.hx = d.x; f.hy = d.z; } this.say('hunt', 'Something with eight legs is hunting tonight', 'bad', this.ground.den.x, this.ground.den.z, MEADOW); }
    if (s === 40 && day >= 4 && !cold && (day % 3 === 1)) { const x = this.rnd() < 0.5 ? 4 : W - 4; for (let k = 0; k < Math.min(3, 1 + Math.floor(day / 8)); k++) { const f = this.addFoe('beetle', 'visit', MEADOW, x, this.r(20, 40)); if (!this.open(MEADOW, f.x, f.y)) this.settle(f); } this.say('warn', 'A ground beetle is coming for the nest', 'bad', x, 30, MEADOW); }
    if (s === 100 && day >= 6 && !cold && day % 3 === 0) { const x = this.rnd() < 0.5 ? 4 : W - 4, f = this.addFoe('centipede', 'visit', MEADOW, x, this.r(12, 24)); if (!this.open(MEADOW, f.x, f.y)) this.settle(f); this.say('warn', 'A centipede is looking for a way in', 'bad', f.x, f.y, MEADOW); }
    if (s === 25 && day >= 3 && !cold && day % 4 === 3 && this.sources.some((q) => q.kind === 'aphids' && q.seen)) { const f = this.addFoe('ladybird', 'graze', MEADOW, this.rnd() < 0.5 ? 5 : W - 5, 30); if (!this.open(MEADOW, f.x, f.y)) this.settle(f); this.say('warn', 'A ladybird is after your aphids', 'bad', f.x, f.y, MEADOW); }
    if (s === 3 && !cold) for (const q of this.sources) if (q.kind === 'blossom') q.amount = q.full;
    if (s === 12 && !cold) { while (this.foes.filter((f) => f.kind === 'caterpillar').length < (M.trees === 'dune' ? 2 : 3)) { const n = this.foes.length; this.stray('caterpillar', 15, 44); if (this.foes.length === n) break; } }
    if (s % 30 === 5 && !cold) { const live = this.sources.filter((q) => q.kind !== 'bodies' && q.kind !== 'carcass' && q.kind !== 'resin').length; if (live < (year.season === 2 ? 25 : 19)) { const g = this.ground.gate, far = this.rnd() < 0.5; for (let k = 0; k < 60; k++) { const a = this.r(0.2, Math.PI - 0.2), d = far ? this.r(30, 62) : this.r(13, 32), x = g + Math.cos(a) * d, z = 3 + Math.sin(a) * d; if (this.open(MEADOW, x, z) && this.roomFor(x, z)) { const fed = (f: Food) => this.sources.filter((q) => SOURCES[q.kind].food === f && q.kind !== 'resin' && q.amount > 10).length; let kind = crop(M, this.rnd()); if (fed('nectar') < 6 && SOURCES[kind].food === 'protein') kind = 'seeds'; else if (fed('protein') < 4) kind = 'mushroom'; if (kind === 'blossom' && this.sources.filter((q) => q.kind === 'blossom').length > 5) kind = 'seeds'; this.addSource(kind, x, z); break; } } } }
    if (day % 4 === 2 && s === 50 && !cold) { const g = this.ground.gate, a = this.r(0.6, 2.5), d = this.r(20, 32), cx = g + Math.cos(a) * d, cz = 3 + Math.sin(a) * d; let n = 0; for (let k = 0; k < 40 && n < 4; k++) { const x = cx + this.r(-7, 7), z = cz + this.r(-6, 6); if (this.open(MEADOW, x, z) && this.sources.every((q) => hyp(q.x - x, q.z - z) > 2.6)) { this.addSource('crumb', x, z); n++; } } this.see(cx, cz, 10); this.say('picnic', 'A picnic! Cake is falling from the sky', 'good', cx, cz, MEADOW); }
    if (s === 6) { this.storm = { from: -1, until: -1 }; if (day > 1 && this.rnd() < (cold ? 0.8 : year.season === 0 && year.into === 0 && this.cal > 1 ? 0 : M.rain)) { const at = this.t + Math.floor(this.r(20, 125)) * HZ; this.storm = { from: at, until: at + Math.floor(this.r(28, 42)) * HZ }; } }
    if (this.storm.from > 0 && this.t === this.storm.from - 14 * HZ - (this.t % HZ) || (this.storm.from > 0 && this.t >= this.storm.from - 14 * HZ && this.t < this.storm.from - 13 * HZ)) if (!cold) this.say('rainwarn', 'Rain is coming. Low tunnels will flood', 'bad');
    if (s === 90 && day >= 3 && !cold && day % 3 === 2) { let best = 0, bx = 0, bz = 0; for (let k = 0; k < 20; k++) { const a = this.ants[Math.floor(this.rnd() * this.ants.length)]; if (!a || a.place !== MEADOW || a.y < 9) continue; const n = this.ants.filter((b) => b.place === MEADOW && hyp(b.x - a.x, b.y - a.y) < 4).length; if (n > best) { best = n; bx = a.x; bz = a.y; } } if (best > 1) { this.bird = { x: bx, z: bz, at: this.t + 5 * HZ }; this.say('bird', 'A shadow overhead. Sound the alarm!', 'bad', bx, bz, MEADOW); } }
  }
  private wildFood(kind: SourceKind, d0: number, d1: number): void { for (let k = 0; k < 60; k++) { const a = this.r(0.25, Math.PI - 0.25), d = this.r(d0, d1), x = this.ground.gate + Math.cos(a) * d, z = 3 + Math.sin(a) * d; if (this.open(MEADOW, x, z) && this.roomFor(x, z)) { this.addSource(kind, x, z); return; } } }
  private settle(f: Foe): void { for (let r = 1; r < 20; r++) for (let k = 0; k < 16; k++) { const x = f.x + Math.cos(k * 0.39) * r, y = f.y + Math.sin(k * 0.39) * r; if (this.open(MEADOW, x, y)) { f.x = f.px = f.hx = x; f.y = f.py = f.hy = y; return; } } }
  private weather(): void {
    const s = this.storm, on = s.from > 0 && this.t >= s.from && this.t < s.until; if (on && this.rain === 0) { this.say(this.winter ? 'snow' : 'rain'); if (!this.winter) this.tally.floods++; } this.rain = Math.max(0, Math.min(1, this.rain + (on ? 0.03 : -0.02))); if (this.rain > 0.4 && this.t % 2 === 0 && !this.winter) { const k = 0.075 * this.rain * (1 + Math.min(1, this.day * 0.06)) / (1 + this.dug / 320); for (let x = 0; x < W; x++) if (!this.solid[x]) { this.water[x] = Math.min(1.5, this.water[x] + k); this.wetNow = true; } }
    if (this.bird.at === this.t) { const b = this.bird; let n = 0; for (const a of this.ants) if (a.place === MEADOW && hyp(a.x - b.x, a.y - b.z) < 3.4 && this.rnd() < 0.8) { a.hp = 0; a.foe = 0; n++; } for (const f of this.foes) if (f.place === MEADOW && f.role !== 'boss' && f.role !== 'keep' && hyp(f.x - b.x, f.y - b.z) < 3.4) f.hp -= 60; this.say('peck', n ? `The bird took ${n}` : 'The bird missed', n ? 'bad' : 'good', b.x, b.z, MEADOW, n); }
  }
  private pour(): void {
    const w = this.water, s = this.solid; let any = 0; for (const q of this.springs) if (q.left > 0) { const c = Math.floor(q.y) * W + Math.floor(q.x); if (!s[c]) { w[c] = Math.min(1.5, w[c] + 0.12); q.left--; any = 1; } else q.left--; }
    const soak = this.has('rafts') ? 0.0036 : 0.0012; for (let y = ND - 1; y >= 0; y--) for (let k = 0; k < W; k++) { const x = (this.t & 2) ? k : W - 1 - k, c = y * W + x; let v = w[c]; if (v <= 0) continue; if (s[c]) { w[c] = 0; continue; } if (y < ND - 1 && !s[c + W]) { const m = Math.min(v, Math.max(0, 1 - w[c + W])); w[c + W] += m; v -= m; } if (v > 0.004) { for (const e of [c - 1, c + 1]) if (!s[e] && e >= 0) { const m = (v - w[e]) * 0.3; if (m > 0) { w[e] += m; v -= m; } } if (v > 1 && y > 0 && !s[c - W]) { w[c - W] += v - 1; v = 1; } } v -= soak; w[c] = v > 0.002 ? v : 0; any += w[c]; }
    this.wetNow = any > 0 || this.springs.some((q) => q.left > 0); if (!this.wetNow) this.springs = [];
  }

  // ---------- saving
  save(): string {
    const pack = (a: Uint8Array) => { let s = '', n = 1; for (let k = 1; k <= a.length; k++) if (a[k] === a[k - 1] && k < a.length) n++; else { s += a[k - 1] + (n > 1 ? '.' + n.toString(36) : '') + ','; n = 1; } return s; }, wet: number[] = []; this.water.forEach((v, c) => { if (v > 0) wet.push(c, +v.toFixed(2)); });
    const tidy = (_k: string, v: unknown) => typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(2) : v; const { t, seed, ants, foes, sources, rooms, brood, markers, nectar, protein, scent, scentMax, dug, eggMix, focus, alarm, queen, red, traits, offer, picks, grown, best, rerolls, rain, storm, bird, springs, boss, over, endless, goal, raids, raidsBeaten, tally, next, ease, rank, epoch, classic, places, pale, claims, moment, told, truce, fast, slow, digs, warmth, thrift, bee, perk } = this;
    return JSON.stringify({ v: 1, land: this.land.id, t, seed, ants, foes, sources, rooms: rooms.map((q) => ({ ...q, cells: 0 })), brood, markers, nectar, protein, scent, scentMax, dug, eggMix, focus, alarm, queen, red, traits, offer, picks, grown, best, rerolls, rain, storm, bird, springs, boss, over, endless, goal, raids, raidsBeaten, tally, next, ease, rank, epoch, classic, places, pale, claims, moment, told, truce, fast, slow, digs, warmth, thrift, bee, perk, solid: pack(this.solid), plan: pack(this.plan), seen: pack(this.seen), found: this.ground.buried.map((b) => b.found), wet }, tidy);
  }
  static load(text: string): Colony | null {
    try { const d = JSON.parse(text), land = LANDS.find((l) => l.id === d.land); if (!land || d.v !== 1) return null; const c = new Colony(land, d.seed, true, d.rank ?? 1), un = (s: string, a: Uint8Array) => { let k = 0; for (const p of s.split(',')) if (p) { const [v, n] = p.split('.'), len = n ? parseInt(n, 36) : 1; a.fill(+v, k, k + len); k += len; } };
      un(d.solid, c.solid); un(d.plan, c.plan); un(d.seen, c.seen); for (let k = 0; k < d.wet.length; k += 2) c.water[d.wet[k]] = d.wet[k + 1]; c.wetNow = d.wet.length > 0 || d.springs.length > 0; d.found.forEach((f: boolean, k: number) => { if (c.ground.buried[k]) c.ground.buried[k].found = f; });
      for (const k of ['t', 'ants', 'foes', 'sources', 'brood', 'markers', 'nectar', 'protein', 'scent', 'scentMax', 'dug', 'eggMix', 'focus', 'alarm', 'queen', 'red', 'traits', 'offer', 'picks', 'grown', 'best', 'rerolls', 'rain', 'storm', 'bird', 'springs', 'boss', 'over', 'endless', 'goal', 'raids', 'raidsBeaten', 'tally', 'next', 'ease'] as const) (c as unknown as Record<string, unknown>)[k] = d[k];
      c.rooms = d.rooms.map((q: Room) => ({ ...q, cells: c.roomShape(q.kind, q.x, q.y) })); c.have = new Set(c.traits); c.rnd = dice(d.seed * 7 + d.t); for (const m of c.markers) m.place ??= MEADOW;
      if (d.places) for (const k of ['rank', 'epoch', 'classic', 'places', 'pale', 'claims', 'moment', 'told', 'truce', 'fast', 'slow', 'digs', 'warmth', 'thrift', 'bee', 'perk'] as const) (c as unknown as Record<string, unknown>)[k] = d[k];
      else { c.classic = true; c.epoch = Math.max(0, c.day - 6); setPlaces(c); setPale(c); } // A colony from before there were seasons: it wakes up on the first day of summer, and may still fly whenever it likes.
      return c; } catch { return null; }
  }
}
export { SOIL, STONE, ROOT };
export type { Place, Pale };
