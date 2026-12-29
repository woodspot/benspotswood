// Ramps, and what a car does once it has left one.
import { CARS, clamp } from './data';
import type { Traffic } from './traffic';
import { hullOf } from './wreck';

export interface Slab { x: number; z: number; h: number; len: number; wide: number; tall: number }
/** A jump that has just ended: how far, whether it hit something on the way, and how hard it came down. */
export interface Landing { far: number; hard: number; hit: boolean; /** On top of something, and going nowhere. */ roof?: boolean }
export const RAMP = { len: 14, wide: 5.4, tall: 3.2 };
const tilt = (r: Slab) => Math.atan2(r.tall, r.len);
/** How far along a thing a spot is from its low end, and how far to its side. */
export const along = (r: Slab, x: number, z: number): [number, number] => { const s = Math.sin(r.h), c = Math.cos(r.h), dx = x - r.x, dz = z - r.z; return [dx * s + dz * c + r.len / 2, dx * c - dz * s]; };
/** Push a round thing out of a turned box. */
function out(b: Slab, o: { x: number; z: number }, r: number): { nx: number; nz: number } | null {
  const [f, l] = along(b, o.x, o.z), F = f - b.len / 2, a = b.len / 2 + r - Math.abs(F), w = b.wide / 2 + r - Math.abs(l); if (a <= 0 || w <= 0) return null; const s = Math.sin(b.h), c = Math.cos(b.h), end = a < w, k = end ? Math.sign(F || 1) * a : Math.sign(l || 1) * w, nx = end ? s : c, nz = end ? c : -s; o.x += nx * k; o.z += nz * k; return { nx: nx * Math.sign(k), nz: nz * Math.sign(k) };
}
function solid(t: Traffic, b: Slab): void { const m = t.me, H = hullOf(m); for (const q of H.wall) { const x = m.x + Math.sin(m.h) * q, z = m.z + Math.cos(m.h) * q, o = { x, z }, n = out(b, o, H.fat); if (!n) continue; m.x += o.x - x; m.z += o.z - z; const v = m.vx * n.nx + m.vz * n.nz; if (v < 0) { m.vx -= n.nx * v * 1.2; m.vz -= n.nz * v * 1.2; m.v = m.vx * Math.sin(m.h) + m.vz * Math.cos(m.h); if (v < -3) { t.bangs.push({ x: o.x, z: o.z, hard: -v, what: 'wall' }); if (!t.easy) m.hurt = clamp(m.hurt + (-v - 3) * 0.011); } } } }
/** After the car has moved: up a ramp, off the end of one, or into the side of something. */
export function ground(t: Traffic): void {
  const m = t.me; if ((m.y ?? 0) < 1.5) for (const b of t.crates) solid(t, b); let on: Slab | null = null;
  for (const r of t.ramps) { const [f, l] = along(r, m.x, m.z); if (Math.abs(l) > r.wide / 2 + 1.4 || f < -3 || f > r.len + 3) continue; const inside = Math.abs(l) < r.wide / 2 && f > 0 && f < r.len; if (t.ramp === r ? inside : inside && f < 4.5) { on = r; m.y = r.tall * f / r.len; m.tilt = tilt(r) * Math.cos(m.h - r.h); } else if (t.ramp !== r && !(Math.abs(l) < r.wide / 2 && f < 4.5)) solid(t, r); }
  if (t.ramp && !on && (m.y ?? 0) > 0.05) { const r = t.ramp, k = Math.cos(m.h - r.h), a = tilt(r) * k, off = along(r, m.x, m.z)[0] >= r.len - 0.5, v = m.v; if (off) { m.vx *= Math.cos(a); m.vz *= Math.cos(a); } m.vy = off ? Math.max(0, v * Math.sin(a)) : 0; t.from = { x: m.x, z: m.z, hit: false }; } else if (!on) { m.y = undefined; m.tilt = undefined; } t.ramp = on;
}
/** In the air, nobody is driving. */
export function soar(t: Traffic, dt: number, steer: number): void {
  const m = t.me, H = hullOf(m); m.vy! -= 9.8 * dt; m.y! += m.vy! * dt; m.x += m.vx * dt; m.z += m.vz * dt; m.h -= steer * 0.12 * dt; m.spin = 0; m.slip = 0; const want = Math.atan2(m.vy!, Math.max(4, Math.hypot(m.vx, m.vz))); m.tilt = (m.tilt ?? 0) + (want - (m.tilt ?? 0)) * Math.min(1, dt * 2.6);
  for (const b of t.crates) { if (m.y! > b.tall) continue; const o = { x: m.x, z: m.z }, n = out(b, o, H.fat * 0.8); if (!n) continue; const v = Math.hypot(m.vx, m.vz), again = t.from.hit; t.from.hit = true; t.bangs.push({ x: m.x, z: m.z, hard: Math.min(14, 5 + v * 0.25), what: 'wall' }); if (!t.easy) m.hurt = clamp(m.hurt + (again ? 0.02 : 0.1 + v * 0.002)); /* Bounce along the roofs, or stop dead against the side. */ if (b.tall - m.y! < 1.1 && m.vy! < 0 && v < 6) { /* Left standing on a roof. */ m.y = m.vy = m.tilt = undefined; m.vx = m.vz = m.v = 0; t.landed = { far: Math.hypot(m.x - t.from.x, m.z - t.from.z), hard: 0, hit: true, roof: true }; return; } if (b.tall - m.y! < 1.1 && m.vy! < 0) { m.y = b.tall; m.vy = 1.6; m.vx *= 0.72; m.vz *= 0.72; } else { m.x = o.x; m.z = o.z; m.vx *= -0.15; m.vz *= -0.15; } break; }
  const o = { x: m.x, z: m.z }; if (m.y! < 5 && t.city.bump(o, H.fat)) { m.x = o.x; m.z = o.z; m.vx *= 0.4; m.vz *= 0.4; } m.v = m.vx * Math.sin(m.h) + m.vz * Math.cos(m.h);
  if (m.y! <= 0) { const hard = -m.vy!; m.y = undefined; m.vy = undefined; m.tilt = undefined; t.landed = { far: Math.hypot(m.x - t.from.x, m.z - t.from.z), hard, hit: t.from.hit }; if (!t.easy) m.hurt = clamp(m.hurt + Math.max(0, hard - 9) * 0.02 * t.bar); m.vx *= 0.94; m.vz *= 0.94; }
}
/** A car of your own handles by its size and how quick it is. */
export function own(type: keyof typeof CARS): Partial<ReturnType<typeof hullOf>> { const K = CARS[type], M = { sedan: 1, hatch: 0.82, wagon: 1.06, suv: 1.28, van: 1.45, pickup: 1.3, sports: 0.92, taxi: 1.04, truck: 3 }[type as 'sedan'] ?? 1, n = K.len / 2; return { nose: n, half: K.wide / 2, top: 43 * K.quick, push: 8.4 * K.quick ** 1.5, base: K.len * 0.6, plow: [n * 0.6, -n * 0.6], edge: K.wide / 2, wall: [n - 1, 1 - n], fat: K.wide / 2, hit: [n * 0.6, 0, -n * 0.6], thick: K.wide / 2 - 0.1, M, I: M * 2.6 }; }
