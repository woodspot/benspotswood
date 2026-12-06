// The plane's 3D model, built in code from smooth swept shapes and handed to Cesium as a glTF file.
// Vertices are in the body frame (x forward, y right wing, z down), in metres. Moving parts
// (propeller, flaps, ailerons, elevator, rudder) are separate nodes, turned about their hinges by `pose`.
import { V3, add, cross, dot, len, norm, scale, sub } from './math';

type Mat = { color: [number, number, number, number]; metal: number; rough: number; blend?: boolean; vcol?: boolean };
const MATS = {
  paint: { color: [0.94, 0.94, 0.92, 1], metal: 0.05, rough: 0.35 },
  red: { color: [0.72, 0.06, 0.07, 1], metal: 0.05, rough: 0.35 },
  navy: { color: [0.08, 0.14, 0.32, 1], metal: 0.05, rough: 0.4 },
  glass: { color: [0.07, 0.1, 0.14, 1], metal: 0.8, rough: 0.08 },
  tyre: { color: [0.05, 0.05, 0.05, 1], metal: 0, rough: 0.9 },
  steel: { color: [0.62, 0.63, 0.65, 1], metal: 0.8, rough: 0.35 },
  chrome: { color: [0.85, 0.86, 0.88, 1], metal: 1, rough: 0.15 },
  blade: { color: [0.13, 0.13, 0.13, 1], metal: 0.3, rough: 0.5 },
  tip: { color: [0.95, 0.75, 0.1, 1], metal: 0.1, rough: 0.5 },
  disc: { color: [1, 1, 1, 1], metal: 0, rough: 1, blend: true, vcol: true },
} satisfies Record<string, Mat>;
type MatName = keyof typeof MATS;

type Geo = { pos: number[]; nrm: number[]; col: number[]; idx: number[] };
const newGeo = (): Geo => ({ pos: [], nrm: [], col: [], idx: [] });

/** Parts of the model, each its own node. Hinges: a point and an axis the part turns about. */
export const NODES = ['body', 'blades', 'disc', 'flapL', 'flapR', 'ailL', 'ailR', 'elevator', 'rudder'] as const;
export type NodeName = (typeof NODES)[number];

// ---------- Geometry builders ----------

/** Connects rings of points (each a closed loop, all the same length) into a smooth skin, capping the ends. */
function sweep(g: Geo, rings: V3[][], caps = true) {
  const n = rings[0].length;
  const centre = (r: V3[]) => scale(r.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / r.length);
  const c0 = centre(rings[0]), c1 = centre(rings[rings.length - 1]);
  const d = norm(sub(c1, c0));
  // Newell's method for which way the first ring goes round.
  let nr: V3 = [0, 0, 0];
  for (let j = 0; j < n; j++) nr = add(nr, cross(rings[0][j], rings[0][(j + 1) % n]));
  const flip = dot(nr, d) < 0;

  const base = g.pos.length / 3;
  const acc: V3[] = [];
  for (const r of rings) for (const p of r) { g.pos.push(...p); acc.push([0, 0, 0]); }
  const tri = (a: number, b: number, c: number) => {
    if (flip) [b, c] = [c, b];
    g.idx.push(base + a, base + b, base + c);
    const pa = rings[Math.floor(a / n)][a % n], pb = rings[Math.floor(b / n)][b % n], pc = rings[Math.floor(c / n)][c % n];
    const fn = cross(sub(pb, pa), sub(pc, pa));
    for (const k of [a, b, c]) acc[k] = add(acc[k], fn);
  };
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n), c = (i + 1) * n + ((j + 1) % n), e = (i + 1) * n + j;
      tri(a, b, c);
      tri(a, c, e);
    }
  for (const v of acc) g.nrm.push(...norm(v));
  for (let k = 0; k < acc.length; k++) g.col.push(1, 1, 1, 1);
  if (!caps) return;
  for (const [r, out] of [[rings[0], scale(d, -1)], [rings[rings.length - 1], d]] as const) {
    const c = centre(r);
    if (len(sub(r[0], c)) < 1e-4) continue;
    const b0 = g.pos.length / 3;
    g.pos.push(...c); g.nrm.push(...out); g.col.push(1, 1, 1, 1);
    for (const p of r) { g.pos.push(...p); g.nrm.push(...out); g.col.push(1, 1, 1, 1); }
    for (let j = 0; j < n; j++) {
      let a = b0 + 1 + j, b = b0 + 1 + ((j + 1) % n);
      // Wind so the cap faces outwards.
      const fn = cross(sub(r[(j + 1) % n], c), sub(r[j], c));
      if (dot(fn, out) < 0) [a, b] = [b, a];
      g.idx.push(b0, b, a);
    }
  }
}

/** A round tube from a to b. */
function tube(g: Geo, a: V3, b: V3, r: number, seg = 10) {
  const d = norm(sub(b, a));
  const u = norm(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(d, u);
  const ring = (c: V3) => Array.from({ length: seg }, (_, i) => {
    const t = (i / seg) * Math.PI * 2;
    return add(c, add(scale(u, Math.cos(t) * r), scale(v, Math.sin(t) * r)));
  });
  sweep(g, [ring(a), ring(b)]);
}

/** Smooth interpolation through a list of [x, value] stations (Catmull-Rom). */
function curve(st: number[][], x: number, k: number): number {
  let i = 0;
  while (i < st.length - 2 && x > st[i + 1][0]) i++;
  const p0 = st[Math.max(i - 1, 0)][k], p1 = st[i][k], p2 = st[i + 1][k], p3 = st[Math.min(i + 2, st.length - 1)][k];
  const t = Math.min(Math.max((x - st[i][0]) / (st[i + 1][0] - st[i][0]), 0), 1);
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

// Fuselage stations from tail to spinner: [x, half width, top z, bottom z, squareness]
const FUSE = [
  [-6.25, 0.05, -0.5, -0.36, 2],
  [-5.6, 0.12, -0.56, -0.26, 2],
  [-4.0, 0.25, -0.68, -0.02, 2.2],
  [-2.5, 0.38, -0.82, 0.22, 2.4],
  [-1.3, 0.5, -0.92, 0.45, 2.6],
  [-0.3, 0.56, -0.97, 0.56, 2.8],
  [0.8, 0.56, -0.97, 0.58, 2.8],
  [1.35, 0.54, -0.58, 0.55, 2.6],
  [1.9, 0.43, -0.38, 0.43, 2.4],
  [2.22, 0.27, -0.16, 0.26, 2],
];
const fuse = (x: number) => ({ hw: curve(FUSE, x, 1), top: curve(FUSE, x, 2), bot: curve(FUSE, x, 3), sq: curve(FUSE, x, 4) });
/** A point on the fuselage skin: angle 0 is the right side, -π/2 the top. `out` pushes it off the skin. */
function skin(x: number, th: number, out = 0): V3 {
  const f = fuse(x);
  const cz = (f.top + f.bot) / 2, hh = (f.bot - f.top) / 2;
  const c = Math.cos(th), s = Math.sin(th), e = 2 / f.sq;
  return [x, Math.sign(c) * Math.abs(c) ** e * (f.hw + out), cz + Math.sign(s) * Math.abs(s) ** e * (hh + out)];
}
const SEG = 40;
const angles = (a0: number, a1: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a0 + ((a1 - a0) * i) / n);

/** A painted or glazed panel on the fuselage: x range and angle range, lying just proud of the skin. */
function panel(g: Geo, x0: number, x1: number, a0: number, a1: number, out = 0.006) {
  const xs = angles(x0, x1, 10), as = angles(a0, a1, 8);
  // A closed ring per x: the outer face one way and a slightly sunk face back the other way.
  const rings = xs.map((x) => [...as.map((a) => skin(x, a, out)), ...as.slice().reverse().map((a) => skin(x, a, -0.004))]);
  sweep(g, rings);
}

/** NACA four-digit thickness at fraction t of the chord. */
const thick = (t: number) => 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4);
/**
 * One airfoil section as a closed ring, from chord fraction t0 to t1. `at(c, h)` places a point that is
 * c metres back from the leading edge and h metres off the chord line (positive = upper side).
 */
function foil(chord: number, tc: number, t0: number, t1: number, at: (c: number, h: number) => V3, n = 14): V3[] {
  const ts = Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    return t0 + (t1 - t0) * (t0 === 0 ? (1 - Math.cos((u * Math.PI) / 2)) : u);
  });
  const half = (t: number) => Math.max(thick(t) * tc * chord * 0.5, 0.002);
  const camber = (t: number) => 0.02 * chord * (t < 0.4 ? (2 * 0.4 * t - t * t) / 0.16 : ((1 - 0.8) + 2 * 0.4 * t - t * t) / 0.36);
  const upper = ts.slice().reverse().map((t) => at(t * chord, camber(t) + half(t)));
  const lower = ts.slice(t0 === 0 ? 1 : 0).map((t) => at(t * chord, camber(t) - half(t)));
  return [...upper, ...lower];
}

// ---------- The plane ----------
const WING_TE = -1.0, FLAP_HINGE = -0.52, AIL_HINGE = -0.7;
const wingLE = (y: number) => (Math.abs(y) < 2.6 ? 0.62 : 0.62 - (Math.abs(y) - 2.6) * 0.17);
const wingZ = (y: number) => -1.06 - Math.abs(y) * 0.03;
/** Wing section at span y, between chord fractions given as x positions (front xa, back xb), thickness scaled. */
function wingRing(y: number, xa: number | null, xb: number, k = 1): V3[] {
  const le = wingLE(y), chord = le - WING_TE;
  const t0 = xa === null ? 0 : (le - xa) / chord, t1 = (le - xb) / chord;
  return foil(chord, 0.12 * k, t0, t1, (c, h) => [le - c, y, wingZ(y) - h]);
}

export const HINGES: Record<Exclude<NodeName, 'body' | 'disc'>, { at: V3; axis: V3 }> = {
  blades: { at: [2.24, 0, 0.05], axis: [1, 0, 0] },
  flapL: { at: [FLAP_HINGE, -1.5, wingZ(1.5)], axis: [0, 1, 0] },
  flapR: { at: [FLAP_HINGE, 1.5, wingZ(1.5)], axis: [0, 1, 0] },
  ailL: { at: [AIL_HINGE, -4.2, wingZ(4.2)], axis: [0, 1, 0] },
  ailR: { at: [AIL_HINGE, 4.2, wingZ(4.2)], axis: [0, 1, 0] },
  elevator: { at: [-5.78, 0, -0.33], axis: [0, 1, 0] },
  rudder: { at: [-5.72, 0, -1], axis: [0, 0, 1] },
};

function build() {
  const G = new Map<string, Geo>();
  const geo = (node: NodeName, mat: MatName) => {
    const k = `${node}:${mat}`;
    if (!G.has(k)) G.set(k, newGeo());
    return G.get(k)!;
  };

  // Fuselage.
  const xs = angles(-6.25, 2.22, 46);
  sweep(geo('body', 'paint'), xs.map((x) => angles(0, Math.PI * 2, SEG).slice(0, SEG).map((a) => skin(x, a))));
  // Windscreen, side and rear windows, cheat lines and a painted cowl band.
  panel(geo('body', 'glass'), 0.82, 1.4, -Math.PI + 0.42, -0.42);
  for (const s of [1, -1]) {
    const side = (a0: number, a1: number): [number, number] => (s > 0 ? [a0, a1] : [Math.PI - a1, Math.PI - a0]);
    panel(geo('body', 'glass'), -0.95, 0.72, ...side(-1.22, -0.42));
    panel(geo('body', 'glass'), -2.0, -1.15, ...side(-1.12, -0.52));
    panel(geo('body', 'red'), -5.9, 2.0, ...side(0.1, 0.24));
    panel(geo('body', 'navy'), -5.6, 2.0, ...side(0.26, 0.31));
  }
  // Spinner.
  const spin = angles(0, 1, 10).map((u) => {
    const x = 2.2 + u * 0.42, r = 0.2 * Math.sqrt(Math.max(1 - u * u, 0)) + 0.0005;
    return angles(0, Math.PI * 2, 20).slice(0, 20).map((a): V3 => [x, Math.cos(a) * r, 0.05 + Math.sin(a) * r]);
  });
  sweep(geo('body', 'red'), spin);

  // Wings: inboard section ahead of the flap, flap, middle, outboard ahead of the aileron, aileron, red tip.
  for (const s of [1, -1]) {
    const L = s < 0;
    const ys = (a: number, b: number, n = 4) => angles(a * s, b * s, n);
    sweep(geo('body', 'paint'), ys(0.5, 2.6).map((y) => wingRing(y, null, FLAP_HINGE)));
    sweep(geo(L ? 'flapL' : 'flapR', 'paint'), ys(0.58, 2.58).map((y) => wingRing(y, FLAP_HINGE - 0.01, WING_TE)));
    sweep(geo('body', 'paint'), ys(2.6, 3.2, 2).map((y) => wingRing(y, null, WING_TE)));
    sweep(geo('body', 'paint'), ys(3.2, 5.1).map((y) => wingRing(y, null, AIL_HINGE)));
    sweep(geo(L ? 'ailL' : 'ailR', 'paint'), ys(3.22, 5.08).map((y) => wingRing(y, AIL_HINGE - 0.01, WING_TE)));
    sweep(geo('body', 'red'), [5.1, 5.3, 5.45, 5.53, 5.56].map((y, i) => wingRing(y * s, null, WING_TE, [1, 0.9, 0.7, 0.4, 0.1][i])));
    // Strut from the lower fuselage to under the wing.
    tube(geo('body', 'steel'), [-0.1, s * 0.52, 0.35], [-0.1, s * 2.55, wingZ(2.55) + 0.1], 0.035);
  }

  // Tail: horizontal stabiliser with its elevator, fin with its rudder.
  const stabLE = (y: number) => -5.12 - Math.abs(y) * 0.12;
  for (const s of [1, -1]) {
    const ys = angles(0.1 * s, 1.75 * s, 5);
    sweep(geo('body', 'paint'), ys.map((y) => {
      const le = stabLE(y), chord = le + 5.78;
      return foil(chord, 0.1, 0, 1, (c, h): V3 => [le - c, y, -0.33 - h * 0.6]);
    }));
    sweep(geo('elevator', 'paint'), ys.map((y) => {
      const k = 1 - Math.abs(y) / 2.6;
      return foil(0.42 * k + 0.12, 0.07, 0, 1, (c, h): V3 => [-5.79 - c, y, -0.33 - h * 0.6]);
    }));
  }
  const finZ = angles(-0.45, -1.85, 6);
  sweep(geo('body', 'paint'), finZ.map((z) => {
    const u = (-0.45 - z) / 1.4, le = -4.75 - u * 0.75;
    return foil(le + 5.72, 0.1, 0, 1, (c, h): V3 => [le - c, -h * 0.7, z]);
  }));
  sweep(geo('rudder', 'paint'), finZ.map((z) => {
    const u = (-0.45 - z) / 1.4;
    return foil(0.5 - u * 0.12, 0.08, 0, 1, (c, h): V3 => [-5.73 - c, -h * 0.7, z]);
  }));
  sweep(geo('body', 'red'), [-1.85, -1.95, -2.0].map((z, i) => {
    const le = -5.5 - i * 0.04, k = [1, 0.8, 0.3][i];
    return foil(0.95 * k + 0.05, 0.1, 0, 1, (c, h): V3 => [le - c, -h * 0.7 * k, z]);
  }));

  // Landing gear: spring legs, tyres and wheel spats. Tyres touch the ground at z = 1.15.
  const wheel = (cx: number, cy: number, r: number, w: number) => {
    const rings = angles(-w / 2, w / 2, 3).map((dy, i) => {
      const rr = r * [0.82, 1, 1, 0.82][i];
      return angles(0, Math.PI * 2, 18).slice(0, 18).map((a): V3 => [cx + Math.cos(a) * rr, cy + dy, 1.15 - r + Math.sin(a) * rr]);
    });
    sweep(geo('body', 'tyre'), rings);
    // Spat: an egg shape around the top of the wheel.
    const sp = angles(0, 1, 10).map((u) => {
      const x = cx + 0.5 - u * 1.05, k = Math.sin(Math.PI * Math.pow(u, 0.8)) + 0.001;
      // Sits high enough to show the bottom of the tyre.
      return angles(0, Math.PI * 2, 16).slice(0, 16).map((a): V3 => [x, cy + Math.cos(a) * (w / 2 + 0.05) * k, 1.15 - r - 0.08 + Math.sin(a) * r * k]);
    });
    sweep(geo('body', 'paint'), sp);
  };
  wheel(1.1, 0, 0.16, 0.12);
  tube(geo('body', 'chrome'), [1.1, 0, 0.4], [1.1, 0, 0.85], 0.04);
  for (const s of [1, -1]) {
    wheel(-0.45, s * 1.25, 0.19, 0.14);
    tube(geo('body', 'steel'), [-0.45, s * 0.45, 0.48], [-0.45, s * 1.16, 0.93], 0.035);
  }

  // Propeller: two twisted blades with yellow tips, and the blur disc seen when it spins.
  const bladeRing = (r: number): V3[] => {
    const ch = 0.16 * (1 - r) + 0.05, beta = (38 - 26 * r) * (Math.PI / 180);
    const cd: V3 = [-Math.sin(beta), Math.cos(beta), 0], nd: V3 = [Math.cos(beta), Math.sin(beta), 0];
    return foil(ch, 0.1, 0, 1, (c, h) => add(add([2.24, 0, 0.05 + r], scale(cd, c - ch * 0.35)), scale(nd, h)), 8);
  };
  for (const sgn of [1, -1]) {
    const flipB = (p: V3): V3 => (sgn > 0 ? p : [p[0], -p[1], 0.1 - p[2]]);
    sweep(geo('blades', 'blade'), angles(0.12, 0.86, 8).map((r) => bladeRing(r).map(flipB)));
    sweep(geo('blades', 'tip'), [0.86, 0.9, 0.93, 0.95].map((r, i) => bladeRing(r).map((p) => {
      const k = [1, 0.95, 0.8, 0.5][i];
      return flipB([p[0], p[1] * k, p[2]]);
    })));
  }
  const disc = geo('disc', 'disc');
  const NR = 6, NA = 48;
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) {
    const r = 0.14 + (0.81 * i) / NR, a = (j / NA) * Math.PI * 2;
    disc.pos.push(2.235, Math.cos(a) * r, 0.05 + Math.sin(a) * r);
    disc.nrm.push(1, 0, 0);
    // Two dim smears where the blades are, a little darker towards the hub, yellow at the tips.
    const blade = Math.pow(Math.abs(Math.cos(a)), 6);
    const tipBand = i === NR - 1 || i === NR ? 1 : 0;
    const alpha = (0.05 + 0.16 * blade) * (1.1 - r * 0.4) + tipBand * 0.12;
    if (tipBand) disc.col.push(0.95, 0.78, 0.2, alpha); else disc.col.push(0.12, 0.12, 0.12, alpha);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
    const a = i * (NA + 1) + j, b = a + 1, c = a + NA + 2, d = a + NA + 1;
    disc.idx.push(a, b, c, a, c, d);
  }
  return G;
}

/** A glTF 2.0 document (as an object URL) for the plane. */
export function planeModelUrl(): string {
  const G = build();
  const chunks: ArrayBuffer[] = [];
  let offset = 0;
  const bufferViews: object[] = [], accessors: object[] = [], materials: object[] = [], meshes: object[] = [], nodes: object[] = [];
  const matIndex = new Map<string, number>();
  const push = (data: ArrayBuffer, target: number) => {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, target });
    chunks.push(data);
    offset += data.byteLength;
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(new ArrayBuffer(pad)); offset += pad; }
    return bufferViews.length - 1;
  };
  for (const node of NODES) {
    const primitives: object[] = [];
    for (const [key, g] of G) {
      const [n, mat] = key.split(':') as [NodeName, MatName];
      if (n !== node || !g.idx.length) continue;
      const m: Mat = MATS[mat];
      if (!matIndex.has(mat)) {
        materials.push({
          name: mat,
          pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metal, roughnessFactor: m.rough },
          doubleSided: !!m.blend, ...(m.blend ? { alphaMode: 'BLEND' } : {}),
        });
        matIndex.set(mat, materials.length - 1);
      }
      const pos = new Float32Array(g.pos);
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i++) { min[i % 3] = Math.min(min[i % 3], pos[i]); max[i % 3] = Math.max(max[i % 3], pos[i]); }
      const count = pos.length / 3;
      const attributes: Record<string, number> = {};
      accessors.push({ bufferView: push(pos.buffer, 34962), componentType: 5126, count, type: 'VEC3', min, max });
      attributes.POSITION = accessors.length - 1;
      accessors.push({ bufferView: push(new Float32Array(g.nrm).buffer, 34962), componentType: 5126, count, type: 'VEC3' });
      attributes.NORMAL = accessors.length - 1;
      if (m.vcol) {
        accessors.push({ bufferView: push(new Float32Array(g.col).buffer, 34962), componentType: 5126, count, type: 'VEC4' });
        attributes.COLOR_0 = accessors.length - 1;
      }
      const big = count > 65535;
      accessors.push({ bufferView: push((big ? new Uint32Array(g.idx) : new Uint16Array(g.idx)).buffer, 34963), componentType: big ? 5125 : 5123, count: g.idx.length, type: 'SCALAR' });
      primitives.push({ attributes, indices: accessors.length - 1, material: matIndex.get(mat) });
    }
    meshes.push({ name: node, primitives });
    nodes.push({ name: node, mesh: meshes.length - 1 });
  }
  const bin = new Uint8Array(offset);
  let o = 0;
  for (const c of chunks) { bin.set(new Uint8Array(c), o); o += c.byteLength; }
  let s = '';
  for (let i = 0; i < bin.length; i += 0x8000) s += String.fromCharCode(...bin.subarray(i, i + 0x8000));
  const gltf = {
    asset: { version: '2.0', generator: 'Flyover' },
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews,
    buffers: [{ byteLength: offset, uri: 'data:application/octet-stream;base64,' + btoa(s) }],
  };
  return URL.createObjectURL(new Blob([JSON.stringify(gltf)], { type: 'model/gltf+json' }));
}

/** A 4×4 column-major matrix turning a part by `angle` (radians) about its hinge. */
export function hingeMatrix(h: { at: V3; axis: V3 }, angle: number): number[] {
  const [x, y, z] = h.axis, c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  const R = [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
  const p = h.at;
  const tr = [0, 1, 2].map((i) => p[i] - (R[i][0] * p[0] + R[i][1] * p[1] + R[i][2] * p[2]));
  return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, tr[0], tr[1], tr[2], 1];
}
