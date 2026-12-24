// The scene behind the title: a fleet passing a busy station.
import { newSkirmish } from './game';
import { Renderer, View } from './render';
import { State, Unit, addBld, addUnit } from './sim';
import type { UnitKind } from './data';

const FLEET: [UnitKind, number, number][] = [['fox', 110, 0], ['carrier', -30, 0], ['hare', 60, 70], ['hare', 60, -70], ['spear', 10, 105], ['spear', 10, -105], ['sling', -60, 85], ['sling', -60, -85], ['bomber', -120, 55], ['bomber', -120, -55], ['ram', -150, 0], ['tender', -95, 0]];
export class Showcase {
  private s: State | null = null; private t = 0; private fleet: Unit[] = []; private wings: Unit[] = []; private x = 0; private y = 0;
  private view: View = { cam: { x: 0, y: 0, z: 1 }, w: 1, h: 1, sel: new Set(), box: null, ghost: null, pings: [], alpha: 1, hover: null };
  private make(): State {
    const s = newSkirmish({ style: 'meadow', size: 'small', foes: 1, diff: 'easy', seed: 11, wild: false }); s.revealAll = true; const hall = s.blds.find((b) => b.team === 0)!; hall.level = 3; this.x = hall.x; this.y = hall.y;
    // Clear some room round the station, then dress it.
    const { w, h, t } = s.map, cx = hall.tx + 1, cy = hall.ty + 1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - cx, y - cy); if (d > 3 && d < 8.5 && t[y * w + x] !== 4) t[y * w + x] = 0; }
    for (const [k, x, y] of [['tower', -5, -2], ['house', 4, -3], ['dock', -5, 3], ['shop', 4, 2]] as const) { const tx = hall.tx + x, ty = hall.ty + y; if (tx > 0 && ty > 0 && tx < w - 4 && ty < h - 4) addBld(s, 0, k, tx, ty); }
    this.fleet = FLEET.map(([k]) => addUnit(s, 0, k, hall.x, hall.y)); this.wings = Array.from({ length: 6 }, () => addUnit(s, 0, 'fighter', hall.x, hall.y)); return s;
  }
  private put(u: Unit, x: number, y: number, a: number): void { u.x = x; u.y = y; u.px = x - Math.cos(a); u.py = y - Math.sin(a); u.ang = a; }
  draw(R: Renderer, dt: number): void {
    if (document.hidden) return; const s = this.s ?? (this.s = this.make()), v = this.view; this.t += dt; s.time += dt; const W = window.innerWidth, H = window.innerHeight; if (v.w !== W || v.h !== H || R.stage.w !== W || R.stage.h !== H) { v.w = W; v.h = H; R.resize(W, H); }
    const a = this.t * 0.055, rad = 400, fx = this.x + Math.cos(a) * rad, fy = this.y + Math.sin(a) * rad, h = a + Math.PI / 2, c = Math.cos(h), n = Math.sin(h); FLEET.forEach(([, f, q], i) => this.put(this.fleet[i], fx + c * f - n * q, fy + n * f + c * q, h)); const lead = this.fleet[1]; this.wings.forEach((u, i) => { const b = this.t * 0.9 + i * 1.047; this.put(u, lead.x + Math.cos(b) * 105, lead.y + Math.sin(b) * 105, b + Math.PI / 2); });
    v.cam.z = W < 760 ? 1.1 : 1.7; const mx = this.x + (fx - this.x) * 0.72, my = this.y + (fy - this.y) * 0.72 + (W < 760 ? 60 : -95); v.cam.x = mx - W / v.cam.z / 2; v.cam.y = my - H / v.cam.z / 2; R.draw(s, v); R.bare();
  }
}
