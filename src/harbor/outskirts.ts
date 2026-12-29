// The newer districts: Pinewood in the hills, Eastbank over the river, and the airfield at Skerry Field.
// They are laid out after the first six, with dice of their own, so nobody in an older career moves house.
import type { City, Edge, Node, Place } from './city';
import { EASTB, FIELD, PINE, PLACES, type Rand } from './data';
import { borough } from './boroughs';

/** The river runs north to south between these. */
export const RIVER = { x0: 776, x1: 848 };
/** Everything lies inside this. */
export const BOUNDS = { x0: -976, z0: -400, x1: 1856, z1: 640.4 };
export const PAD = { x: 1072, z: -35 }, RUNWAY = { x0: 1086, x1: 1120, z0: -386, z1: 236 }, LAKE = { x: 322, z: -57, w: 62, d: 32 }, DOME = { x: 306, z: -184 };
/** Ground that can be walked and driven on: the west, the east, the pier and three bridges. */
export const YARDS: [number, number, number, number][] = [[-976, -262, 776, 640.4], [-1130, -262, -960, 640.4], [848, -400, 1856, 640.4], [566, 620, 590, 733], [750, 264.4, 874, 287.6], [750, 608.4, 874, 631.6], [750, -124.1, 874, -105.9]];
const BRIDGES: [number, number][] = [[276, 8], [620, 8], [-115, 5.5]];
/** Ground beyond the blocks: edges, what it is made of, how deep its walls go, and how far it is lifted. */
export const RIMS: [number, number, number, number, number, number, number][] = [
  [-1036, -322, -955.5, -262, 1, 0.5, 0], [-955.5, -322, -5.5, -240.5, 1, 5, 0], [-955.5, 628, -575.5, 642, 3, 5, 0], [-575.5, 628, -5.5, 642, 1, 5, 0], [1248.5, -460, 1835.5, -259.5, 1, 5, 0], [1161.5, 628, 1835.5, 642, 1, 5, 0], [1835.5, -460, 1912, 642, 1, 0.5, 0], [-5.5, -322, 776, -240.5, 1, 5, 0], [755.5, -229.5, 776, -120.5, 1, 5, 0], [755.5, -109.5, 776, 268, 1, 5, 0], [755.5, 284, 776, 612, 1, 5, 0], [-5.5, 628, 776, 642, 1, 5, 0], [750, -240.5, 776, -229.5, 1, 5, 0],
  [848, -460, 1248.5, -120.5, 1, 5, 0], [848, -109.5, 868.5, 268, 1, 5, 0], [848, 284, 868.5, 612, 1, 5, 0], [1015.5, -120.5, 1248.5, 268, 1, 0.5, 0], [879.5, 65.5, 1015.5, 268, 1, 0.5, 0], [848, 628, 1161.5, 642, 1, 5, 0],
  [RUNWAY.x0, RUNWAY.z0, RUNWAY.x1, RUNWAY.z1, 4, 0.4, 0.04], [1019, -112, 1062, 58, 2, 0.4, 0.04], [1062, -60, 1086, 58, 2, 0.4, 0.04], [884, 74, 1010, 150, 2, 0.4, 0.04], [PAD.x - 10, PAD.z - 10, PAD.x + 10, PAD.z + 10, 5, 0.5, 0.1],
  ...BRIDGES.flatMap(([z, h]): [number, number, number, number, number, number, number][] => [[776, z - h - 3.9, 848, z - h, 0, 0.9, 0], [776, z + h, 848, z + h + 3.9, 0, 0.9, 0]]),
];
const ROW = { lodge: [250, -98], village: [538, -14] };
/** Where the newer named places stand, by name. */
const SPOT: Record<string, [number, number]> = { 'Pinewood Lodge': [250, -98], 'Starling Observatory': [DOME.x, -150], 'Mossy Mug': [500, -14], 'Acorn General Store': [560, -14], 'Ranger Station': [695, -20], 'Timberline Bar': [600, -130], 'Skerry Field': [930, 38], 'Police Air Unit': [1036, -35], 'Hangar Nine': [1038, -85], 'Prop Wash Diner': [893, -30], 'Cloudbase Freight': [940, -90] };

export function grow(c: City, r: Rand): void {
  const node = (x: number, z: number): Node => { let n = c.nodes.find((q) => q.x === x && q.z === z); if (!n) { n = { id: c.nodes.length, i: -1, j: -1, x, z, hx: 5.5, hz: 5.5, to: [], signal: false }; c.nodes.push(n); } return n; }, touched = new Set<Node>();
  /** A road through these spots, each due north, south, east or west of the last. */
  const road = (name: string, wide: boolean, district: number, spots: [number, number][], limit = wide ? 45 : 30): void => { for (let k = 1; k < spots.length; k++) { let A = node(...spots[k - 1]), B = node(...spots[k]); const x = A.z === B.z; if (x ? A.x > B.x : A.z > B.z) [A, B] = [B, A]; const half = wide ? 8 : 5.5, over = x && A.x < RIVER.x0 && B.x > RIVER.x1; for (const n of [A, B]) { touched.add(n); if (x) n.hz = Math.max(n.hz, half); else n.hx = Math.max(n.hx, half); } A.to.push(B.id); B.to.push(A.id); c.edges.set(A.id < B.id ? `${A.id},${B.id}` : `${B.id},${A.id}`, { a: A.id, b: B.id, x, half, wide, name, limit, park: !wide && !over && district !== FIELD && r() < 0.4, len: Math.hypot(A.x - B.x, A.z - B.z), district, bridge: over }); } };
  road('Alder Avenue', false, PINE, [[0, 0], [0, -115], [0, -235]]); road('Cutter Avenue', true, PINE, [[176, 0], [176, -115], [176, -235]]); road('Fathom Avenue', true, PINE, [[436, 0], [436, -115], [436, -235]]); road('Hawser Avenue', false, PINE, [[640, 0], [640, -115]]); road('Island Avenue', false, PINE, [[750, 0], [750, -115], [750, -235]]);
  road('Larch Lane', false, PINE, [[0, -115], [176, -115], [436, -115], [640, -115], [750, -115], [874, -115]], 30); road('Summit Road', false, PINE, [[0, -235], [176, -235], [436, -235], [750, -235]]);
  road('Jetty Avenue', false, FIELD, [[874, -115], [874, 60], [874, 276]], 45); road('Propeller Way', false, FIELD, [[874, 60], [1010, 60]]); road('Windsock Lane', false, FIELD, [[1010, 60], [1010, -115]]); road('Larch Lane', false, FIELD, [[874, -115], [1010, -115]]);
  const ex = [874, 968, 1062, 1156], ez = [276, 362, 448, 534, 620]; road('Union Street', true, EASTB, [[750, 276], [874, 276], [968, 276], [1062, 276], [1156, 276]]); road('Harbor Drive', true, EASTB, [[750, 620], [874, 620], [968, 620], [1062, 620], [1156, 620]]);
  ['Plum Street', 'Quince Street', 'Rook Street'].forEach((n, k) => road(n, false, EASTB, ex.map((x): [number, number] => [x, ez[k + 1]]))); ['Jetty Avenue', 'Kelp Avenue', 'Lantern Avenue', 'Mariner Avenue'].forEach((n, k) => { if (k !== 1) road(n, k === 2, EASTB, ez.map((z): [number, number] => [ex[k], z])); else { road(n, false, EASTB, [[968, 276], [968, 362]]); road(n, false, EASTB, [[968, 448], [968, 534], [968, 620]]); } });
  for (const n of touched) n.signal = n.to.length > 2 && n.to.some((t) => c.edge(n.id, t)!.wide);

  // ── Blocks ─────────────────────────────────────────────────────
  const block = (x0: number, z0: number, x1: number, z1: number, ground: number, district: number): [number, number, number, number] => { const A = node(x0, z0), B = node(x1, z1), b = { x0: x0 + A.hx, z0: z0 + A.hz, x1: x1 - B.hx, z1: z1 - B.hz, ground, district }; c.blocks.push(b); return [b.x0 + 3.6, b.z0 + 3.6, b.x1 - 3.6, b.z1 - 3.6]; };
  const wood = (x0: number, z0: number, x1: number, z1: number, n: number, not: (x: number, z: number) => boolean = () => false) => { for (let k = 0; k < n; k++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (!not(x, z) && !c.buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 3 && Math.abs(b.z - z) < b.d / 2 + 3)) c.prop(r() < 0.86 ? 'pine' : 'tree', x, z, r() * 6, 0.9 + r() * 0.9); } };
  const cabins = (q: [number, number, number, number], from: number) => { for (const [z, f] of [[q[1] + 11, 0], [q[3] - 11, 2]]) { const n = Math.floor((q[2] - q[0] - from) / 30), s = (q[2] - q[0] - from) / n; for (let k = 0; k < n; k++) { const x = q[0] + from + s * (k + 0.5); c.put(x, z, 10 + Math.floor(r() * 3), 9, 3.2 + (r() < 0.3 ? 2.6 : 0), 'house', f, PINE, 0, true); c.prop('drive', x + 9, z + (f ? 5.2 : -5.2), 0, 1); if (r() < 0.7) c.parked.push({ x: x + 9, z: z + (f ? 5 : -5), a: f ? 0 : Math.PI, v: r() }); } } };
  let q = block(0, -115, 176, 0, 1, PINE); cabins(q, 0); wood(q[0], q[1] + 24, q[2], q[3] - 24, 46);
  q = block(176, -115, 436, 0, 1, PINE); c.put(...(ROW.lodge as [number, number]), 40, 13, 9, 'brick', 0, PINE, 0, false); c.prop('lake', LAKE.x, LAKE.z, 0, 1); c.prop('dock', LAKE.x - LAKE.w + 3, LAKE.z + 4, Math.PI / 2, 1); wood(q[0], q[1], q[2], q[3], 90, (x, z) => Math.hypot((x - LAKE.x) / (LAKE.w + 5), (z - LAKE.z) / (LAKE.d + 5)) < 1); for (const x of [272, 372]) c.prop('bench', x, LAKE.z + LAKE.d + 5, Math.PI);
  q = block(436, -115, 640, 0, 1, PINE); for (const x of [500, 530, 560]) c.put(x, q[3] - 7, 25, 14, 5, 'low', 2, PINE); c.put(600, q[3] - 7, 22, 14, 5, 'low', 2, PINE); for (let k = 0; k < 6; k++) { c.put(q[0] + 16 + k * 31, q[1] + 11, 11, 9, 3.2 + (k % 3 ? 0 : 2.6), 'house', 0, PINE, 0, true); } wood(q[0], q[1] + 24, q[2], q[3] - 22, 40);
  q = block(640, -115, 750, 0, 1, PINE); c.put(695, q[3] - 8, 26, 12, 4.6, 'house', 2, PINE); c.prop('flag', 676, q[3] - 4); c.prop('mast', 722, -40); wood(q[0], q[1], q[2], q[3] - 20, 46, (x, z) => Math.hypot(x - 722, z + 40) < 6);
  q = block(0, -235, 176, -115, 1, PINE); cabins(q, 0); wood(q[0], q[1] + 24, q[2], q[3] - 24, 50);
  q = block(176, -235, 436, -115, 1, PINE); c.put(DOME.x, -146, 34, 14, 6, 'civic', 2, PINE); c.put(DOME.x, DOME.z, 17, 17, 9, 'civic', 2, PINE); c.prop('dome', DOME.x, DOME.z, 0, 1); wood(q[0], q[1], q[2], q[3], 120, (x, z) => Math.hypot(x - DOME.x, z - DOME.z) < 17 || (Math.abs(x - DOME.x) < 20 && z > -160));
  q = block(436, -235, 750, -115, 1, PINE); c.put(600, q[3] - 8, 24, 13, 5.4, 'house', 2, PINE); const camp = (x: number, z: number) => Math.hypot(x - 540, z + 178) < 22 || Math.hypot(x - 668, z + 182) < 20; for (const [x, z] of [[540, -178], [668, -182]]) { c.prop('campfire', x, z, 0, 1); for (let k = 0; k < 5; k++) { const a = k * 1.256 + 0.3; c.prop('tent', x + Math.sin(a) * 12, z + Math.cos(a) * 12, a + Math.PI, 1, k / 5); } } wood(q[0], q[1], q[2], q[3], 130, camp);
  wood(-24, -318, 770, -246, 190); wood(-84, -300, -12, -20, 70); wood(852, -452, 1070, -240, 60); wood(1130, -452, 1240, 250, 70);

  // The airfield.
  q = block(874, -115, 1010, 60, 0, FIELD); c.put(935, q[3] - 12, 74, 22, 9, 'glass', 2, FIELD); c.prop('tower', 990, q[3] - 14, 0, 1); c.put(q[0] + 7, -30, 13, 26, 4.8, 'low', 3, FIELD); c.put(940, q[1] + 13, 62, 24, 10, 'shed', 0, FIELD); for (let a = 0; a < 3; a++) for (let b = 0; b < 9; b++) if (r() < 0.6) c.parked.push({ x: 916 + b * 7.4, z: -48 + a * 22, a: a % 2 ? 0 : Math.PI, v: r() });
  c.put(1040, -85, 32, 38, 11, 'shed', 3, FIELD); c.put(1036, -35, 24, 28, 8, 'shed', 3, FIELD); c.put(1040, 22, 32, 40, 11, 'plant', 3, FIELD); c.prop('helipad', PAD.x, PAD.z, 0, 1); for (const [x, z, a] of [[1072, 6, -2.1], [1073, 24, -2.2], [1074, 43, -1.9], [1069, -84, -1.2]]) c.prop('plane', x, z, a, 1); c.prop('jet', 966, 192, 1.1, 1); c.prop('windsock', 1078, 84); for (let a = 0; a < 4; a++) for (let b = 0; b < 14; b++) if (r() < 0.55) c.parked.push({ x: 890 + b * 8.6, z: 82 + a * 18, a: a % 2 ? 0 : Math.PI, v: r() }); for (let z = RUNWAY.z0 + 10; z < RUNWAY.z1; z += 44) for (const x of [RUNWAY.x0 - 1, RUNWAY.x1 + 1]) c.prop('runlight', x, z, 0, 1);

  // Eastbank: narrow streets, paper lanterns, a market and a theater.
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) {
    if (j === 1 && i === 1) continue; if (j === 1 && i === 0) { const m = block(ex[0], ez[1], ex[2], ez[2], 0, EASTB), mz = (m[1] + m[3]) / 2; c.put(m[0] + 17, m[1] + 8, 32, 14, 6, 'low', 0, EASTB); c.put(m[2] - 17, m[1] + 8, 32, 14, 6, 'low', 0, EASTB); c.put((m[0] + m[2]) / 2, m[1] + 8, 60, 14, 8.4, 'brick', 0, EASTB, 0, true); for (let a = 0; a < 3; a++) for (let b = 0; b < 13; b++) if (b % 5 !== 4) c.prop('stall', m[0] + 10 + b * 12, mz + a * 12 - 2, a % 2 ? Math.PI : 0, 1, (a * 5 + b * 3) % 7 / 7); for (let b = 0; b < 9; b++) for (const a of [0, 1]) c.prop('lanterns', m[0] + 16 + b * 18, mz + 4 + a * 12, Math.PI / 2, 0.92, r()); continue; }
    const m = block(ex[i], ez[j], ex[i + 1], ez[j + 1], 0, EASTB); if (j === 2 && i === 1) { c.put((m[0] + m[2]) / 2, m[1] + 22, m[2] - m[0] - 6, 42, 15, 'civic', 3, EASTB); c.put((m[0] + m[2]) / 2, m[3] - 7, m[2] - m[0] - 4, 13, 8, 'brick', 2, EASTB, 0, true); c.prop('marquee', m[0] + 3.2, m[1] + 22, -Math.PI / 2, 1); }
    else if ((i + j * 2) % 4 === 3) c.towers(...m, EASTB); else if (j === 3) c.strip(...m, EASTB); else c.rows(...m, EASTB);
  }
  names(c, 43, 64, c.first); return;
}
/** Give the newer named places a building with a front on the street. */
export function names(c: City, from: number, to: number, since: number): void {
  PLACES.slice(from, to).forEach(([name, kind, district, open, close, color], n) => {
    const at = SPOT[name], used = new Set(c.places.map((p) => p.b)), l = c.buildings.slice(since).filter((b) => !used.has(b.id) && !b.base && b.district === district && b.w > 6.5 && (at || kind === 'theater' ? true : kind === 'hospital' || kind === 'school' ? b.look === 'civic' : kind === 'works' || kind === 'timber' ? b.look === 'plant' : kind === 'dock' && since > c.first ? b.look === 'shed' || b.look === 'low' : kind === 'office' ? b.look === 'tower' : kind === 'hotel' || kind === 'bank' ? b.look === 'tower' : b.look === 'brick' || b.look === 'low')), near = (b: { x: number; z: number }, x: number, z: number) => Math.hypot(b.x - x, b.z - z), spread = (b: { x: number; z: number }) => Math.min(90, ...c.places.filter((p) => p.district === district).map((p) => near(p, b.x, b.z)));
    const b = kind === 'theater' ? l.find((q) => q.look === 'civic')! : at ? l.sort((p, q) => near(p, ...at) - near(q, ...at))[0] : l.sort((p, q) => spread(q) + q.seed * 0.03 - spread(p) - p.seed * 0.03)[0]; if (!b) throw new Error(`Nowhere to put ${name}`);
    const o = [[0, -1], [1, 0], [0, 1], [-1, 0]][b.front], k = c.blocks.find((q) => b.x > q.x0 && b.x < q.x1 && b.z > q.z0 && b.z < q.z1), id = from + n; b.place = id; b.home = false; const x = o[0] ? (k ? (o[0] > 0 ? k.x1 - 1.9 : k.x0 + 1.9) : 1017.4) : b.x, z = o[1] ? (k ? (o[1] > 0 ? k.z1 - 1.9 : k.z0 + 1.9) : b.z + o[1] * (b.d / 2 + 2)) : b.z; c.places.push({ id, name, kind, district, open, close, color, b: b.id, front: b.front, x, z } satisfies Place);
  });
}
/** Which of the newer districts a spot is in, or -1. */
export function outer(x: number, z: number): number { const far = borough(x, z); if (far >= 0) return far; return x > (RIVER.x0 + RIVER.x1) / 2 ? (z < 268 ? FIELD : EASTB) : z < -6 ? PINE : -1; }
/** Hard ground away from the streets, where a car runs freely. */
export const paved = (x: number, z: number): boolean => (x > RUNWAY.x0 && x < RUNWAY.x1 && z > RUNWAY.z0 && z < RUNWAY.z1) || (x > 1019 && x < 1086 && z > -112 && z < 58) || (x > 884 && x < 1010 && z > 74 && z < 150);
export const isBridge = (e: Edge | null | undefined): boolean => !!e?.bridge;
