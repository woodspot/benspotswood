// Steering help. "Lane" holds a lane and lets go when something is in it. "Auto" looks a few seconds ahead, steers round whatever is in the way, and brakes when there is no way round.
import type { City } from './city';
import { clamp } from './data';
import type { Car, Traffic } from './traffic';
import { PARK, hullOf } from './wreck';

export type Help = '0' | '1' | '2';
/** Something on the road, seen from the way the road runs: ahead, to the right, its speeds that way, and half its size. */
interface Thing { f: number; l: number; vf: number; vl: number; hl: number; hw: number }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a)), QUARTER = Math.PI / 2;
export class Pilot {
  /** Where across the road it is heading, right of the middle line. */
  aim = 2.1; private home = 2.1; private on = false;
  /** The road under the car, for the way the car points. In a crossing, the one it is lined up with. */
  private road(c: City, x: number, z: number, ew: boolean): { mid: number; half: number } | null {
    const e = c.street(x, z); if (e && e.x === ew) return { mid: ew ? c.nodes[e.a].z : c.nodes[e.a].x, half: e.half }; let best = null, top = 16; for (const n of c.crossings(x, z, 16)) { const d = Math.hypot(n.x - x, n.z - z); if (d < top && n.to.some((q) => (c.nodes[q].z === n.z) === ew)) { top = d; best = n; } } return best && { mid: ew ? best.z : best.x, half: ew ? best.hz : best.hx };
  }
  private things(t: Traffic, ax: number, far: number, skip?: Car | null): Thing[] {
    const m = t.me, s = Math.sin(ax), k = Math.cos(ax), l: Thing[] = [], add = (x: number, z: number, h: number, v: number, L: number, W: number) => { const dx = x - m.x, dz = z - m.z, f = dx * s + dz * k; if (f < -9 || f > far) return; const r = -dx * k + dz * s; if (Math.abs(r) > 26) return; const c = Math.abs(Math.cos(h - ax)), n = Math.abs(Math.sin(h - ax)); l.push({ f, l: r, vf: v * Math.cos(h - ax), vl: -v * Math.sin(h - ax), hl: L * c + W * n, hw: W * c + L * n }); };
    for (const c of t.cars) if (c !== skip && c.doing !== 'gone') add(c.x, c.z, c.h, c.v, c.ride.type === 'truck' ? 3.3 : 2.5, c.ride.type === 'truck' ? 1.15 : 0.98); for (const [n, p] of t.city.lots(m.x, m.z, far)) if (!t.city.broken.has(PARK + n) && Math.abs(p.x - m.x) < far && Math.abs(p.z - m.z) < far) add(p.x, p.z, p.a, 0, 2.4, 0.95); for (const w of t.walkers) if (t.city.onRoad(w.x, w.z)) add(w.x, w.z, w.h, w.v, 0.5, 0.5);
    for (const b of t.blocks) for (const q of [-1, 1]) add(b.x + Math.cos(b.h) * 4.2 * q + Math.sin(b.h) * 3, b.z - Math.sin(b.h) * 4.2 * q + Math.cos(b.h) * 3, b.h + 1.25, 0, 2.4, 0.95); if (t.parked) add(t.parked.x, t.parked.z, 0, 0, 5, 3); return l;
  }
  /** What to add to the wheel, and the pedal to use. `hand` is what the player is steering, and always wins. */
  help(t: Traffic, how: Help, hand: number, gas: number, skip?: Car | null, plan?: { lane: number; only: boolean }): { steer: number; gas: number } {
    const m = t.me, v = m.v, { nose, half, base, lane } = hullOf(m), none = { steer: 0, gas }, auto = how === '2'; if (how === '0' || m.foot || m.air || Math.abs(hand) >= 0.22 || v < (plan ? -1 : auto ? 1.5 : 4)) { if (Math.abs(hand) >= 0.22) this.on = false; return none; }
    const ax = Math.round(m.h / QUARTER) * QUARTER, ew = Math.abs(Math.sin(ax)) > 0.5; if (Math.abs(wrap(ax - m.h)) > (auto ? 0.74 : 0.62)) { this.on = false; return none; } const R = this.road(t.city, m.x, m.z, ew); if (!R) return none;
    const off = ew ? (m.z - R.mid) * Math.sin(ax) : -(m.x - R.mid) * Math.cos(ax), wide = R.half > 6.5; if (Math.abs(off) > R.half + (auto ? 2.5 : 0)) return none; if (!this.on) { this.on = true; this.home = this.aim = wide ? (off > 3.9 ? 5.4 : 2.2) : lane; } if (plan) this.home = plan.lane; else if (!wide) this.home = lane;
    const loud = m.siren && m.lights, /* The faster and the heavier, the farther ahead it steers: turning the wheel late and hard is what makes a truck weave. */ L = Math.max(6, v * (m.ride && !m.ride.own ? 1.05 : 0.9)), late = L / Math.max(4, v) * 1.1, S = Math.sin(ax), K = Math.cos(ax), reach = Math.max(10, v * 2.6), /** How far the road goes on along a line: streets end, and get narrower. */ open = (o: number): number => { for (let d = 4; d < reach; d += 4) for (const e of [half, -half]) { const w = o + e; if (!(ew ? t.city.onRoad(m.x + S * d, R.mid + w * S) : t.city.onRoad(R.mid - w * K, m.z + K * d))) return d; } return 1e9; }, list = this.things(t, ax, 16 + v * 5.2, skip), ways: number[] = []; if (auto && !plan?.only) for (let o = 1.35 - R.half; o <= R.half - 1.25; o += 0.45) ways.push(o); if (auto) ways.push(this.home); else ways.push(...(wide ? [this.home, this.home > 3.9 ? 2.2 : 5.4] : [lane]));
    /* Standing still behind a parked car there may be room to pull out past it, which only shows if it thinks about moving. */ const crawl = !!plan && v < 3, going = crawl ? 3 : v; /* Crossing the middle line is fine at a crawl, and a bad idea at speed. */ const fast = clamp((v - 8) / 8, 0, 1), here = auto && !plan && t.city.onRoad(m.x, m.z); let best = this.home, top = 1e9, wall: Thing | null = null; for (const o of ways) {
      let cost = Math.abs(o - this.home) * 0.55 + Math.abs(o - this.aim) * 0.8 + (o < 0.9 ? (loud ? 0.5 + 0.8 * fast : 2.2) + (0.9 - o) * (loud ? 0.15 + 0.2 * fast : 0.5) : 0) + Math.abs(o - off) * v * 0.012, hit = 1e9, on: Thing | null = null; const end = here ? open(o) : 1e9; if (end < 1e8) { hit = Math.max(0, end - nose) / Math.max(3, v); on = { f: end, l: o - off, vf: 0, vl: 0, hl: 0, hw: 1 }; }
      for (const q of list) for (let T = 0; T < 3.6 && T < hit; T += 0.15) { const gap = Math.abs(q.f + (q.vf - going) * T) - q.hl - nose; if (gap > 0.7 + v * 0.03) continue; const mine = o + (off - o) * Math.exp(-T / late), side = Math.abs(q.l + off + q.vl * T - mine) - q.hw - half; if (side < (crawl && T < 0.4 ? 0.1 : 0.32)) { hit = T; on = q; } else if (side < 0.75) cost += (0.75 - side) * 0.5; }
      if (on) cost += 70 / (hit + 0.35); if (cost < top) { top = cost; best = o; wall = on; }
    }
    if (!auto && wall) return none; this.aim = best; const turn = clamp(wrap(ax - Math.atan((best - off) / L) - m.h) * 3, -9 / Math.max(5, v), 9 / Math.max(5, v)), steer = clamp(-Math.atan(turn * base / Math.max(2, v)) / (0.56 - 0.0085 * Math.min(40, v)), -1, 1);
    // No way round: slow to the speed of whatever is there, before it is too late.
    if (auto && wall && gas >= 0) { const close = v - wall.vf, room = wall.f - wall.hl - nose, need = close * Math.abs(close) / 17 + v * 0.16 + 1.6; if (room > -1 && close > 0.3 && room < need) gas = -1; else if (room > -1 && close > -0.5 && room < need * 1.5 + 2) gas = 0; }
    // And brake if there is a way round, but not the time to take it.
    if (auto && gas >= 0) for (const q of list) { const close = v - q.vf, room = q.f - q.hl - nose, clear = q.hw + 1.2 - (q.l < best - off ? 1 : -1) * -q.l; if (room < -1 || close < 1 || Math.abs(q.l) > q.hw + 1.1) continue; if (clear / 3 + 0.3 > room / close && room < close * close / 15 + 4) gas = -1; }
    return { steer, gas };
  }
}
