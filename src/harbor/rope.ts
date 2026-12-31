// Throwing a line to somebody on the roof of a car: hold to throw farther, let go when the mark is on them, then hold to pull them across.
import { ROOF, clamp } from './data';
import type { Car, Traffic, Walker } from './traffic';

/** How short or long a throw may be and still be caught, in meters. */
export const SHORT = 1, LONG = 1.7;
export class Rope {
  state: 'aim' | 'fly' | 'pull' = 'aim'; /** How hard, from 0 to 1. */ power = 0; private up = true; private held = false; private armed = false; t = 0; /** Where it lands, in meters from the thrower. */ land = 0; /** How far across they are, from 0 to 1. */ reel = 0; bad = 0; /** How the last throw went. */ note = ''; flash = 0;
  readonly max: number; readonly d: number; readonly h: number; private from: { x: number; z: number };
  constructor(private tr: Traffic, public who: Walker, public car: Car, private fx: string[], private ease: number, private end: (bad: number) => void) { const m = tr.me, dx = car.x - m.fx, dz = car.z - m.fz; this.d = Math.hypot(dx, dz); this.h = Math.atan2(dx, dz); this.max = Math.max(12, this.d + 4.5); this.from = { x: car.x, z: car.z }; m.fh = this.h; }
  /** How far a throw goes that is let go now. */
  get reach(): number { return this.state === 'aim' ? 2 + this.power * (this.max - 2) : this.land; }
  get good(): boolean { const e = this.reach - this.d; return e > -SHORT && e < LONG; }
  get spot(): { x: number; z: number } { const m = this.tr.me; return { x: m.fx + Math.sin(this.h) * this.reach, z: m.fz + Math.cos(this.h) * this.reach }; }
  get title(): string { return this.state === 'pull' ? 'Hold to pull them across' : this.state === 'fly' ? 'There it goes' : this.note || 'Hold, and let go when the ring is on them'; }
  /** Done, or not needed any more. */ over = false;
  private away = 0;
  /** moved: how hard the player pushes to walk off, which puts the rope down again. */
  tick(dt: number, grab: boolean, moved = 0): void {
    const m = this.tr.me, w = this.who; this.away = this.state === 'aim' && !grab && moved > 0.6 ? this.away + dt : 0; if (!m.foot || this.away > 0.4) { this.over = true; sit(w, this.car); return; } m.fv = 0; m.fh = this.h; this.flash *= Math.exp(-dt * 4); this.t += dt; if (!grab) this.armed = true;
    if (this.state === 'aim') { if (grab && this.armed && this.t > 0.25) { this.held = true; this.power += (this.up ? 1 : -1) * dt * 0.55 * this.ease; if (this.power >= 1) { this.power = 1; this.up = false; } else if (this.power <= 0) { this.power = 0; this.up = true; } } else if (this.held && !grab) { this.held = false; if (this.power < 0.06) { this.power = 0; return; } this.land = this.reach; this.state = 'fly'; this.t = 0; this.fx.push('whoosh'); } return; }
    if (this.state === 'fly') { if (this.t < 0.75) return; if (this.good) { this.state = 'pull'; this.t = 0; this.flash = 1; this.fx.push('note'); return; } if (this.t < 1.5) { if (!this.note || this.flash === 0) this.flash = -1; return; } this.note = this.land < this.d ? 'Too short. Hold a little longer' : 'Too far. Let go a little sooner'; this.bad++; this.state = 'aim'; this.power = 0; this.up = true; this.t = 0; this.fx.push('slip'); return; }
    if (grab) this.reel = Math.min(1, this.reel + dt / 2.6); const u = this.reel, k = clamp((u - 0.18) / 0.82), goal = this.d - 1.4, off = Math.min(1, u / 0.18), F = this.from; w.x = F.x - Math.sin(this.h) * goal * k; w.z = F.z - Math.cos(this.h) * goal * k; w.h = this.h + Math.PI; w.up = (1 - off * off) * ROOF[this.car.ride.type][0]; w.step += grab ? dt * 5 : 0; if (u >= 1) { w.up = 0; this.over = true; this.end(this.bad); }
  }
}
/** Up on the roof of their car. */
export function sit(w: Walker, c: Car): void { const [y, z] = ROOF[c.ride.type]; w.x = c.x + Math.sin(c.h) * z; w.z = c.z + Math.cos(c.h) * z; w.up = y; w.px = w.pz = 0; w.v = 0; }
