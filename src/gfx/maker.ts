// Builds models out of simple shapes and joins them into one mesh, so a whole ship or house draws at once.
import * as THREE from 'three';

/** How a part looks. `a` and `b` are how much it takes the owner's two colors; `glow` lights up; `id` tells lit windows apart. */
export interface Look { c: number; a?: number; b?: number; glow?: number; id?: number; metal?: number; rough?: number }
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color();
export interface Rib { x: number; w: number; h: number; y?: number; z?: number; sq?: number }

export class Maker {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private mask: number[] = []; private surf: number[] = [];
  /** Everything added is placed through this first: useful for mirrored wings and repeated parts. */
  base = new THREE.Matrix4();
  at(x = 0, y = 0, z = 0, ry = 0, s = 1): this { this.base.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), SC.set(s, s, s)); return this; }
  add(g: THREE.BufferGeometry, k: Look, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): this {
    const n = g.index ? g.toNonIndexed() : g.clone(); M4.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), SC.set(sx, sy, sz)).premultiply(this.base); n.applyMatrix4(M4);
    const p = n.attributes.position.array, q = n.attributes.normal.array, len = p.length / 3, flip = M4.determinant() < 0; C.setHex(k.c);
    for (let i = 0; i < len; i++) { const j = flip ? (i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1) : i; for (let a = 0; a < 3; a++) { this.pos.push(p[j * 3 + a]); this.nor.push(q[j * 3 + a]); } this.col.push(C.r, C.g, C.b); this.mask.push(k.a ?? 0, k.b ?? 0, k.glow ?? 0, k.id ?? 0); this.surf.push(k.metal ?? 0, k.rough ?? 0.8); }
    n.dispose(); g.dispose(); return this;
  }
  /** A box standing on y, centered on x and z. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, k: Look, ry = 0): this { return this.add(new THREE.BoxGeometry(w, h, d), k, x, y + h / 2, z, 0, ry, 0); }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, k: Look, seg = 12): this { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), k, x, y + h / 2, z); }
  /** A tube along x. */
  pipe(x: number, y: number, z: number, r0: number, r1: number, len: number, k: Look, seg = 12): this { return this.add(new THREE.CylinderGeometry(r1, r0, len, seg), k, x, y, z, 0, 0, -Math.PI / 2); }
  ball(x: number, y: number, z: number, r: number, k: Look, sx = 1, sy = 1, sz = 1, seg = 14): this { return this.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), k, x, y, z, 0, 0, 0, sx, sy, sz); }
  ring(x: number, y: number, z: number, r: number, t: number, k: Look, rx = Math.PI / 2, seg = 32, ry = 0, arc = Math.PI * 2): this { return this.add(new THREE.TorusGeometry(r, t, 8, seg, arc), k, x, y, z, rx, ry, 0); }
  /** A pointed roof with its ridge along x. `hip` pulls the ridge ends in. */
  gable(x: number, y: number, z: number, w: number, h: number, d: number, k: Look, ry = 0, hip = 0, ends?: Look): this {
    const a = w / 2, b = d / 2, r = a - hip, tri = (v: number[][], q: Look) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3)); g.computeVertexNormals(); this.add(g, q, x, y, z, 0, ry, 0); };
    tri([[-a, 0, b], [a, 0, b], [r, h, 0], [-a, 0, b], [r, h, 0], [-r, h, 0], [a, 0, -b], [-a, 0, -b], [-r, h, 0], [a, 0, -b], [-r, h, 0], [r, h, 0]], k);
    tri([[a, 0, b], [a, 0, -b], [r, h, 0], [-a, 0, -b], [-a, 0, b], [-r, h, 0]], hip ? k : ends ?? k); return this;
  }
  /** A flat shape in the x-z plane, given a thickness and beveled edges. Good for wings and fins. */
  slab(pts: number[][], y: number, t: number, k: Look, bevel = 0): this {
    const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, -b))), g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, t - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 });
    g.rotateX(-Math.PI / 2); return this.add(g, k, 0, y + bevel, 0);
  }
  /** A fin standing up: points are along x and up y. */
  fin(pts: number[][], z: number, t: number, k: Look, rx = 0): this { const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }); g.translate(0, 0, -t / 2); return this.add(g, k, 0, 0, z, rx); }
  /** A smooth body drawn through ribs along x. `sq` makes a rib boxy (2 is round, 5 nearly square). */
  loft(ribs: Rib[], k: Look, seg = 20, caps = true): this {
    const v: number[] = [], ix: number[] = [];
    for (const r of ribs) for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / (r.sq ?? 2); v.push(r.x, (r.y ?? 0) + Math.sign(s) * Math.abs(s) ** e * r.h, (r.z ?? 0) + Math.sign(c) * Math.abs(c) ** e * r.w); }
    for (let j = 0; j < ribs.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; ix.push(a, b, c, b, d, c); }
    if (caps) for (const j of [0, ribs.length - 1]) { const r = ribs[j], m = v.length / 3, f = v.length / 3 + 1; v.push(r.x, r.y ?? 0, r.z ?? 0); for (let i = 0; i < seg; i++) v.push(v[(j * seg + i) * 3], v[(j * seg + i) * 3 + 1], v[(j * seg + i) * 3 + 2]); for (let i = 0; i < seg; i++) j ? ix.push(m, f + i, f + (i + 1) % seg) : ix.push(m, f + (i + 1) % seg, f + i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return this.add(g, k);
  }
  /** A round shape turned about y: pairs of radius and height. */
  turn(x: number, y: number, z: number, pts: number[][], k: Look, seg = 20): this { return this.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg), k, x, y, z); }
  rod(a: number[], b: number[], r: number, k: Look, seg = 6): this { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.add(g, k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); }
  /** A lumpy ball: rocks and treetops. */
  lump(x: number, y: number, z: number, r: number, k: Look, seed = 1, rough = 0.3, detail = 2, sy = 1, flat = false): this {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), nz = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const f = 1 + rough * (Math.sin(v.x * 2.7 + seed) * Math.cos(v.y * 3.1 + seed * 1.7) + 0.6 * Math.sin(v.z * 5.3 + seed * 2.3 + v.x * 3.7) * Math.cos(v.y * 4.9 - seed)); p.setXYZ(i, v.x * f * r, v.y * f * r * sy, v.z * f * r); }
    g.computeVertexNormals(); if (!flat) { const n = g.attributes.normal as THREE.BufferAttribute, m = new Map<string, THREE.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; for (let i = 0; i < p.count; i++) { const q = key(i); nz.fromBufferAttribute(n, i); const e = m.get(q); if (e) e.add(nz); else m.set(q, nz.clone()); } for (let i = 0; i < p.count; i++) { const e = m.get(key(i))!; const l = e.length() || 1; n.setXYZ(i, e.x / l, e.y / l, e.z / l); } }
    return this.add(g, k, x, y, z);
  }
  get size(): number { return this.pos.length / 9; }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (n: string, a: number[], s: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('color', this.col, 3); f('aMask', this.mask, 4); f('aSurf', this.surf, 2); g.computeBoundingSphere(); return g;
  }
}
