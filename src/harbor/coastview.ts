// Drawing the mainland and Blackreef: the ground in big tiles, and buildings and trees a few squares at a time as the plane comes near.
import * as THREE from 'three';
import { Flock } from '../gfx/flock';
import type { Patch, Quality } from '../gfx/stage';
import { inSquare, streets, FIELDS, LOT, SHEETS, built, cellOf, hash, lots, wide, type Sheet } from './coast';
import { ISLE_MODELS, PROPS, model } from './models';
import { COAST, WALLS } from './surfaces';

type Mat = (p: Patch, o?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
const hex = (n: number) => new THREE.Color(n), WHITE = hex(0xffffff), DARK = hex(0x3c4046), ROOFS = [0x7a3c30, 0x4a5058, 0x5e4636, 0x3e5a58, 0x8a5a40, 0x35393e].map(hex), GREENS = [0x33591f, 0x3d6426, 0x2a4a20, 0x4a6a2c].map(hex), PINES = [0x1d3a22, 0x25452a].map(hex), SIDE = 8, WIDE = LOT * SIDE;
interface Patch_ { x: number; z: number; big: Flock | null; small: Flock[] | null; wood: Flock[] | null }
export class CoastView {
  group = new THREE.Group(); private walls: THREE.Material; private patches = new Map<string, Patch_>(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0); private reach: number[]; private order: [number, number][] = [];
  constructor(parent: THREE.Object3D, mat: Mat, private kit: THREE.Material, quality: Quality, /** Only the ground and the woods: the streets are drawn by somebody else. */ private bare = false) {
    parent.add(this.group); this.walls = mat(WALLS); this.reach = quality === 'low' ? [5200, 1500, 700] : quality === 'medium' ? [8500, 2500, 1200] : [12500, 3800, 2000]; const ground = mat(COAST); for (const s of SHEETS.slice(0, bare ? 1 : 9)) this.tiles(s, ground); if (bare) this.reach = [1500, 0, quality === 'low' ? 500 : 900];
    const R = Math.ceil(this.reach[0] / WIDE) + 1; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) this.order.push([i, j]); this.order.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
  }
  /** The ground, cut into tiles so that whatever is behind you costs nothing. */
  private tiles(s: Sheet, mat: THREE.Material): void {
    const H = s.heights, W = s.nx + 1, T = 28, h = (i: number, j: number) => H[Math.max(0, Math.min(s.nz, j)) * W + Math.max(0, Math.min(s.nx, i))]; for (let tj = 0; tj < s.nz; tj += T) for (let ti = 0; ti < s.nx; ti += T) {
      if (this.bare) { this.wait.push({ x: s.x0 + (ti + T / 2) * s.cell, z: s.z0 + (tj + T / 2) * s.cell, make: () => this.tile(s, ti, tj, T, h, mat) }); continue; } this.tile(s, ti, tj, T, h, mat);
    }
  }
  /** Tiles that have not been needed yet. */ private wait: { x: number; z: number; make: () => void }[] = [];
  private tile(s: Sheet, ti: number, tj: number, T: number, h: (i: number, j: number) => number, mat: THREE.Material): void {
      const w = Math.min(T, s.nx - ti), d = Math.min(T, s.nz - tj), pos: number[] = [], nor: number[] = [], k: number[] = [], ix: number[] = []; let top = -9; for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++) { const I = ti + i, J = tj + j, x = s.x0 + I * s.cell, z = s.z0 + J * s.cell, y = h(I, J), nx = h(I - 1, J) - h(I + 1, J), nz = h(I, J - 1) - h(I, J + 1), l = Math.hypot(nx, nz, 2 * s.cell); top = Math.max(top, y); pos.push(x, y - 0.06, z); nor.push(nx / l, 2 * s.cell / l, nz / l); k.push(s === SHEETS[0] && !streets(x, z, 40) ? Math.min(0.02, built(x, z)) : built(x, z)); }
      if (top < -7.9) return; for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const a = j * (w + 1) + i, b = a + 1, c = a + w + 1; ix.push(a, c, b, c, c + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.group.add(m);
  }
  private at(x: number, y: number, z: number, a: number, sx: number, sy = sx, sz = sx): THREE.Matrix4 { return this.m.compose(this.p.set(x, y, z), this.q.setFromAxisAngle(this.up, a), this.s.set(sx, sy, sz)); }
  private seal(f: Flock, i: number, j: number, high: number): Flock | null { f.end(); if (!f.n) { f.drop(); return null; } f.mesh.frustumCulled = true; f.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3((i + 0.5) * WIDE, high, (j + 0.5) * WIDE), WIDE * 0.75 + high); return f; }
  private each(i: number, j: number, f: (a: number, b: number) => void): void { for (let a = 0; a < SIDE; a++) for (let b = 0; b < SIDE; b++) f(i * SIDE + a, j * SIDE + b); }
  /** Boxes for the tall ones, seen from far off, or for the small ones, with their roofs. */
  private houses(i: number, j: number, tall: boolean): Flock[] {
    const box = new Flock(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.walls, this.group, !tall, 32), roof = tall ? null : new Flock(model(PROPS, 'gable'), this.kit, this.group, false, 32); let high = 20;
    this.each(i, j, (a, b) => { for (const o of lots(a, b)) { if (o.h + o.up > 13 !== tall) continue; const sink = o.up ? 0 : 3; high = Math.max(high, o.y + (o.up + o.h) / 2); box.put(this.at(o.x, o.y + o.up - sink, o.z, 0, o.w, o.h + sink, o.d), hex(o.tint), DARK, o.w, o.d, o.h + sink, o.kind * 1000 + o.seed); if (o.roof) roof!.put(this.at(o.x, o.y + o.up + o.h - 0.04, o.z, 0, o.w + 1, 2.6, o.d + 1), ROOFS[o.seed % 6], hex(o.tint), 0, 1, 0, 0); } });
    return [this.seal(box, i, j, high), roof && this.seal(roof, i, j, high)].filter((f): f is Flock => !!f);
  }
  private trees(i: number, j: number): Flock[] {
    const F = { round: new Flock(model(ISLE_MODELS, 'round'), this.kit, this.group, false, 32), pine: new Flock(model(ISLE_MODELS, 'pine'), this.kit, this.group, false, 32) }; this.each(i, j, (a, b) => { const X = (a + 0.5) * LOT, Z = (b + 0.5) * LOT, k = built(X, Z), y = wide(X, Z), city = inSquare(a, b); if (city ? this.bare : y < 4 || y > 620) return; const wood = hash(a >> 2, b >> 2, 5) > 0.55, n = k > 0.39 ? (lots(a, b).length ? 2 : 14) : k > 0.08 ? 6 : wood ? 12 : 2; for (let t = 0; t < n; t++) { const u = hash(a, b, 200 + t) - 0.5, v = hash(a, b, 300 + t) - 0.5, park = k > 0.39 && !lots(a, b).length, x = X + u * (k > 0.08 ? 92 : LOT), z = Z + (k > 0.08 && !park ? (t % 2 ? 44 : -10 + v * 26) : v * LOT); if (lots(a, b).some((o) => Math.abs(o.x - x) < o.w / 2 + 3 && Math.abs(o.z - z) < o.d / 2 + 3)) continue; const g = wide(x, z); if ((city ? g < -0.35 : g < 3) || Math.abs(wide(x + 6, z) - g) > 6 || (k < 0.08 && runs(x, z))) continue; const p = g > 180 || hash(a, b, 400 + t) < 0.3; (p ? F.pine : F.round).put(this.at(x, g - 0.3, z, u * 9, 0.8 + hash(a, b, 500 + t) * 0.7), (p ? PINES[t % 2] : GREENS[t % 4]), WHITE, u * 6, 1, 0, 0); } });
    return [this.seal(F.round, i, j, 30), this.seal(F.pine, i, j, 30)].filter((f): f is Flock => !!f);
  }
  /** Call every frame. It builds one piece at a time, nearest first, so flying in never stutters. */
  tick(cam: THREE.Vector3): void {
    const ci = Math.floor(cam.x / WIDE), cj = Math.floor(cam.z / WIDE), [A, B, C] = this.reach, off = (i: number, j: number) => Math.hypot((i + 0.5) * WIDE - cam.x, (j + 0.5) * WIDE - cam.z, cam.y * 0.6) - WIDE * 0.6; let left = 1; if (this.wait.length) { const near = (w: { x: number; z: number }) => Math.max(Math.abs(w.x - cam.x), Math.abs(w.z - cam.z)); this.wait = this.wait.filter((w) => { if (near(w) > 2500) return true; w.make(); return false; }); }
    for (const [a, b] of this.order) { const i = ci + a, j = cj + b; if (cellOf(-1100) < i * SIDE || (i + 1) * WIDE < -15100 || (j + 1) * WIDE < -8200 || j * WIDE > 6100) continue; const d = off(i, j); if (d > A) continue; const key = `${i},${j}`; let P = this.patches.get(key); if (!P) { P = { x: i, z: j, big: null, small: null, wood: null }; this.patches.set(key, P); if (!this.bare) P.big = this.houses(i, j, true)[0] ?? null; left--; } if (d < B && !P.small && left > 0) { P.small = this.houses(i, j, false); left--; } if (d < C && !P.wood && left > 0) { P.wood = this.trees(i, j); left--; } if (left <= 0) break; }
    for (const [key, P] of this.patches) { const d = off(P.x, P.z); if (d > A * 1.15) { P.big?.drop(); for (const f of [...P.small ?? [], ...P.wood ?? []]) f.drop(); this.patches.delete(key); continue; } if (P.small && d > B * 1.2) { for (const f of P.small) f.drop(); P.small = null; } if (P.wood && d > C * 1.25) { for (const f of P.wood) f.drop(); P.wood = null; } }
  }
}
/** Close to a runway of the mainland, where nothing may grow. */
const runs = (x: number, z: number): boolean => FIELDS.some((f) => { const s = Math.sin(f[2]), c = Math.cos(f[2]), dx = x - f[0], dz = z - f[1], u = Math.abs(dx * s + dz * c), v = Math.abs(dx * c - dz * s); return u < f[3] + 900 && v < 200; });
