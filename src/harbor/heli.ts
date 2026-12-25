// The police helicopter: flown by the officer, or sent by dispatch to hold a light on somebody running.
import type { City } from './city';
import { clamp } from './data';
import type { Inputs, Traffic } from './traffic';

const HIGH = 105, LOW = 11, FAST = 48;
export class Heli {
  x: number; y: number; z: number; h = 0; vx = 0; vy = 0; vz = 0; pitch = 0; roll = 0; spin = 0; mode: 'pad' | 'ground' | 'mine' | 'land' | 'help' | 'home' = 'pad'; t = 0; lx = 0; lz = 0; note = ''; pad: { x: number; y: number; z: number }; private down = { x: 0, z: 0 };
  constructor(private city: City, private tr: Traffic) { const b = city.buildings[city.places[0].b]; this.pad = { x: b.x - 16, y: b.h + 0.16, z: b.z }; this.x = this.pad.x; this.y = this.pad.y; this.z = this.pad.z; this.lx = this.x; this.lz = this.z; }
  get up(): boolean { return this.mode !== 'pad' && this.mode !== 'ground'; }
  get speed(): number { return Math.hypot(this.vx, this.vz); }
  /** The highest roof under or just beside a spot, or 0 for open ground. */
  roof(x: number, z: number, r = 6): number { let top = 0; for (const b of this.city.buildings) if (Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r) top = Math.max(top, b.base + b.h); return top; }
  take(): void { const m = this.tr.me; m.air = true; m.foot = false; m.walkTo = null; m.v = m.vx = m.vz = 0; m.lights = m.siren = false; this.mode = 'mine'; this.t = 0; this.vx = this.vz = 0; this.see(); }
  private see(): void { const m = this.tr.me; m.ax = this.x; m.az = this.z; }
  /** Look for somewhere to set down. Says what is wrong, or nothing if it is fine. */
  land(): string {
    if (Math.hypot(this.x - this.pad.x, this.z - this.pad.z) < 14) { this.down = this.pad; this.mode = 'land'; return ''; }
    if (this.roof(this.x, this.z, 1)) return 'Not on a roof. Find a street, a field or a yard.'; const o = { x: this.x, z: this.z }; for (let k = 0; k < 8; k++) this.city.bump(o, 3.6); if (Math.hypot(o.x - this.x, o.z - this.z) > 13) return 'There is nothing but water down there.'; if (this.roof(o.x, o.z, 3)) return 'It is too tight between these walls.'; this.down = o; this.mode = 'land'; return '';
  }
  help(): void { const p = this.tr.here, a = Math.atan2(this.x - p.x, this.z - p.z), d = Math.min(230, Math.hypot(this.x - p.x, this.z - p.z)); this.x = p.x + Math.sin(a) * d; this.z = p.z + Math.cos(a) * d; this.y = Math.max(45, this.roof(this.x, this.z) + 10); this.mode = 'help'; this.t = 0; this.spin = 1; }
  tick(dt: number, i: Inputs, target: { x: number; z: number; v: number; h: number } | null, quick: boolean): void {
    this.spin += ((this.up ? 1 : 0) - this.spin) * Math.min(1, dt * 0.9); this.t += dt; if (!this.up) { this.vx = this.vz = this.vy = 0; this.pitch *= 0.95; this.roll *= 0.95; return; }
    let wx = 0, wz = 0, wy = 0, turn = 0, snap = 0.95; const s = Math.sin(this.h), c = Math.cos(this.h);
    if (this.mode === 'mine') { const f = i.gas > 0 ? i.gas * FAST : i.gas * 16; wx = s * f; wz = c * f; turn = -i.steer * 1.45; wy = i.lift * 13; if (this.t < 3 && !i.lift) wy = 9; if (!i.gas) snap = 1.3; }
    else if (this.mode === 'land') { const d = this.down; wx = (d.x - this.x) * 1.5; wz = (d.z - this.z) * 1.5; snap = 3; const near = Math.hypot(d.x - this.x, d.z - this.z), floor = d === this.pad ? this.pad.y : 0.14; wy = near > 2.5 && this.y < floor + 9 ? 1.5 : -clamp((this.y - floor) * 0.9, 1.2, 9); if (near < 2.5 && this.y - floor < 0.12) { this.y = floor; this.x = d.x; this.z = d.z; this.touchdown(d === this.pad); return; } }
    else { const T = this.mode === 'home' || !target ? { x: this.pad.x, z: this.pad.z, v: 0, h: 0 } : target, a = this.t * 0.35, R = this.mode === 'help' ? 21 : 0, gx = T.x + Math.sin(T.h) * T.v * 0.9 + Math.sin(a) * R, gz = T.z + Math.cos(T.h) * T.v * 0.9 + Math.cos(a) * R, dx = gx - this.x, dz = gz - this.z, d = Math.hypot(dx, dz) || 1, v = Math.min(quick ? 66 : 52, d * 1.3); wx = dx / d * v; wz = dz / d * v; snap = 2; const goal = this.mode === 'home' && d < 12 ? this.pad.y : 40; wy = clamp((Math.max(goal, d < 12 && this.mode === 'home' ? 0 : this.roof(this.x + this.vx * 0.8, this.z + this.vz * 0.8, 9) + 9) - this.y) * 1.2, -8, 26); const face = Math.atan2(T.x - this.x, T.z - this.z), t = Math.atan2(Math.sin(face - this.h), Math.cos(face - this.h)); turn = clamp(t * 1.8, -1.6, 1.6); if (this.mode === 'home' && d < 1.5 && this.y - this.pad.y < 0.4) { this.x = this.pad.x; this.y = this.pad.y; this.z = this.pad.z; this.mode = 'pad'; return; } }
    const k = 1 - Math.exp(-dt * snap), px = this.vx, pz = this.vz; this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k; this.vy += (wy - this.vy) * (1 - Math.exp(-dt * 3)); this.h += turn * dt; const ax = (this.vx - px) / dt, az = (this.vz - pz) / dt, f = ax * s + az * c; this.pitch += (clamp(f * 0.016 + (this.vx * s + this.vz * c) * 0.0042, -0.3, 0.38) - this.pitch) * Math.min(1, dt * 3); this.roll += (clamp(turn * (0.06 + this.speed * 0.006), -0.45, 0.45) - this.roll) * Math.min(1, dt * 3);
    // Walls stop it, and it rises over what is ahead when it can.
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; if (this.mode === 'mine') { for (const b of this.city.buildings) { if (b.base + b.h + 1.2 < this.y || Math.abs(b.x - nx) > b.w / 2 + 5 || Math.abs(b.z - nz) > b.d / 2 + 5) continue; const ox = b.w / 2 + 5 - Math.abs(nx - b.x), oz = b.d / 2 + 5 - Math.abs(nz - b.z); if (ox < oz) { nx += Math.sign(nx - b.x || 1) * ox; this.vx *= 0.3; } else { nz += Math.sign(nz - b.z || 1) * oz; this.vz *= 0.3; } this.vy = Math.max(this.vy, 7); } nx = clamp(nx, -70, 1240); nz = clamp(nz, -430, 880); }
    this.x = nx; this.z = nz; this.y += this.vy * dt; if (this.mode === 'mine') { const low = Math.max(LOW, this.roof(this.x, this.z, 4) + 2.5); if (this.y < low && this.t > 1.5) { this.y += Math.min(low - this.y, 14 * dt); this.vy = Math.max(0, this.vy); } if (this.y > HIGH) { this.y = HIGH; this.vy = Math.min(0, this.vy); } } if (this.mode === 'mine' || this.mode === 'land') this.see();
    // The light goes where somebody interesting is, or to the ground ahead.
    const out = 6 + this.y * 0.55, gx = target ? target.x : this.x + Math.sin(this.h) * out, gz = target ? target.z : this.z + Math.cos(this.h) * out, q = 1 - Math.exp(-dt * (target ? 9 : 5)); this.lx += (gx - this.lx) * q; this.lz += (gz - this.lz) * q;
  }
  private touchdown(pad: boolean): void { const m = this.tr.me; this.vx = this.vy = this.vz = 0; this.mode = pad ? 'pad' : 'ground'; m.air = false; m.foot = true; if (pad) { const p = this.city.places[0]; m.fx = p.x + 2; m.fz = p.z; } else { const o = { x: this.x + Math.cos(this.h) * 2.8, z: this.z - Math.sin(this.h) * 2.8 }; this.city.bump(o, 0.4); m.fx = o.x; m.fz = o.z; } m.fh = this.h; m.fv = 0; this.note = pad ? 'pad' : 'ground'; }
}
