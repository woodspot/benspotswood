// The people of the city: clothes, faces and hair, and how they walk, talk and stand about. Bodies face +z and stand on 0.
import * as THREE from 'three';
import { Maker, type Look } from '../gfx/maker';

const k = (c: number, rough = 0.8, metal = 0, o: Partial<Look> = {}): Look => ({ c, rough, metal, ...o });
/** `a` is the coat and `b` the skin. `glow` picks a color of the person's own: hair 1, trousers 0.5, a second piece of clothing 0.3. */
const SKIN = k(0xffffff, 0.55, 0, { b: 1 }), COAT = k(0xffffff, 0.86, 0, { a: 1 }), HAIR = k(0xffffff, 0.7, 0, { glow: 1 }), LEGS = k(0xffffff, 0.9, 0, { glow: 0.5 }), MORE = k(0xffffff, 0.9, 0, { glow: 0.3 });
const BLACK = k(0x121216, 0.5), SHOE = k(0x1c1815, 0.42), SOLE = k(0xd8d4cc, 0.8), GOLD = k(0xd0a23c, 0.3, 0.8), NAVY = k(0x1b2946, 0.82), DARK = k(0x141a2a, 0.88), LIPS = k(0xc47a70, 0.5, 0, { b: 1 }), WHITE = k(0xeeeae2, 0.3);
/** Which part is which, in twentieths, so that the drawing code can bend it. The phone moves with the right hand and the notebook with the left. */
const PART = { legL: 0.1, legR: 0.2, armL: 0.3, armR: 0.4, hem: 0.45, head: 0.5, beard: 0.55, glasses: 0.6, eyes: 0.65, mouth: 0.7, phone: 0.75, book: 0.8 };
const on = (l: Look, id: number): Look => ({ ...l, id });

interface Ring { y: number; w: number; d: number; x?: number; z?: number; sq?: number }
/** A smooth upright shape drawn through rings, from the bottom up. */
function tall(m: Maker, rings: Ring[], l: Look, seg = 14): void {
  const v: number[] = [], ix: number[] = [], n = rings.length; for (const r of rings) for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / (r.sq ?? 2); v.push((r.x ?? 0) + Math.sign(c) * Math.abs(c) ** e * r.w, r.y, (r.z ?? 0) + Math.sign(s) * Math.abs(s) ** e * r.d); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; ix.push(a, a + seg, b, b, a + seg, b + seg); } for (const j of [0, n - 1]) { const r = rings[j], c = v.length / 3; v.push(r.x ?? 0, r.y, r.z ?? 0); for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; if (j) ix.push(c, b, a); else ix.push(c, a, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); m.add(g, l);
}
const mir = (r: Ring[], s: number): Ring[] => r.map((q) => ({ ...q, x: (q.x ?? 0) * s }));

// ── Bodies ───────────────────────────────────────────────────────
type Dress = 'jacket' | 'coat' | 'hoodie' | 'dress' | 'shirt' | 'cop';
function legs(m: Maker, l: Look, shoe: Look, bare = false): void {
  for (const [s, id] of [[-1, PART.legL], [1, PART.legR]]) {
    tall(m, mir(bare ? [{ y: 0.06, w: 0.033, d: 0.038, x: 0.085 }, { y: 0.16, w: 0.036, d: 0.042, x: 0.085 }, { y: 0.32, w: 0.05, d: 0.058, x: 0.086, z: -0.012 }, { y: 0.46, w: 0.05, d: 0.054, x: 0.086 }, { y: 0.52, w: 0.053, d: 0.058, x: 0.087 }, { y: 0.72, w: 0.074, d: 0.08, x: 0.088 }, { y: 0.9, w: 0.085, d: 0.095, x: 0.088 }] : [{ y: 0.045, w: 0.054, d: 0.066, x: 0.09, z: 0.004 }, { y: 0.14, w: 0.052, d: 0.062, x: 0.089 }, { y: 0.32, w: 0.06, d: 0.069, x: 0.088, z: -0.01 }, { y: 0.45, w: 0.059, d: 0.064, x: 0.088, z: 0.002 }, { y: 0.52, w: 0.062, d: 0.068, x: 0.088, z: 0.004 }, { y: 0.72, w: 0.078, d: 0.086, x: 0.088 }, { y: 0.92, w: 0.088, d: 0.105, x: 0.084 }], s), on(l, id), 12);
    tall(m, mir([{ y: 0, w: 0.044, d: 0.125, x: 0.092, z: 0.05, sq: 2.6 }, { y: 0.022, w: 0.046, d: 0.13, x: 0.092, z: 0.05, sq: 2.6 }], s), on(shoe === SHOE ? BLACK : SOLE, id), 12); tall(m, mir([{ y: 0.02, w: 0.043, d: 0.125, x: 0.092, z: 0.05, sq: 2.4 }, { y: 0.055, w: 0.042, d: 0.105, x: 0.092, z: 0.034 }, { y: 0.085, w: 0.038, d: 0.062, x: 0.09, z: 0.005 }, { y: 0.105, w: 0.033, d: 0.045, x: 0.089, z: -0.004 }], s), on(shoe, id), 12);
  }
}
function arms(m: Maker, l: Look, fat = 1, short = false): void {
  for (const [s, id] of [[-1, PART.armL], [1, PART.armR]]) {
    const all: Ring[] = [{ y: 0.855, w: 0.034, d: 0.037, x: 0.243, z: 0.012 }, { y: 0.95, w: 0.039, d: 0.043, x: 0.24, z: 0.006 }, { y: 1.07, w: 0.045, d: 0.049, x: 0.232 }, { y: 1.13, w: 0.046, d: 0.05, x: 0.226 }, { y: 1.25, w: 0.051, d: 0.058, x: 0.213 }, { y: 1.33, w: 0.054, d: 0.063, x: 0.2 }, { y: 1.38, w: 0.045, d: 0.054, x: 0.183 }, { y: 1.412, w: 0.024, d: 0.032, x: 0.162 }].map((q) => ({ ...q, x: q.x - 0.018, w: q.w * fat, d: q.d * fat }));
    if (short) { tall(m, mir(all.slice(0, 5).map((q) => ({ ...q, w: q.w * 0.8, d: q.d * 0.8 })), s), on(SKIN, id), 10); tall(m, mir([{ ...all[3], y: 1.16, w: 0.06, d: 0.064 }, ...all.slice(4)], s), on(l, id), 12); } else { tall(m, mir(all, s), on(l, id), 12); tall(m, mir([{ y: 0.85, w: 0.038 * fat, d: 0.041 * fat, x: 0.225, z: 0.012 }, { y: 0.885, w: 0.039 * fat, d: 0.043 * fat, x: 0.224, z: 0.01 }], s), on(l, id), 12); }
    // A hand: palm, fingers a little curled, and a thumb.
    tall(m, mir([{ y: 0.685, w: 0.012, d: 0.026, x: 0.218, z: 0.036 }, { y: 0.715, w: 0.015, d: 0.032, x: 0.222, z: 0.03 }, { y: 0.765, w: 0.018, d: 0.04, x: 0.227, z: 0.02 }, { y: 0.81, w: 0.02, d: 0.037, x: 0.228, z: 0.015 }, { y: 0.86, w: 0.021, d: 0.025, x: 0.226, z: 0.012 }], s), on(SKIN, id), 10); m.rod([s * 0.22, 0.815, 0.042], [s * 0.21, 0.752, 0.066], 0.0115, on(SKIN, id), 6);
  }
}
const CHEST: Ring[] = [{ y: 0.86, w: 0.168, d: 0.118 }, { y: 0.95, w: 0.166, d: 0.12 }, { y: 1.06, w: 0.152, d: 0.11 }, { y: 1.17, w: 0.168, d: 0.118, z: 0.004 }, { y: 1.28, w: 0.186, d: 0.124, z: 0.006 }, { y: 1.35, w: 0.178, d: 0.112 }, { y: 1.4, w: 0.148, d: 0.09, z: -0.006 }, { y: 1.435, w: 0.095, d: 0.072, z: -0.01 }, { y: 1.47, w: 0.062, d: 0.062, z: -0.008 }];
const swell = (r: Ring[], by: number): Ring[] => r.map((q) => ({ ...q, w: q.w + by, d: q.d + by }));
const neck = (m: Maker, l = SKIN) => tall(m, [{ y: 1.41, w: 0.064, d: 0.062, z: -0.012 }, { y: 1.48, w: 0.052, d: 0.054, z: -0.008 }, { y: 1.56, w: 0.05, d: 0.054, z: -0.004 }], l, 12);
/** The open front of a coat: two edges that lean outward, with a shirt between them. */
function front(m: Maker, l: Look, low: number, shirt: Look, z = 0.122): void {
  tall(m, [{ y: 1.12, w: 0.008, d: 0.006, z: z - 0.018 }, { y: 1.28, w: 0.042, d: 0.016, z: z + 0.002 }, { y: 1.38, w: 0.058, d: 0.022, z: z - 0.034 }, { y: 1.45, w: 0.05, d: 0.03, z: z - 0.07 }], shirt, 10); for (const s of [-1, 1]) { m.add(new THREE.BoxGeometry(0.036, 0.2, 0.012), l, s * 0.043, 1.285, z + 0.007, -0.17, 0, s * -0.27); } tall(m, [{ y: 1.4, w: 0.094, d: 0.078, z: -0.012 }, { y: 1.45, w: 0.08, d: 0.072, z: -0.012 }, { y: 1.485, w: 0.07, d: 0.064, z: -0.016 }], l, 14);  m.box(0.008, low, z + 0.001, 0.009, 1.17 - low, 0.006, k(0x18181c, 0.6)); for (let n = 0; n < 3; n++) m.ball(0.022, 1.12 - n * 0.1, z + 0.004, 0.008, BLACK, 1, 1, 0.5, 6);
}
function body(m: Maker, d: Dress): void {
  neck(m);
  if (d === 'cop') {
    legs(m, DARK, SHOE); arms(m, NAVY, 1.05); tall(m, swell(CHEST, 0.006), NAVY, 18); tall(m, [{ y: 1.12, w: 0.178, d: 0.132, z: 0.002, sq: 2.6 }, { y: 1.24, w: 0.186, d: 0.143, z: 0.004, sq: 2.6 }, { y: 1.35, w: 0.158, d: 0.126, z: 0.002, sq: 2.6 }], k(0x10151f, 0.75), 18);
    tall(m, [{ y: 0.9, w: 0.182, d: 0.135 }, { y: 0.955, w: 0.181, d: 0.135 }], BLACK, 18); m.box(0, 0.9, 0.137, 0.055, 0.05, 0.014, GOLD); for (const [x, z, w, h, e] of [[0.176, 0.05, 0.05, 0.12, 0.07], [-0.176, 0.05, 0.05, 0.09, 0.07], [0.11, 0.125, 0.05, 0.075, 0.035], [-0.11, 0.125, 0.045, 0.07, 0.035]]) m.box(x, 0.95 - h, z, w, h, e, BLACK); m.box(0.205, 0.72, 0.01, 0.045, 0.17, 0.085, BLACK); m.box(0.208, 0.87, 0.0, 0.032, 0.09, 0.045, k(0x2a2c30, 0.4, 0.4));
    m.add(new THREE.CircleGeometry(0.034, 5), GOLD, 0.078, 1.29, 0.142, -0.1, 0.25, 0.31); m.box(-0.082, 1.29, 0.137, 0.065, 0.02, 0.008, GOLD); m.box(-0.125, 1.33, 0.1, 0.035, 0.075, 0.03, BLACK); m.rod([-0.125, 1.33, 0.1], [-0.17, 1.02, 0.09], 0.005, BLACK, 5); for (const s of [-1, 1]) { m.add(new THREE.BoxGeometry(0.05, 0.1, 0.014), NAVY, s * 0.048, 1.42, 0.06, -0.8, s * 0.35, s * -0.5); m.add(new THREE.CircleGeometry(0.036, 14), on(GOLD, s < 0 ? PART.armL : PART.armR), s * 0.256, 1.28, 0, 0, s * Math.PI / 2, 0); } m.box(0, 1.17, 0.147, 0.17, 0.004, 0.006, k(0x2c3442, 0.7));
    // A notebook, for when somebody has something to say.
    m.box(-0.22, 0.715, 0.09, 0.012, 0.13, 0.1, on(BLACK, PART.book)); m.box(-0.211, 0.72, 0.092, 0.008, 0.12, 0.092, on(k(0xf0e8d0, 0.9), PART.book)); return;
  }
  if (d === 'jacket') { legs(m, LEGS, SHOE); arms(m, COAT, 1.02); tall(m, swell(CHEST, 0.012), COAT, 18); tall(m, [{ y: 0.83, w: 0.182, d: 0.134 }, { y: 0.88, w: 0.184, d: 0.136 }, { y: 0.96, w: 0.177, d: 0.131 }], COAT, 18); front(m, COAT, 0.84, MORE, 0.133); for (const s of [-1, 1]) m.box(s * 0.105, 0.93, 0.121, 0.062, 0.01, 0.014, k(0x8a8a8a, 0.9, 0, { a: 1 })); }
  if (d === 'hoodie') { legs(m, LEGS, WHITE); arms(m, COAT, 1.08); tall(m, swell(CHEST, 0.014), COAT, 18); tall(m, [{ y: 0.84, w: 0.176, d: 0.128 }, { y: 0.89, w: 0.18, d: 0.132 }], k(0xb0b0b0, 0.95, 0, { a: 1 }), 18); tall(m, [{ y: 0.93, w: 0.115, d: 0.026, z: 0.12, sq: 3 }, { y: 1.02, w: 0.09, d: 0.028, z: 0.114, sq: 3 }, { y: 1.05, w: 0.075, d: 0.02, z: 0.113, sq: 3 }], k(0xd8d8d8, 0.9, 0, { a: 1 }), 14); tall(m, [{ y: 1.37, w: 0.1, d: 0.06, z: -0.085 }, { y: 1.43, w: 0.115, d: 0.085, z: -0.055 }, { y: 1.48, w: 0.098, d: 0.085, z: -0.035 }, { y: 1.5, w: 0.07, d: 0.066, z: -0.03 }], COAT, 14); for (const s of [-1, 1]) m.rod([s * 0.03, 1.42, 0.07], [s * 0.034, 1.24, 0.147], 0.0045, WHITE, 5); }
  if (d === 'shirt') { legs(m, LEGS, SHOE); arms(m, COAT, 1, true); tall(m, swell(CHEST, 0.004), COAT, 18); tall(m, [{ y: 0.915, w: 0.176, d: 0.13 }, { y: 0.95, w: 0.175, d: 0.13 }], BLACK, 18); m.box(0, 0.915, 0.13, 0.045, 0.035, 0.012, GOLD); for (const s of [-1, 1]) m.add(new THREE.BoxGeometry(0.045, 0.09, 0.012), COAT, s * 0.042, 1.425, 0.058, -0.85, s * 0.3, s * -0.55); m.box(0, 0.96, 0.122, 0.014, 0.4, 0.006, k(0xc8c8c8, 0.9, 0, { a: 1 })); m.box(0.075, 1.22, 0.123, 0.06, 0.065, 0.008, k(0xd0d0d0, 0.9, 0, { a: 1 })); }
  if (d === 'coat') { legs(m, LEGS, SHOE); arms(m, COAT, 1.08); tall(m, swell(CHEST, 0.018), COAT, 18); tall(m, [{ y: 0.48, w: 0.215, d: 0.165 }, { y: 0.5, w: 0.216, d: 0.166 }, { y: 0.7, w: 0.2, d: 0.152 }, { y: 0.9, w: 0.186, d: 0.137 }, { y: 1.0, w: 0.176, d: 0.13 }], on(COAT, PART.hem), 18); front(m, COAT, 0.95, MORE, 0.139); tall(m, [{ y: 1.4, w: 0.088, d: 0.084, z: -0.004 }, { y: 1.44, w: 0.092, d: 0.09 }, { y: 1.49, w: 0.076, d: 0.078 }, { y: 1.505, w: 0.06, d: 0.064 }], MORE, 14); m.add(new THREE.BoxGeometry(0.062, 0.27, 0.02), MORE, 0.05, 1.29, 0.143, -0.14, 0, 0.06); tall(m, [{ y: 1.04, w: 0.175, d: 0.13 }, { y: 1.075, w: 0.175, d: 0.13 }], k(0x9a9a9a, 0.8, 0, { a: 1 }), 18); }
  if (d === 'dress') { legs(m, k(0x2a2428, 0.7), SHOE, true); arms(m, COAT, 0.94); const C = CHEST.map((q) => ({ ...q, w: q.w * (q.y < 1.1 && q.y > 1 ? 0.86 : 0.93), d: q.d * (q.y > 1.2 && q.y < 1.34 ? 1.08 : 0.94) })); tall(m, C, COAT, 18); tall(m, [{ y: 0.5, w: 0.225, d: 0.18 }, { y: 0.515, w: 0.226, d: 0.181 }, { y: 0.7, w: 0.2, d: 0.158 }, { y: 0.88, w: 0.172, d: 0.13 }, { y: 1.0, w: 0.142, d: 0.108 }, { y: 1.05, w: 0.134, d: 0.102 }], on(MORE, PART.hem), 18); tall(m, [{ y: 1.035, w: 0.139, d: 0.108 }, { y: 1.07, w: 0.139, d: 0.108 }], BLACK, 18); m.ball(0, 1.42, 0.012, 0.07, SKIN, 1.05, 0.9, 1.0, 14); m.rod([0.12, 1.42, -0.03], [-0.17, 0.96, 0.1], 0.008, BLACK, 5); m.box(-0.205, 0.8, 0.05, 0.05, 0.15, 0.2, k(0x6a4028, 0.6)); }
  // A phone in the right hand.
  m.box(0.218, 0.7, 0.05, 0.011, 0.13, 0.066, on(BLACK, PART.phone));
}

// ── Heads ────────────────────────────────────────────────────────
type V3 = [number, number, number];
const HY = 1.655, smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The shape of a head, as a point for every direction from its middle. */
function skull([x, y, z]: V3, out = 0): V3 { const low = Math.max(0, -y), back = Math.max(0, -z), side = 1 - 0.3 * smooth(0.25, 1, low) - 0.05 * low, deep = z > 0 ? 1 - 0.1 * smooth(0.4, 1, low) : 1.08 - 0.42 * smooth(0.15, 1, low); return [x * (0.079 * side + out), HY + y * ((y > 0 ? 0.112 : 0.122) + out) + 0.004 * back, z * (0.098 * deep + out) + 0.008 * low - 0.006]; }
/** How far forward the face is at a spot on it. */
const face = (x: number, y: number): number => { let z = 0.8; for (let n = 0; n < 6; n++) { const h = y - HY, Y = h / (h > 0 ? 0.112 : 0.122), low = Math.max(0, -Y), X = x / (0.079 * (1 - 0.3 * smooth(0.25, 1, low) - 0.05 * low)); z = Math.sqrt(Math.max(0, 1 - X * X - Y * Y)); } return skull([0, (y - HY) / (y > HY ? 0.112 : 0.122), z])[2]; };
/** A layer over the head, as thick as `f` says for each direction. Where it says nothing, the layer sinks under the skin, which leaves a clean edge. */
function layer(m: Maker, l: Look, f: (d: V3) => number, w = 26, h = 18): void { const g = new THREE.SphereGeometry(1, w, h), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const d: V3 = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, ...skull(d, f(d))); } g.computeVertexNormals(); const n = g.attributes.normal as THREE.BufferAttribute; for (let j = 0; j <= h; j++) { const a = j * (w + 1), b = a + w, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } m.add(g, l); }
const UNDER = -0.012, line = (over: number, thick: number, soft = 0.12) => (over <= 0 ? UNDER : UNDER + (thick - UNDER) * smooth(0, soft, over));
/** Hair for each cut. Each gives how far a direction is inside the hairline, and how thick the hair is there. */
const CUTS: ((d: V3) => number)[] = [
  ([x, y, z]) => line(y - (z > 0.1 ? 0.5 + 0.12 * Math.abs(x) - 0.28 * smooth(0.6, 0.95, Math.abs(x)) : z > -0.35 ? -0.05 : -0.42), 0.016 + 0.007 * Math.max(0, z) * y + 0.002 * Math.sin(x * 26)),
  ([x, y, z]) => line(y - (z > 0.1 ? 0.46 - 0.16 * x - 0.2 * smooth(0.6, 0.95, Math.abs(x)) : z > -0.35 ? -0.02 : -0.45), 0.021 + 0.012 * smooth(-0.6, 0.7, x) * Math.max(0, y) + 0.005 * Math.sin(x * 17 + z * 13) * Math.sin(y * 15)),
  ([x, y, z]) => line(y - (z > 0.1 ? 0.62 + 0.1 * Math.abs(x) - 0.3 * smooth(0.55, 0.95, Math.abs(x)) : z > -0.35 ? 0.05 : -0.35), 0.0065),
  ([x, y, z]) => line(y - (z > 0.1 ? 0.55 - 1.15 * smooth(0.45, 0.9, Math.abs(x)) : z > -0.1 ? -0.75 : -1.1), 0.02 + 0.003 * Math.sin(Math.atan2(x, z) * 22)),
  ([x, y, z]) => line(y - (z > 0.1 ? 0.6 - 0.34 * (x + 0.2) - 1.05 * smooth(0.5, 0.92, Math.abs(x)) : z > -0.1 ? -0.7 : -1.1), 0.022 + 0.006 * Math.sin(x * 14 + y * 9) * Math.max(0.2, y)),
];
function head(m: Maker, cut: number, cop = false): void {
  m.at(0, -0.172, 0, 0, 1.1); const h = PART.head, skin = on(SKIN, h), hair = on(HAIR, h); layer(m, skin, () => 0, 28, 20);
  for (const s of [-1, 1]) {
    const x = s * 0.031, y = 1.659, z = face(x, y); m.ball(x, y, z - 0.0055, 0.0128, on(WHITE, PART.eyes), 1.15, 0.68, 0.62, 10); m.ball(x - s * 0.001, y - 0.0005, z + 0.0005, 0.0066, on(k(0x241a14, 0.15), PART.eyes), 1, 1.05, 0.5, 8); m.ball(x, y + 0.0085, z - 0.0055, 0.0142, skin, 1.15, 0.38, 0.66, 10); m.add(new THREE.BoxGeometry(0.03, 0.0058, 0.008), hair, x + s * 0.001, y + 0.0225, face(x, y + 0.022) + 0.001, -0.2, s * 0.32, s * -0.02);
    m.ball(s * 0.0775, 1.645, -0.008, 0.024, skin, 0.36, 1.15, 0.72, 10); m.ball(s * 0.083, 1.647, -0.004, 0.013, on(k(0xc89a88, 0.7, 0, { b: 1 }), h), 0.3, 1.2, 0.75, 8);
    const g = on(k(0x17171a, 0.3, 0.3), PART.glasses); m.add(new THREE.TorusGeometry(0.0205, 0.0024, 5, 16), g, s * 0.033, 1.656, 0.0985, 0, s * 0.16, 0, 1.12, 0.92, 1); m.rod([s * 0.056, 1.661, 0.093], [s * 0.081, 1.66, -0.004], 0.0022, g, 5);
  }
  m.rod([-0.0125, 1.66, 0.1015], [0.0125, 1.66, 0.1015], 0.0022, on(k(0x17171a, 0.3, 0.3), PART.glasses), 5);
  tall(m, [{ y: 1.6085, w: 0.009, d: 0.008, z: face(0, 1.61) + 0.002 }, { y: 1.615, w: 0.0165, d: 0.015, z: face(0, 1.615) + 0.006 }, { y: 1.624, w: 0.0135, d: 0.015, z: face(0, 1.624) + 0.007 }, { y: 1.643, w: 0.0085, d: 0.01, z: face(0, 1.643) + 0.003 }, { y: 1.668, w: 0.0075, d: 0.008, z: face(0, 1.668) - 0.002 }], skin, 10);
  const mz = face(0, 1.583); m.ball(0, 1.583, mz - 0.007, 0.0225, on(k(0x3a1412, 0.6), PART.mouth), 1, 0.14, 0.5, 10); m.ball(0, 1.5875, mz - 0.0045, 0.022, on(LIPS, h), 1, 0.19, 0.44, 10); m.ball(0, 1.578, mz - 0.0045, 0.019, on(LIPS, PART.mouth), 1, 0.24, 0.5, 10);
  layer(m, on(HAIR, PART.beard), ([x, y, z]) => { const lip = Math.hypot(x * 0.8, (y + 0.59) * 1.9); return z < -0.15 || lip < 0.2 ? -0.02 : line(Math.min(-0.3 - y + 0.34 * smooth(0.55, 0.95, Math.abs(x)) - 0.12 * smooth(0.5, 0, Math.abs(x)), lip - 0.2), 0.0075, 0.1); }, 26, 18);
  if (cop) {
    layer(m, hair, CUTS[2]); const cap = on(NAVY, h), y = 1.712; tall(m, [{ y: y - 0.012, w: 0.088, d: 0.108, z: -0.007 }, { y: y + 0.022, w: 0.09, d: 0.11, z: -0.007 }], on(BLACK, h), 22); tall(m, [{ y: y + 0.02, w: 0.0885, d: 0.108, z: -0.007 }, { y: y + 0.052, w: 0.122, d: 0.138, z: 0 }, { y: y + 0.066, w: 0.126, d: 0.142, z: 0.002 }, { y: y + 0.078, w: 0.116, d: 0.13, z: 0 }, { y: y + 0.086, w: 0.06, d: 0.07, z: -0.004 }], cap, 24);
    m.add(new THREE.SphereGeometry(0.1, 18, 6, 0, Math.PI, 1.2, 0.36), on(k(0x0a0a0c, 0.14, 0.2), h), 0, y - 0.034, 0.036, 0.3, 0, 0, 0.98, 0.9, 1.0); m.add(new THREE.CircleGeometry(0.02, 5), on(GOLD, h), 0, y + 0.042, 0.133, -0.55, 0, 0.31); m.rod([-0.075, y + 0.008, 0.062], [0.075, y + 0.008, 0.062], 0.004, on(GOLD, h), 5); m.at(); return;
  }
  layer(m, hair, CUTS[cut], 34, 24);
  if (cut === 3) tall(m, [{ y: 1.36, w: 0.066, d: 0.018, z: -0.112 }, { y: 1.41, w: 0.09, d: 0.03, z: -0.1 }, { y: 1.5, w: 0.09, d: 0.045, z: -0.072 }, { y: 1.6, w: 0.092, d: 0.058, z: -0.05 }, { y: 1.68, w: 0.09, d: 0.06, z: -0.045 }], hair, 18);
  if (cut === 4) { m.ball(0, 1.715, -0.108, 0.04, hair, 1, 0.95, 0.9, 14); m.ring(0, 1.708, -0.083, 0.024, 0.008, on(MORE, h), 0.25, 14); for (const s of [-1, 1]) m.rod([s * 0.075, 1.69, 0.04], [s * 0.078, 1.585, 0.022], 0.008, hair, 6); } m.at();
}
/** A driver from the chest up, turned to look out of an open window with an arm on the sill. The middle of the sill is 0, 0, 0 and x points out of the car. */
function leaner(m: Maker): void {
  const up = (r: Ring[], y: number): Ring[] => r.map((q) => ({ ...q, y: q.y + y, x: (q.x ?? 0) - 0.04 })); tall(m, up([{ y: 1.3, w: 0.186, d: 0.124 }, { y: 1.36, w: 0.196, d: 0.118 }, { y: 1.41, w: 0.165, d: 0.095 }, { y: 1.445, w: 0.1, d: 0.075 }, { y: 1.47, w: 0.066, d: 0.064 }], -1.37), COAT, 16); m.add(new THREE.CylinderGeometry(0.052, 0.058, 0.2, 12), SKIN, -0.005, 0.12, 0.004, 0, 0, -0.3);
  m.at(0.09, 0.012, 0, 0); m.add(new THREE.CapsuleGeometry(0.048, 0.26, 3, 10), COAT, 0, 0, -0.03, Math.PI / 2, 0, 0); m.ball(0, 0.002, 0.155, 0.04, SKIN, 0.95, 0.55, 1.25, 10); for (let n = 0; n < 4; n++) m.rod([-0.027 + n * 0.018, 0.004, 0.185], [-0.027 + n * 0.018, -0.012, 0.232 - Math.abs(n - 1.4) * 0.008], 0.0085, SKIN, 5); m.at();
}
/** Where a leaning driver's head goes, from the middle of the sill. */
export const LEAN = { x: 0.045, y: -1.37 * 1.02 + 0.03, z: 0.012, s: 1.02 };
export const DRESSES = ['jacket', 'hoodie', 'shirt', 'coat', 'dress'] as const;
export const FOLK_MODELS: Record<string, (m: Maker) => void> = {
  ...Object.fromEntries(DRESSES.map((d) => [d, (m: Maker) => body(m, d)])), ...Object.fromEntries(CUTS.map((_, n) => [`head${n}`, (m: Maker) => head(m, n)])), cop: (m) => { body(m, 'cop'); head(m, 2, true); }, sit: (m) => leaner(m),
  umbrella(m) { const R = 0.62, g = new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, 1.05); g.scale(R / Math.sin(1.05), R / Math.sin(1.05) * 0.72, R / Math.sin(1.05)); m.add(g, COAT, 0.16, 2.12 - 0.51, 0.2); const u = new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, 1.05); u.scale(-R / Math.sin(1.05), R / Math.sin(1.05) * 0.72, R / Math.sin(1.05)); m.add(u, k(0x707070, 0.9, 0, { a: 1 }), 0.16, 2.115 - 0.51, 0.2); m.rod([0.236, 1.1, 0.36], [0.155, 2.2, 0.195], 0.008, k(0x9aa0a6, 0.3, 0.8), 6); m.rod([0.24, 1.06, 0.368], [0.232, 1.17, 0.35], 0.015, BLACK, 7); },
  goat(m) { const f = k(0xe6e0d2, 0.95), d = k(0x3a332c, 0.9); m.ball(0, 0.62, 0, 0.23, f, 0.9, 0.95, 1.75, 14); m.ball(0, 0.92, 0.45, 0.12, f, 0.85, 1.1, 1.1, 12); m.ball(0, 0.87, 0.57, 0.07, d, 0.9, 0.8, 1.3, 10); m.rod([0, 0.7, 0.32], [0, 0.9, 0.44], 0.09, f); for (const s of [-1, 1]) { m.rod([s * 0.05, 1.02, 0.42], [s * 0.1, 1.2, 0.3], 0.02, d); m.ball(s * 0.14, 0.93, 0.42, 0.05, f, 1.4, 0.4, 0.8, 8); m.ball(s * 0.07, 0.95, 0.54, 0.015, BLACK); m.cyl(s * 0.12, 0, 0.26, 0.03, 0.045, 0.5, { ...f, id: s > 0 ? 0.1 : 0.2 }, 7); m.cyl(s * 0.12, 0, -0.26, 0.03, 0.045, 0.5, { ...f, id: s > 0 ? 0.2 : 0.1 }, 7); } m.add(new THREE.ConeGeometry(0.03, 0.14, 6), f, 0, 0.76, 0.55, Math.PI, 0, 0); m.ball(0, 0.78, -0.4, 0.06, f, 0.7, 1.4, 0.7, 8); },
};

// ── How they move ────────────────────────────────────────────────
/** What somebody is doing with their arms. Anything above 0 is how lively they are talking, and so is up to 0.45 added to one below 0. */
export const POSE = { none: 0, phone: -1, umbrella: -2, notes: -3, folded: -4 };
/** Everything about a person's looks that the drawing code needs, in one number. */
export const pack = (hair: number, id: number, beard: boolean, glasses: boolean): number => hair + (id * 5 % 8) * 8 + (beard ? 64 : 0) + (glasses ? 128 : 0) + (id % 61) * 256;
export const BEND = /* glsl */`void bend(inout vec3 p, inout vec3 n, float py, float pz, float a) { vec2 q = vec2(p.y - py, p.z - pz), m = n.yz; float c = cos(a), s = sin(a); p.y = py + q.x * c + q.y * s; p.z = pz + q.y * c - q.x * s; n.y = m.x * c + m.y * s; n.z = m.y * c - m.x * s; }`;
/** iS: x step, y stride, z pose, w looks. Knees and elbows bend, heads turn and nod, mouths move and eyes blink. */
export const MOVE = /* glsl */`
  float id = floor(aMask.w * 20.0 + 0.5), look = floor(iS.w + 0.5), seed = floor(look / 256.0) * 1.7, pose = floor(iS.z + 0.5), chat = pose < 0.0 ? max(0.0, iS.z - pose) * 2.1 : max(0.0, iS.z), ph = iS.x, go = iS.y, calm = 1.0 - min(1.0, go), run = smoothstep(0.75, 1.2, go); vec3 p = transformed, nn = normal;
  if (id == 2.0 || id == 4.0) { float s = id == 2.0 ? 1.0 : -1.0, a = sin(ph) * s * go * 0.58; bend(p, nn, 0.47, 0.0, -smoothstep(0.55, 0.4, position.y) * go * (0.12 + (0.85 + run * 0.6) * max(0.0, cos(ph) * s))); bend(p, nn, 0.9, 0.0, a + run * 0.12); }
  else {
    if (id == 6.0 || id == 8.0 || id == 15.0 || id == 16.0) { bool right = id == 8.0 || id == 15.0; float s = right ? 1.0 : -1.0, t = uTime + seed, a = sin(ph) * s * go * 0.5, e = 0.16 + go * 0.22 + run * 1.15 + max(0.0, sin(ph) * s) * go * 0.3;
      if (chat > 0.0) { float w = chat * (right ? 1.0 : 0.62); a += w * (0.22 + 0.2 * sin(t * 2.1 + s * 1.4)); e += w * (0.95 + 0.6 * sin(t * 3.0 + s) * sin(t * 0.9)); }
      if (pose == -1.0 && right) { a = 0.32; e = 1.95 + 0.04 * sin(t * 2.0); } if (pose == -2.0 && right) { a = 0.3 + 0.03 * sin(ph * 2.0) * go; e = 1.75; } if (pose == -3.0) { a = right ? 0.42 : 0.5; e = right ? 1.35 + 0.05 * sin(uTime * 9.0) * step(0.0, sin(uTime * 1.3)) : 1.25; } if (pose == -4.0) { a = 0.42; e = 1.2; }
      if (id == 15.0 && pose != -1.0 || id == 16.0 && pose != -3.0) p = vec3(0.0, 1.2, 0.0); else { float w = smoothstep(1.17, 1.04, position.y); bend(p, nn, 1.1, 0.0, e * w); if (pose < -2.5 && (pose == -4.0 || right || id == 16.0 || id == 6.0)) p.x -= s * w * smoothstep(1.1, 0.8, position.y) * (pose == -4.0 ? 0.26 : 0.13); bend(p, nn, 1.37, 0.0, a); } }
    else if (id == 9.0) { float d = max(0.0, 0.92 - p.y); p.z *= 1.0 + abs(sin(ph)) * go * d * 2.6; p.z -= run * d * 0.2; p.x += sin(uTime * 1.3 + seed) * d * 0.012; }
    else if (id > 9.5 && id < 14.5) {
      if (id == 11.0 && mod(floor(look / 64.0), 2.0) < 0.5 || id == 12.0 && mod(floor(look / 128.0), 2.0) < 0.5) p = vec3(0.0, 1.62, 0.0); float t = uTime + seed * 3.1;
      if (id == 13.0) p.y = mix(p.y, 1.651, step(0.955, fract(t * 0.27)) * 0.92); if (id == 14.0 && chat > 0.0) { float o = max(0.0, sin(t * 13.0) * sin(t * 4.3) + 0.25); p.y = position.y < 1.5672 ? p.y - o * 0.012 : p.y + (p.y - 1.5693) * o * 2.5; }
      bend(p, nn, 1.52, 0.0, pose == -1.0 || pose == -3.0 && sin(uTime * 1.3) > 0.0 ? -0.34 : chat * 0.07 * sin(t * 2.7) - run * 0.1); float y = calm * (0.16 * sin(t * 0.5) + 0.1 * sin(t * 1.27)) + chat * 0.09 * sin(t * 1.9), c = cos(y), s = sin(y); p.xz = vec2(p.x * c + p.z * s, p.z * c - p.x * s); nn.xz = vec2(nn.x * c + nn.z * s, nn.z * c - nn.x * s);
    } else p.z *= 1.0 + 0.018 * sin(uTime * 1.7 + seed) * smoothstep(1.0, 1.25, p.y);
    p.x += calm * 0.008 * sin(uTime * 0.7 + seed); bend(p, nn, 0.92, 0.0, -run * 0.17 - go * 0.025); }
  p.y -= go * 0.035 * sin(ph) * sin(ph) - run * 0.03; transformed = p;`;
/** Goats have legs like anybody else, but nothing else that bends. */
export const DYES = /* glsl */`if (vMask.z > 0.1) { float look = floor(vS.w + 0.5), h = mod(look, 8.0), l = mod(floor(look / 8.0), 8.0), n = mod(floor(look / 256.0), 6.0); diffuseColor.rgb = vMask.z > 0.8 ? (h < 0.5 ? vec3(0.016, 0.013, 0.014) : h < 1.5 ? vec3(0.085, 0.042, 0.02) : h < 2.5 ? vec3(0.5, 0.32, 0.11) : h < 3.5 ? vec3(0.31, 0.08, 0.02) : vec3(0.36, 0.36, 0.35))
    : vMask.z > 0.4 ? (l < 0.5 ? vec3(0.035, 0.055, 0.1) : l < 1.5 ? vec3(0.03, 0.03, 0.035) : l < 2.5 ? vec3(0.23, 0.17, 0.1) : l < 3.5 ? vec3(0.09, 0.13, 0.2) : l < 4.5 ? vec3(0.1, 0.1, 0.11) : l < 5.5 ? vec3(0.08, 0.05, 0.035) : l < 6.5 ? vec3(0.06, 0.075, 0.04) : vec3(0.3, 0.28, 0.24))
    : (n < 0.5 ? vec3(0.62, 0.6, 0.55) : n < 1.5 ? vec3(0.36, 0.05, 0.05) : n < 2.5 ? vec3(0.05, 0.13, 0.24) : n < 3.5 ? vec3(0.55, 0.36, 0.09) : n < 4.5 ? vec3(0.05, 0.16, 0.12) : vec3(0.4, 0.38, 0.42)); }`;
