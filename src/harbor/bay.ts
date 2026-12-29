// Where a boat can go: the bay, the open sea, and a way round whatever is in between.
import { City, PIER, SHORE } from './city';
import { land } from './isles';

/** The edge of Harbor Patrol's waters. */
export const SEAS = { x0: -3200, z0: SHORE + 2, x1: 3600, z1: 3400 };
export const DOCKS = [{ name: 'Harbor Marina', x: 592, z: 694 }, { name: 'Palm Shore Boats', x: -775, z: 690 }, { name: 'Copper Quay', x: 1500, z: 672 }];
const CELL = 50, NX = Math.round((SEAS.x1 - SEAS.x0) / CELL), NZ = Math.ceil((SEAS.z1 - 640) / CELL);
interface Rock { x: number; z: number; rx: number; rz: number }
let rocks: Rock[] | null = null; const stones = (): Rock[] => rocks ??= new City().props.filter((p) => p.z > SHORE + 6 && (p.kind === 'boat' || p.kind === 'ship')).map((p) => (p.kind === 'ship' ? { x: p.x, z: p.z, rx: 52, rz: 10 } : { x: p.x, z: p.z, rx: 4.4 * p.s, rz: 4.4 * p.s }));
/** Something large that is only there tonight. */
export const EXTRA: { ship: Rock | null } = { ship: null };
/** Water deep enough for a boat, with nothing in it. */
export function afloat(x: number, z: number): boolean {
  if (z < SEAS.z0 || z > SEAS.z1 || x < SEAS.x0 || x > SEAS.x1) return false; if (z < 760) { if (x > PIER.x0 - 1 && x < PIER.x1 + 1 && z < PIER.z1 + 1) return false; for (const r of stones()) if (Math.abs(x - r.x) < r.rx && Math.abs(z - r.z) < r.rz) return false; const s = EXTRA.ship; if (s && Math.abs(x - s.x) < s.rx && Math.abs(z - s.z) < s.rz) return false; }
  return land(x, z) < -2.2;
}
let cells: Uint8Array | null = null;
const wide = (): Uint8Array => { if (cells) return cells; cells = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = SEAS.x0 + (i + 0.5) * CELL, z = 640 + (j + 0.5) * CELL; let ok = 1; for (const a of [-22, 0, 22]) for (const b of [-22, 0, 22]) if (!afloat(x + a, z + b)) ok = 0; cells[j * NX + i] = ok; } return cells; };
const at = (x: number, z: number): number => { const W = wide(), i0 = Math.floor((x - SEAS.x0) / CELL), j0 = Math.floor((z - 640) / CELL); let best = -1, top = 1e9; for (let r = 0; r < 7 && best < 0; r++) for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) if (i >= 0 && j >= 0 && i < NX && j < NZ && W[j * NX + i]) { const d = Math.hypot(SEAS.x0 + (i + 0.5) * CELL - x, 640 + (j + 0.5) * CELL - z); if (d < top) { top = d; best = j * NX + i; } } return best; };
/** Open water all the way from one spot to the other. */
export function clear(ax: number, az: number, bx: number, bz: number, room = 9): boolean { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 11), ux = (bx - ax) / (d || 1), uz = (bz - az) / (d || 1); for (let k = 1; k <= n; k++) { const x = ax + ux * d * k / n, z = az + uz * d * k / n, w = k === n ? 0 : room; if (!afloat(x + uz * w, z - ux * w) || !afloat(x - uz * w, z + ux * w)) return false; } return true; }
export interface Spot { x: number; z: number }
/** The way by water, as a few points to steer for. Empty when there is none. */
export function route(ax: number, az: number, bx: number, bz: number): Spot[] {
  if (clear(ax, az, bx, bz)) return [{ x: bx, z: bz }]; const W = wide(), s = at(ax, az), e = at(bx, bz); if (s < 0 || e < 0) return []; const cost = new Float32Array(NX * NZ).fill(1e9), from = new Int32Array(NX * NZ).fill(-1), ex = e % NX, ez = Math.floor(e / NX), heap: [number, number][] = [[0, s]]; cost[s] = 0;
  while (heap.length) { const [, c] = heap[0], last = heap.pop()!; if (heap.length) { let i = 0; heap[0] = last; for (;;) { const l = i * 2 + 1; if (l >= heap.length) break; const q = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l; if (heap[q][0] >= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } } if (c === e) break; const x = c % NX, z = Math.floor(c / NX);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Z = z + b, n = Z * NX + X; if ((!a && !b) || X < 0 || Z < 0 || X >= NX || Z >= NZ || !W[n] || (a && b && (!W[z * NX + X] || !W[Z * NX + x]))) continue; const k = cost[c] + Math.hypot(a, b); if (k >= cost[n]) continue; cost[n] = k; from[n] = c; let i = heap.push([k + Math.hypot(X - ex, Z - ez), n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } } }
  if (s !== e && from[e] < 0) return []; const all: Spot[] = []; for (let c = e; c >= 0 && c !== s; c = from[c]) all.unshift({ x: SEAS.x0 + (c % NX + 0.5) * CELL, z: 640 + (Math.floor(c / NX) + 0.5) * CELL }); all.push({ x: bx, z: bz }); const o: Spot[] = []; let p: Spot = { x: ax, z: az }; for (let k = 0; k < all.length; k++) if (k === all.length - 1 || !clear(p.x, p.z, all[k + 1].x, all[k + 1].z)) { o.push(all[k]); p = all[k]; } return o;
}
/** The nearest dock to tie up at. */
export const dock = (x: number, z: number): (typeof DOCKS)[number] => DOCKS.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
