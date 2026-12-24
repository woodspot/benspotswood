// Gridhaven: the whole town, with no drawing, so it can run by itself.
//
//  * Power and water travel along roads. Roads that touch form one network, and every plot within
//    two tiles of a road joins it. Separate networks share nothing until a road or bridge links them.
//  * Players mark plots; townsfolk fill them. A plot grows when its kind is in demand and its spot is good.
//  * One step is one day. Plots take turns, so a day is always cheap to run.
import {
  AVENUE, AVENUE_CAP, BUILDING, BUILDINGS, DAYS, EMPTY, H, HOLDS, HOMES, LANE, LANE_CAP, MAX_LEVEL, MEADOW, MUD, N, PRICE, RIDGE, SEA,
  SERVICES, STAGES, TRADE, W, WALL, YARDS, type Service, type ToolId,
} from './data';

export interface News { day: number; who: 'ledger' | 'works' | 'people' | 'harbor'; text: string; at?: number; bad?: boolean }
export interface Ledger { homes: number; trade: number; yards: number; roads: number; utilities: number; services: number; loan: number }
const SLICES = 10;
const DIRS = [1, -1, W, -W];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const isRoad = (k: number) => k === LANE || k === AVENUE;
export const isPlot = (k: number) => k >= HOMES && k <= YARDS;
export const xy = (i: number): [number, number] => [i % W, (i / W) | 0];
/** The tile next to i in one of the four directions, or -1 off the map. */
export function step(i: number, d: number): number {
  const x = i % W;
  if ((d === 1 && x === W - 1) || (d === -1 && x === 0)) return -1;
  const j = i + d;
  return j < 0 || j >= N ? -1 : j;
}

export class City {
  name = 'Gridhaven';
  seed = 1; rng = 1; day = 0; money = 14000; loan = 0;
  tax = { homes: 8, trade: 8, yards: 8 };
  fund = { roads: 100, utilities: 100, services: 100 };
  disasters = true; sandbox = false; scenario = ''; result: '' | 'won' | 'lost' = '';
  stage = 0; fog = 0; debtMonths = 0; quietUntil = 0;
  elev = new Uint8Array(N); wood = new Uint8Array(N); kind = new Uint8Array(N); lvl = new Uint8Array(N);
  type = new Uint8Array(N); own = new Int16Array(N).fill(-1); fire = new Uint8Array(N); flood = new Uint8Array(N);
  // Worked out from the above, so never saved.
  comp = new Int16Array(N).fill(-1); net = new Int16Array(N).fill(-1);
  powered = new Uint8Array(N); watered = new Uint8Array(N);
  traffic = new Float32Array(N); smoke = new Float32Array(N); value = new Float32Array(N); crime = new Float32Array(N);
  cover: Record<Service, Float32Array> = Object.fromEntries(SERVICES.map((s) => [s, new Float32Array(N)])) as Record<Service, Float32Array>;
  pop = 0; tradeJobs = 0; yardJobs = 0; happy = 60; exports = 0;
  demand = { homes: 0.5, trade: 0, yards: 0.3 };
  power = { have: 0, need: 0 }; water = { have: 0, need: 0 };
  ledger: Ledger = { homes: 0, trade: 0, yards: 0, roads: 0, utilities: 0, services: 0, loan: 0 };
  history: number[] = [];
  news: News[] = [];
  /** Tiles that look different since the last time the map was drawn. */
  dirty = new Set<number>();
  private netsOld = true;

  rand(): number {
    this.rng = (this.rng + 0x6d2b79f5) | 0;
    let t = Math.imul(this.rng ^ (this.rng >>> 15), 1 | this.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  get month(): number { return Math.floor(this.day / DAYS); }
  get jobs(): number { return this.tradeJobs + this.yardJobs; }
  tell(who: News['who'], text: string, bad = false, at?: number): void {
    this.news.unshift({ day: this.day, who, text, bad, at });
    if (this.news.length > 40) this.news.length = 40;
  }
  touch(i: number): void {
    this.dirty.add(i);
    for (const d of DIRS) { const j = step(i, d); if (j >= 0) this.dirty.add(j); }
  }

  // ── Building ─────────────────────────────────────────────────
  touchesSea(i: number, size: number): boolean {
    const [x, y] = xy(i);
    for (let a = 0; a < size; a++) for (const [px, py] of [[x + a, y - 1], [x + a, y + size], [x - 1, y + a], [x + size, y + a]])
      if (px >= 0 && py >= 0 && px < W && py < H && this.elev[py * W + px] === SEA) return true;
    return false;
  }
  footprint(i: number, size: number): number[] | null {
    const [x, y] = xy(i);
    if (x + size > W || y + size > H) return null;
    const out: number[] = [];
    for (let b = 0; b < size; b++) for (let a = 0; a < size; a++) out.push(i + b * W + a);
    return out;
  }
  /** What a tool would cost here, or why it cannot be used. A cost of -1 with no reason means nothing would change. */
  check(tool: ToolId, i: number): { cost: number; why?: string } {
    const k = this.kind[i], e = this.elev[i];
    const no = (why?: string) => ({ cost: -1, why });
    if (tool === 'pan' || tool === 'ask') return no();
    if (tool === 'clear') return k !== EMPTY ? { cost: PRICE.clear * (k === BUILDING ? 5 : 1) } : this.wood[i] ? { cost: PRICE.clear } : no();
    if (this.fire[i]) return no('That is on fire');
    if (tool === 'lane' || tool === 'avenue') {
      const want = tool === 'lane' ? LANE : AVENUE;
      if (k === want || (k === AVENUE && want === LANE)) return no();
      if (k !== EMPTY && k !== LANE && !(isPlot(k) && this.lvl[i] === 0)) return no('Clear this first');
      return { cost: PRICE[tool] * (e === SEA ? 5 : e === MUD ? 1.5 : 1) };
    }
    if (tool === 'homes' || tool === 'trade' || tool === 'yards') {
      const want = tool === 'homes' ? HOMES : tool === 'trade' ? TRADE : YARDS;
      if (e === SEA) return no('Plots need dry land');
      if (k === want) return no();
      if (k !== EMPTY && !(isPlot(k) && this.lvl[i] === 0)) return no('Clear this first');
      return { cost: PRICE[tool] * (e === MUD ? 2 : 1) };
    }
    if (tool === 'wall') return e === SEA ? no('Sea walls stand on land') : k === WALL ? no() : k !== EMPTY ? no('Clear this first') : { cost: PRICE.wall };
    const b = BUILDINGS[+tool.slice(1)]!;
    const tiles = this.footprint(i, b.size);
    if (!tiles) return no('Too close to the edge');
    if (tiles.some((t) => this.elev[t] === SEA)) return no('This needs dry land');
    if (tiles.some((t) => this.kind[t] !== EMPTY && !(isPlot(this.kind[t]) && this.lvl[t] === 0))) return no('Something is in the way');
    if (b.shore && !this.touchesSea(i, b.size)) return no('This must touch the water');
    return { cost: b.cost };
  }
  /** Use a tool on one tile. Returns false when nothing was built. */
  apply(tool: ToolId, i: number): boolean {
    const { cost } = this.check(tool, i);
    if (cost < 0 || (!this.sandbox && this.money < cost)) return false;
    if (!this.sandbox) this.money -= cost;
    if (tool === 'clear') { this.wood[i] = 0; this.raze(i); return true; }
    this.netsOld = true;
    const put = (t: number, kind: number) => { this.kind[t] = kind; this.lvl[t] = 0; this.wood[t] = 0; this.touch(t); };
    if (tool === 'lane') put(i, LANE);
    else if (tool === 'avenue') put(i, AVENUE);
    else if (tool === 'homes') put(i, HOMES);
    else if (tool === 'trade') put(i, TRADE);
    else if (tool === 'yards') put(i, YARDS);
    else if (tool === 'wall') put(i, WALL);
    else {
      const n = +tool.slice(1);
      for (const t of this.footprint(i, BUILDINGS[n]!.size)!) { put(t, BUILDING); this.type[t] = n; this.own[t] = i; }
    }
    return true;
  }
  raze(i: number): void {
    const o = this.own[i];
    const tiles = o >= 0 ? this.footprint(o, BUILDINGS[this.type[i]]!.size)! : [i];
    for (const t of tiles) { this.kind[t] = EMPTY; this.lvl[t] = 0; this.type[t] = 0; this.own[t] = -1; this.fire[t] = 0; this.touch(t); }
    this.netsOld = true;
  }
  setLevel(i: number, l: number): void {
    l = clamp(l, 0, MAX_LEVEL);
    if (l !== this.lvl[i]) { this.lvl[i] = l; this.dirty.add(i); }
  }

  // ── Networks, power and water ────────────────────────────────
  private networks(): void {
    this.netsOld = false;
    this.comp.fill(-1); this.net.fill(-1);
    let id = 0;
    const stack: number[] = [];
    for (let s = 0; s < N; s++) {
      if (!isRoad(this.kind[s]) || this.comp[s] >= 0) continue;
      stack.push(s); this.comp[s] = id;
      while (stack.length) {
        const i = stack.pop()!;
        for (const d of DIRS) { const j = step(i, d); if (j >= 0 && this.comp[j] < 0 && isRoad(this.kind[j])) { this.comp[j] = id; stack.push(j); } }
      }
      id++;
    }
    for (let i = 0; i < N; i++) if (isPlot(this.kind[i]) || this.kind[i] === BUILDING) { const r = this.roadNear(i); if (r >= 0) this.net[i] = this.comp[r]; }
    // A big building joins if any part of it reaches a road.
    for (let i = 0; i < N; i++) if (this.own[i] === i) {
      const t = this.footprint(i, BUILDINGS[this.type[i]]!.size)!;
      const n = Math.max(...t.map((j) => this.net[j]));
      for (const j of t) this.net[j] = n;
    }
  }
  /** The closest road within two tiles, or -1. */
  roadNear(i: number): number {
    const [x, y] = xy(i);
    let far = -1;
    for (const [a, b] of NEAR) {
      const px = x + a, py = y + b;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const j = py * W + px;
      if (isRoad(this.kind[j])) { if (Math.abs(a) + Math.abs(b) === 1) return j; if (far < 0) far = j; }
    }
    return far;
  }
  private utilities(): void {
    const have = new Map<number, [number, number]>(), need = new Map<number, [number, number]>();
    const add = (m: Map<number, [number, number]>, n: number, p: number, w: number) => { const v = m.get(n) ?? [0, 0]; v[0] += p; v[1] += w; m.set(n, v); };
    this.power = { have: 0, need: 0 }; this.water = { have: 0, need: 0 }; this.exports = 0;
    const f = clamp(this.fund.utilities / 100, 0, 1.1);
    for (let i = 0; i < N; i++) {
      const n = this.net[i];
      if (isPlot(this.kind[i])) {
        const u = HOLDS[this.kind[i]][Math.max(1, this.lvl[i])];
        if (n >= 0) add(need, n, u * (this.kind[i] === YARDS ? 0.8 : 0.45), u * 0.45);
      } else if (this.own[i] === i) {
        const b = BUILDINGS[this.type[i]]!;
        if (this.flood[i] || this.fire[i] || n < 0) continue;
        const p = (b.power ?? 0) * f * (b.mark === 'sails' && this.elev[i] === RIDGE ? 1.5 : 1), w = (b.water ?? 0) * f;
        add(have, n, p, w);
        if (!b.power && !b.water) add(need, n, 12 * b.size, 6 * b.size);
        if (b.export && !this.fog) this.exports += b.export;
      }
    }
    for (const [, v] of have) { this.power.have += v[0]; this.water.have += v[1]; }
    for (const [, v] of need) { this.power.need += v[0]; this.water.need += v[1]; }
    for (let i = 0; i < N; i++) {
      const n = this.net[i];
      if (n < 0) { this.powered[i] = this.watered[i] = 0; continue; }
      const h = have.get(n) ?? [0, 0], q = need.get(n) ?? [0, 0];
      // When there is not enough to go round, the same plots go short each day.
      const luck = ((Math.imul(i + 7, 2654435761) >>> 0) % 1000) / 1000;
      this.powered[i] = h[0] > 0 && luck < h[0] / Math.max(1, q[0]) ? 1 : 0;
      this.watered[i] = h[1] > 0 && (1 - luck) < h[1] / Math.max(1, q[1]) + 0.0001 ? 1 : 0;
    }
  }

  // ── Traffic, smoke, services, crime and land value ───────────
  private trafficFlow(): void {
    const dist = new Int16Array(N).fill(-1);
    const order: number[] = [];
    for (let i = 0; i < N; i++) if ((this.kind[i] === TRADE || this.kind[i] === YARDS) && this.lvl[i]) {
      const r = this.roadNear(i);
      if (r >= 0 && dist[r] < 0) { dist[r] = 0; order.push(r); }
    }
    for (let q = 0; q < order.length; q++) for (const d of DIRS) {
      const j = step(order[q], d);
      if (j >= 0 && dist[j] < 0 && isRoad(this.kind[j])) { dist[j] = dist[order[q]] + 1; order.push(j); }
    }
    const load = new Float32Array(N);
    for (let i = 0; i < N; i++) if (isPlot(this.kind[i]) && this.lvl[i]) {
      const r = this.roadNear(i);
      if (r >= 0) load[r] += HOLDS[this.kind[i]][this.lvl[i]] * (this.kind[i] === HOMES ? 0.5 : 0.35);
    }
    // Everyone heads downhill toward work, sharing out over equally short ways; the farthest roads first.
    for (let q = order.length - 1; q >= 0; q--) {
      const i = order[q];
      if (dist[i] <= 0) continue;
      let room = 0;
      for (const d of DIRS) { const j = step(i, d); if (j >= 0 && dist[j] === dist[i] - 1) room += this.kind[j] === AVENUE ? 4 : 1; }
      for (const d of DIRS) { const j = step(i, d); if (j >= 0 && dist[j] === dist[i] - 1) load[j] += load[i] * 0.93 * (this.kind[j] === AVENUE ? 4 : 1) / room; }
    }
    const f = clamp(this.fund.roads / 100, 0.4, 1.1);
    for (let i = 0; i < N; i++) this.traffic[i] = isRoad(this.kind[i]) ? load[i] / ((this.kind[i] === AVENUE ? AVENUE_CAP : LANE_CAP) * f) : 0;
  }
  private fields(): void {
    const src = new Float32Array(N);
    const f = clamp(this.fund.services / 100, 0, 1.2);
    for (const s of SERVICES) this.cover[s].fill(0);
    for (let i = 0; i < N; i++) {
      const k = this.kind[i];
      if (k === YARDS) src[i] = this.lvl[i] * 7 * (1 - this.cover.school[i] * 0.3);
      else if (isRoad(k)) src[i] = Math.min(9, this.traffic[i] * 6);
      else if (this.own[i] === i) {
        const b = BUILDINGS[this.type[i]]!;
        if (b.smoke) src[i] = b.smoke;
        if (b.service && this.net[i] >= 0 && !this.flood[i] && !this.fire[i]) {
          const pull = b.strength! * f * (this.powered[i] || b.size === 1 && b.service === 'joy' ? 1 : 0.4), [x, y] = xy(i), r = b.reach!, c = this.cover[b.service];
          for (let py = Math.max(0, y - r); py <= Math.min(H - 1, y + r); py++) for (let px = Math.max(0, x - r); px <= Math.min(W - 1, x + r); px++) {
            const d = Math.hypot(px - x, py - y);
            if (d <= r) { const j = py * W + px; c[j] = Math.min(1.2, c[j] + pull * Math.min(1, 1.5 * (1 - d / (r + 1)))); }
          }
        }
      }
      if (this.wood[i]) src[i] -= 2;
    }
    let a = src;
    for (let n = 0; n < 4; n++) {
      const b = new Float32Array(N);
      for (let i = 0; i < N; i++) { let t = a[i] * 2; for (const d of DIRS) { const j = step(i, d); if (j >= 0) t += a[j]; } b[i] = t / 6; }
      a = b;
    }
    for (let i = 0; i < N; i++) {
      this.smoke[i] = clamp(this.smoke[i] * 0.6 + a[i] * 3.2 * 0.4, 0, 100);
      const k = this.kind[i], [x, y] = xy(i);
      let near = 0;
      for (let d = 1; d <= 3 && !near; d++) if ((x >= d && this.elev[i - d] === SEA) || (x + d < W && this.elev[i + d] === SEA) || (y >= d && this.elev[i - d * W] === SEA) || (y + d < H && this.elev[i + d * W] === SEA)) near = 1;
      const crowd = isPlot(k) ? this.lvl[i] * 11 : 0;
      this.crime[i] = clamp(crowd + (k === TRADE ? 8 : 0) + (50 - this.happy) * 0.4 - this.cover.watch[i] * 48 + 6, 0, 100);
      const c = this.cover;
      this.value[i] = clamp([0, 22, 34, 44][this.elev[i]] + near * 9 + this.wood[i] * 5 + c.joy[i] * 20 + c.school[i] * 11 + c.health[i] * 11 + c.watch[i] * 5 + c.fire[i] * 4
        - this.smoke[i] * 0.6 - this.crime[i] * 0.3 - (this.flood[i] ? 20 : 0) + Math.min(12, this.pop / 1200), 0, 100);
    }
  }

  // ── Growth ───────────────────────────────────────────────────
  /** How good a plot's spot is for what it is, roughly -1 to 1. */
  spot(i: number): number {
    const k = this.kind[i], r = this.roadNear(i), jam = r >= 0 ? Math.max(0, this.traffic[r] - 0.9) : 0;
    if (k === HOMES) return (this.value[i] - 34) / 60 - this.smoke[i] / 70 - jam * 0.25;
    if (k === TRADE) return (this.value[i] - 34) / 80 - this.crime[i] / 160 - jam * 0.2 + (r >= 0 ? Math.min(0.15, this.traffic[r] * 0.2) : 0);
    return 0.12 - jam * 0.35 + (this.elev[i] === RIDGE ? -0.05 : 0.05);
  }
  /** The tallest a plot can be where it stands. */
  cap(i: number): number {
    if (!this.powered[i]) return 0;
    if (!this.watered[i]) return 1;
    const k = this.kind[i], c = this.cover;
    if (k === YARDS) return c.fire[i] > 0.15 ? 5 : 3;
    let cap = clamp(1 + Math.floor((this.value[i] - 12) / 13), 1, 5);
    if (k === HOMES && c.health[i] < 0.15) cap = Math.min(cap, 4);
    if (c.school[i] < 0.1 && cap > 3) cap = 3;
    return cap;
  }
  /** In plain words, what is holding a plot back. */
  wants(i: number): string[] {
    const out: string[] = [], k = this.kind[i], c = this.cover;
    if (k === BUILDING) {
      if (this.net[i] < 0) out.push('No road within two tiles, so it is doing nothing');
      if (this.flood[i]) out.push('Flooded: closed for now');
      else if (this.net[i] >= 0 && !this.powered[i] && !BUILDINGS[this.type[i]]!.power) out.push('No power: working at less than half strength');
      return out;
    }
    if (!isPlot(k)) return out;
    if (this.net[i] < 0) return ['No road within two tiles'];
    if (this.flood[i]) out.push('Flooded: drying out');
    if (!this.powered[i]) out.push(this.power.have < this.power.need ? 'No power: the town needs more' : 'No power: this road is cut off from the supply');
    if (!this.watered[i]) out.push(this.water.have < this.water.need ? 'No water: the town needs more' : 'No water: this road is cut off from the supply');
    const r = this.roadNear(i);
    if (r >= 0 && this.traffic[r] > 1) out.push('The road here is jammed: widen it to an avenue or open another way');
    if (k === HOMES && this.smoke[i] > 22) out.push('Too smoky to live here happily');
    if (k !== YARDS && this.crime[i] > 38) out.push('Crime is putting people off: add a watch house');
    if (this.lvl[i] >= this.cap(i) && this.cap(i) < MAX_LEVEL && this.powered[i] && this.watered[i]) {
      if (k === YARDS) out.push('Needs a bucket house nearby to grow taller');
      else if (c.school[i] < 0.1) out.push('Needs a schoolhouse nearby to grow taller');
      else if (k === HOMES && c.health[i] < 0.15) out.push('Needs an infirmary nearby to grow taller');
      else out.push('Needs higher land value: gardens and services help');
    }
    const want = k === HOMES ? this.demand.homes : k === TRADE ? this.demand.trade : this.demand.yards;
    if (want <= 0) out.push(k === HOMES ? 'No one is looking for homes: add jobs or cut the homes tax' : k === TRADE ? 'Not enough customers yet: add homes' : 'Yards have no buyers: add homes or a trading quay');
    return out;
  }
  private grow(i: number): void {
    const k = this.kind[i];
    if (!isPlot(k) || this.fire[i] || this.flood[i]) return;
    const l = this.lvl[i];
    if (this.net[i] < 0) { if (l && this.rand() < 0.25) this.setLevel(i, l - 1); return; }
    const want = k === HOMES ? this.demand.homes : k === TRADE ? this.demand.trade : this.demand.yards;
    const cap = this.cap(i), score = want * 0.7 + this.spot(i) * 0.6;
    if (l > cap) { if (this.rand() < 0.14) this.setLevel(i, l - 1); }
    else if (score > 0.05 && want > 0 && l < cap) { if (this.rand() < Math.min(0.2, score * (l === 0 ? 0.35 : 0.13))) this.setLevel(i, l + 1); }
    else if (score < -0.2 && l) { if (this.rand() < Math.min(0.3, -score * 0.3)) this.setLevel(i, l - 1); }
  }
  private count(): void {
    let pop = 0, t = 0, y = 0, mood = 0;
    for (let i = 0; i < N; i++) {
      const l = this.lvl[i]; if (!l) continue;
      const k = this.kind[i], n = HOLDS[k][l];
      if (k === HOMES) {
        pop += n;
        const r = this.roadNear(i), c = this.cover;
        mood += n * clamp(46 + this.value[i] * 0.35 - this.smoke[i] * 0.45 - this.crime[i] * 0.3 + (c.health[i] + c.school[i] + c.joy[i]) * 7 - (r >= 0 ? Math.max(0, this.traffic[r] - 0.8) * 12 : 0) - (this.watered[i] ? 0 : 20) - (this.powered[i] ? 0 : 20) + (8 - this.tax.homes) * 2.4, 0, 100);
      } else if (k === TRADE) t += n; else y += n;
    }
    this.pop = pop; this.tradeJobs = t; this.yardJobs = y;
    const workers = pop * 0.5, jobs = t + y;
    const idle = workers > 60 ? clamp((workers - jobs) / workers, 0, 1) : 0;
    const target = pop ? mood / pop - idle * 40 : 60;
    this.happy += (clamp(target, 0, 100) - this.happy) * 0.08;
    const taxed = (r: number) => (8 - r) / 11;
    this.demand.homes = clamp((jobs + 70 - workers) / (workers + 70) + taxed(this.tax.homes) + (this.happy - 50) / 90, -1, 1);
    this.demand.trade = clamp((pop * 0.23 + 6 - t) / (t + 25) + taxed(this.tax.trade) - (this.fog ? 0.3 : 0), -1, 1);
    this.demand.yards = clamp((pop * 0.25 + 60 + this.exports - y) / (y + 60) + taxed(this.tax.yards), -1, 1);
  }

  // ── Money ────────────────────────────────────────────────────
  budget(): Ledger {
    let lanes = 0, util = 0, serv = 0;
    for (let i = 0; i < N; i++) {
      if (isRoad(this.kind[i])) lanes += (this.kind[i] === AVENUE ? 1.3 : 0.45) * (this.elev[i] === SEA ? 3 : 1);
      else if (this.kind[i] === WALL) lanes += 0.4;
      else if (this.own[i] === i) { const b = BUILDINGS[this.type[i]]!; if (b.power || b.water) util += b.upkeep; else serv += b.upkeep; }
    }
    return {
      homes: this.pop * this.tax.homes * 0.045, trade: this.tradeJobs * this.tax.trade * 0.058 * (this.fog ? 0.5 : 1), yards: this.yardJobs * this.tax.yards * 0.052,
      roads: -lanes * this.fund.roads / 100, utilities: -util * this.fund.utilities / 100, services: -serv * this.fund.services / 100,
      loan: this.loan > 0 ? -Math.min(this.loan, 250) - this.loan * 0.005 : 0,
    };
  }
  net$(): number { const l = this.ledger; return l.homes + l.trade + l.yards + l.roads + l.utilities + l.services + l.loan; }
  borrow(): boolean {
    if (this.loan > 5000) return false;
    this.loan += 5000; this.money += 5000; return true;
  }
  private monthEnd(): void {
    this.ledger = this.budget();
    if (!this.sandbox) this.money += this.net$();
    if (this.loan > 0) this.loan = Math.max(0, this.loan - 250);
    this.history.push(this.pop); if (this.history.length > 240) this.history.shift();
    if (this.money < 0 && !this.sandbox) {
      this.debtMonths++;
      if (this.debtMonths === 1) this.tell('ledger', 'We are in debt. Raise taxes, trim funding or take a loan before the bank steps in.', true);
      if (this.debtMonths === 6) this.tell('ledger', 'Six months of debt. In six more the bank takes the town.', true);
      if (this.debtMonths >= 12 && !this.result) { this.result = 'lost'; this.tell('ledger', 'The bank has taken over the town.', true); }
    } else this.debtMonths = 0;
    while (this.stage + 1 < STAGES.length && this.pop >= STAGES[this.stage + 1][0]) {
      this.stage++;
      const [, name, gift] = STAGES[this.stage];
      this.money += gift;
      this.tell('harbor', `We have grown into a ${name.toLowerCase()}! The delta towns send a gift of ${gift.toLocaleString('en-US')} crowns.`);
    }
    if (this.month % 3 === 0) this.advise();
    if (this.disasters && this.day > this.quietUntil && this.pop > 700) {
      const r = this.rand();
      if (r < 0.014) this.surge(2 + Math.floor(this.rand() * 3));
      else if (r < 0.032) this.seaFog();
      else if (r < 0.041) this.sink();
    }
  }
  private advise(): void {
    if (this.power.need > this.power.have * 0.95 && this.pop) this.tell('works', 'Power is running short. Add a tide mill, wind sails or a peat burner.', true);
    else if (this.water.need > this.water.have * 0.95 && this.pop) this.tell('works', 'Water is running short. Add a spring pump or a waterworks.', true);
    else if (this.net$() < 0 && this.money < 4000 && !this.sandbox) this.tell('ledger', `We lose ${Math.round(-this.net$())} crowns a month. The ledger shows where it goes.`, true);
    else {
      let jam = -1, worst = 1.15, crimeAt = -1, high = 45, smoky = -1, soot = 32;
      for (let i = 0; i < N; i++) {
        if (this.traffic[i] > worst) { worst = this.traffic[i]; jam = i; }
        if (this.lvl[i] && this.crime[i] > high) { high = this.crime[i]; crimeAt = i; }
        if (this.kind[i] === HOMES && this.lvl[i] && this.smoke[i] > soot) { soot = this.smoke[i]; smoky = i; }
      }
      if (jam >= 0) this.tell('works', 'This road is jammed. Widen it to an avenue or open a second way through.', true, jam);
      else if (smoky >= 0) this.tell('people', 'Families here are breathing smoke. Move the source, or plant gardens between.', true, smoky);
      else if (crimeAt >= 0) this.tell('people', 'People feel unsafe here after dark. A watch house would help.', true, crimeAt);
      else if (this.demand.homes > 0.35) this.tell('people', 'More families want to move here. Mark out some homes.');
      else if (this.demand.yards > 0.35) this.tell('ledger', 'Merchants are asking for more yards.');
      else if (this.demand.trade > 0.35) this.tell('ledger', 'Shoppers have nowhere to spend. Mark out some trade plots.');
    }
  }

  // ── Trouble ──────────────────────────────────────────────────
  private hurt(i: number, by: number, days: number): void {
    if (isPlot(this.kind[i])) this.setLevel(i, Math.max(0, this.lvl[i] - by));
    this.flood[i] = Math.max(this.flood[i], days); this.dirty.add(i);
  }
  /** The sea comes up over low ground. Ridges and sea walls stop it. */
  surge(reach: number): void {
    const dist = new Int16Array(N).fill(-1); const q: number[] = [];
    for (let i = 0; i < N; i++) if (this.elev[i] === SEA) { dist[i] = 0; q.push(i); }
    let hit = 0, at = -1;
    for (let n = 0; n < q.length; n++) {
      const i = q[n]; if (dist[i] >= reach) continue;
      for (const d of DIRS) {
        const j = step(i, d);
        if (j < 0 || dist[j] >= 0 || this.elev[j] === RIDGE || this.kind[j] === WALL) continue;
        dist[j] = dist[i] + 1; q.push(j);
        if (this.lvl[j] || this.kind[j] === BUILDING) { hit++; at = j; }
        this.hurt(j, this.elev[j] === MUD ? 2 : 1, 12 + Math.floor(this.rand() * 14));
      }
    }
    this.quietUntil = this.day + DAYS * 10;
    this.tell('harbor', hit ? `A storm surge has flooded ${hit} built tiles. Sea walls and ridges held it back elsewhere.` : 'A storm surge came and went without harm.', hit > 0, at);
  }
  seaFog(): void {
    this.fog = 28; this.quietUntil = this.day + DAYS * 6;
    this.tell('harbor', 'Thick sea fog. No ships at the quays, and shops are quiet until it lifts.', true);
  }
  sink(): void {
    const c: number[] = [];
    for (let i = 0; i < N; i++) if (this.lvl[i] && this.elev[i] === MEADOW) c.push(i);
    if (!c.length) return;
    const at = c[Math.floor(this.rand() * c.length)], [x, y] = xy(at);
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      const px = x + a, py = y + b, j = py * W + px;
      if (px < 0 || py < 0 || px >= W || py >= H || a * a + b * b > 5 || this.elev[j] !== MEADOW) continue;
      this.elev[j] = MUD; this.hurt(j, 2, 10); this.touch(j);
    }
    this.quietUntil = this.day + DAYS * 8;
    this.tell('harbor', 'The ground has sunk here. It is mudflat now, and floods easily.', true, at);
  }
  ignite(i: number): void { this.fire[i] = 1; this.dirty.add(i); this.tell('harbor', 'Fire! The nearest bucket house is on its way.', true, i); }
  private burn(): void {
    if (this.disasters && this.pop > 300 && this.rand() < 0.02) {
      const i = Math.floor(this.rand() * N);
      const risk = this.lvl[i] * (this.kind[i] === YARDS ? 0.2 : 0.12) * (1.15 - Math.min(1.1, this.cover.fire[i]));
      if (this.rand() < risk) this.ignite(i);
    }
    for (let i = 0; i < N; i++) {
      if (this.flood[i]) { this.flood[i]--; if (!this.flood[i]) this.dirty.add(i); }
      if (!this.fire[i]) continue;
      if (this.rand() < 0.06 + this.cover.fire[i] * 0.45) { this.fire[i] = 0; this.dirty.add(i); continue; }
      if (++this.fire[i] > 9) { if (this.kind[i] === BUILDING) this.raze(i); else { this.fire[i] = 0; this.setLevel(i, 0); this.dirty.add(i); } continue; }
      if (this.rand() < 0.16) {
        const j = step(i, DIRS[Math.floor(this.rand() * 4)]);
        if (j >= 0 && !this.fire[j] && !this.flood[j] && (this.lvl[j] || (this.kind[j] === BUILDING && this.type[j] !== 10))) { this.fire[j] = 1; this.dirty.add(j); }
      }
    }
  }

  /** Bring everything worked-out up to date without passing time. */
  refresh(): void { this.networks(); this.utilities(); this.trafficFlow(); this.fields(); this.count(); this.ledger = this.budget(); }
  tick(): void {
    if (this.result === 'lost') return;
    this.day++;
    if (this.netsOld) this.networks();
    this.utilities();
    if (this.day % 5 === 0) this.trafficFlow();
    if (this.day % 5 === 2) this.fields();
    for (let i = this.day % SLICES; i < N; i += SLICES) this.grow(i);
    this.burn();
    if (this.fog) this.fog--;
    this.count();
    if (this.day % DAYS === 0) this.monthEnd();
  }

  // ── Saving ───────────────────────────────────────────────────
  save(): string {
    const pack = (a: ArrayLike<number>) => Array.from(a, (v) => String.fromCharCode(48 + v)).join('');
    const c = this;
    return JSON.stringify({
      v: 1, name: c.name, seed: c.seed, rng: c.rng, day: c.day, money: Math.round(c.money), loan: c.loan, tax: c.tax, fund: c.fund, disasters: c.disasters, sandbox: c.sandbox,
      scenario: c.scenario, result: c.result, stage: c.stage, fog: c.fog, debtMonths: c.debtMonths, quietUntil: c.quietUntil, happy: c.happy, history: c.history, news: c.news.slice(0, 15),
      elev: pack(c.elev), wood: pack(c.wood), kind: pack(c.kind), lvl: pack(c.lvl), type: pack(c.type), fire: pack(c.fire), flood: pack(c.flood),
      own: Array.from(c.own).flatMap((o, i) => (o === i ? [i] : [])),
    });
  }
  static load(text: string): City {
    const s = JSON.parse(text), c = new City();
    if (s.v !== 1) throw new Error('This save is from a newer version of Gridhaven');
    for (const k of ['name', 'seed', 'rng', 'day', 'money', 'loan', 'tax', 'fund', 'disasters', 'sandbox', 'scenario', 'result', 'stage', 'fog', 'debtMonths', 'quietUntil', 'happy', 'history', 'news'] as const)
      if (s[k] !== undefined) (c as unknown as Record<string, unknown>)[k] = s[k];
    for (const k of ['elev', 'wood', 'kind', 'lvl', 'type', 'fire', 'flood'] as const) if (s[k]) for (let i = 0; i < N; i++) c[k][i] = s[k].charCodeAt(i) - 48;
    for (const o of s.own as number[]) for (const t of c.footprint(o, BUILDINGS[c.type[o]]!.size)!) c.own[t] = o;
    for (let n = 0; n < 3; n++) c.refresh();
    return c;
  }
}
const NEAR: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]];

// ── The delta ──────────────────────────────────────────────────
/** A new map: channels wander down from the north and fan out into the sea, between mudflats, meadow and ridges. */
export function newCity(seed: number): City {
  const c = new City(); c.seed = seed; c.rng = seed | 0;
  const grid = Array.from({ length: 400 }, () => c.rand());
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const a = Math.floor(x), b = Math.floor(y), u = smooth(x - a), v = smooth(y - b);
    const g = (p: number, q: number) => grid[((q % 20 + 20) % 20) * 20 + ((p % 20 + 20) % 20)];
    return (g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - v) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * v;
  };
  const height = (x: number, y: number) => noise(x / 13, y / 13) * 0.65 + noise(x / 5 + 7, y / 5 + 3) * 0.35;
  const wet = new Float32Array(N).fill(99);
  const run = (x: number, y: number, lean: number, wide: number) => {
    let dx = lean;
    while (y < H + 2) {
      for (let b = -7; b <= 7; b++) for (let a = -7; a <= 7; a++) {
        const px = Math.round(x) + a, py = Math.round(y) + b;
        if (px >= 0 && py >= 0 && px < W && py < H) { const i = py * W + px; wet[i] = Math.min(wet[i], Math.hypot(px - x, py - y) - wide); }
      }
      dx = clamp(dx + (c.rand() - 0.5) * 0.5 + (lean - dx) * 0.12, -1.3, 1.3); x += dx; y += 0.8;
    }
  };
  const mouth = W * (0.35 + c.rand() * 0.3);
  run(mouth, -2, -0.45 - c.rand() * 0.25, 1.7);
  run(mouth, 6, 0.45 + c.rand() * 0.3, 1.5);
  if (c.rand() < 0.6) run(mouth, 26, 0, 1);
  for (let i = 0; i < N; i++) {
    const [x, y] = xy(i), h = height(x, y), coast = H - 6 - noise(x / 7, 4) * 7;
    const w = Math.min(wet[i], coast - y);
    c.elev[i] = w <= 0 ? SEA : w < 1.2 + h * 1.6 && h < 0.62 ? MUD : h > 0.6 && w > 2.5 ? RIDGE : MEADOW;
    if (c.elev[i] >= MEADOW && noise(x / 4 + 9, y / 4) > 0.66 && c.rand() < 0.75) c.wood[i] = 1;
  }
  c.rng = (seed * 7919) | 0;
  c.refresh();
  return c;
}
