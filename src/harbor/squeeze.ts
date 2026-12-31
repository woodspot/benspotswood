// Slow, careful driving in tight places: looks for a line past whatever is standing in the way, or backs up first if that is what it takes. It uses the real size of everything, so it does not wait for room that is already there.
import { clamp } from './data';
import type { Traffic } from './traffic';
import { PARK, hullOf } from './wreck';

export interface Pose { x: number; z: number; h: number }
/** A spot on the way: where it is, which way it runs, and how far along. */
export interface Dot extends Pose { s: number }
interface Box { x: number; z: number; s: number; c: number; L: number; W: number; vx: number; vz: number }
const FAR = 13, STEP = 0.6, PACE = 3, SIDES = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1, -3.1, 4, -4], wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** What to do: a line this far right of the usual one, or back up this far with the wheel held so. */
export type Move = { go: 'on'; side: number } | { go: 'back'; steer: number; far: number } | { go: 'wait' } | null;

export class Squeeze {
  private near: Box[] = []; private L = 2.4; private W = 1; private base = 2.8; /** Room to spare on every side. */ private spare = 0;
  constructor(private t: Traffic) {}
  private look(): void {
    const t = this.t, m = t.me, H = hullOf(m), l: Box[] = this.near = [], add = (x: number, z: number, h: number, L: number, W: number, v = 0) => { if (Math.abs(x - m.x) < 26 && Math.abs(z - m.z) < 26) l.push({ x, z, s: Math.sin(h), c: Math.cos(h), L, W, vx: Math.sin(h) * v, vz: Math.cos(h) * v }); }; this.L = H.nose; this.W = H.half + 0.08; this.base = H.base;
    for (const c of t.cars) if (c.doing !== 'gone') add(c.x, c.z, c.h, c.ride.type === 'truck' ? 3.35 : 2.4, c.ride.type === 'truck' ? 1.15 : 0.95, Math.abs(c.v) < 0.4 ? 0 : c.v); for (const [n, p] of t.city.lots(m.x, m.z, 26)) if (!t.city.broken.has(PARK + n)) add(p.x, p.z, p.a, 2.4, 0.95);
    for (const w of t.walkers) if (t.city.onRoad(w.x, w.z)) add(w.x, w.z, w.h, 0.5, 0.5, w.v); for (const b of t.blocks) for (const q of [-1, 1]) add(b.x + Math.cos(b.h) * 4.2 * q + Math.sin(b.h) * 3, b.z - Math.sin(b.h) * 4.2 * q + Math.cos(b.h) * 3, b.h + 1.25, 2.4, 0.95); if (t.parked) add(t.parked.x, t.parked.z, 0, 5, 3);
  }
  /** Whether the car would touch anything, standing like this after T seconds. */
  private hits(p: Pose, T: number, moving: boolean): boolean {
    const s = Math.sin(p.h), c = Math.cos(p.h), L = this.L + this.spare, W = this.W + this.spare; for (const b of this.near) { const still = !b.vx && !b.vz; if (!still && !moving) continue; const dx = b.x + b.vx * T - p.x, dz = b.z + b.vz * T - p.z; if (dx * dx + dz * dz > (L + b.L + 1.5) ** 2) continue; const C = Math.abs(s * b.s + c * b.c), S = Math.abs(s * b.c - c * b.s); if (Math.abs(dx * s + dz * c) < L + b.L * C + b.W * S && Math.abs(dz * s - dx * c) < W + b.W * C + b.L * S && Math.abs(dx * b.s + dz * b.c) < b.L + L * C + W * S && Math.abs(dz * b.s - dx * b.c) < b.W + W * C + L * S) return true; }
    const C = this.t.city, r = this.W - 0.12; for (const a of [this.L - r, 0, r - this.L]) if (C.bump({ x: p.x + s * a, z: p.z + c * a }, r)) return true; return false;
  }
  /** The wheel for a line beside the way, from a place on or near it. */
  steer(p: Pose, way: Dot[], at: number, side: number): number { const want = way[at].s + 4.6; let k = at; while (k < way.length - 1 && way[k].s < want) k++; const q = way[k], on = Math.max(0, want - q.s), s = Math.sin(q.h), c = Math.cos(q.h), x = q.x + s * on - c * side, z = q.z + c * on + s * side, d = Math.max(3, Math.hypot(x - p.x, z - p.z)), a = clamp(wrap(Math.atan2(x - p.x, z - p.z) - p.h), -1.5, 1.5); return clamp(-Math.atan(this.base * 2 * Math.sin(a) / d) / 0.54, -1, 1); }
  private roll(p: Pose, steer: number, d: number): void { p.h -= Math.tan(steer * 0.54) / this.base * d; p.x += Math.sin(p.h) * d; p.z += Math.cos(p.h) * d; }
  /** How far it gets along a line before touching something. */
  private run(from: Pose, wheel: number, way: Dot[], at: number, side: number, moving: boolean): number { const p = { ...from }, end = way[way.length - 1].s; let w = wheel; for (let s = 0; s < FAR; s += STEP) { while (at < way.length - 1 && Math.hypot(way[at + 1].x - p.x, way[at + 1].z - p.z) < Math.hypot(way[at].x - p.x, way[at].z - p.z)) at++; if (end - way[at].s < 1) return this.hits(p, s / PACE, moving) ? s : FAR; w += clamp(this.steer(p, way, at, side) - w, -0.5, 0.5); this.roll(p, w, STEP); if (!this.t.city.onRoad(p.x, p.z) && s > 4) return s; if (this.hits(p, s / PACE, moving)) return s; } return FAR; }
  private best(from: Pose, wheel: number, way: Dot[], at: number, was: number, moving = false): number | null { let best: number | null = null, top = 1e9; for (const o of SIDES) { const cost = Math.abs(o) + Math.abs(o - was) * 0.6; if (cost < top && this.run(from, wheel, way, at, o, moving) >= FAR) { top = cost; best = o; } } return best; }
  /** Decide, from where the car is now. `was` is the line it is on already. */
  plan(way: Dot[], at: number, was: number): Move {
    this.look(); /* With room to spare if there is any, and by a hand's width if not. */ this.spare = 0.32; const easy = this.think(way, at, was); if (easy?.go === 'on') return easy; this.spare = 0.06; const tight = this.think(way, at, was); return tight?.go === 'on' || !easy ? tight : easy;
  }
  private think(way: Dot[], at: number, was: number): Move {
    const m = this.t.me, side = this.best(m, m.steer, way, at, was); if (side !== null) { if (this.run(m, m.steer, way, at, side, true) >= 5) return { go: 'on', side }; const o = this.best(m, m.steer, way, at, was, true); return o === null ? { go: 'wait' } : { go: 'on', side: o }; }
    for (const far of [1.8, 3.6, 5.4, 7.2]) for (const steer of [0, 1, -1]) { const p = { x: m.x, z: m.z, h: m.h }; let ok = true; for (let d = 0; d < far && ok; d += STEP) { this.roll(p, steer, -STEP); ok = !this.hits(p, d / PACE, true); } if (!ok) continue; let k = at; while (k > 0 && Math.hypot(way[k - 1].x - p.x, way[k - 1].z - p.z) < Math.hypot(way[k].x - p.x, way[k].z - p.z)) k--; if (this.best(p, 0, way, k, was) !== null) return { go: 'back', steer, far }; } return null;
  }
}
