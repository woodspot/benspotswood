// How boats move: a push from behind, a nose that has to be brought round, and water that lets the back slide.
import { afloat } from './bay';
import { clamp } from './data';

export type HullId = 'patrol' | 'fireboat' | 'speed' | 'sail' | 'fishing' | 'ferry' | 'yacht';
/** len and wide in meters; top speed; push; how quickly it turns; how much it slides, less is more. */
export const HULLS: Record<HullId, { name: string; len: number; wide: number; top: number; push: number; turn: number; hold: number }> = {
  patrol: { name: 'patrol boat', len: 10.5, wide: 3.4, top: 26, push: 6.4, turn: 0.95, hold: 1.5 }, fireboat: { name: 'fireboat', len: 17, wide: 5.4, top: 18, push: 3.6, turn: 0.62, hold: 1.1 }, speed: { name: 'speedboat', len: 8.4, wide: 2.6, top: 22, push: 7.5, turn: 1.15, hold: 1.6 },
  sail: { name: 'sailboat', len: 9.2, wide: 3, top: 4, push: 0.8, turn: 0.5, hold: 1.4 }, fishing: { name: 'fishing boat', len: 12, wide: 4.2, top: 7, push: 1.4, turn: 0.45, hold: 1.2 }, ferry: { name: 'ferry', len: 30, wide: 9, top: 9, push: 0.8, turn: 0.2, hold: 1 }, yacht: { name: 'motor yacht', len: 15, wide: 4.6, top: 10, push: 1.6, turn: 0.4, hold: 1.2 },
};
export interface Body { x: number; z: number; h: number; v: number; vx: number; vz: number; steer: number }
/** One step. Gives back how hard it hit something, in meters a second. steer above 0 turns right on the screen. */
export function sail(o: Body, H: { len: number; top: number; push: number; turn: number; hold: number }, dt: number, steer: number, gas: number, brake = false): number {
  let s = Math.sin(o.h), c = Math.cos(o.h), f = o.vx * s + o.vz * c, l = o.vx * c - o.vz * s; o.steer += clamp(steer - o.steer, -4 * dt, 4 * dt);
  const push = gas > 0 ? H.push * gas * (f < 0 ? 1.4 : Math.max(0, 1 - (f / H.top) ** 1.6)) : gas < 0 ? (f > 0 ? -H.push * 0.9 : -H.push * 0.4 * Math.max(0, 1 + f / 4.5)) * -gas : -f * 0.22 - Math.sign(f) * Math.min(Math.abs(f) / dt, 0.18); f += push * dt; if (brake) f -= f * 1.1 * dt;
  /* A rudder needs water going past it, or the screw throwing water at it. */ const bite = clamp(Math.abs(f) / 7, 0, 1) * Math.sign(f || 1) + (gas > 0 ? 0.35 * clamp(1 - Math.abs(f) / 5, 0, 1) : 0); o.h -= o.steer * H.turn * bite * dt; f -= Math.abs(o.steer) * f * 0.1 * dt;
  const n = Math.sin(o.h), k = Math.cos(o.h), vx = s * f + c * l, vz = c * f - s * l; f = vx * n + vz * k; l = (vx * k - vz * n) * Math.exp(-dt * H.hold); s = n; c = k; o.vx = s * f + c * l; o.vz = c * f - s * l; o.v = f; const x = o.x, z = o.z; o.x += o.vx * dt; o.z += o.vz * dt;
  let hit = 0; for (const u of [0.5, 0, -0.5]) { const X = o.x + s * H.len * u, Z = o.z + c * H.len * u; if (afloat(X, Z)) continue; /* Find which way the water is, and slide off. */ let nx = 0, nz = 0; for (let a = 0; a < 6.28; a += 0.5236) { const p = Math.sin(a), q = Math.cos(a); if (afloat(X + p * 5, Z + q * 5)) { nx += p; nz += q; } } const d = Math.hypot(nx, nz); if (d < 0.01) { nx = -s * u * 2; nz = -c * u * 2; } else { nx /= d; nz /= d; } const w = o.vx * nx + o.vz * nz; if (w < 0) { hit = Math.max(hit, -w); o.vx -= nx * w * 1.35; o.vz -= nz * w * 1.35; } o.x = x + nx * 0.25 + o.vx * dt; o.z = z + nz * 0.25 + o.vz * dt; o.v = o.vx * s + o.vz * c; if (u) o.h -= Math.sign((nx * c - nz * s) * u) * -0.4 * dt * Math.min(4, 1 + -Math.min(0, w)); break; }
  return hit;
}
/** Steer for a spot: how much to turn, and how much power, slowing down in time to stop `short` of it. */
export function aim(o: Body, H: { top: number }, x: number, z: number, want: number, stop = false): { steer: number; gas: number } { const e = Math.atan2(x - o.x, z - o.z) - o.h, a = Math.atan2(Math.sin(e), Math.cos(e)), d = Math.hypot(x - o.x, z - o.z), v = Math.min(want, H.top, stop ? Math.max(1.6, Math.sqrt(Math.max(0, d) * 2.6)) : 99) * (Math.abs(a) > 1.2 ? 0.35 : Math.abs(a) > 0.5 ? 0.6 : 1); return { steer: clamp(-a * 2.2, -1, 1), gas: clamp((v - o.v) * 0.7, -1, 1) }; }
