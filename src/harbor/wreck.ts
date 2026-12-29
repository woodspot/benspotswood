// What happens when things are hit: cars that spin and slide, and street things that snap off, topple, or fly.
import { CARS, PAINTS, clamp, type CarId } from './data';
import type { Prop } from './city';
import { own } from './stunt';

/** Anything that can be shoved. Turning is measured the way headings are. */
export interface Body { x: number; z: number; vx: number; vz: number; w: number; M: number; I: number }
/** A car that has been knocked off its line: how it slides and spins, and for how long. */
export interface Knock { vx: number; vz: number; w: number; t: number; rest: number; turned: number; hard: number; side: number }
const HEAVY: Record<CarId, number> = { sedan: 1, hatch: 0.82, wagon: 1.06, suv: 1.28, van: 1.45, pickup: 1.3, sports: 0.92, taxi: 1.04, truck: 3, engine: 7, ambulance: 2.2, tow: 3 };
/** The size and manners of whatever the player drives. nose: half its length. half: half its width. base: how far apart its axles are, for turning. rows: where its body is felt for walls and cars, as distances along it. */
export interface Hull { nose: number; half: number; top: number; push: number; base: number; plow: number[]; edge: number; wall: number[]; fat: number; hit: number[]; thick: number; M: number; I: number; door: [number, number]; lane: number; bends: [number, number] }
export const HULLS: Record<'police' | 'engine' | 'ambulance' | 'tow', Hull> = {
  police: { nose: 2.4, half: 0.98, top: 43, push: 8.2, base: 2.9, plow: [1.4, -1.4], edge: 1, wall: [1.35, -1.35], fat: 0.98, hit: [1.4, 0, -1.4], thick: 0.85, M: 1.2, I: 1.2 * 2.6, door: [1.65, 0.35], lane: 2.1, bends: [5.6, 7.4] },
  engine: { nose: 4.3, half: 1.25, top: 35, push: 6.6, base: 3.3, plow: [3.1, 1, -1, -3.1], edge: 1.2, wall: [3.1, -3.1, 1, -1], fat: 1.18, hit: [3.2, 1.1, -1.1, -3.2], thick: 1.1, M: 7, I: 7 * 6.7, door: [1.95, 2.7], lane: 1.85, bends: [4.6, 6.4] },
  tow: { nose: 3.45, half: 1.1, top: 38, push: 7.2, base: 3.1, plow: [2.4, 0, -2.4], edge: 1.1, wall: [2.4, -2.3, 0], fat: 1.06, hit: [2.4, 0, -2.4], thick: 1, M: 3, I: 3 * 4.2, door: [1.8, 1.2], lane: 2, bends: [5, 6.8] },
  ambulance: { nose: 3.15, half: 1.1, top: 40, push: 7.6, base: 3, plow: [2.1, 0, -2.1], edge: 1.1, wall: [2.1, -2.1, 0], fat: 1.06, hit: [2.1, 0, -2.1], thick: 1, M: 2.2, I: 2.2 * 3.7, door: [1.8, 1.5], lane: 2, bends: [5.2, 7] },
};
const mine = new Map<CarId, Hull>();
export const hullOf = (m: { ride?: { type: CarId; own?: boolean } }): Hull => { const t = m.ride?.type; if (t && m.ride!.own) { let h = mine.get(t); if (!h) { h = { ...HULLS.police, ...own(t) }; mine.set(t, h); } return h; } return HULLS[(t as 'engine') ?? 'police'] ?? HULLS.police; };
export const massOf = (t: CarId): number => HEAVY[t] ?? 1;
export const inertia = (M: number, t: CarId): number => M * (CARS[t].len ** 2 + CARS[t].wide ** 2) / 12;

/** Two bodies meet at a spot. n points from b to a. Changes how both move, and says how hard they met. */
export function clash(a: Body, b: Body, x: number, z: number, nx: number, nz: number): number {
  const ax = x - a.x, az = z - a.z, bx = x - b.x, bz = z - b.z, rel = (a.vx + a.w * az - b.vx - b.w * bz) * nx + (a.vz - a.w * ax - b.vz + b.w * bx) * nz; if (rel >= 0) return 0;
  const la = az * nx - ax * nz, lb = bz * nx - bx * nz, J = -1.2 * rel / (1 / a.M + 1 / b.M + la * la / a.I + lb * lb / b.I); a.vx += nx * J / a.M; a.vz += nz * J / a.M; a.w += la * J / a.I; b.vx -= nx * J / b.M; b.vz -= nz * J / b.M; b.w -= lb * J / b.I; return -rel;
}
/** Tires scrubbing across the road. */
export function scrub(k: Knock, h: number, dt: number, wet: boolean): void {
  const s = Math.sin(h), c = Math.cos(h), g = wet ? 0.7 : 1; let f = k.vx * s + k.vz * c, l = k.vx * c - k.vz * s; f -= Math.sign(f) * Math.min(Math.abs(f), 5 * g * dt); l -= Math.sign(l) * Math.min(Math.abs(l), 8.5 * g * dt); k.vx = s * f + c * l; k.vz = c * f - s * l; k.w -= Math.sign(k.w) * Math.min(Math.abs(k.w), (3 + Math.abs(k.w) * 0.7) * g * dt); k.w = clamp(k.w, -8, 8);
}

/** Street things that give way. r: how thick. tough: the speed it takes, in meters a second. tall: how high. lose: speed it costs a car. cost: merit. */
export interface Weak { r: number; tough: number; tall: number; lose: number; cost: number; name: string; pole: boolean }
const pole = (r: number, tough: number, tall: number, lose: number, cost: number, name: string): Weak => ({ r, tough, tall, lose, cost, name, pole: true }), loose = (r: number, tough: number, tall: number, lose: number, cost: number, name: string): Weak => ({ r, tough, tall, lose, cost, name, pole: false });
export const WEAK: Record<string, Weak> = {
  lamp: pole(0.18, 5.5, 7, 2.2, 3, 'a street light'), lamp2: pole(0.15, 3.5, 3.7, 1.2, 3, 'a park light'), signal: pole(0.18, 6, 5.7, 2.6, 4, 'a traffic light'), stop: pole(0.08, 2.5, 2.8, 0.5, 2, 'a stop sign'), streettree: pole(0.25, 6, 4.6, 2.4, 2, 'a tree'), flag: pole(0.2, 6, 9, 2, 3, 'a flagpole'), windsock: pole(0.2, 4, 6, 1, 2, 'a windsock'),
  hydrant: loose(0.2, 2.5, 0.75, 1.4, 3, 'a hydrant'), mail: loose(0.28, 2.5, 1.3, 1.1, 2, 'a mailbox'), trash: loose(0.31, 1, 0.9, 0.4, 0, 'a trash can'), bench: loose(0.45, 2, 0.95, 1, 1, 'a bench'), runlight: loose(0.12, 1, 0.45, 0.1, 0, 'a runway light'), pallet: loose(0.6, 2, 2.2, 1.6, 0, 'some pallets'), stall: loose(1.4, 2.5, 3.2, 1.6, 2, 'a market stall'),
};
/** Something that has been knocked down. tilt is how far it has gone over, toward dx, dz. */
export interface Fall { id: number; kind: string; x: number; y: number; z: number; x0: number; z0: number; a: number; dx: number; dz: number; tilt: number; w: number; vx: number; vy: number; vz: number; t: number; lim: number; still: boolean }
export function topple(id: number, p: Prop, vx: number, vz: number): Fall {
  const W = WEAK[p.kind], v = Math.hypot(vx, vz) || 1, dx = vx / v, dz = vz / v, f: Fall = { id, kind: p.kind, x: p.x, y: 0, z: p.z, x0: p.x, z0: p.z, a: p.a, dx, dz, tilt: 0.02, w: 0, vx: 0, vy: 0, vz: 0, t: 0, lim: p.kind === 'streettree' ? 1.3 : 1.52, still: false };
  if (W.pole) { f.w = Math.min(2.4, 0.35 + v * 0.55 / W.tall); f.vx = vx * 0.22; f.vz = vz * 0.22; /* An arm that points the way it falls props it up. */ const arm = p.kind === 'signal' ? [-Math.cos(p.a), Math.sin(p.a), 4.2, 5.5] : p.kind === 'lamp' ? [Math.sin(p.a), Math.cos(p.a), 2.4, 6.9] : null; if (arm) { const d = (arm[0] * dx + arm[1] * dz) * arm[2]; if (d > 0.1) f.lim = Math.min(f.lim, Math.atan2(arm[3], d)); } }
  else { const k = p.kind === 'stall' ? 0.35 : p.kind === 'pallet' ? 0.5 : 0.85; f.vx = vx * k; f.vz = vz * k; f.vy = Math.min(7, 1.2 + v * 0.22) * (k < 0.8 ? 0.4 : 1); f.w = Math.min(11, 2 + v * 0.45) * (k < 0.8 ? 0.35 : 1); } return f;
}
/** One step of falling over. */
export function tumble(f: Fall, dt: number, solid: (o: { x: number; z: number }) => { nx: number; nz: number } | null): void {
  f.t += dt; if (f.still) return; const W = WEAK[f.kind], ground = f.y <= 0, drag = Math.min(1, (ground ? 7 : 0) * dt / Math.max(0.01, Math.hypot(f.vx, f.vz))); f.vx -= f.vx * drag; f.vz -= f.vz * drag; f.x += f.vx * dt; f.z += f.vz * dt; const slow = Math.hypot(f.vx, f.vz) < 0.15;
  if (W.pole) { f.w += 12 / W.tall * Math.sin(Math.max(0.05, f.tilt)) * dt; f.tilt += f.w * dt; if (f.tilt >= f.lim) { f.tilt = f.lim; if (f.w > 0.9) f.w *= -0.22; else { f.w = 0; f.still = slow; } } return; }
  const o = { x: f.x, z: f.z }, hit = solid(o); if (hit) { f.x = o.x; f.z = o.z; const into = f.vx * hit.nx + f.vz * hit.nz; if (into < 0) { f.vx -= hit.nx * into * 1.4; f.vz -= hit.nz * into * 1.4; } }
  f.vy -= 9.8 * dt; f.y += f.vy * dt; f.tilt += f.w * dt; if (f.y <= 0) { f.y = 0; f.vy = f.vy < -1.5 ? f.vy * -0.35 : 0; const flat = Math.PI / 2 + Math.PI * Math.round(f.tilt / Math.PI - 0.5), d = flat - f.tilt; if (f.vy === 0) { f.w += (d * 5 - f.w) * Math.min(1, dt * 7); if (Math.abs(d) < 0.02 && slow) { f.tilt = flat; f.still = true; } } }
}
/** Parked cars, numbered after the street things. */
export const PARK = 1e6;
const KINDS = (Object.keys(CARS) as CarId[]).filter((n) => !['taxi', 'engine', 'ambulance', 'tow'].includes(n));
export const parkedCar = (v: number): { type: CarId; paint: number } => ({ type: KINDS[Math.floor(v * 7919) % (KINDS.length - 1)], paint: Math.floor(v * 1000) % PAINTS.length });
