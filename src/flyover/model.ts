// The plane's 3D model, built from simple shapes in code and handed to Cesium as a glTF file.
// Vertices are in the body frame (x forward, y right wing, z down), in metres.
import { V3, cross, norm, sub } from './math';

type Mat = { color: [number, number, number, number]; blend?: boolean };
const MATS: Record<string, Mat> = {
  white: { color: [0.93, 0.93, 0.9, 1] },
  red: { color: [0.75, 0.08, 0.08, 1] },
  glass: { color: [0.12, 0.17, 0.24, 1] },
  dark: { color: [0.08, 0.08, 0.08, 1] },
  grey: { color: [0.55, 0.56, 0.58, 1] },
  prop: { color: [0.15, 0.15, 0.15, 0.22], blend: true },
};

type Geo = { pos: number[]; nrm: number[]; idx: number[] };

/** A six-sided solid from 8 corners: 0-3 the back face, 4-7 the front face, each going around. */
function hexa(g: Geo, c: V3[]) {
  const faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  for (const f of faces) quad(g, c[f[0]], c[f[1]], c[f[2]], c[f[3]]);
}
function quad(g: Geo, a: V3, b: V3, c: V3, d: V3) {
  // The corners go clockwise seen from outside, so wind the triangles the other way round.
  const n = norm(cross(sub(c, a), sub(b, a)));
  const base = g.pos.length / 3;
  for (const v of [a, b, c, d]) { g.pos.push(...v); g.nrm.push(...n); }
  g.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
}
/** A box between x0..x1 whose cross-section changes from (y,z half-sizes and centre) at the back to the front. */
function loft(g: Geo, x0: number, x1: number, back: [number, number, number, number], front: [number, number, number, number]) {
  const ring = (x: number, [hy, zt, zb]: [number, number, number, number]): V3[] => [[x, -hy, zt], [x, hy, zt], [x, hy, zb], [x, -hy, zb]];
  hexa(g, [...ring(x0, back), ...ring(x1, front)]);
}
const box = (g: Geo, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  hexa(g, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);

function build(): Record<string, Geo> {
  const G: Record<string, Geo> = {};
  for (const k of Object.keys(MATS)) G[k] = { pos: [], nrm: [], idx: [] };
  const { white, red, glass, dark, grey, prop } = G;
  // Fuselage: cowling, cabin, then a tail cone tapering to the fin. [half width, top, bottom, -]
  loft(white, 1.45, 2.15, [0.5, -0.45, 0.5, 0], [0.32, -0.25, 0.3, 0]);
  loft(white, -1.3, 1.45, [0.55, -0.95, 0.6, 0], [0.55, -0.6, 0.55, 0]);
  loft(white, -6.1, -1.3, [0.08, -0.55, -0.05, 0], [0.55, -0.95, 0.6, 0]);
  loft(red, -1.3, 1.46, [0.56, 0.25, 0.33, 0], [0.56, 0.25, 0.33, 0]);
  // Windows: windscreen and side windows, just proud of the skin.
  hexa(glass, [[0.75, -0.53, -0.92], [0.75, 0.53, -0.92], [1.42, 0.53, -0.6], [1.42, -0.53, -0.6], [0.77, -0.53, -0.92], [0.77, 0.53, -0.92], [1.44, 0.53, -0.6], [1.44, -0.53, -0.6]]);
  box(glass, -1.1, 0.7, -0.565, 0.565, -0.88, -0.35);
  // High wing with red tips, struts.
  box(white, -0.9, 0.6, -5.1, 5.1, -1.02, -0.92);
  box(red, -0.9, 0.6, -5.5, -5.1, -1.02, -0.92);
  box(red, -0.9, 0.6, 5.1, 5.5, -1.02, -0.92);
  for (const s of [-1, 1]) hexa(grey, [[-0.05, s * 0.5, 0.35], [-0.05, s * 0.55, 0.35], [-0.05, s * 2.6, -0.92], [-0.05, s * 2.55, -0.92], [0.05, s * 0.5, 0.35], [0.05, s * 0.55, 0.35], [0.05, s * 2.6, -0.92], [0.05, s * 2.55, -0.92]]);
  // Tail: stabiliser and fin.
  box(white, -6.3, -5.3, -1.7, 1.7, -0.32, -0.26);
  hexa(white, [[-6.3, -0.05, -0.3], [-6.3, 0.05, -0.3], [-6.3, 0.05, -1.75], [-6.3, -0.05, -1.75], [-5.0, -0.05, -0.5], [-5.0, 0.05, -0.5], [-5.6, 0.05, -1.75], [-5.6, -0.05, -1.75]]);
  box(red, -6.32, -5.58, -0.06, 0.06, -1.95, -1.75);
  // Landing gear: legs and wheels (contact points at z = 1.15).
  box(grey, 1.05, 1.15, -0.04, 0.04, 0.3, 0.85);
  box(dark, 0.95, 1.25, -0.07, 0.07, 0.85, 1.15);
  for (const s of [-1, 1]) {
    hexa(grey, [[-0.5, s * 0.5, 0.5], [-0.5, s * 0.5, 0.58], [-0.5, s * 1.25, 0.85], [-0.5, s * 1.25, 0.78], [-0.4, s * 0.5, 0.5], [-0.4, s * 0.5, 0.58], [-0.4, s * 1.25, 0.85], [-0.4, s * 1.25, 0.78]]);
    box(dark, -0.62, -0.28, s * 1.18, s * 1.32, 0.81, 1.15);
  }
  // Spinner and the blur of the turning propeller.
  loft(red, 2.15, 2.45, [0.16, -0.14, 0.18, 0], [0.03, 0, 0.04, 0]);
  box(prop, 2.2, 2.22, -0.95, 0.95, -0.93, 0.97);
  return G;
}

/** A glTF 2.0 document (as an object URL) for the plane. */
export function planeModelUrl(): string {
  const G = build();
  const chunks: ArrayBuffer[] = [];
  let offset = 0;
  const bufferViews: object[] = [], accessors: object[] = [], primitives: object[] = [], materials: object[] = [];
  const push = (data: ArrayBuffer, target: number) => {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, target });
    chunks.push(data);
    offset += data.byteLength;
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(new ArrayBuffer(pad)); offset += pad; }
    return bufferViews.length - 1;
  };
  for (const [name, g] of Object.entries(G)) {
    if (!g.idx.length) continue;
    const m = MATS[name];
    materials.push({
      pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: name === 'glass' ? 0.6 : 0.1, roughnessFactor: name === 'glass' ? 0.2 : 0.55 },
      doubleSided: true, ...(m.blend ? { alphaMode: 'BLEND' } : {}),
    });
    const pos = new Float32Array(g.pos);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) { min[i % 3] = Math.min(min[i % 3], pos[i]); max[i % 3] = Math.max(max[i % 3], pos[i]); }
    accessors.push({ bufferView: push(pos.buffer, 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max });
    accessors.push({ bufferView: push(new Float32Array(g.nrm).buffer, 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3' });
    accessors.push({ bufferView: push(new Uint16Array(g.idx).buffer, 34963), componentType: 5123, count: g.idx.length, type: 'SCALAR' });
    const a = accessors.length;
    primitives.push({ attributes: { POSITION: a - 3, NORMAL: a - 2 }, indices: a - 1, material: materials.length - 1 });
  }
  const bin = new Uint8Array(offset);
  let o = 0;
  for (const c of chunks) { bin.set(new Uint8Array(c), o); o += c.byteLength; }
  let s = '';
  for (let i = 0; i < bin.length; i += 0x8000) s += String.fromCharCode(...bin.subarray(i, i + 0x8000));
  const gltf = {
    asset: { version: '2.0', generator: 'Flyover' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives }], materials, accessors, bufferViews,
    buffers: [{ byteLength: offset, uri: 'data:application/octet-stream;base64,' + btoa(s) }],
  };
  return URL.createObjectURL(new Blob([JSON.stringify(gltf)], { type: 'model/gltf+json' }));
}
