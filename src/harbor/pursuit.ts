// Police cars that are after the player. They steer for themselves instead of following rails: down the streets, round corners, past traffic, and alongside.
import { clamp } from './data';
import type { Car, Hunt, Traffic } from './traffic';

/** Who or what they are after, as far as they know. */
export interface Quarry { x: number; z: number; h: number; v: number; /** They can see it now. Otherwise this is only where it last was. */ seen: boolean; level: number; /** Only asking the player to stop, so nobody is to be hit. */ polite: boolean; foot: boolean }
export const hunter = (n: number): Hunt => ({ way: [], think: 0, side: 0, stuck: 0, back: 0, n });
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The streets to take: from whichever end of this one is the better start. */
function plan(t: Traffic, c: Car, x: number, z: number): number[] {
  const C = t.city, N = C.nodes, a = C.curb(c.x, c.z), b = C.curb(x, z); if ((a.a === b.a && a.b === b.b) || (a.a === b.b && a.b === b.a)) return []; let best: number[] = [], top = 1e9;
  for (const s of [a.a, a.b]) { const d = Math.hypot(N[s].x - c.x, N[s].z - c.z), behind = d > 9 && Math.cos(Math.atan2(N[s].x - c.x, N[s].z - c.z) - c.h) < 0; for (const e of [b.a, b.b]) { const p = C.route(s, e); let l = d + (behind ? 45 : 0) + Math.hypot(N[e].x - x, N[e].z - z); for (let k = 1; k < p.length; k++) l += Math.hypot(N[p[k]].x - N[p[k - 1]].x, N[p[k]].z - N[p[k - 1]].z); if (l < top) { top = l; best = p; } } } return best;
}
/** A spot a little way ahead to steer for, and how fast the next bend can be taken. */
function carrot(t: Traffic, c: Car, x: number, z: number): { x: number; z: number; top: number } {
  const H = c.free!, N = t.city.nodes, L = 7 + c.v * 0.5, axis = (X: number, Z: number): [number, number] => (Math.abs(X) > Math.abs(Z) ? [Math.sign(X), 0] : [0, Math.sign(Z)]);
  while (H.way.length) { const n = N[H.way[0]], d = Math.hypot(n.x - c.x, n.z - c.z), m = H.way.length > 1 ? N[H.way[1]] : null; if (d < 5 || (m && Math.hypot(m.x - c.x, m.z - c.z) < Math.hypot(m.x - n.x, m.z - n.z) - 3)) { H.way.shift(); continue; }
    const [ux, uz] = axis(n.x - c.x, n.z - c.z), [vx, vz] = m ? axis(m.x - n.x, m.z - n.z) : axis(x - n.x, z - n.z), bend = ux * vx + uz * vz < 0.5, top = bend ? Math.sqrt(100 + 17 * Math.max(0, d - 9)) : 99; if (d > L) return { x: n.x - ux * (d - L) - uz * 0.5, z: n.z - uz * (d - L) + ux * 0.5, top }; return { x: n.x + vx * (L - d) - vz * 0.5, z: n.z + vz * (L - d) + vx * 0.5, top };
  } return { x, z, top: 99 };
}

/** One step for one car. */
export function pursue(t: Traffic, c: Car, dt: number, q: Quarry): void {
  const H = c.free!, C = t.city, to = H.seek && !q.seen ? H.seek : q, dx = to.x - c.x, dz = to.z - c.z, d = Math.hypot(dx, dz), still = q.v < 2; c.brake = false;
  if (H.out) { c.v = Math.max(0, c.v - 12 * dt); c.x += Math.sin(c.h) * c.v * dt; c.z += Math.cos(c.h) * c.v * dt; c.brake = true; return; }
  if ((H.think -= dt) <= 0) { H.think = 0.45 + (c.id % 5) * 0.04; H.near = d < 75 && C.clear(c.x, c.z, to.x, to.z) > 0.97; const w = C.curb(c.x, c.z); c.a = w.a; c.b = w.b; H.way = H.near ? [] : plan(t, c, to.x, to.z); }
  let gx = to.x, gz = to.z, want = Math.min(25 + q.level * 2.8, Math.max(19 + q.level * 1.6, q.v + 0.6 + q.level * 0.7 + d * 0.045));
  if (H.near && q.seen) {
    const fx = Math.sin(q.h), fz = Math.cos(q.h), lead = Math.min(1.1, d / Math.max(9, c.v)); if (q.polite || q.level < 2 || still) { /* Behind, with room to spare. */ const back = q.polite ? 8 : 6.5; gx = to.x + fx * (q.v * lead - (still ? 0 : back)); gz = to.z + fz * (q.v * lead - (still ? 0 : back)); want = Math.min(want, Math.max(0, q.v + (d - (still ? (q.foot ? 6 : 6.4 + H.n * 1.1) : back)) * (still ? 1.1 : 0.9))); }
    else { /* One pushes from behind, one comes up on each side, and the rest wait their turn. */ const l = [0, 2.5, -2.5, 0, 2.5, -2.5][H.n % 6], f = [0.6, 2.2, 2.2, -8, -7, -7][H.n % 6]; gx = to.x + fx * (q.v * lead + f) - fz * l; gz = to.z + fz * (q.v * lead + f) + fx * l; want = Math.min(want, q.v + 4.5 + Math.max(0, d - 9) * 0.7); }
  } else { const k = carrot(t, c, to.x, to.z); gx = k.x; gz = k.z; want = Math.min(want, k.top); if (!q.seen) want = Math.min(want, H.seek ? 15 : 24, 4 + d); }
  // Around whatever is in the way.
  const s = Math.sin(c.h), k = Math.cos(c.h); let side = 0; for (const o of t.cars) { if (o === c || Math.abs(o.x - c.x) > 40 || Math.abs(o.z - c.z) > 40) continue; const X = o.x - c.x, Z = o.z - c.z, f = X * s + Z * k, l = -X * k + Z * s, ov = o.kn ? 0 : o.v * Math.cos(o.h - c.h); if (f < 1 || f > 9 + c.v * 0.9 || Math.abs(l) > 2.5 || (c.v - ov < 0.8 && f > 6)) continue; if (!side) side = l > 0 ? -1 : 1; if (f < 6.5 + (c.v - ov) * 0.45) want = Math.min(want, Math.max(3.5, ov + 1)); }
  H.side += (side * 3.1 - H.side) * Math.min(1, dt * 4); gx -= k * H.side; gz += s * H.side;
  const e = wrap(Math.atan2(gx - c.x, gz - c.z) - c.h), v = Math.abs(c.v); if (Math.abs(e) > 0.45 && !(still && d < 9)) want = Math.min(want, Math.max(6, 17 - Math.abs(e) * 8)); let yaw = clamp(e * 3.4, -1, 1) * Math.min(v / 2.7 * 0.62, (8.2 + q.level * 0.8) / Math.max(v, 3));
  if (H.back > 0) { H.back -= dt; want = -5; yaw = -Math.sign(e || 1) * v / 2.7 * 0.5; } c.brake = want < c.v - 1; c.v += clamp(want - c.v, -12 * dt, (5 + q.level * 0.55) * (t.weather === 'rain' ? 0.9 : 1) * dt); c.h += yaw * dt; c.tack = -Math.atan(yaw * 2.7 / Math.max(2, v));
  const x0 = c.x, z0 = c.z; c.x += Math.sin(c.h) * c.v * dt; c.z += Math.cos(c.h) * c.v * dt; const S = Math.sin(c.h), K = Math.cos(c.h);
  for (const r of [1.35, -1.35]) { const o = { x: c.x + S * r, z: c.z + K * r }; if (v > 4) { const lost = t.plow(o.x, o.z, 0.95, S * c.v, K * c.v, false); if (lost) c.v *= Math.max(0.5, 1 - lost / v); } const X = o.x, Z = o.z, hit = C.bump(o, 0.95); if (hit) { c.x += o.x - X; c.z += o.z - Z; const into = (S * hit.nx + K * hit.nz) * c.v; if (into < -0.5) { c.v *= Math.max(0.25, 1 + into / Math.max(4, v) * 0.7); c.h += (S * hit.nz - K * hit.nx) * -Math.sign(r) * Math.min(0.05, -into * 0.006); } }
    for (const q2 of t.cars) { if (q2 === c || Math.abs(q2.x - c.x) > 7 || Math.abs(q2.z - c.z) > 7) continue; const p = { x: c.x + S * r, z: c.z + K * r }, px = p.x, pz = p.z; if (!t.shove(p, q2, 0.85)) continue; c.x += p.x - px; c.z += p.z - pz; if (v > 3 && r * c.v > 0) c.v *= 0.93; } }
  const went = Math.hypot(c.x - x0, c.z - z0) / dt; H.stuck = want > 3 && went < 1.2 && H.back <= 0 ? H.stuck + dt : Math.max(0, H.stuck - dt * 0.5); if (H.stuck > 1.1) { H.stuck = 0; H.back = 1.3; H.fails = (H.fails ?? 0) + 1; H.think = 0; }
}
/** Put a police car on the job. */
export function enlist(c: Car, n: number): void { c.beat = false; c.doing = 'hunt'; c.free = hunter(n); c.slew = undefined; c.keep = true; c.veer = 0; }
/** And back to an ordinary patrol: it finds its lane again the way a car does after being knocked about. */
export function dismiss(t: Traffic, c: Car): void { if (c.doing === 'block') { c.doing = 'hunt'; } const w = t.city.curb(c.x, c.z); c.a = w.a; c.b = w.b; c.turn = 0; c.free = undefined; c.beat = true; c.doing = 'go'; c.keep = false; c.goal = t.city.nearest(c.x + (t.r() - 0.5) * 900, c.z + (t.r() - 0.5) * 900).id; c.path = t.city.route(c.b, c.goal).slice(1); c.next = c.path[0] ?? t.any(c.a, c.b); c.kn = { vx: Math.sin(c.h) * c.v, vz: Math.cos(c.h) * c.v, w: 0, t: 0, rest: 0, turned: 0, hard: 0, side: 0 }; }
