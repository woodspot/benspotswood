// The city: streets, blocks, buildings and named places. It is the same city every time, so it can be learned.
import { dice } from '../gfx/noise';
import { LAKE, grow, names, outer, YARDS } from './outskirts';
import { spread } from './boroughs';
import { furnish, signs, stretch, west, type Square } from './far';
import { LOT as SQ, cellOf, code, inSquare, streets } from './coast';
import { PARK, WEAK } from './wreck';
import { BEACH, DOCKS, DOWN, EASTB, FERN, FOUND, HILL, OLD, OLD_PLACES, PALM, PINE, PLACES, type PlaceKind } from './data';

export const XS = [0, 92, 176, 262, 346, 436, 530, 640, 750], ZS = [0, 100, 192, 276, 360, 448, 536, 620];
const WIDE_X = new Set([2, 5]), WIDE_Z = new Set([3, 7]), NX = XS.length, NZ = ZS.length;
export const EDGE = 26, WEST = -EDGE, EAST = XS[NX - 1] + EDGE, NORTH = -EDGE, SHORE = ZS[NZ - 1] + 22, PIER = { x0: 566, x1: 590, z1: SHORE + 92 };
export const AVES = ['Alder Avenue', 'Beacon Avenue', 'Cutter Avenue', 'Dory Avenue', 'Ebb Avenue', 'Fathom Avenue', 'Gull Avenue', 'Hawser Avenue', 'Island Avenue'], STREETS = ['Ridge Road', 'Sable Street', 'Tern Street', 'Union Street', 'Vesper Street', 'Wharf Street', 'Yard Street', 'Harbor Drive'];
export const halfX = (i: number) => (WIDE_X.has(i) ? 8 : 5.5), halfZ = (j: number) => (WIDE_Z.has(j) ? 8 : 5.5);

export interface Node { id: number; i: number; j: number; x: number; z: number; hx: number; hz: number; to: number[]; signal: boolean; /** The streets that lead to each of `to`. */ ways?: Edge[] }
/** A street between two crossings. */
export interface Edge { a: number; b: number; x: boolean; half: number; wide: boolean; name: string; limit: number; park: boolean; len: number; district: number; bridge?: boolean }
export type Look = 'house' | 'brick' | 'tower' | 'glass' | 'shed' | 'plant' | 'low' | 'civic' | 'box';
export interface Building { id: number; x: number; z: number; w: number; d: number; h: number; look: Look; seed: number; front: number; district: number; base: number; place: number; home: boolean }
export interface Block { x0: number; z0: number; x1: number; z1: number; ground: number; district: number }
export interface Place { id: number; name: string; kind: PlaceKind; district: number; open: number; close: number; color: string; b: number; x: number; z: number; front: number }
export interface Prop { kind: string; x: number; z: number; a: number; s: number; v: number }
/** Something solid: its corners, whether it is thin, and its number if it can be knocked away. */
type Box = [number, number, number, number, number, number];
/** What the ground is made of. */
export const PAVED = 0, GRASS = 1, LOT = 2, SAND = 3, TARMAC = 4, PADDED = 5;
/** Which way each front faces: north, east, south, west. */
export const OUT = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const CELL = 24, WIDE = 60, NEAR = 60; /** One number for a square of any lookup, wide enough for the whole world. */ const key = (i: number, j: number): number => (j + 2000) * 8000 + i + 4000;

/** The stadium is round, more or less. */
const ARENA = [[150, 62], [124, 92], [84, 112]];
export class City {
  nodes: Node[] = []; edges = new Map<string, Edge>(); blocks: Block[] = []; buildings: Building[] = []; places: Place[] = []; props: Prop[] = []; parked: { x: number; z: number; a: number; v: number }[] = []; private solid = new Map<number, Box[]>(); private weak = new Map<number, number[]>(); /** Everything a helicopter could fly into, from lo up to top. */ tall: { x: number; z: number; w: number; d: number; lo: number; top: number }[] = []; /** Street things and parked cars that have been knocked away. */ broken = new Set<number>(); private r = dice(4711);
  /** How many buildings the first six districts have. People from before the newer ones live only in these. */
  first = 0; /** And how many there were before the big boroughs. */ second = 0; /** And before the west was opened. */ third = 0; /** How many crossings the old town has, and its streets. */ born = 0; bornways: Edge[] = []; /** The squares of the west, by where they are. */ squares = new Map<number, Square>(); /** Those with their small things put out, in the order that happened. */ awake: Square[] = []; /** Engine Nine: the building, which way its doors face, and the spot in front of them. */ firehouse = { x: 0, z: 0, b: -1, front: 2 };
  constructor() { this.roads(); this.fill(); this.name(); this.dress(this.edges.values()); this.seafront(); this.first = this.buildings.length; const old = new Set(this.edges.values()); this.r = dice(8123); grow(this, this.r); this.dress([...this.edges.values()].filter((e) => !old.has(e))); for (const e of this.edges.values()) old.add(e); this.second = this.buildings.length; const keep = this.r; this.r = dice(6007); spread(this, this.r); names(this, 64, OLD_PLACES, this.second); this.dress([...this.edges.values()].filter((e) => !old.has(e))); this.third = this.buildings.length; this.born = this.nodes.length; this.bornways = [...this.edges.values()]; stretch(this); signs(this, OLD_PLACES); this.props = this.props.filter((p) => !(p.x < -950 && [0, 276, 620].some((z) => Math.abs(p.z - z) < 13))); this.r = keep; this.quays(); this.posts(this.nodes.slice(0, this.born)); this.oldprops = this.props.length; this.oldcars = this.parked.length; this.index(); const b = this.buildings.reduce((p, q) => (q.place < 0 && q.look === 'low' && !q.base && !q.home && Math.hypot(q.x - 617, q.z - 425) < Math.hypot(p.x - 617, p.z - 425) ? q : p), this.buildings.find((q) => q.look === 'low' && q.place < 0)!), [dx, dz] = OUT[b.front]; this.firehouse = { x: b.x + dx * (b.w / 2 + 3), z: b.z + dz * (b.d / 2 + 3), b: b.id, front: b.front }; }
  edge(a: number, b: number): Edge | undefined { return this.edges.get(a < b ? `${a},${b}` : `${b},${a}`); }
  place(kind: PlaceKind): Place { return this.places.find((p) => p.kind === kind)!; }
  /** The nearest place of a kind. */
  closest(kind: PlaceKind, o: { x: number; z: number }): Place { return this.places.filter((p) => p.kind === kind).reduce((a, b) => (Math.hypot(b.x - o.x, b.z - o.z) < Math.hypot(a.x - o.x, a.z - o.z) ? b : a)); }

  private roads(): void {
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.nodes.push({ id: j * NX + i, i, j, x: XS[i], z: ZS[j], hx: halfX(i), hz: halfZ(j), to: [], signal: false });
    // Left out: streets that would cut through the park, the school, the hospital and the big docks.
    const gone = new Set(['v3,2', 'v1,3', 'h6,1', 'v7,5', 'h1,5', 'v6,0', 'h4,3']);
    const link = (a: number, b: number, x: boolean, k: string, wide: boolean, name: string, cell: number) => { if (gone.has(k)) return; const A = this.nodes[a], B = this.nodes[b]; A.to.push(b); B.to.push(a); this.edges.set(`${a},${b}`, { a, b, x, half: wide ? 8 : 5.5, wide, name, limit: wide ? 45 : 30, park: !wide && this.r() < 0.42, len: Math.hypot(A.x - B.x, A.z - B.z), district: cell }); };
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const id = j * NX + i; if (i < NX - 1) link(id, id + 1, true, `h${i},${j}`, WIDE_Z.has(j), STREETS[j], zone(Math.min(i, NX - 2), Math.min(j, NZ - 2))); if (j < NZ - 1) link(id, id + NX, false, `v${i},${j}`, WIDE_X.has(i), AVES[i], zone(Math.min(i, NX - 2), Math.min(j, NZ - 2))); }
    for (const n of this.nodes) n.signal = n.to.length > 2 && (WIDE_X.has(n.i) || WIDE_Z.has(n.j) || (n.i >= 3 && n.i <= 6 && n.j >= 2 && n.j <= 5));
  }

  // ── Blocks and buildings ───────────────────────────────────────
  put(x: number, z: number, w: number, d: number, h: number, look: Look, front: number, district: number, base = 0, home = false): Building { const b: Building = { id: this.buildings.length, x, z, w, d, h, look, seed: Math.floor(this.r() * 997), front, district, base, place: -1, home }; this.buildings.push(b); return b; }
  prop(kind: string, x: number, z: number, a = 0, s = 1, v = this.r()): void { this.props.push({ kind, x, z, a, s, v }); }
  private fill(): void {
    const done = new Set<string>();
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      if (done.has(`${i},${j}`)) continue; const id = j * NX + i; let w = 1, d = 1; while (i + w < NX - 1 && !this.edge(id + w, id + w + NX) && !done.has(`${i + w},${j}`)) w++; if (w === 1) while (j + d < NZ - 1 && !this.edge(id + d * NX, id + d * NX + 1)) d++;
      for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) done.add(`${i + a},${j + b}`);
      const x0 = XS[i] + halfX(i), x1 = XS[i + w] - halfX(i + w), z0 = ZS[j] + halfZ(j), z1 = ZS[j + d] - halfZ(j + d), D = zone(i, j), k = `${i},${j}`, special = k === '2,2' ? 'park' : k === '0,3' ? 'school' : k === '4,2' ? 'hospital' : k === '4,4' ? 'station' : k === '3,3' ? 'hall' : '';
      this.blocks.push({ x0, z0, x1, z1, ground: special === 'park' ? GRASS : D === HILL ? GRASS : D === DOCKS || D === FOUND || special === 'station' ? LOT : D === BEACH ? SAND : special === 'school' ? GRASS : PAVED, district: D });
      const q = [x0 + 3.6, z0 + 3.6, x1 - 3.6, z1 - 3.6] as const; if (special) this.special(special, ...q, D); else [this.houses, this.rows, this.towers, this.plants, this.strip, this.sheds][D].call(this, ...q);
    }
  }
  houses(x0: number, z0: number, x1: number, z1: number, D = HILL): void {
    const shops = this.r() < 0.28; if (shops) { this.put((x0 + x1) / 2 - 14, z1 - 7, 24, 14, 5, 'low', 2, D); this.put((x0 + x1) / 2 + 14, z1 - 7, 24, 14, 5, 'low', 2, D); }
    for (const [z, f] of [[z0 + 11, 0], [z1 - 11, 2]]) { if (f === 2 && shops) continue; const n = Math.floor((x1 - x0) / 23), step = (x1 - x0) / n; for (let k = 0; k < n; k++) { const x = x0 + step * (k + 0.5), s = f ? 1 : -1, w = 10 + Math.floor(this.r() * 3), g = this.r() < 0.5 ? 1 : -1; this.put(x - g * 2, z, w, 9, 3.4 + (this.r() < 0.45 ? 2.8 : 0), 'house', f, D, 0, true); const dx = x + g * (step / 2 - 3.2); if (this.r() < 0.7) this.parked.push({ x: dx, z: z + s * 5, a: f ? 0 : Math.PI, v: this.r() }); this.prop('drive', dx, z + s * 5.2, 0, 1); this.prop(this.r() < 0.6 ? 'tree' : 'pine', x - g * (step / 2 - 2.5), z + s * (3 + this.r() * 4), this.r() * 6, 0.8 + this.r() * 0.5); this.prop('hedge', x - g * 3, z + s * 10, 0, 1); if (this.r() < 0.6) this.prop('tree', x + (this.r() - 0.5) * 12, z - s * 14, this.r() * 6, 0.9 + this.r() * 0.6); } }
  }
  rows(x0: number, z0: number, x1: number, z1: number, D = OLD): void {
    const deep = 13, side = (a0: number, a1: number, make: (c: number, w: number) => void, gap: boolean) => { let a = a0; const hole = gap ? a0 + (a1 - a0) * (0.35 + this.r() * 0.3) : 1e9; while (a1 - a > 7) { let w = 9 + this.r() * 7; if (a1 - a - w < 8) w = a1 - a; if (a < hole && a + w > hole) { w = Math.max(7, hole - a); if (w > 7) make(a + w / 2, w); a = hole + 5; continue; } make(a + w / 2, w); a += w; } };
    const tall = () => 7 + Math.floor(this.r() * 4) * 3.3; side(x0, x1, (c, w) => this.put(c, z0 + deep / 2, w, deep, tall(), 'brick', 0, D, 0, true), true); side(x0, x1, (c, w) => this.put(c, z1 - deep / 2, w, deep, tall(), 'brick', 2, D, 0, true), true);
    if (z1 - z0 > 50) { side(z0 + deep + 4, z1 - deep - 4, (c, w) => this.put(x0 + deep / 2, c, deep, w, tall(), 'brick', 3, D, 0, true), false); side(z0 + deep + 4, z1 - deep - 4, (c, w) => this.put(x1 - deep / 2, c, deep, w, tall(), 'brick', 1, D, 0, true), false); }
    for (let k = 0; k < 4; k++) this.prop('tree', x0 + deep + 6 + this.r() * (x1 - x0 - deep * 2 - 12), z0 + deep + 6 + this.r() * Math.max(1, z1 - z0 - deep * 2 - 12), this.r() * 6, 0.9); this.prop('bin', x0 + deep + 3, z0 + deep + 3, 0.4); this.prop('bin', x1 - deep - 3, z1 - deep - 3, 1.1);
  }
  towers(x0: number, z0: number, x1: number, z1: number, D = DOWN): void {
    const cx = x0 + (x1 - x0) * (0.42 + this.r() * 0.16), cz = z0 + (z1 - z0) * (0.42 + this.r() * 0.16); for (const [a, b, f] of [[x0, cx - 3, 0], [cx + 3, x1, 0], [x0, cx - 3, 2], [cx + 3, x1, 2]]) { const c0 = f ? cz + 3 : z0, c1 = f ? z1 : cz - 3, w = b - a, d = c1 - c0, x = (a + b) / 2, z = (c0 + c1) / 2, low = 7 + this.r() * 6, h = 22 + this.r() ** 1.6 * 62, glass = this.r() < 0.45; this.put(x, z, w, d, low, 'tower', f, D, 0, true); const s = 0.62 + this.r() * 0.24; this.put(x, z, w * s, d * s, h, glass ? 'glass' : 'tower', f, D, low); if (h > 50) this.put(x, z, w * s * 0.6, d * s * 0.6, 9, glass ? 'glass' : 'tower', f, D, low + h); }
  }
  plants(x0: number, z0: number, x1: number, z1: number, D = FOUND): void {
    const w = x1 - x0, d = z1 - z0, big = this.put(x0 + w * 0.32, z0 + d * 0.3, w * 0.6, d * 0.5, 10 + this.r() * 5, 'plant', 0, D); this.put(x0 + w * 0.3, z1 - d * 0.16, w * 0.56, d * 0.3, 6, 'plant', 2, D); this.put(x1 - w * 0.15, z1 - d * 0.2, w * 0.26, d * 0.36, 7, 'low', 2, D); for (let k = 0; k < 2; k++) this.prop('chimney', big.x - big.w * 0.3 + k * 9, big.z - big.d * 0.5 - 1 + big.d + 3, 0, 1); this.prop('silo', x1 - w * 0.14, z0 + d * 0.2, 0, 1); this.prop('silo', x1 - w * 0.14, z0 + d * 0.38, 0, 1); for (let k = 0; k < 4; k++) this.prop('pallet', x0 + w * (0.68 + this.r() * 0.25), z0 + d * (0.48 + this.r() * 0.1), this.r() * 3);
  }
  strip(x0: number, z0: number, x1: number, z1: number, D = BEACH): void {
    for (const f of [0, 2]) { const z = f ? z1 - 8 : z0 + 8, n = Math.max(2, Math.round((x1 - x0) / 26)), s = (x1 - x0) / n; for (let k = 0; k < n; k++) this.put(x0 + s * (k + 0.5), z, s - (k % 2 ? 6 : 1.2), 14, this.r() < 0.4 ? 8.4 : 4.8, 'low', f, D, 0, this.r() < 0.5); } for (let x = x0 + 6; x < x1; x += 17) { this.prop(D === BEACH || D === PALM ? 'palm' : 'streettree', x, (z0 + z1) / 2 + 9 - this.r() * 18, this.r() * 6, 0.9 + this.r() * 0.4); }
  }
  sheds(x0: number, z0: number, x1: number, z1: number, D = DOCKS): void {
    const n = Math.max(1, Math.round((x1 - x0) / 42)), s = (x1 - x0) / n; for (let k = 0; k < n; k++) { const x = x0 + s * (k + 0.5); if (k % 3 === 1 && n > 1) { for (let a = 0; a < 3; a++) for (let b = 0; b < 5; b++) { const up = 1 + Math.floor(this.r() * 3); if (this.r() < 0.8) this.put(x - 11 + a * 11, z0 + 8 + b * ((z1 - z0 - 14) / 5), 6.1, 2.5, up * 2.6, 'box', 2, D); } } else { this.put(x, z0 + (z1 - z0) * 0.27, s - 9, (z1 - z0) * 0.5, 8 + this.r() * 3, 'shed', 0, D); this.put(x - 4, z1 - 8, s - 14, 14, 5.4, 'low', 2, D); } }
  }
  private special(k: string, x0: number, z0: number, x1: number, z1: number, D: number): void {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (k === 'park') { this.prop('pond', cx, cz, 0, 1); this.prop('stand', cx - 44, cz, 0, 1); for (let n = 0; n < 60; n++) { const x = x0 + 3 + this.r() * (x1 - x0 - 6), z = z0 + 3 + this.r() * (z1 - z0 - 6); if (Math.hypot((x - cx) / 1.6, z - cz) > 17 && Math.abs(z - cz) > 5 && Math.hypot(x - cx + 44, z - cz) > 11) this.prop(this.r() < 0.75 ? 'tree' : 'pine', x, z, this.r() * 6, 0.9 + this.r() * 0.7); } for (let x = x0 + 10; x < x1; x += 21) { this.prop('bench', x, cz + 3.4, Math.PI); this.prop('lamp2', x + 9, cz - 3.2); } }
    else if (k === 'school') { this.put(cx - 22, z0 + 12, 62, 18, 9, 'civic', 0, D); this.put(cx + 38, z0 + 14, 26, 22, 7, 'civic', 0, D); this.prop('court', cx, z1 - 20, 0, 1); for (let n = 0; n < 9; n++) this.prop('tree', x0 + 4 + n * 18, z1 - 3, n, 1); }
    else if (k === 'hospital') { this.put(cx, z0 + 15, x1 - x0 - 4, 28, 24, 'civic', 0, D); this.put(cx, z1 - 13, x1 - x0 - 16, 22, 14, 'civic', 2, D); this.put(cx, cz + 1, 16, Math.max(8, z1 - z0 - 54), 18, 'civic', 2, D); }
    else if (k === 'station') { this.put(cx, z0 + 13, x1 - x0 - 6, 22, 11, 'civic', 0, D); this.put(x0 + 14, z1 - 9, 24, 14, 6, 'civic', 2, D); for (let n = 0; n < 5; n++) this.prop('squad', cx - 6 + n * 5, cz + 11, Math.PI); this.prop('mast', x1 - 6, z0 + 9); }
    else { this.put(cx, cz - 4, x1 - x0 - 22, z1 - z0 - 34, 15, 'civic', 2, D); this.put(cx, cz - 4, 11, 11, 13, 'civic', 2, D, 15); for (const s of [-1, 1]) { this.prop('tree', cx + s * 26, z1 - 5, 0, 1.1); this.prop('flag', cx + s * 12, z1 - 4); } }
  }
  /** Give the named places a building with a front on the street. */
  private name(): void {
    const used = new Set<number>(), ok: Record<string, Look[]> = { works: ['plant'], timber: ['plant'], paint: ['plant', 'low'], fish: ['shed', 'low'], dock: ['shed', 'low'], marina: ['low'], station: ['civic'], hospital: ['civic'], hall: ['civic'], school: ['civic'], hotel: ['tower', 'low'], bank: ['tower'], office: ['tower'] };
    const near: Record<string, [number, number]> = { station: [391, 480], hospital: [391, 210], hall: [304, 340], school: [70, 300], marina: [560, 610], fish: [480, 610] };
    PLACES.slice(0, 43).forEach(([name, kind, district, open, close, color], id) => {
      const want = ok[kind] ?? ['brick', 'low', 'tower'], at = near[kind], l = this.buildings.filter((b) => !used.has(b.id) && !b.base && (b.district === district || at) && want.includes(b.look) && b.w > 6.5), spread = (b: Building) => Math.min(...this.places.filter((p) => p.district === district).map((p) => Math.hypot(p.x - b.x, p.z - b.z)), 90);
      const b = l.sort((p, q) => (at ? Math.hypot(p.x - at[0], p.z - at[1]) - Math.hypot(q.x - at[0], q.z - at[1]) : spread(q) + q.seed * 0.03 - spread(p) - p.seed * 0.03))[0]; if (!b) throw new Error(`Nowhere to put ${name}`); used.add(b.id); b.place = id; b.home = false;
      const [dx, dz] = OUT[b.front], k = this.blocks.find((q) => b.x > q.x0 && b.x < q.x1 && b.z > q.z0 && b.z < q.z1)!; this.places.push({ id, name, kind, district: b.district, open, close, color, b: b.id, front: b.front, x: dx ? (dx > 0 ? k.x1 - 1.9 : k.x0 + 1.9) : b.x, z: dz ? (dz > 0 ? k.z1 - 1.9 : k.z0 + 1.9) : b.z });
    });
  }
  /** Street furniture, and cars left at the curb. */
  dress(l: Iterable<Edge>): void {
    for (const e of l) {
      const A = this.nodes[e.a], B = this.nodes[e.b], ma = (e.x ? A.hx : A.hz) + 4, mb = (e.x ? B.hx : B.hz) + 4, n = Math.max(2, Math.round((e.len - ma - mb) / 26)), at = (s: number, off: number): [number, number] => (e.x ? [A.x + s, A.z + off] : [A.x + off, A.z + s]);
      for (let k = 0; k <= n; k++) { const s = ma + (e.len - ma - mb) * k / n, side = k % 2 ? 1 : -1, [x, z] = at(s, side * (e.half + 0.7)); if (z > ZS[NZ - 1] + 9 && e.x && Math.abs(x - 578) < 14) continue; if (e.district === PINE && e.name !== 'Larch Lane' && k % 2) continue; this.prop('lamp', x, z, e.x ? (side > 0 ? Math.PI : 0) : side > 0 ? -Math.PI / 2 : Math.PI / 2); }
      const D = e.district; if (D === EASTB && !e.bridge) for (let s = ma + 7; s < e.len - mb - 4; s += 17) { const [x, z] = at(s, 0); this.prop('lanterns', x, z, e.x ? 0 : Math.PI / 2, e.wide ? 1.3 : 1); } if (e.bridge) { for (const side of [-1, 1]) for (let x = 783.5; x < 848; x += 15) this.prop('rail', x - 0.5, A.z + side * (e.half + 3.6), 0, 1); this.prop(e.wide ? 'bridge' : 'truss', 812, A.z, 0, 1); continue; } for (let s = ma + 9; s < e.len - mb - 6; s += 15 + this.r() * 9) { const side = this.r() < 0.5 ? 1 : -1, [x, z] = at(s, side * (e.half + 1.1)), t = this.r(); if (t < 0.42) this.prop(D === PINE || D === FERN ? 'pine' : D === BEACH || D === PALM || (e.x && A.z === ZS[NZ - 1] && (A.j === NZ - 1 || A.x < 0)) ? 'palm' : 'streettree', x, z, this.r() * 6, 0.8 + this.r() * 0.3); else if (t < 0.55) this.prop('hydrant', x, z, 0); else if (t < 0.7) this.prop('trash', x, z, 0); else if (t < 0.8) this.prop('bench', x, z, e.x ? (side > 0 ? Math.PI : 0) : side > 0 ? -Math.PI / 2 : Math.PI / 2); else if (t < 0.88) this.prop('mail', x, z, 0); }
      if (e.park) for (const side of [-1, 1]) for (let s = ma + 6; s < e.len - mb - 7; s += 6.6) if (this.r() < 0.55) { const [x, z] = at(s, side * 4.35); this.parked.push({ x, z, a: e.x ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? Math.PI : 0, v: this.r() }); }
    }
  }
  /** The quay, the cranes, the pier and the boats. */
  private seafront(): void {
    for (let x = 12; x < EAST; x += 15) if (Math.abs(x - 578) > 16) this.prop('rail', x, SHORE - 1.2, 0, 1); for (const x of [452, 512, 688]) this.prop('crane', x, SHORE + 2, 0, 1); for (let k = 0; k < 9; k++) this.prop('boat', 606 + k * 15, SHORE + 13 + (k % 3) * 5, 1.3 + this.r() * 0.5, 0.9 + this.r() * 0.4); this.prop('ship', 470, SHORE + 24, 0, 1); this.prop('light', (PIER.x0 + PIER.x1) / 2, PIER.z1 - 11, 0, 1); for (const x of [120, 250, 330]) this.prop('boat', x, SHORE + 30 + this.r() * 40, this.r() * 6, 1);
  }
  /** Work with another set of dice for a while. */
  with(r: () => number, f: () => void): void { const was = this.r; this.r = r; f(); this.r = was; }
  /** Put out lamps, trees and parked cars on the squares of the west near a spot. */
  wake(x: number, z: number, far = 4): void { if (x > -1120 + far * SQ) return; const i = cellOf(x), j = cellOf(z); for (let a = -far; a <= far; a++) for (let b = -far; b <= far; b++) { const s = this.squares.get(code(i + a, j + b)); if (!s || s.out) continue; const p = this.props.length, k = this.parked.length; furnish(this, s); this.awake.push(s); this.settle(p, k); } }
  /** Railings along the river, and boats on it. */
  private quays(): void {
    for (let z = -232; z < 640; z += 15) if (![276, 620, -115].some((b) => Math.abs(z - b) < 18)) { this.prop('rail', 775, z, Math.PI / 2, 1); this.prop('rail', 849, z, Math.PI / 2, 1); } for (let x = 860; x < 1180; x += 15) this.prop('rail', x, SHORE - 1.2, 0, 1); for (const [x, z] of [[800, 420], [826, 140], [806, 60], [822, 520], [812, -40]]) this.prop('boat', x, z, this.r() < 0.5 ? 0 : Math.PI, 0.9);
  }
  /** Lights and stop signs, once every street is in place. */
  posts(l: Node[]): void {
    for (const n of l) if (n.to.length > 1 && !(n.id >= this.born && n.to.length < 3 && !n.signal)) for (const t of n.to) { const m = this.nodes[t], dx = Math.sign(n.x - m.x), dz = Math.sign(n.z - m.z), rx = -dz, rz = dx, h = dx ? n.hz : n.hx, back = (dx ? n.hx : n.hz) + 0.9; const far = n.signal ? 1 : -1; this.props.push({ kind: n.signal ? 'signal' : 'stop', x: n.x + far * dx * back + rx * (h + 0.9), z: n.z + far * dz * back + rz * (h + 0.9), a: Math.atan2(-dx, -dz), s: dx ? 1 : 0, v: n.id }); }
  }

  /** The same town with nothing broken in it. Everything but the damage is shared. */
  fresh(): City { const c = Object.create(this) as City; c.broken = new Set(); c.seen = null; return c; }
  /** Streets and buildings by where they are, so that a bigger city is no slower. */
  private ways = new Map<number, Edge[]>(); private near = new Map<number, Building[]>();
  private file<T>(m: Map<number, T[]>, x0: number, z0: number, x1: number, z1: number, v: T): void { for (let j = Math.floor(z0 / WIDE); j <= Math.floor(z1 / WIDE); j++) for (let i = Math.floor(x0 / WIDE); i <= Math.floor(x1 / WIDE); i++) { const k = key(i, j), l = m.get(k); if (l) l.push(v); else m.set(k, [v]); } }
  private filed<T>(m: Map<number, T[]>, x: number, z: number): T[] { return m.get(key(Math.floor(x / WIDE), Math.floor(z / WIDE))) ?? []; }
  /** The nearest street, and how far off it is. */
  private way(x: number, z: number, sure = true): [Edge, number] { let best!: Edge, at = 1e9; const look = (l: Iterable<Edge>) => { for (const e of l) { const A = this.nodes[e.a], B = this.nodes[e.b], along = e.x ? x : z, lo = e.x ? Math.min(A.x, B.x) : Math.min(A.z, B.z), hi = e.x ? Math.max(A.x, B.x) : Math.max(A.z, B.z), off = Math.abs(e.x ? z - A.z : x - A.x) + Math.max(0, lo - along, along - hi); if (off < at) { at = off; best = e; } } }; look(this.filed(this.ways, x, z)); if (sure && at > NEAR) look(this.edges.values()); return [best, at]; }
  // ── Bumping into things ────────────────────────────────────────
  private index(): void {
    for (const e of this.edges.values()) { const A = this.nodes[e.a], B = this.nodes[e.b]; this.file(this.ways, Math.min(A.x, B.x) - NEAR, Math.min(A.z, B.z) - NEAR, Math.max(A.x, B.x) + NEAR, Math.max(A.z, B.z) + NEAR, e); } for (const n of this.nodes) { n.ways = n.to.map((t) => this.edge(n.id, t)!); this.file(this.knots, n.x, n.z, n.x, n.z, n); } for (const b of this.buildings) if (!b.base) this.file(this.near, b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, b);
    const add = this.block; for (const b of this.buildings) if (!b.base) add(b.x, b.z, b.w, b.d); for (const [x, z, w, d] of [[LAKE.x, LAKE.z, LAKE.w * 1.5, LAKE.d * 1.5], [LAKE.x, LAKE.z, LAKE.w * 1.9, LAKE.d * 0.9], [LAKE.x, LAKE.z, LAKE.w * 0.9, LAKE.d * 1.9], [966, 192, 9, 9]]) add(x, z, w, d); for (const b of this.buildings) this.rise(b.x, b.z, b.w, b.d, b.base + b.h, b.base && b.id >= this.third ? b.base : 0); this.settle(0, 0);
  }
  private rise(x: number, z: number, w: number, d: number, top: number, lo = 0): void { const t = { x, z, w, d, lo, top }; this.tall.push(t); for (let j = Math.floor((z - d / 2) / 120); j <= Math.floor((z + d / 2) / 120); j++) for (let i = Math.floor((x - w / 2) / 120); i <= Math.floor((x + w / 2) / 120); i++) { const k = key(i, j), l = this.high.get(k); if (l) l.push(t); else this.high.set(k, [t]); } }
  private high = new Map<number, City['tall']>(); private seen: { x: number; z: number; r: number; l: City['tall']; n: number } | null = null; private knots = new Map<number, Node[]>();
  /** The small things that are out near a spot, with their numbers. The ones of the old town always come first, all together. */
  small(x: number, z: number, r: number): [number, Prop][] { return this.out(this.props, this.oldprops, 0, x, z, r); }
  /** Parked cars near a spot, the same way. */
  lots(x: number, z: number, r: number): [number, City['parked'][number]][] { return this.out(this.parked, this.oldcars, 2, x, z, r); }
  private oldprops = 0; private oldcars = 0;
  private out<T>(l: T[], old: number, at: 0 | 2, x: number, z: number, r: number): [number, T][] { const o: [number, T][] = []; if (x > -1036 - r) for (let n = 0; n < old; n++) o.push([n, l[n]]); if (x < -1036 + r) for (const s of this.awake) { const X = (s.i + 0.5) * SQ, Z = (s.j + 0.5) * SQ; if (Math.abs(X - x) < r + 80 && Math.abs(Z - z) < r + 80) for (let n = s.out![at]; n < s.out![at + 1]; n++) o.push([n, l[n]]); } return o; }
  /** The plots of ground near a spot. */
  yards(x: number, z: number, r: number): Block[] { const o = x > -1036 - r ? [...this.blocks] : []; if (x < -1036 + r) for (let i = cellOf(x - r) - 1; i <= cellOf(x + r); i++) for (let j = cellOf(z - r) - 1; j <= cellOf(z + r); j++) { const s = this.squares.get(code(i, j)); if (s) o.push(...s.plots); } return o; }
  /** Everything a helicopter could fly into that is this close to a spot. */
  over(x: number, z: number, r: number): City['tall'] { const s = this.seen; if (s && Math.hypot(x - s.x, z - s.z) + r <= s.r && s.n === this.tall.length) return s.l; const R = r + 90, l = new Set<City['tall'][number]>(); for (let j = Math.floor((z - R) / 120); j <= Math.floor((z + R) / 120); j++) for (let i = Math.floor((x - R) / 120); i <= Math.floor((x + R) / 120); i++) for (const t of this.high.get(key(i, j)) ?? []) l.add(t); this.seen = { x, z, r: R, l: [...l], n: this.tall.length }; return this.seen.l; }
  /** Every building on the ground whose middle is this close. */
  about(x: number, z: number, r: number): Building[] { const l = new Set<Building>(); for (let j = Math.floor((z - r) / WIDE); j <= Math.floor((z + r) / WIDE); j++) for (let i = Math.floor((x - r) / WIDE); i <= Math.floor((x + r) / WIDE); i++) for (const b of this.near.get(key(i, j)) ?? []) if (Math.hypot(b.x - x, b.z - z) < r) l.add(b); return [...l].sort((p, q) => p.id - q.id); }
  /** Every crossing this close. */
  crossings(x: number, z: number, r: number): Node[] { const o: Node[] = []; for (let j = Math.floor((z - r) / WIDE); j <= Math.floor((z + r) / WIDE); j++) for (let i = Math.floor((x - r) / WIDE); i <= Math.floor((x + r) / WIDE); i++) for (const n of this.knots.get(key(i, j)) ?? []) if (Math.hypot(n.x - x, n.z - z) < r) o.push(n); return o; }
  /** The numbers of the street things and parked cars this close, broken or not. */
  things(x: number, z: number, r: number): number[] { const o: number[] = []; for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (const n of this.weak.get(key(i, j)) ?? []) o.push(n); return o; }
  /** The streets near a spot: all of the old town, in the order they were built, and the squares of the west close by. */
  roadsNear(x: number, z: number, r: number): Edge[] { const o = x > -976 - r ? [...this.bornways] : []; if (x < -940 + r) for (let i = cellOf(x - r) - 1; i <= cellOf(x + r); i++) for (let j = cellOf(z - r) - 1; j <= cellOf(z + r); j++) { const s = this.squares.get(code(i, j)); if (s) o.push(...s.edges); } return o; }
  private block = (x: number, z: number, w: number, d: number, soft = 0, id = -1): void => { const b: Box = [x - w / 2, z - d / 2, x + w / 2, z + d / 2, soft, id]; for (let j = Math.floor(b[1] / CELL); j <= Math.floor(b[3] / CELL); j++) for (let i = Math.floor(b[0] / CELL); i <= Math.floor(b[2] / CELL); i++) { const k = key(i, j); let l = this.solid.get(k); if (!l) this.solid.set(k, l = []); l.push(b); } };
  /** Make the small things solid, from these numbers on. */
  private settle(from: number, cars: number): void {
    const add = this.block, props = this.props.slice(from); for (const p of props) if (p.kind === 'arena') for (const [w, d] of ARENA) add(p.x, p.z, w, d); else if (p.kind === 'ferris') for (const s of [-1, 1]) add(p.x + s * 11, p.z, 7, 9); const size: Record<string, number> = { tree: 0.7, pine: 0.7, palm: 0.6, streettree: 0.5, lamp: 0.35, lamp2: 0.3, signal: 0.35, chimney: 4, silo: 7, light: 9, stand: 8, mast: 1.5, flag: 0.4, bin: 2, tower: 5, campfire: 1.6, tent: 2.4, stall: 2.6, plane: 3, windsock: 0.4, needle: 13, tank: 19 };
    const note = (x: number, z: number, id: number) => { const k = key(Math.floor(x / CELL), Math.floor(z / CELL)), l = this.weak.get(k); if (l) l.push(id); else this.weak.set(k, [id]); };
    props.forEach((p, o) => { const n = from + o; if (size[p.kind]) add(p.x, p.z, size[p.kind], size[p.kind], size[p.kind] < 0.6 ? 1 : 0, WEAK[p.kind] ? n : -1); if (WEAK[p.kind]) note(p.x, p.z, n); }); this.parked.slice(cars).forEach((p, o) => { const n = cars + o, s = Math.abs(Math.sin(p.a)) > 0.7; add(p.x, p.z, s ? 4.4 : 1.8, s ? 1.8 : 4.4, 0, PARK + n); note(p.x, p.z, PARK + n); });
    const up = (x: number, z: number, w: number, d: number, top: number, lo = 0) => this.rise(x, z, w, d, top, lo); const high: Record<string, [number, number]> = { mast: [2, 24.5], chimney: [3, 26.5], silo: [7, 10.7], light: [6, 25], tower: [11, 27], dome: [15.5, 18.5], tank: [19, 13], needle: [9, 172] };
    for (const p of props) { const q = high[p.kind]; if (q) up(p.x, p.z, q[0], q[0], q[1]); if (p.kind === 'needle') up(p.x, p.z, 27, 27, 130, 112); else if (p.kind === 'ferris') up(p.x, p.z, 46, 9, 50); else if (p.kind === 'arena') for (const [w, d] of ARENA) up(p.x, p.z, w, d, 25); else if (p.kind === 'crane') { up(p.x, p.z, 8, 7, 25); const s = Math.sin(p.a), c = Math.cos(p.a); up(p.x + s * 11, p.z + c * 11, 3 + Math.abs(s) * 32, 3 + Math.abs(c) * 32, 28, 21); } else if (p.kind === 'bridge') for (const x of [-26, 26]) up(p.x + x, p.z, 3, 20, 26.5); }
  }
  /** Things that could be knocked over close to a spot. */
  loose(x: number, z: number): number[] { const i = Math.floor(x / CELL), j = Math.floor(z / CELL), o: number[] = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const id of this.weak.get(key(i + a, j + b)) ?? []) if (!this.broken.has(id)) o.push(id); return o; }
  /** Push a round thing out of whatever it is in. Gives the way it was pushed, or null. */
  bump(o: { x: number; z: number }, r: number): { nx: number; nz: number; deep: number } | null {
    let hit: { nx: number; nz: number; deep: number } | null = null; const seen = this.solid.get(key(Math.floor(o.x / CELL), Math.floor(o.z / CELL)));
    const gone = this.broken, test = (b: Box) => { if (b[5] >= 0 && gone.size && gone.has(b[5])) return; const cx = Math.max(b[0], Math.min(b[2], o.x)), cz = Math.max(b[1], Math.min(b[3], o.z)), dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz); if (d >= r) return; let nx = dx / (d || 1), nz = dz / (d || 1), deep = r - d; if (d < 1e-4) { const e = [o.x - b[0], b[2] - o.x, o.z - b[1], b[3] - o.z], k = e.indexOf(Math.min(...e)); nx = [-1, 1, 0, 0][k]; nz = [0, 0, -1, 1][k]; deep = e[k] + r; } o.x += nx * deep; o.z += nz * deep; hit = { nx, nz, deep }; };
    if (seen) for (const b of seen) test(b); const i = Math.floor(o.x / CELL), j = Math.floor(o.z / CELL); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) { const fx = o.x - i * CELL, fz = o.z - j * CELL; if ((a < 0 && fx > r) || (a > 0 && fx < CELL - r) || (b < 0 && fz > r) || (b > 0 && fz < CELL - r)) continue; for (const q of this.solid.get(key(i + a, j + b)) ?? []) test(q); }
    // Off the edge of the land: back to the nearest part of it.
    if (streets(o.x, o.z, 12 - r)) return hit; let near = 1e9, X = o.x, Z = o.z; if (o.x < -1100) { const I = cellOf(o.x), J = cellOf(o.z), m = 12 - r; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (inSquare(I + a, J + b)) { const x0 = (I + a) * SQ - m, z0 = (J + b) * SQ - m, cx = Math.max(x0, Math.min(x0 + SQ + 2 * m, o.x)), cz = Math.max(z0, Math.min(z0 + SQ + 2 * m, o.z)), d = Math.hypot(o.x - cx, o.z - cz); if (d < near) { near = d; X = cx; Z = cz; } } } for (const y of YARDS) { const cx = Math.max(y[0] + r, Math.min(y[2] - r, o.x)), cz = Math.max(y[1] + r, Math.min(y[3] - r, o.z)), d = Math.hypot(o.x - cx, o.z - cz); if (d < near) { near = d; X = cx; Z = cz; if (!d) break; } }
    if (near > 1e-9) { hit = { nx: (X - o.x) / near, nz: (Z - o.z) / near, deep: 0.1 }; o.x = X; o.z = Z; } return hit;
  }
  /** How far a line gets before a building is in the way, as a share of its length. */
  clear(x0: number, z0: number, x1: number, z1: number): number {
    let best = 1; const dx = x1 - x0, dz = z1 - z0; const I0 = Math.floor(Math.min(x0, x1) / WIDE), I1 = Math.floor(Math.max(x0, x1) / WIDE), J0 = Math.floor(Math.min(z0, z1) / WIDE), J1 = Math.floor(Math.max(z0, z1) / WIDE); for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++) for (const b of this.near.get(key(i, j)) ?? []) { let a = 0, c = best; for (const [p, d, lo, hi] of [[x0, dx, b.x - b.w / 2, b.x + b.w / 2], [z0, dz, b.z - b.d / 2, b.z + b.d / 2]]) { if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) { c = -1; break; } continue; } const s = (lo - p) / d, t = (hi - p) / d; a = Math.max(a, Math.min(s, t)); c = Math.min(c, Math.max(s, t)); } if (c > a) best = Math.min(best, a); } return best;
  }
  /** The street at a spot: what it is called, its limit, and which way it runs. */
  street(x: number, z: number): Edge | null { if (z > 5000) return null; const [e, at] = this.way(x, z, false); return at < 14 ? e : null; }
  onRoad(x: number, z: number): boolean { const e = this.street(x, z); if (!e) return false; const A = this.nodes[e.a]; return Math.abs(e.x ? z - A.z : x - A.x) < e.half; }
  /** How far it is between two spots by road. */
  road(x: number, z: number, X: number, Z: number): number { const a = this.curb(x, z), b = this.curb(X, Z), N = this.nodes; if ((a.a === b.a && a.b === b.b) || (a.a === b.b && a.b === b.a)) return Math.hypot(X - x, Z - z); let top = 1e9; for (const s of [a.a, a.b]) for (const t of [b.a, b.b]) { const p = this.route(s, t); let l = Math.hypot(N[s].x - x, N[s].z - z) + Math.hypot(N[t].x - X, N[t].z - Z); for (let k = 1; k < p.length; k++) l += Math.hypot(N[p[k]].x - N[p[k - 1]].x, N[p[k]].z - N[p[k - 1]].z); top = Math.min(top, l); } return top; }
  district(x: number, z: number): number { const w = west(x, z); if (w >= 0) return w; const far = outer(x, z); if (far >= 0) return far; let i = 0, j = 0; while (i < NX - 2 && x > XS[i + 1]) i++; while (j < NZ - 2 && z > ZS[j + 1]) j++; return zone(i, j); }
  nearest(x: number, z: number): Node { for (const r of [70, 160]) { const l = this.crossings(x, z, r); if (l.length) return l.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || a.id - b.id)[0]; } return this.nodes.reduce((p, n) => (Math.hypot(n.x - x, n.z - z) < Math.hypot(p.x - x, p.z - z) ? n : p)); }
  /** The quickest way between two crossings. */
  route(from: number, to: number, avoid?: (a: number, b: number) => boolean): number[] {
    // A heap of what is left to look at. Between equals, whichever was found first goes first.
    const cost = new Map([[from, 0]]), came = new Map<number, number>(), turn = new Map([[from, 0]]), done = new Set<number>(), H: [number, number, number][] = [[0, 0, from]], less = (a: [number, number, number], b: [number, number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]), push = (v: [number, number, number]) => { let k = H.push(v) - 1; while (k) { const p = (k - 1) >> 1; if (!less(v, H[p])) break; H[k] = H[p]; k = p; } H[k] = v; }, pop = () => { const top = H[0], v = H.pop()!; if (H.length) { let k = 0; for (;;) { let q = 2 * k + 1; if (q >= H.length) break; if (q + 1 < H.length && less(H[q + 1], H[q])) q++; if (!less(H[q], v)) break; H[k] = H[q]; k = q; } H[k] = v; } return top; };
    while (H.length) { const [c, , n] = pop(); if (done.has(n)) continue; if (n === to) break; done.add(n); const N = this.nodes[n]; for (let k = 0; k < N.to.length; k++) { const m = N.to[k]; if (done.has(m) || avoid?.(n, m)) continue; const e = N.ways![k], q = c + e.len / (e.limit > 45 ? e.limit / 32 : e.wide ? 1.4 : 1) + 12; if (q < (cost.get(m) ?? 1e9)) { cost.set(m, q); came.set(m, n); let s = turn.get(m); if (s === undefined) turn.set(m, s = turn.size); push([q, s, m]); } } }
    const o = [to]; while (o[0] !== from) { const p = came.get(o[0]); if (p === undefined) return [from]; o.unshift(p); } return o;
  }
  /** The stretch of street a door opens onto, and how far along it. */
  curb(x: number, z: number): { a: number; b: number; s: number } { const [e] = this.way(x, z), A = this.nodes[e.a], B = this.nodes[e.b], along = e.x ? x : z, right = e.x ? z > A.z : x < A.x; return right ? { a: e.a, b: e.b, s: along - (e.x ? A.x : A.z) } : { a: e.b, b: e.a, s: (e.x ? B.x : B.z) - along }; }
}
export function zone(i: number, j: number): number { return j < 2 ? HILL : j < 5 ? (i < 2 ? OLD : i < 6 ? DOWN : FOUND) : i < 4 ? BEACH : DOCKS; }
