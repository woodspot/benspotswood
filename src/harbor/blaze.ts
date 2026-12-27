// How a fire behaves: it warms what is next to it, climbs faster than it creeps sideways, and gives way to water. No drawing here.
import { OUT, type Building } from './city';
import { clamp, type Rand } from './data';

/** One spot that can burn: a window, a patch of ground, or part of a car. */
export interface Cell { x: number; y: number; z: number; /** Which way it faces. Both 0 for something lying on the ground. */ nx: number; nz: number; on: 'wall' | 'ground' | 'car'; row: number; col: number; /** Heat, and what is left to burn. */ h: number; f: number; burn: boolean; wet: number; char: number; /** Fuel or cooking oil: water only spreads it, foam smothers it. */ oil: boolean; /** Seconds until it bursts out, for a room that is starved of air. 0 is not one of those. */ trap: number; cool: number }
export interface News { what: 'burst' | 'flare' | 'safe'; c: Cell }
const IGNITE = 0.5;

export class Blaze {
  t = 0; news: News[] = []; blown = 0; links: number[][] = []; /** Only once somebody is there do starved rooms start counting down. */ seen = false; private lulls = 0;
  constructor(public cells: Cell[], reach: number, private r: Rand, /** How much water it takes. */ private tough = 1) { cells.forEach((a) => this.links.push(cells.flatMap((b, k) => (a !== b && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < reach ? [k] : [])))); }
  step(dt: number, rain = false, pace = 1): void {
    this.t += dt; const add = this.cells.map(() => 0), d = dt * pace;
    this.cells.forEach((c, k) => {
      c.wet = Math.max(0, c.wet - 0.035 * dt); if (c.burn) { c.f = Math.max(0, c.f - d / 190); c.h += (Math.min(1, 0.35 + c.f * 1.6) - c.h) * Math.min(1, 0.22 * d); c.char = clamp(c.char + 0.016 * d); for (const n of this.links[k]) { const q = this.cells[n], up = q.y - c.y; add[n] += 0.027 * c.h * (up > 1 ? 1.75 : up < -1 ? 0.35 : 1) * (1 - q.wet) * (rain && c.on !== 'wall' ? 0.55 : 1); } }
      else if (!c.trap) c.h = Math.max(0, c.h - 0.012 * dt);
      if (c.trap > 0 && this.seen) { c.trap -= dt; if (c.trap <= 0) { c.trap = 0; this.burst(k); } }
    });
    this.cells.forEach((c, k) => { if (!c.trap) c.h = Math.min(1, c.h + add[k] * d); if (!c.burn && !c.trap && c.f > 0.04 && c.wet < 0.6 && (c.h > IGNITE || (c.h > 0.42 && c.wet < 0.2 && this.r() < 0.05 * dt))) { c.burn = true; c.h = Math.max(c.h, 0.5); } if (c.burn && (c.h < 0.14 || c.f <= 0)) c.burn = false; });
    this.lulls = Math.max(0, this.lulls - dt);
  }
  private burst(k: number): void { const c = this.cells[k]; this.blown++; c.burn = true; c.h = 1; c.wet = 0; for (const n of this.links[k]) { const q = this.cells[n]; q.wet = 0; if (q.f > 0.1) { q.h = Math.max(q.h, 0.75); q.burn = q.burn || !q.trap; } } this.news.push({ what: 'burst', c }); }
  /** Water or foam on one spot, with some of it splashing onto what is beside it. */
  douse(c: Cell, dt: number, foam: boolean, power = 1): void {
    const k = this.cells.indexOf(c), T = this.tough, hit = (q: Cell, p: number) => {
      if (q.trap > 0) { q.cool += dt * p; if (q.cool > 1.1) { q.trap = 0; q.h = 0.3; q.wet = 1; this.news.push({ what: 'safe', c: q }); } return; }
      if (q.oil && !foam && q.burn) { q.h = Math.min(1, q.h + 0.12 * dt * p); if (p === power) { for (const n of this.links[k]) this.cells[n].h = Math.min(1, this.cells[n].h + 0.09 * dt); if (!this.lulls) { this.lulls = 2.5; this.news.push({ what: 'flare', c: q }); } } return; }
      q.h = Math.max(0, q.h - (q.oil ? 0.75 : foam ? 0.5 : 0.62) * dt * p / T); q.wet = clamp(q.wet + (foam ? 0.8 : 0.5) * dt * p / T); }; hit(c, power); for (const n of this.links[k]) hit(this.cells[n], power * 0.22);
  }
  get burning(): number { return this.cells.reduce((s, c) => s + (c.burn ? 1 : 0), 0); }
  /** How much of it is alight, from 0 to 1. */
  get size(): number { return clamp(this.cells.reduce((s, c) => s + (c.burn ? 0.4 + c.h * 0.6 : 0), 0) / this.cells.length); }
  /** Not alight, but hot enough to start again. */
  get spots(): number { return this.cells.reduce((s, c) => s + (!c.burn && (c.trap > 0 || (c.h > 0.3 && c.f > 0.04)) ? 1 : 0), 0); }
  get out(): boolean { return !this.burning && !this.spots; }
  /** How much of the place is still in one piece. */
  get left(): number { return 1 - this.cells.reduce((s, c) => s + c.char, 0) / this.cells.length; }
  hottest(x: number, z: number, reach: number): number { return this.cells.reduce((s, c) => (c.burn ? Math.max(s, c.h * clamp(1 - Math.hypot(c.x - x, c.z - z, Math.max(0, c.y - 1.5)) / reach)) : s), 0); }
}

const cell = (x: number, y: number, z: number, nx: number, nz: number, on: Cell['on'], row = 0, col = 0): Cell => ({ x, y, z, nx, nz, on, row, col, h: 0, f: 1, burn: false, wet: 0, char: 0, oil: false, trap: 0, cool: 0 });
const light = (c: Cell): void => { c.burn = true; c.h = 0.75; };
/** The front of a building: where its windows are, in rows from the ground up. */
export function front(b: Building): { x: number; z: number; nx: number; nz: number; wide: number; cells: Cell[]; cols: number; rows: number; door: Cell } {
  const [nx, nz] = OUT[b.front], wide = nx ? b.d : b.w, x = b.x + nx * b.w / 2, z = b.z + nz * b.d / 2, tx = Math.abs(nz), tz = Math.abs(nx), shop = b.look === 'brick' || b.look === 'low' || b.look === 'tower' ? 4.2 : 0, ys: number[] = shop ? [2.1] : []; for (let k = 0; ys.length < 4; k++) { const y = shop + 3.3 * k + 1.75; if (y + 1.1 > b.h) break; ys.push(y); } if (!ys.length) ys.push(1.7);
  const cols = clamp(Math.round((wide - 1) / 3.2), 2, 5), cells: Cell[] = []; ys.forEach((y, row) => { for (let col = 0; col < cols; col++) { const u = (col - (cols - 1) / 2) * wide / cols; cells.push(cell(x + nx * 0.16 + tx * u, y + 0.14, z + nz * 0.16 + tz * u, nx, nz, 'wall', row, col)); } }); return { x, z, nx, nz, wide, cells, cols, rows: ys.length, door: cells[Math.floor(cols / 2)] };
}
/** A building on fire. `big` runs from 0 to 1. */
export function houseFire(b: Building, r: Rand, big: number, trap: boolean): Blaze {
  const F = front(b), l = F.cells, start = l[Math.floor(r() * F.cols) + (F.rows > 1 && r() < 0.5 ? F.cols : 0)]; light(start); const more = Math.min(Math.floor(l.length * 0.55), 1 + Math.round(big * 4)), by = l.filter((c) => c !== start).sort((a, c) => Math.hypot(a.x - start.x, a.y - start.y, a.z - start.z) - Math.hypot(c.x - start.x, c.y - start.y, c.z - start.z)); for (let k = 0; k < more; k++) light(by[k]); if (r() < 0.3) start.oil = true;
  if (trap) { const q = l.filter((c) => !c.burn && c !== F.door && (c.row > 0 || F.rows === 1)); if (q.length) { const c = q[Math.floor(r() * q.length)]; c.trap = 26 - big * 8; c.h = 0.7; } } return new Blaze(l, Math.max(4.4, F.wide / F.cols + 0.6), r, 2);
}
/** A car: the engine at the front, the seats, and the tank at the back that must not be left too long. */
export function carFire(c: { x: number; z: number; h: number }, len: number, r: Rand, small = false): Blaze { const s = Math.sin(c.h), k = Math.cos(c.h), at = (f: number, y: number) => cell(c.x + s * f, y, c.z + k * f, 0, 0, 'car'), l = [at(len * 0.36, 0.95), at(0, 1.25), at(-len * 0.36, 0.95)]; light(l[0]); l[0].oil = true; if (!small) { l[1].h = 0.4; l[2].trap = 34; l[2].h = 0.6; } return new Blaze(l, len * 0.5, r, small ? 2 : 3.2); }
/** Trash cans and boxes against a wall. */
export function binFire(x: number, z: number, nx: number, nz: number, r: Rand): Blaze { const tx = Math.abs(nz), tz = Math.abs(nx), l = [-1.3, 0, 1.3].map((u) => cell(x + tx * u, 0.75, z + tz * u, 0, 0, 'ground')); l.forEach(light); return new Blaze(l, 1.6, r, 2.6); }
/** Dry grass and brush, creeping over the ground. */
export function brushFire(x: number, z: number, r: Rand, ok: (x: number, z: number) => boolean): Blaze { const l: Cell[] = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i * 2.9 + (r() - 0.5) * 1.1, Z = z + j * 2.9 + (r() - 0.5) * 1.1; if (Math.abs(i) + Math.abs(j) < 4 && ok(X, Z)) { const c = cell(X, 0.3, Z, 0, 0, 'ground'); c.f = 0.8; l.push(c); } } const m = l.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)); for (const c of l) if (Math.hypot(c.x - m.x, c.z - m.z) < 4.6) light(c); return new Blaze(l, 4.2, r, 1.7); }
