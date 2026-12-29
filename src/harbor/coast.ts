// The wide world: the mainland west of the city, with its suburbs, the great city of Meridian, farms and mountains, and Blackreef far out to the east.
// The land is one grid of heights. The game and the picture both read that grid, so nothing is ever only a picture. Imports nothing from isles.ts, which reads this.
import { clamp } from './data';

const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const hash = (a: number, b: number, c = 0): number => { let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 - 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; };
/** Nobody flies further than this from the middle. */
export const WORLD = { x: -1900, z: -1100, r: 14200 };
/** The middle of Meridian, and how far its streets reach. */
export const METRO = { x: -7280, z: -560, r: 3300 };
export const REEF = { x: 8600, z: -4400, r: 1150 };
/** Level ground the new airports ask for: x, z, heading, half the length, height. */
export const FIELDS: [number, number, number, number, number][] = [[-4300, -3500, 0.9, 850, 16], [-9700, -4300, 1.95, 780, 34], [-12100, 2100, 0.3, 380, 240]];
/** How big a square of streets is. */
export const LOT = 112; /** How high the ground lies under the streets of the west. */ const LEVEL = -0.25;
/** Slow waves of about 1 up or down. */
const wave = (x: number, z: number, s: number): number => (Math.sin(x * 0.00113 + z * 0.00071 + s) + Math.sin(z * 0.00137 - x * 0.00064 + s * 2.3) + 0.6 * Math.sin(x * 0.0031 - z * 0.0022 + s * 1.7) + 0.4 * Math.sin(z * 0.0047 + x * 0.0039 + s)) / 2.2;
/** A runway's own frame: how far along it, and how far to the side. */
const frame = (f: [number, number, number, number, number], x: number, z: number): [number, number] => { const s = Math.sin(f[2]), c = Math.cos(f[2]), dx = x - f[0], dz = z - f[1]; return [dx * s + dz * c, dx * c - dz * s]; };
/** How built up a spot is: 0 is country, about 0.3 is houses with gardens, and 1 is the middle of Meridian. */
/** Where the hills behind the old town give way to the western streets. */
export const westOf = (z: number): number => -1040 - 460 * smooth(-250, -500, z);
export function built(x: number, z: number): number {
  const n = wave(x * 2.2, z * 2.2, 4) * 0.12, d = Math.hypot((x - METRO.x) / 1.12, z - METRO.z) / METRO.r; let k = d < 0.86 ? 1 - d * 0.72 : smooth(1.42, 0.86, d + n) * 0.38; /* The suburbs of Night Harbor, thinning out to the west. */ const s = Math.min(smooth(westOf(z) + 40, westOf(z), x), smooth(-4700, -2900, x), smooth(-1650, -1150, z), smooth(900, 480, z)); k = Math.max(k, s > 0.06 ? (s + n) * 0.41 : 0);
  for (const f of FIELDS) { const [u, v] = frame(f, x, z), e = Math.abs(u) - f[3]; if (Math.abs(v) < 330 + Math.max(0, e) * 0.08 && e < 2300) return 0; } return clamp(k, 0, 1);
}
const inland = (x: number, z: number): number => {
  /* Beside the old town there is no shore: the streets run on. */ const east = z < -330 ? -1040 - 900 * smooth(-1100, -2400, z) : z > 636 ? -1030 - (z - 636) * 1.5 - 2600 * smooth(640, 1250, z) : Math.min(-1030 + (636 - z) * 6, -1040 + (z + 330) * 6), rough = wave(x * 1.4, z * 1.4, 1) * 300 * smooth(-1300, -2600, x); let d = Math.min(east - x, x + 14700, 5700 - z, z + 7800) + rough; /* The bay that Meridian stands on. */ const bay = Math.hypot((x + 7000) / 1700, (z - 4900) / 2600); if (bay < 1.6) d = Math.min(d, (bay - 1) * 1500); return d;
};
function western(x: number, z: number): number {
  const d = inland(x, z); if (d < -400) return -8; let h = -8 + smooth(-20, 170, d) * 13; const deep = smooth(150, 1100, d), n = wave(x * 1.9, z * 1.9, 7), m = wave(x * 4.7, z * 4.7, 3), town = smooth(0.02, 0.16, built(x, z)); h += deep * (10 + Math.max(0, n + 0.25) * 95 + m * 9) * (1 - town * 0.93);
  /* Two ranges: a high one along the west, and a lower one across the north. */ const rg = (s: number) => 1 - Math.abs(wave(x * 2.4, z * 2.4, s)), peak = rg(2) * 0.62 + rg(9) * 0.3 + (1 - Math.abs(wave(x * 6.1, z * 6.1, 5))) * 0.16, west = smooth(-10700, -13000, x) * smooth(100, 1300, d), north = smooth(-5300, -6800, z) * smooth(100, 900, d) * 0.55; h += Math.max(west, north) * Math.max(0, peak) ** 2.2 * 1650;
  for (const f of FIELDS) { const [u, v] = frame(f, x, z), e = Math.max(0, Math.abs(u) - f[3] - 60), side = Math.max(0, Math.abs(v) - 210), q = Math.hypot(e, side), flat = f[4] + (h - f[4]) * smooth(0, 420, q); h = Math.min(flat, f[4] + e * 0.022 + Math.max(0, Math.abs(v) - 210 - e * 0.1) * 0.7); if (q === 0) h = f[4] - 0.3; } /* Streets lie on level ground. */ return h > LEVEL ? h + (LEVEL - h) * smooth(0.015, 0.05, built(x, z)) : h;
}
function eastern(x: number, z: number): number { const dx = x - REEF.x, dz = z - REEF.z, t = Math.atan2(dx, dz), d = Math.hypot(dx, dz), r = d / REEF.r * (1 + 0.16 * Math.sin(t * 2 + 1) + 0.1 * Math.sin(t * 5) + 0.05 * Math.sin(t * 9 + 2)); if (r > 1.3) return -8; const up = smooth(1.02, 0.9, r), a = clamp(1 - Math.hypot(dx - 420, dz + 380) / 620, 0, 1), b = clamp(1 - Math.hypot(dx + 520, dz + 120) / 430, 0, 1); return -8 + up * 14 + smooth(0.95, 0.6, r) * (8 + wave(x * 7, z * 7, 2) * 7) + (a ** 1.5 * 330 + b ** 1.4 * 150) * (0.85 + 0.2 * wave(x * 9, z * 9, 6)) * up; }

/** A rectangle of heights, worked out once and read from then on. Between the corners it is flat triangles, just as it is drawn. */
export class Sheet {
  nx: number; nz: number; private h: Float32Array | null = null;
  constructor(public x0: number, public z0: number, public x1: number, public z1: number, public cell: number, private f: (x: number, z: number) => number) { this.nx = Math.round((x1 - x0) / cell); this.nz = Math.round((z1 - z0) / cell); }
  get heights(): Float32Array { if (this.h) return this.h; const W = this.nx + 1, h = this.h = new Float32Array(W * (this.nz + 1)); for (let j = 0; j <= this.nz; j++) for (let i = 0; i <= this.nx; i++) h[j * W + i] = this.f(this.x0 + i * this.cell, this.z0 + j * this.cell); return h; }
  has(x: number, z: number): boolean { return x > this.x0 && x < this.x1 && z > this.z0 && z < this.z1; }
  at(x: number, z: number): number { const h = this.heights, W = this.nx + 1, u = (x - this.x0) / this.cell, v = (z - this.z0) / this.cell, i = Math.min(this.nx - 1, Math.floor(u)), j = Math.min(this.nz - 1, Math.floor(v)), a = u - i, b = v - j, k = j * W + i, p = h[k], q = h[k + 1], r = h[k + W], s = h[k + W + 1]; return a + b < 1 ? p + (q - p) * a + (r - p) * b : s + (r - s) * (1 - a) + (q - s) * (1 - b); }
}
export const SHEETS = [new Sheet(-15000, -8100, -1016, 6044, 64, western), new Sheet(REEF.x - 1650, REEF.z - 1650, REEF.x + 1650, REEF.z + 1650, 50, eastern)];
export function wide(x: number, z: number): number { for (const s of SHEETS) if (s.has(x, z)) return s.at(x, z); return -8; }

// ── The squares that have streets ────────────────────────────────
export const code = (i: number, j: number): number => (i + 400) * 1000 + j + 400; let squares: Set<number> | null = null;
/** Every square of streets west of the old town, all in one piece and joined to it. */
export function town(): Set<number> {
  if (squares) return squares; const ok = (i: number, j: number): boolean => { const X = (i + 0.5) * LOT, Z = (j + 0.5) * LOT; if (i > -11 || X < -14000 || built(X, Z) < 0.1) return false; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const h = wide(i * LOT + a * 28, j * LOT + b * 28); if (h < LEVEL - 0.15 || h > 0.1) return false; } return true; };
  const s = new Set<number>([code(-11, 0)]), l: [number, number][] = [[-11, 0]], no = new Set<number>(); while (l.length) { const [i, j] = l.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = code(i + a, j + b); if (s.has(k) || no.has(k)) continue; if (ok(i + a, j + b)) { s.add(k); l.push([i + a, j + b]); } else no.add(k); } } return (squares = s);
}
export const inSquare = (i: number, j: number): boolean => i < -10 && town().has(code(i, j));
/** On the streets of the west, or this close to them. */
export function streets(x: number, z: number, m = 0): boolean { if (x > -1100) return false; const i = cellOf(x), j = cellOf(z); if (inSquare(i, j)) return true; if (m <= 0) return false; const u = x - i * LOT, v = z - j * LOT; for (let a = u < m ? -1 : 0; a <= (u > LOT - m ? 1 : 0); a++) for (let b = v < m ? -1 : 0; b <= (v > LOT - m ? 1 : 0); b++) if ((a || b) && inSquare(i + a, j + b)) return true; return false; }
const mod = (a: number, b: number): number => ((a % b) + b) % b;
/** Big parks: first square, and how many squares across and down. */
export type Big = [number, number, number, number]; export const BIGS: Big[] = [[-62, -9, 4, 3], [-28, -14, 3, 2], [-77, 7, 3, 3], [-84, -22, 3, 2], [-50, -20, 3, 2], [-19, 1, 3, 2]];
export const bigAt = (i: number, j: number): Big | undefined => BIGS.find((b) => i >= b[0] && i < b[0] + b[2] && j >= b[1] && j < b[1] + b[3]);
/** A square of grass and trees among the houses. */
export const isPark = (i: number, j: number): boolean => mod(i, 9) === 4 && mod(j, 7) === 3;
/** A square in the suburbs with a few shops on it. */
export const isCorner = (i: number, j: number): boolean => mod(i, 4) === 1 && mod(j + (mod(i, 8) > 3 ? 2 : 0), 4) === 2;

// ── What stands on it ────────────────────────────────────────────
/** One building. `kind` is the wall it is drawn with, as in the city; `roof` is a pointed one. */
export interface Lot { x: number; y: number; z: number; w: number; d: number; h: number; kind: number; tint: number; roof: boolean; seed: number; /** How far off the ground it starts. */ up: number }
const TALL = [0x9aa4ac, 0xb4a890, 0x7f929c, 0xa89a88, 0x8c8f94, 0x6f8896, 0xc0b8a8], ROWS = [0x9a5a44, 0xb09070, 0x8a7060, 0xa8a49a, 0x7a5a4c, 0xc0ae90], HOMES = [0xd8cdb8, 0xb8c6cc, 0xd0a890, 0xc8b070, 0x9fb09a, 0xe4ded2, 0xe8e4da];
const made = new Map<number, Lot[]>(), NONE: Lot[] = [];
export const cellOf = (n: number): number => Math.floor(n / LOT);
/** Everything on one square of streets. The same square always has the same buildings. */
export function lots(i: number, j: number): Lot[] {
  const X = (i + 0.5) * LOT, Z = (j + 0.5) * LOT; if (!inSquare(i, j)) return NONE; const key = code(i, j), had = made.get(key); if (had) return had; const k = built(X, Z), o: Lot[] = []; made.set(key, o); const r = (n: number) => hash(i, j, n), put = (x: number, z: number, w: number, d: number, h: number, kind: number, tint: number, roof: boolean, n: number, up = 0) => { /* Room for a sidewalk, even beside a wide road. */ const in_ = (v: number, s: number) => Math.max(-44.4 + s / 2, Math.min(44.4 - s / 2, v)); o.push({ x: X + in_(x, w), z: Z + in_(z, d), y: 0.14, w, d, h, kind, tint, roof, seed: Math.floor(r(n + 50) * 97), up }); };
  if (isPark(i, j) || bigAt(i, j)) return o; /* A square with trees. */
  if (k > 0.8) { /* The middle: a foot, a shaft, and a thinner top. */ const mid = (k - 0.8) / 0.2, two = r(1) < 0.45, g = r(8) < 0.6 ? 3 : 2; for (let n = 0; n < (two ? 2 : 1); n++) { const x = two ? n * 46 - 23 : 0, w = two ? 36 : 58 + r(2) * 22, h = (70 + mid * 150) * (0.55 + r(3 + n) * 0.75) + (r(6 + n) > 0.9 ? 90 * mid : 0), t = TALL[Math.floor(r(10 + n) * 7)], a = Math.min(w, 50) * 0.8; put(x, 0, w, 80, 12 + r(20 + n) * 10, 2, t, false, n); put(x, r(30 + n) * 16 - 8, a, a, h * 0.8, g, t, false, n + 2, 10); put(x, r(30 + n) * 16 - 8, a * 0.68, a * 0.68, h * 0.2, g, t, false, n + 4, 10 + h * 0.8); if (h > 190) put(x, r(30 + n) * 16 - 8, 3, 3, 34, 4, 0x8a8f94, false, n + 6, 10 + h); } }
  else if (k > 0.6) for (let n = 0; n < 4; n++) { if (r(n) < 0.12) continue; const h = 14 + r(n + 5) ** 2 * (30 + (k - 0.6) * 340); put(n % 2 ? 23 : -23, n > 1 ? 23 : -23, 32 + r(n + 9) * 10, 32 + r(n + 13) * 10, h, h > 48 && r(n + 17) < 0.5 ? 3 : 2, TALL[Math.floor(r(n + 21) * 7)], false, n); }
  else if (k > 0.39) for (let n = 0; n < 6; n++) { if (r(n) < 0.1) continue; const big = r(n + 31) > 0.93; put((n % 3 - 1) * 30, n > 2 ? 26 : -26, 26, 28 + r(n + 7) * 9, big ? 24 + r(n + 3) * 22 : 7.5 + r(n + 11) * 9, [1, 2, 7][Math.floor(r(n + 15) * 3)], ROWS[Math.floor(r(n + 19) * 6)], false, n); }
  else if (r(60) < 0.05) { put(0, -8, 74, 44, 9, 4, 0xa8aeb0, false, 1); put(-20, 36, 40, 14, 5, 6, 0xc8c0b0, false, 2); }
  else if (isCorner(i, j)) { for (let n = 0; n < 3; n++) put(n * 30 - 30, 36, 27, 16, r(n) < 0.4 ? 8 : 4.8, 6, 0xc8c0b0, false, n); for (let n = 0; n < 4; n++) if (r(n + 5) < 0.85) put((n - 1.5) * 25 + r(n + 9) * 5 - 2.5, -31 + r(n + 19) * 5 - 2.5, 12 + r(n + 29) * 4, 9 + r(n + 39) * 3, r(n + 70) < 0.35 ? 6.4 : 3.8, 0, HOMES[Math.floor(r(n + 80) * 7)], true, n + 10); }
  else for (let n = 0; n < 8; n++) { if (r(n) > k * 2.2 + 0.3) continue; put((n % 4 - 1.5) * 25 + r(n + 9) * 5 - 2.5, (n > 3 ? 31 : -31) + r(n + 19) * 5 - 2.5, 12 + r(n + 29) * 4, 9 + r(n + 39) * 3, r(n + 70) < 0.35 ? 6.4 : 3.8, 0, HOMES[Math.floor(r(n + 80) * 7)], true, n); }
  return o;
}
/** The top of whatever is built right here, or -99. */
export function lotTop(x: number, z: number, m = 0): number { if (x > -1100 || x < -15000) return -99; let top = -99; for (let i = cellOf(x - m); i <= cellOf(x + m); i++) for (let j = cellOf(z - m); j <= cellOf(z + m); j++) for (const b of lots(i, j)) if (Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m) top = Math.max(top, b.y + b.up + b.h + (b.roof ? 1.5 : 0)); return top; }
/** Nothing near here is taller than this, buildings and all. For pilots who would rather go over. */
export function tall(x: number, z: number): number { if (x > -1100 || x < -15000) return 0; const k = built(x, z); return k > 0.74 ? 360 : k > 0.55 ? 150 : k > 0.35 ? 60 : k > 0.05 ? 14 : 0; }
/** What people call the place. */
export function district(x: number, z: number): string { if (Math.hypot(x - REEF.x, z - REEF.z) < REEF.r * 1.1) return 'Blackreef'; if (x < -10900) return 'The Stormwall'; const k = built(x, z); return k < 0.08 ? (z < -5600 ? 'The Northfells' : 'The Long Fields') : Math.hypot(x - METRO.x, z - METRO.z) < METRO.r * 1.5 ? 'Meridian' : 'West Harbor'; }
