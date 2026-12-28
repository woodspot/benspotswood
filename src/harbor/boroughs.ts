// The big boroughs: five west of the old town and two across the river. They tripled the city.
// They are laid out last of all, with dice of their own, so nobody and nothing from an older career moves.
import type { City, Node } from './city';
import { COPPER, FERN, IRON, MID, PALM, SPIRE, WESTG, type Rand } from './data';

/** The old town's streets and quay, written out here because the old town is built after this file is read. */
const ZS = [0, 100, 192, 276, 360, 448, 536, 620], SHORE = 642;
/** The avenues and streets, from west to east and from north to south. */
export const WX = [-950, -856, -760, -664, -570, -476, -380, -284, -190, -96, 0], WZ = [-235, -115, ...ZS], EX = [1156, 1254, 1350, 1446, 1542, 1638, 1734, 1830], EZ = [-254, -166, -78, 10, 98, 186, 276, 362, 448, 534, 620];
export const WEST_AVES = ['Kingfisher Avenue', 'Juniper Avenue', 'Ivory Avenue', 'Granite Avenue', 'Falcon Avenue', 'Elder Avenue', 'Driftwood Avenue', 'Canary Avenue', 'Bishop Avenue', 'Arrow Avenue', 'Alder Avenue'], WEST_STREETS = ['Summit Road', 'Larch Lane', 'Ridge Road', 'Sable Street', 'Tern Street', 'Union Street', 'Vesper Street', 'Wharf Street', 'Yard Street', 'Harbor Drive'];
export const EAST_AVES = ['Mariner Avenue', 'Nettle Avenue', 'Otter Avenue', 'Pelican Avenue', 'Quill Avenue', 'Raven Avenue', 'Sextant Avenue', 'Tiller Avenue'], EAST_STREETS = ['Piston Street', 'Oxide Street', 'Nickel Street', 'Mill Street', 'Lumber Street', 'Kettle Street', 'Union Street', 'Plum Street', 'Quince Street', 'Rook Street', 'Harbor Drive'];
/** All the ground that is built on, from edge to edge. */
export const TOWN = { x0: -1036, z0: -460, x1: 1912, z1: 700 };
export const inTown = (x: number, z: number): boolean => x > TOWN.x0 && x < TOWN.x1 && z > TOWN.z0 && z < TOWN.z1;
/** Nothing in the city stands higher than this here. For planes. */
export const skyline = (x: number, z: number): number => (!inTown(x, z) ? 0 : x < 40 && x > -640 && z > 230 ? 185 : 95);
/** Which of the big boroughs a spot is in, or -1. */
export function borough(x: number, z: number): number { return x > 1161 ? (z < 268 ? (x > 1240 ? IRON : -1) : COPPER) : x < -6 ? (z < 0 ? FERN : z < 276 ? (x > -476 ? MID : WESTG) : x > -570 ? SPIRE : PALM) : -1; }
/** Blocks that swallow the streets between them: first column and row, how many of each, and what is there. */
type Big = [number, number, number, number, string];
const WEST: Big[] = [[2, 0, 2, 2, 'golf'], [5, 3, 2, 2, 'park'], [1, 2, 2, 2, 'arena'], [3, 4, 2, 1, 'mall'], [8, 2, 2, 1, 'campus'], [4, 3, 1, 1, 'hospital'], [7, 6, 1, 1, 'needle'], [0, 7, 2, 2, 'fair'], [6, 2, 1, 1, 'theater']];
const EAST: Big[] = [[3, 1, 2, 2, 'tanks'], [4, 9, 2, 1, 'port'], [1, 7, 1, 1, 'market']];

export function spread(c: City, r: Rand): void {
  const at = new Map(c.nodes.map((n) => [`${n.x},${n.z}`, n])), touched = new Set<Node>();
  const node = (x: number, z: number): Node => { let n = at.get(`${x},${z}`); if (!n) { n = { id: c.nodes.length, i: -1, j: -1, x, z, hx: 5.5, hz: 5.5, to: [], signal: false }; c.nodes.push(n); at.set(`${x},${z}`, n); } return n; };
  const road = (a: [number, number], b: [number, number], name: string, wide: boolean): void => { const A = node(...a), B = node(...b); if (c.edge(A.id, B.id)) return; const x = A.z === B.z, half = wide ? 8 : 5.5, X = (A.x + B.x) / 2, Z = (A.z + B.z) / 2, d = borough(x ? X : X + 1, x ? Z - 1 : Z); for (const n of [A, B]) { touched.add(n); if (x) n.hz = Math.max(n.hz, half); else n.hx = Math.max(n.hx, half); } A.to.push(B.id); B.to.push(A.id); c.edges.set(A.id < B.id ? `${A.id},${B.id}` : `${B.id},${A.id}`, { a: A.id, b: B.id, x, half, wide, name, limit: wide ? 45 : 30, park: !wide && d !== IRON && r() < 0.4, len: Math.hypot(A.x - B.x, A.z - B.z), district: d < 0 ? COPPER : d }); };
  /** One side of the river: every street that no big block has swallowed, and then what stands between them. */
  const grid = (X: number[], Z: number[], aves: string[], streets: string[], wideX: number[], wideZ: number[], bigs: Big[], skip: (i: number, j: number, x: boolean) => boolean, fill: (i: number, j: number, x0: number, z0: number, x1: number, z1: number, what: string) => void): void => {
    const own = new Map<string, Big>(); for (const b of bigs) for (let j = 0; j < b[3]; j++) for (let i = 0; i < b[2]; i++) own.set(`${b[0] + i},${b[1] + j}`, b); const same = (a: string, b: string) => own.has(a) && own.get(a) === own.get(b);
    for (let j = 0; j < Z.length; j++) for (let i = 0; i < X.length; i++) { if (i < X.length - 1 && !same(`${i},${j - 1}`, `${i},${j}`) && !skip(i, j, true)) road([X[i], Z[j]], [X[i + 1], Z[j]], streets[j], wideZ.includes(j)); if (j < Z.length - 1 && !same(`${i - 1},${j}`, `${i},${j}`) && !skip(i, j, false)) road([X[i], Z[j]], [X[i], Z[j + 1]], aves[i], wideX.includes(i)); }
    const done = new Set<Big>(); for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < X.length - 1; i++) { if (skip(i, j, true) && skip(i, j, false)) continue; const b = own.get(`${i},${j}`); if (b) { if (done.has(b)) continue; done.add(b); } fill(i, j, X[i], Z[j], X[i + (b?.[2] ?? 1)], Z[j + (b?.[3] ?? 1)], b?.[4] ?? ''); }
  };
  type Q = [number, number, number, number];
  const block = (x0: number, z0: number, x1: number, z1: number, ground: number, district: number): Q => { const A = node(x0, z0), B = node(x1, z1), b = { x0: x0 + A.hx, z0: z0 + A.hz, x1: x1 - B.hx, z1: z1 - B.hz, ground, district }; c.blocks.push(b); return [b.x0 + 3.6, b.z0 + 3.6, b.x1 - 3.6, b.z1 - 3.6]; };
  const trees = (q: Q, n: number, not: (x: number, z: number) => boolean, pine = 0.25) => { for (let k = 0; k < n; k++) { const x = q[0] + 3 + r() * (q[2] - q[0] - 6), z = q[1] + 3 + r() * (q[3] - q[1] - 6); if (!not(x, z)) c.prop(r() < pine ? 'pine' : 'tree', x, z, r() * 6, 0.9 + r() * 0.6); } };
  const cars = (x0: number, z0: number, rows: number, n: number, full: number) => { for (let a = 0; a < rows; a++) for (let b = 0; b < n; b++) if (r() < full) c.parked.push({ x: x0 + b * 3.4, z: z0 + a * 11, a: a % 2 ? 0 : Math.PI, v: r() }); };
  /** The tall ones: a wide foot, a shaft that steps in as it goes up, and something thin on top. */
  const spire = (q: Q, high: number) => { const w = q[2] - q[0], d = q[3] - q[1], two = r() < 0.6; for (let k = 0; k < (two ? 2 : 1); k++) { const W = two ? w / 2 - 4 : w, x = two ? q[0] + W / 2 + k * (W + 8) : (q[0] + q[2]) / 2, z = (q[1] + q[3]) / 2, foot = 9 + r() * 8, h = high * (0.6 + r() * 0.4), look = r() < 0.65 ? 'glass' : 'tower', f = k ? 2 : 0; c.put(x, z, W, d, foot, 'tower', f, SPIRE, 0, true); const a = Math.min(W, d) * (0.62 + r() * 0.14); c.put(x, z, a, a, h * 0.68, look, f, SPIRE, foot); c.put(x, z, a * 0.74, a * 0.74, h * 0.24, look, f, SPIRE, foot + h * 0.68); if (h > 80) c.put(x, z, a * 0.4, a * 0.4, h * 0.08 + 3, look, f, SPIRE, foot + h * 0.92); } };

  // ── The west ───────────────────────────────────────────────────
  grid(WX, WZ, WEST_AVES, WEST_STREETS, [3, 7], [5, 9], WEST, () => false, (i, j, x0, z0, x1, z1, what) => {
    const D = borough((x0 + x1) / 2, (z0 + z1) / 2), green = what === 'golf' || what === 'park' || what === 'campus' || (D === FERN && !what), q = block(x0, z0, x1, z1, green ? 1 : what === 'arena' || what === 'mall' || what === 'fair' ? 2 : D === PALM ? 3 : 0, D), cx = (q[0] + q[2]) / 2, cz = (q[1] + q[3]) / 2;
    if (what === 'golf') { c.put(q[0] + 24, q[3] - 9, 40, 14, 6, 'low', 2, FERN); for (const [u, v] of [[0.24, 0.2], [0.72, 0.16], [0.5, 0.45], [0.82, 0.6], [0.3, 0.7]]) c.prop('green', q[0] + (q[2] - q[0]) * u, q[1] + (q[3] - q[1]) * v, r() * 6, 1); c.prop('pond', q[0] + (q[2] - q[0]) * 0.66, q[1] + (q[3] - q[1]) * 0.8, 0, 1); trees(q, 90, (x, z) => (z > q[3] - 24 && x < q[0] + 52) || c.props.slice(-120).some((p) => (p.kind === 'green' || p.kind === 'pond') && Math.hypot(p.x - x, p.z - z) < (p.kind === 'pond' ? 30 : 17)), 0.4); }
    else if (what === 'park') { c.prop('pond', cx, cz, 0, 1); c.prop('stand', cx - 52, cz, 0, 1); c.prop('court', cx + 52, q[3] - 18, 0, 1); trees(q, 120, (x, z) => Math.hypot((x - cx) / 1.6, z - cz) < 18 || Math.abs(z - cz) < 5 || Math.abs(x - cx) < 5 || Math.hypot(x - cx + 52, z - cz) < 12 || (Math.abs(x - cx - 52) < 20 && z > q[3] - 30)); for (let x = q[0] + 10; x < q[2]; x += 21) if (Math.abs(x - cx) > 27) { c.prop('bench', x, cz + 3.4, Math.PI); c.prop('lamp2', x + 9, cz - 3.2); } }
    else if (what === 'arena') { c.prop('arena', cx, cz, 0, 1); cars(q[0] + 8, q[1] + 6, 2, 47, 0.55); cars(q[0] + 8, q[3] - 17, 2, 47, 0.55); }
    else if (what === 'mall') { c.put(cx, q[1] + 15, q[2] - q[0] - 40, 28, 11, 'low', 2, WESTG); c.put(cx, q[1] + 16, 30, 32, 15, 'glass', 2, WESTG); cars(q[0] + 12, q[1] + 42, 3, 46, 0.6); }
    else if (what === 'campus') { c.put(cx, q[1] + 11, 60, 20, 13, 'civic', 0, MID); c.put(q[0] + 14, cz, 24, 44, 10, 'civic', 3, MID); c.put(q[2] - 14, cz, 24, 44, 10, 'civic', 1, MID); c.prop('flag', cx, cz); trees([q[0] + 30, q[1] + 24, q[2] - 30, q[3]], 24, (x) => Math.abs(x - cx) < 5, 0); for (const u of [-24, 24]) c.prop('bench', cx + u, cz + 4, Math.PI); }
    else if (what === 'hospital') { c.put(cx, q[1] + 13, q[2] - q[0] - 4, 24, 21, 'civic', 0, WESTG); c.put(cx, q[3] - 11, q[2] - q[0] - 18, 20, 12, 'civic', 2, WESTG); }
    else if (what === 'theater') { c.put(cx, q[1] + 24, q[2] - q[0] - 4, 44, 16, 'civic', 3, MID); c.put(cx, q[3] - 8, q[2] - q[0] - 2, 14, 8, 'brick', 2, MID, 0, true); c.prop('marquee', q[0] + 1.8, q[1] + 24, -Math.PI / 2, 1); }
    else if (what === 'needle') { c.prop('needle', cx, cz, 0, 1); for (let k = 0; k < 10; k++) { const a = k * 0.628; c.prop(k % 2 ? 'bench' : 'streettree', cx + Math.sin(a) * 27, cz + Math.cos(a) * 27, a, 1); } }
    else if (what === 'fair') { c.prop('ferris', cx + 34, cz - 18, 0, 1); for (let a = 0; a < 3; a++) for (let b = 0; b < 9; b++) if (r() < 0.85) c.prop('stall', q[0] + 14 + b * 11, cz + 18 + a * 14, a % 2 ? Math.PI : 0, 1, r()); for (let a = 0; a < 7; a++) for (const b of [0, 1]) c.prop('lanterns', q[0] + 18 + a * 18, cz + 25 + b * 14, Math.PI / 2, 0.95, r()); c.put(q[0] + 20, q[1] + 10, 34, 16, 6, 'low', 0, PALM); c.put(q[0] + 58, q[1] + 10, 30, 16, 7, 'low', 0, PALM); for (let x = q[0] + 6; x < q[2]; x += 16) c.prop('palm', x, q[3] - 3, r() * 6, 1); }
    else if (D === FERN) { if (j === 1 && (i === 1 || i === 6 || i === 9)) c.strip(...q, FERN); else if (i === 5 && j === 0) { c.put(cx, q[1] + 12, 62, 18, 9, 'civic', 0, FERN); c.prop('court', cx, q[3] - 24, 0, 1); trees([q[0], q[1] + 26, q[2], q[3] - 38], 14, () => false); } else { c.houses(...q, FERN); trees([q[0], q[1] + 25, q[2], q[3] - 25], 16, () => false, 0.4); } }
    else if (D === MID) { if ((i + j) % 3 === 0) c.towers(...q, MID); else c.rows(...q, MID); }
    else if (D === WESTG) { if ((i * 2 + j) % 5 === 0) c.strip(...q, WESTG); else c.rows(...q, WESTG); }
    else if (D === SPIRE) { const mid = 1 - Math.min(1, Math.hypot(cx + 285, cz - 420) / 330); if ((i === 9 && j % 2) || (i === 4 && j === 6)) c.rows(...q, SPIRE); else if ((i + j) % 4 === 3) c.towers(...q, SPIRE); else spire(q, 55 + mid * 92); }
    else if (i === 3 && j === 8 || i === 2 && j === 5) c.towers(...q, PALM); else c.strip(...q, PALM);
  });

  // ── The east ───────────────────────────────────────────────────
  grid(EX, EZ, EAST_AVES, EAST_STREETS, [3, 6], [6, 10], EAST, (i, j, x) => i === 0 && (x ? j < 6 : true), (i, j, x0, z0, x1, z1, what) => {
    const D = j < 6 ? IRON : COPPER, q = block(x0, z0, x1, z1, what === 'market' || (D === COPPER && what !== 'port') ? 0 : 2, D), cx = (q[0] + q[2]) / 2, cz = (q[1] + q[3]) / 2;
    if (what === 'tanks') { for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) if (r() < 0.85) c.prop('tank', q[0] + 20 + a * 32, q[1] + 20 + b * 34, r() * 6, 0.8 + r() * 0.25); for (const u of [0.3, 0.7]) c.prop('chimney', q[0] + (q[2] - q[0]) * u, q[1] + 37, 0, 1.2); c.put(q[2] - 9, q[3] - 12, 16, 20, 7, 'low', 1, IRON); }
    else if (what === 'port') { for (let a = 0; a < 13; a++) for (let b = 0; b < 6; b++) if (a % 5 !== 4 && r() < 0.88 && !(b === 5 && a > 3 && a < 9)) c.put(q[0] + 8 + a * 12.6, q[1] + 8 + b * 10, 12.1, 2.5, (1 + Math.floor(r() * 4)) * 2.6, 'box', 2, COPPER); c.put(cx, q[3] - 6, 40, 11, 6, 'low', 2, COPPER); }
    else if (what === 'market') { c.put(q[0] + 14, q[1] + 8, 26, 14, 6, 'low', 0, COPPER); c.put(q[2] - 14, q[1] + 8, 26, 14, 6, 'low', 0, COPPER); for (let a = 0; a < 3; a++) for (let b = 0; b < 6; b++) c.prop('stall', q[0] + 9 + b * 12, cz + 4 + a * 12, a % 2 ? Math.PI : 0, 1, r()); for (let b = 0; b < 4; b++) for (const a of [0, 1]) c.prop('lanterns', q[0] + 14 + b * 18, cz + 10 + a * 12, Math.PI / 2, 0.92, r()); }
    else if (D === IRON) { if (i === 1 && j === 5 || i === 5 && j === 4 || i === 2 && j === 0) c.strip(...q, IRON); else if ((i + j) % 2) c.plants(...q, IRON); else c.sheds(...q, IRON); }
    else if (i === 6 && j === 6 || i === 3 && j === 7) c.towers(...q, COPPER); else if (j === 9) c.strip(...q, COPPER); else if (j === 8 && i > 4) c.sheds(...q, COPPER); else c.rows(...q, COPPER);
  });
  for (const n of touched) n.signal = n.to.length > 2 && n.to.some((t) => c.edge(n.id, t)!.wide);

  // The waterfront on both sides, and woods where the houses stop.
  for (let x = -940; x < -8; x += 15) c.prop('rail', x, SHORE - 1.2, 0, 1); for (let x = 1190; x < 1832; x += 15) c.prop('rail', x, SHORE - 1.2, 0, 1); for (const x of [1560, 1625, 1700]) c.prop('crane', x, SHORE + 2, 0, 1); c.prop('ship', 1630, SHORE + 26, 0, 1); for (let k = 0; k < 14; k++) c.prop('boat', -905 + k * 22, SHORE + 15 + (k % 3) * 6, 1.2 + r() * 0.6, 0.9 + r() * 0.4);
  const wild = (x0: number, z0: number, x1: number, z1: number, n: number) => trees([x0, z0, x1, z1], n, () => false, 0.85); wild(-1034, -318, -962, 640, 130); wild(-950, -318, -8, -246, 170); wild(1256, -456, 1905, -268, 150); wild(1842, -260, 1908, 640, 90);
}
