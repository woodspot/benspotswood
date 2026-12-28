// The cargo plane: taxiing, taking off, flying, landing, and Otto, who can fly it too.
import type { City } from './city';
import { clamp } from './data';
import { Heli } from './heli';
import { WET, along, floor, highest, near, place, roofAt, runway, stand, type Port } from './isles';
import type { Inputs, Traffic } from './traffic';

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Speeds in meters a second: too slow to fly, enough to leave the ground, coming in, and as fast as it goes. */
export const STALL = 27, LIFT = 31, SLOW = 39, TOP = 78, CEILING = 620; /** The speed that goes with no throttle at all. */ const IDLE = 24; /** The steepest the nose goes, up and down. */ const UP = 0.38, DOWN = 0.36;
export interface Touch { /** How fast it came down. */ sink: number; port: Port | null; /** How far off the middle of the runway. */ off: number; bounces: number }
export class Plane extends Heli {
  /** Speed through the air. */ v = 0; /** The speed asked for, which is where the throttle stands. */ want = 0; /** How far it leans into a turn: above 0 is to the left. */ bank = 0; /** Where the nose points, up or down, and where the plane is really going. */ nose = 0; path = 0; /** The controls, as the flaps show them. */ hx = 0; hy = 0; private p = 0; private q = 0; private slip = 0; /** How hard the engines work, for sound and smoke. */ power = 0; /** On its wheels. */ low = true; /** Standing still beside the terminal, with the doors open. */ parked = true; /** Too slow to stay up. */ stalling = false; /** How the last landing went, until somebody has read it. */ touch: Touch | null = null; /** How it went wrong. */ why: '' | 'water' | 'ground' | 'building' | 'hard' = ''; /** How rough the ride is right now: 0 is smooth. */ rough = 0; /** Heavy loads take longer to get going. */ heavy = 1; /** Wind that throws it about. */ gusts = 0; /** Light on the ground ahead when coming in. */ lamp = 0; prop = 0; /** Counts down after the tires touch, for the smoke. */ puffs = 0;
  /** What Otto is doing. */ otto: { port: Port; /** 1 lands along the runway's own heading, -1 against it. */ way: 1 | -1; final: boolean; land: boolean } | null = null; private best = 0; private hops = 0; private wob = 0;
  constructor(city: City, private t2: Traffic) { super(city, t2); this.mode = 'mine'; }
  /** The throttle, from 0 to 1. It stays where it is put. */
  get throttle(): number { return clamp((this.want - IDLE) / (TOP * this.gain - IDLE), 0, 1); }
  private lever(gas: number, dt: number): void { const top = TOP * this.gain; this.want = clamp(this.want + gas * (top - IDLE) * 0.55 * dt, IDLE, top); }
  override get up(): boolean { return !this.low; }
  override get speed(): number { return this.v; }
  /** Buildings in the city and on the islands. */
  override roof(x: number, z: number, r = 6): number { return Math.max(super.roof(x, z, r), x < -80 || x > 1240 || z < -460 || z > 900 ? roofAt(x, z, r * 0.4) : 0); }
  private show(): void { const m = this.t2.me; m.ax = this.x; m.az = this.z; }
  /** Beside the terminal. */
  park(p: Port): void { const s = stand(p), m = this.t2.me; m.air = true; m.foot = false; m.walkTo = null; m.v = m.vx = m.vz = 0; m.lights = m.siren = false; this.x = s.x; this.z = s.z; this.h = s.h; this.y = p.id === 'skerry' ? 0.24 : p.y + 0.06; this.v = this.want = this.vx = this.vy = this.vz = this.power = this.pitch = this.roll = this.bank = this.hurt = this.nose = this.path = this.p = this.q = this.slip = this.hx = this.hy = 0; this.low = this.parked = true; this.stalling = this.warn = false; this.mode = 'mine'; this.why = ''; this.touch = null; this.otto = null; this.t = 0; this.show(); }
  /** At the end of the runway, pointing down it. */
  lineup(p: Port, way: 1 | -1 = p.way ?? 1): void { const s = Math.sin(p.a) * way, c = Math.cos(p.a) * way, d = p.len / 2 - 14; this.x = p.x - s * d; this.z = p.z - c * d; this.h = p.a + (way < 0 ? Math.PI : 0); this.y = p.y; this.parked = false; this.low = true; this.v = this.want = this.nose = this.path = this.bank = this.p = this.q = this.slip = 0; this.t = 0; this.show(); }
  override take(): void { /* The pilot never leaves the plane. */ }
  override land(): string { return ''; }
  override tick(dt: number, i: Inputs): void {
    this.t += dt; this.puffs = Math.max(0, this.puffs - dt * 1.4); this.rough = 0; this.show(); const spin = this.mode === 'crash' || this.mode === 'wreck' ? 0 : this.parked ? 0.12 : 0.4 + this.power * 0.6; this.prop += (spin - this.prop) * Math.min(1, dt * 1.6); this.spin = this.prop;
    if (this.mode === 'crash') { this.fall(dt); return; } if (this.mode === 'wreck' || this.parked) { this.power = 0; return; } if (this.low) this.roll_(dt, i); else this.fly(dt, i); this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; this.after(dt); this.show();
    this.lx = this.x + Math.sin(this.h) * 34; this.lz = this.z + Math.cos(this.h) * 34; const high = this.y - floor(this.x, this.z); this.lamp += ((high < 70 ? 1 : 0) - this.lamp) * Math.min(1, dt * 2);
  }
  /** On the ground: the throttle pushes, and pulling it back also brakes. */
  private roll_(dt: number, i: Inputs): void {
    const top = TOP * this.gain, on = runway(this.x, this.z), soft = on ? (on.grass ? 0.35 : 0) : 0.9; this.lever(i.gas < 0 ? i.gas * 2.5 : i.gas * 1.5, dt); this.power += (this.throttle - this.power) * Math.min(1, dt * 4); let a = this.power * 7.4 / this.heavy * this.gain * (1 - this.v / (top * 1.25)); a -= i.gas < 0 ? 9 * -i.gas : this.power < 0.1 ? 1.4 + soft : soft * 0.5; this.v = Math.max(0, this.v + a * dt); const turn = -i.steer * Math.min(this.v / 5, 1) * (0.75 / (1 + this.v / 26)); this.h += turn * dt; this.sticks(i, dt); this.bank += (turn * this.v * -0.006 - this.bank) * Math.min(1, dt * 5); this.roll = -this.bank; /* The nose comes up first, once there is enough wind under the wings, and settles slowly after landing. */ const lift = this.v > 24 ? Math.max(0, i.lift) * 0.17 * clamp((this.v - 24) / 6, 0, 1) : 0; this.nose += (lift - this.nose) * Math.min(1, dt * (lift ? 3 : 1.8)); this.pitch = -this.nose; this.vx = Math.sin(this.h) * this.v; this.vz = Math.cos(this.h) * this.v; this.vy = 0;
    const g = floor(this.x + this.vx * dt, this.z + this.vz * dt), rise = floor(this.x + Math.sin(this.h) * 5, this.z + Math.cos(this.h) * 5) - floor(this.x, this.z); if (g < WET) { this.crash('water'); return; } if (rise > 1.6 || rise < -2.6) { if (this.v > 13) { this.crash('ground'); return; } if (rise > 1.6) this.v = Math.min(this.v, 1); } this.y += (g - this.y) * Math.min(1, dt * 14); if (soft > 0.5 && this.v > 9) this.rough = 0.5; if (this.hits()) return;
    if (this.v > LIFT && this.nose > 0.05 || this.v > LIFT + 24) { this.low = false; this.path = 0.03; this.vy = 1.2; this.p = this.q = this.slip = 0; this.y += 0.05; this.best = 0; this.hops = 0; this.touch = null; }
  }
  /** The stick moves the nose and the wings, and the plane follows a moment later. Climbing costs speed, diving gives it back, and with less power it sinks. */
  private fly(dt: number, i: Inputs): void {
    const top = TOP * this.gain, g = floor(this.x, this.z), high = this.y - g, ease = (k: number) => 1 - Math.exp(-dt * k); this.lever(i.gas, dt); this.sticks(i, dt); const feel = clamp((this.v - 16) / 22, 0.25, 1), w = this.gusts; this.wob += dt; const T = this.wob, air = (0.06 + w) * (0.7 + 0.3 * Math.sin(T * 0.41)), sway = Math.sin(T * 1.3) * 0.5 + Math.sin(T * 2.9 + 1) * 0.3 + Math.sin(T * 0.53 + 2) * 0.4, heave = Math.sin(T * 1.7 + 0.6) * 0.5 + Math.sin(T * 3.7) * 0.25 + Math.sin(T * 0.7) * 0.4;
    const lean = -i.steer * clamp(0.2 + (high - 4) / 70, 0.2, 1), dp = clamp((lean - this.bank) * (Math.abs(i.steer) > 0.05 ? 2.7 : 1.7), -1.5, 1.5) * feel + sway * air * 0.16; this.p += (dp - this.p) * ease(6); this.bank += this.p * dt;
    let to = (i.lift > 0 ? UP : DOWN) * i.lift + this.trim(high); to = Math.max(to, -(0.055 + Math.max(0, high) * 0.0045)); if (this.y > CEILING - 60) to = Math.min(to, (CEILING - this.y) * 0.004); const dq = clamp((to - this.nose) * 2.3, -0.62, 0.62) * feel + heave * air * 0.05; this.q += (dq - this.q) * ease(5.5); this.nose += this.q * dt;
    this.path += (this.nose - this.path) * ease(2.5 * feel) - (1 / Math.max(0.5, Math.cos(this.bank)) - 1) * 0.07 * dt; const sag = this.v < 35 ? (35 - this.v) * 0.42 : 0, was = this.vy; this.stalling = this.v < STALL && high > 2; if (this.stalling) this.nose -= dt * 0.12; this.vy = this.v * Math.sin(this.path) - sag + heave * w * 1.5;
    const pull = clamp((this.want - this.v) * 0.36, -4.4, 5 / this.heavy); this.v = Math.max(14, this.v + (pull - 9.8 * Math.sin(this.path) * 0.8 - Math.abs(this.bank) * this.v * 0.004) * dt); this.power += (clamp(0.3 + (this.want / top) * 0.5 + pull * 0.05, 0.08, 1) - this.power) * ease(2);
    const turn = Math.tan(clamp(this.bank, -1.15, 1.15)) * 17 / Math.max(30, this.v) * (1 + Math.max(0, i.lift) * 0.35) * dt; this.h += turn; /* It slides a little toward the outside of the turn before it follows its nose. */ this.slip = (this.slip + turn) * Math.exp(-dt * 3); this.guide(dt, i, high); const way = this.h - this.slip, flat = this.v * Math.cos(this.path); this.vx = Math.sin(way) * flat; this.vz = Math.cos(way) * flat;
    this.roll = -this.bank; this.pitch = -(this.nose + clamp((48 - this.v) * 0.0075, -0.03, 0.14)); this.rough = Math.max(0, Math.abs(this.bank) - 0.93) * 2.2 + Math.max(0, Math.abs(this.vy - was) / dt - 19) * 0.04 + (this.stalling ? 0.5 : 0) + w * 0.12;
    const ahead = highest(this.x, this.z, this.h, this.v * 5); this.warn = high > 8 && (ahead > this.y + Math.max(0, this.vy) * 4 - 6 || this.close()); this.keep(dt);
  }
  /** Lined up and low, it leans a little toward the middle of the runway by itself, as long as nobody is steering hard. */
  private guide(dt: number, i: Inputs, high: number): void { const p = near(this.x, this.z); if (this.otto || high > 70 || high < 9 || this.want > 56) return; for (const w of [1, -1] as const) { const q = this.slot(p, w); if ((p.way && p.way !== w) || q.back < -p.len * 0.6 || q.back > 1000 || Math.abs(q.side) > 25 + q.back * 0.12 || Math.abs(q.e) > 0.4) continue; const want = q.e - clamp(q.side / Math.max(90, q.back * 0.4), -0.35, 0.35); this.h += clamp(want * 0.6, -0.045, 0.045) * (1 - Math.abs(i.steer) * 0.6) * dt; } }
  /** With the power well back, the nose drops a little by itself, and comes up again close to the ground. */
  private trim(high: number): number { return -clamp((45 - this.want) * 0.008, 0, 0.085) * clamp(high / 10, 0.12, 1); }
  /** Where the controls are, for the flaps on the wings and tail. */
  private sticks(i: Inputs, dt: number): void { const k = Math.min(1, dt * 14); this.hx += (i.steer - this.hx) * k; this.hy += (i.lift - this.hy) * k; }
  /** How far to move the stick to go up or down this fast. */
  private rise(vy: number): number { const high = this.y - floor(this.x, this.z), v = Math.max(28, this.v), to = clamp((vy + (this.v < 35 ? (35 - this.v) * 0.42 : 0)) / v, -0.26, 0.26), a = to + (to - this.path) * 0.7 - this.trim(high); return clamp(a / (a > 0 ? UP : DOWN), -1, 1); }
  /** A building in the way within a few seconds. */
  private close(): boolean { for (let k = 1; k < 7; k++) { const d = this.v * k * 0.55; if (this.roof(this.x + Math.sin(this.h) * d, this.z + Math.cos(this.h) * d, 5) > this.y + this.vy * k * 0.4 - 2) return true; } return false; }
  /** Nobody flies off the edge of the map. */
  private keep(dt: number): void { const cx = 1100, cz = -900, d = Math.hypot(this.x - cx, this.z - cz); if (d > 6200) { const t = wrap(Math.atan2(cx - this.x, cz - this.z) - this.h); this.h += clamp(t, -1, 1) * 0.5 * dt; } }
  private hits(): boolean { if (this.roof(this.x + Math.sin(this.h) * 3, this.z + Math.cos(this.h) * 3, 2) < this.y + 1) return false; if (this.low && this.v < 9) { this.x -= Math.sin(this.h) * 1.5; this.z -= Math.cos(this.h) * 1.5; this.v = 0; return true; } this.crash('building'); return true; }
  /** Back on the ground, one way or another. */
  private after(dt: number): void {
    if (this.low || this.mode !== 'mine' || this.hits()) return; const g = floor(this.x, this.z); this.best = this.y - g > 20 ? 0 : this.best; if (this.y > g) return; const sink = -this.vy; if (g < WET) { this.crash('water'); return; } const on = runway(this.x, this.z), rise = Math.abs(floor(this.x + Math.sin(this.h) * 9, this.z + Math.cos(this.h) * 9) - g); if (Math.abs(this.bank) > 0.55 || rise > 2.4) { this.crash('ground'); return; } if (sink > 8.5) { this.crash('hard'); return; }
    this.y = g; this.best = Math.max(this.best, sink); if (sink > 4.2) { this.vy = sink * 0.3; this.path = this.vy / Math.max(20, this.v); this.nose = Math.max(this.nose, this.path); this.q = 0; this.hops++; this.hurt = Math.min(0.9, this.hurt + (sink - 3.5) * 0.05); this.t2.bangs.push({ x: this.x, z: this.z, hard: sink, what: 'air' }); return; } this.vy = this.path = this.p = this.q = this.slip = 0; this.low = true; this.v = Math.max(0, this.v - dt); this.touch = { sink: this.best, port: on, off: on ? Math.abs(along(on, this.x, this.z)[1]) : 99, bounces: this.hops }; this.puffs = 1; /* The power comes off, unless it was well up to go round again. */ if (this.throttle < 0.45) this.want = IDLE;
  }
  private crash(why: Plane['why']): void { this.why = why; this.mode = 'crash'; this.t = 0; this.power = 0; this.otto = null; this.stalling = this.warn = false; if (why === 'water') { this.vy = 0; this.vx *= 0.35; this.vz *= 0.35; } else { this.vy = Math.max(2, -this.vy * 0.3); this.vx *= -0.12; this.vz *= -0.12; } this.v = 0; this.low = false; this.t2.bangs.push({ x: this.x, z: this.z, hard: 14, what: 'air' }); }
  private fall(dt: number): void { this.x += this.vx * dt; this.z += this.vz * dt; this.vx *= Math.exp(-dt * 1.4); this.vz *= Math.exp(-dt * 1.4); const g = floor(this.x, this.z), sea = g < WET; this.vy -= (sea && this.y < WET ? 1.2 : 9) * dt; this.y = Math.max(sea ? WET - 3 : g, this.y + this.vy * dt); if (sea && this.y < WET) this.vy = Math.max(this.vy, -0.7); this.roll += (0.42 - this.roll) * Math.min(1, dt * 0.9); this.pitch += (0.14 - this.pitch) * Math.min(1, dt); this.show(); if (this.t > 3.6) { this.mode = 'wreck'; this.note = 'crash'; } }
  /** Whether Otto could take it straight in from here. */
  private slot(p: Port, way: 1 | -1): { back: number; side: number; e: number } { const [u, v] = along(p, this.x, this.z); return { back: -(u * way) + (90 - p.len / 2), side: v * way, e: wrap(p.a + (way < 0 ? Math.PI : 0) - this.h) }; }
  /** Send Otto somewhere. `land` means all the way down, not only to where the runway is dead ahead. */
  fly_(p: Port, land = false): void { const fix = (w: 1 | -1) => { const s = Math.sin(p.a) * w, c = Math.cos(p.a) * w, d = p.len / 2 + 1700; return Math.hypot(p.x - s * d - this.x, p.z - c * d - this.z); }; const now = !this.low ? ([1, -1] as const).find((w) => { const q = this.slot(p, w); return (!p.way || p.way === w) && q.back > 350 && Math.abs(q.side) < q.back * 0.3 && Math.abs(q.e) < 0.7; }) : undefined; this.otto = { port: p, way: now ?? p.way ?? (fix(1) < fix(-1) ? 1 : -1), final: !!now, land }; }
  /** Lined up with the runway, and close enough to hand over. */
  get ready(): boolean { const o = this.otto; if (!o?.final || this.low) return false; const q = this.slot(o.port, o.way); return q.back < 1050 && Math.abs(q.side) < 40 && Math.abs(q.e) < 0.12; }
  /** The height to be at, so far from the runway. */
  static path(p: Port, back: number): number { return p.y + 1 + Math.max(0, back) * 0.075; }
  /** Straight to a height, and level there. */
  hold(alt: number): number { return this.rise(clamp((alt - this.y) * 0.22, -7, 12)); }
  /** What Otto does with the controls. */
  hand(): { steer: number; gas: number; lift: number } {
    const o = this.otto!, p = o.port, q = this.slot(p, o.way), speed = (v: number) => clamp((v - this.want) * 0.4, -1, 1); if (this.low) { if (this.touch) return { steer: clamp(-q.e * 2.4, -1, 1), gas: this.v > 0.5 ? -0.8 : 0, lift: 0 }; const on = runway(this.x, this.z), off = on ? wrap(on.a + (Math.abs(wrap(on.a - this.h)) > 1.57 ? Math.PI : 0) - this.h) : 0; return { steer: clamp(-off * 3, -1, 1), gas: 1, lift: this.v > LIFT + 1 ? 0.6 : 0 }; }
    const g = floor(this.x, this.z), high = this.y - g; if (o.final && (q.back < -p.len * 0.55 || (Math.abs(q.side) > 60 && q.back < 250))) { o.final = false; o.land = o.land && true; }
    if (!o.final) { const s = Math.sin(p.a) * o.way, c = Math.cos(p.a) * o.way, d = p.len / 2 + 1700, fx = p.x - s * d, fz = p.z - c * d, D = Math.hypot(fx - this.x, fz - this.z), e = wrap(Math.atan2(fx - this.x, fz - this.z) - this.h), top = Math.max(highest(this.x, this.z, this.h, 900), highest(this.x, this.z, this.h + clamp(e, -1, 1), 700)), alt = Math.max(top + 80, D < 900 ? Plane.path(p, 1600) + 20 : 210); if (D < 330 || (q.back > 1100 && Math.abs(q.side) < q.back * 0.16 && Math.abs(q.e) < 0.6)) o.final = true; /* Straight on until well clear of the hills round the airport. */ const home = near(this.x, this.z), leaving = this.vy > 0 && this.y < home.y + 125 && Math.hypot(home.x - this.x, home.z - this.z) < home.len / 2 + 1100 && Math.abs(along(home, this.x, this.z)[1]) < 90; return { steer: leaving || (high < 25 && this.vy > 0) ? 0 : clamp(-e * 1.5, -1, 1), gas: speed(D < 800 ? 50 : TOP * this.gain), lift: this.rise(clamp((alt - this.y) * 0.22, -8, 13)) }; }
    const cut = clamp(q.side / Math.max(130, q.back * 0.42), -1, 1), e = wrap(q.e - cut * 0.75), alt = Plane.path(p, q.back), flare = high < 7, v = flare ? 33 : SLOW + clamp((q.back - 500) * 0.02, 0, 14), top = highest(this.x, this.z, this.h, 320) + 25, over = q.back > 700 && top > this.y; return { steer: clamp(-e * 2.2, -1, 1), gas: speed(v), lift: this.rise(over ? 9 : flare ? -(0.55 + high * 0.24) : clamp((q.back > 0 ? -this.v * 0.075 : 0) + (alt - this.y) * 0.4, -7, 9)) };
  }
  get where(): string { return place(this.x, this.z); }
  get port(): Port { return near(this.x, this.z); }
}
