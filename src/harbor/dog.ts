// The police dog: walks at heel, runs people down, follows scents, and rides with its head out of the window.
import type { City } from './city';
import { clamp } from './data';
import type { Traffic, Walker } from './traffic';

export const DOGS: { name: string; breed: string; about: string; speed: number; legs: number; coat: [number, number] }[] = [
  { name: 'Biscuit', breed: 'German shepherd', about: 'The quickest of the three. Nobody outruns Biscuit for long.', speed: 11.5, legs: 0.4, coat: [0xa8713a, 0x2a211c] },
  { name: 'Duchess', breed: 'Bloodhound', about: 'The best nose in the county. Clears one more suspect on every trail, and never gives a false alarm.', speed: 9.6, legs: 0.4, coat: [0x8a4a26, 0x5a2c18] },
  { name: 'Pretzel', breed: 'Dachshund', about: 'Technically a police dog. Slower than the others, but everybody wants to say hello, and trust grows twice as fast.', speed: 8.6, legs: 0.19, coat: [0x5a2f1a, 0x9a5a2a] },
];
export interface Spot { x: number; z: number }
export class Dog {
  x = 0; z = 0; h = 0; v = 0; step = 0; nod = 0; sit = 0; mode: 'car' | 'heel' | 'run' | 'hold' | 'trail' | 'back' = 'car'; path: Spot[] = []; prey: Walker | null = null; far = 0; petted = -99; private stuck = 0; private t = 0; private then: (() => void) | null = null;
  /** A name of its own, for a dog that is not one of the three. */ called = '';
  constructor(public kind: number, private tr: Traffic, private pal: { bond: number } = { bond: 0 }) {}
  get info(): typeof DOGS[number] { return DOGS[this.kind]; }
  get name(): string { return this.called || this.info.name; }
  get busy(): boolean { return this.mode === 'run' || this.mode === 'hold' || this.mode === 'trail'; }
  private leap(): void { const m = this.tr.me, s = m.foot && Math.hypot(m.x - m.fx, m.z - m.fz) > 9 ? { x: m.fx - Math.sin(m.fh) * 1.5, z: m.fz - Math.cos(m.fh) * 1.5 } : { x: m.x - Math.cos(m.h) * 1.7 - Math.sin(m.h) * 0.6, z: m.z + Math.sin(m.h) * 1.7 - Math.cos(m.h) * 0.6 }; this.x = s.x; this.z = s.z; this.h = m.h; this.v = 0; }
  /** Go and get them. */
  send(w: Walker): void { if (this.mode === 'car') this.leap(); this.mode = 'run'; this.prey = w; this.stuck = 0; this.then = null; }
  /** Follow a scent, waiting for the officer to keep up. */
  follow(path: Spot[], then: () => void): void { if (this.mode === 'car') this.leap(); this.mode = 'trail'; this.path = [...path]; this.then = then; this.far = this.stuck = 0; this.best = 1e9; }
  heel(): void { this.prey = null; this.path = []; this.then = null; this.mode = this.mode === 'car' ? 'car' : 'heel'; }
  /** Move toward a spot. Gives how far there is left to go. */
  private go(x: number, z: number, top: number, dt: number, near = 0.25): number {
    const aim = { x, z }; this.tr.clear(aim, 0.35); const left = Math.hypot(aim.x - this.x, aim.z - this.z), way = this.tr.round(this, aim, 0.35), dx = way.x - this.x, dz = way.z - this.z, d = way === aim ? left : Math.max(near + 0.01, Math.hypot(dx, dz)), want = d < near ? 0 : Math.min(top, (way === aim ? d : left + 2) * 3.2 + 0.4); this.v += clamp(want - this.v, -34 * dt, 20 * dt); if (d > near) { const a = Math.atan2(dx, dz), t = Math.atan2(Math.sin(a - this.h), Math.cos(a - this.h)); this.h += clamp(t, -9 * dt, 9 * dt); const go = Math.min(d, this.v * dt); this.x += dx / d * go; this.z += dz / d * go; const o = { x: this.x, z: this.z }; this.tr.city.bump(o, 0.3); this.tr.clear(o, 0.3); this.x = o.x; this.z = o.z; } this.step += this.v * dt * (this.kind === 2 ? 4.6 : 2.7); return left;
  }
  tick(dt: number): void {
    const m = this.tr.me, prey = this.prey; this.t += dt; let nod = 0, sit = 0;
    if (this.mode === 'run' && prey) { if (prey.doing === 'gone') { this.heel(); return; } const x = this.x, z = this.z, d = this.go(prey.x + Math.sin(prey.h) * prey.v * 0.25, prey.z + Math.cos(prey.h) * prey.v * 0.25, this.info.speed + Math.min(1.5, this.pal.bond * 0.05), dt, 0.1); if (Math.hypot(prey.x - this.x, prey.z - this.z) < 1.25) { this.mode = 'hold'; prey.doing = 'down'; prey.v = 0; prey.keep = true; } else { this.stuck = Math.hypot(this.x - x, this.z - z) < this.v * dt * 0.35 ? this.stuck + dt : 0; if (this.stuck > 0.9 && d > 3) { this.stuck = 0; const k = Math.min(1, 7 / d); this.x = prey.x + (this.x - prey.x) * k; this.z = prey.z + (this.z - prey.z) * k; } } }
    else if (this.mode === 'hold') { if (!prey || prey.doing === 'gone') this.heel(); else { this.v = 0; this.go(prey.x + 0.9, prey.z + 0.4, 3, dt); this.h = Math.atan2(prey.x - this.x, prey.z - this.z); nod = 0.25 + Math.sin(this.t * 9) * 0.12; } }
    else if (this.mode === 'trail') {
      const h = this.tr.here, d = Math.hypot(h.x - this.x, h.z - this.z), p = this.path[0]; nod = 0.75 + Math.sin(this.t * 5) * 0.12; if (d > 60 || m.air) this.far += dt; else this.far = 0; if (!p) { const f = this.then; this.heel(); f?.(); return; }
      if (d > 13) { this.v = 0; this.h += clamp(Math.sin(Math.atan2(h.x - this.x, h.z - this.z) - this.h), -1, 1) * dt * 6; nod = -0.1; sit = 1; } else if (this.go(p.x + Math.sin(this.t * 2.4) * 0.4, p.z + Math.cos(this.t * 2.1) * 0.4, m.fv > 4.5 ? 6.4 : 4.4, dt) < 0.9) { this.path.shift(); this.stuck = 0; } else if ((this.stuck += dt) > 3 && this.v > 0.5) { const L = Math.hypot(p.x - this.x, p.z - this.z); if (L < this.best - 0.5) this.best = L; else { const q = Math.min(1, 5 / L); this.x += (p.x - this.x) * q; this.z += (p.z - this.z) * q; this.best = 1e9; } this.stuck = 1; }
    } else if (m.air) this.mode = 'car';
    else if (this.mode === 'car') { if (m.foot) { this.leap(); this.mode = 'heel'; } }
    else if (!m.foot) { if (this.mode !== 'back') { this.mode = 'back'; this.stuck = 0; } this.stuck += dt; const s = Math.sin(m.h), c = Math.cos(m.h), d = this.go(m.x + c * 1.4 - s * 0.6, m.z - s * 1.4 - c * 0.6, 11, dt); if (d < 0.6 || d > 26 || this.stuck > 4 || Math.abs(m.v) > 3) this.mode = 'car'; }
    else { this.mode = 'heel'; const s = Math.sin(m.fh), c = Math.cos(m.fh), x = m.fx - s * 0.5 - c * 0.95, z = m.fz - c * 0.5 + s * 0.95, d = Math.hypot(x - this.x, z - this.z); if (d > 34) { this.x = x; this.z = z; } if (d > (this.v > 0.2 ? 0.25 : 0.9)) this.go(x, z, 10.5, dt); else { this.v = Math.max(0, this.v - 20 * dt); const t = Math.atan2(Math.sin(m.fh - this.h), Math.cos(m.fh - this.h)); if (m.fv > 0.3) this.rest = 0; else this.rest += dt; this.h += clamp(t, -4 * dt, 4 * dt); sit = this.rest > 1.2 ? 1 : 0; } }
    this.nod += (nod - this.nod) * Math.min(1, dt * 8); this.sit += (sit - this.sit) * Math.min(1, dt * 6);
  }
  private rest = 0; private best = 1e9;
}
/** A way along the sidewalks from one spot to another. */
export function scent(city: City, from: Spot, to: Spot): Spot[] {
  const a = city.curb(from.x, from.z), b = city.curb(to.x, to.z), N = city.nodes; if ((a.a === b.a && a.b === b.b) || (a.a === b.b && a.b === b.a)) return [from, to]; let best: number[] = [], top = 1e9;
  for (const s of [a.a, a.b]) for (const t of [b.a, b.b]) { const p = city.route(s, t), l = p.reduce((q, n, k) => q + (k ? Math.hypot(N[n].x - N[p[k - 1]].x, N[n].z - N[p[k - 1]].z) : Math.hypot(N[n].x - from.x, N[n].z - from.z)), Math.hypot(N[t].x - to.x, N[t].z - to.z)); if (l < top) { top = l; best = p; } }
  const last = best[best.length - 1], ids = [best[0] === a.a ? a.b : a.a, ...best, last === b.a ? b.b : b.a], o: Spot[] = [from], way = (i: number) => { const p = N[ids[i]], q = N[ids[i + 1]], dx = Math.sign(q.x - p.x), dz = Math.sign(q.z - p.z), w = city.edge(ids[i], ids[i + 1])!.half + 1.9; return { dx, dz, x: -dz * w, z: dx * w }; };
  for (let i = 1; i < ids.length - 1; i++) { const p = way(i - 1), q = way(i), n = N[ids[i]], on = p.dx === q.dx && p.dz === q.dz, back = p.dx === -q.dx && p.dz === -q.dz; if (!back) o.push({ x: n.x + p.x + (on ? 0 : q.x), z: n.z + p.z + (on ? 0 : q.z) }); } o.push(to); return o;
}
