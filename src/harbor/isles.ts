// The world beyond the city: four islands, their airports, and how high the ground is anywhere.
// Units are meters. A heading of 0 points along +z, which is south on the map.
import { dice } from '../gfx/noise';
import { SHORE } from './city';
import { clamp } from './data';
import { RUNWAY } from './outskirts';
import { TOWN } from './boroughs';
import { FIELDS, REEF, SHEETS, district, lotTop, streets, tall, westOf, wide } from './coast';

export const WET = -1.2;
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export type PortId = 'skerry' | 'gull' | 'cinder' | 'brine' | 'frost' | 'merid' | 'kestrel' | 'storm' | 'deck';
export interface Port { id: PortId; name: string; /** The middle of the runway. */ x: number; z: number; /** Which way the runway points. */ a: number; len: number; wide: number; y: number; grass?: boolean; /** The side the terminal is on: 1 is left, looking along the runway. */ side: 1 | -1; /** Planes only come in one way here. */ way?: 1 | -1; about: string; /** On the mainland: its number in FIELDS. */ field?: number; /** A ship: short, with wires to stop planes and a catapult to throw them off. */ ship?: boolean }
export const PORTS: Port[] = [
  { id: 'skerry', name: 'Skerry Field', x: (RUNWAY.x0 + RUNWAY.x1) / 2, z: (RUNWAY.z0 + RUNWAY.z1) / 2, a: 0, len: RUNWAY.z1 - RUNWAY.z0, wide: RUNWAY.x1 - RUNWAY.x0, y: 0.18, side: -1, way: 1, about: 'Home. The coffee is free, and you can taste why.' },
  { id: 'gull', name: 'Gull Rock', x: 2700, z: 1720, a: 1.05, len: 430, wide: 30, y: 6, grass: true, side: 1, about: 'A short grass strip, a lighthouse, and more gulls than people. The gulls hold meetings.' },
  { id: 'cinder', name: 'Cinder Key', x: -1740, z: 2730, a: 2.226, len: 640, wide: 34, y: 7, side: 1, about: 'A warm island with a volcano on it. The volcano is asleep. It snores.' },
  { id: 'brine', name: 'Saint Brine', x: 4120, z: -480, a: 0.35, len: 900, wide: 42, y: 8, side: 1, about: 'The big city across the water. Everybody there is late for something.' },
  { id: 'frost', name: 'Frostholm', x: 800, z: -4200, a: 1.72, len: 720, wide: 34, y: 42, side: 1, about: 'Snow, mountains, and a runway between them. Soup is a currency here.' },
  { id: 'merid', name: 'Meridian Field', x: FIELDS[0][0], z: FIELDS[0][1], a: FIELDS[0][2], len: 1600, wide: 52, y: FIELDS[0][4], side: -1, field: 0, about: 'The great city of the mainland. The airport has its own weather, and four places that sell the same sandwich.' },
  { id: 'kestrel', name: 'Fort Kestrel', x: FIELDS[1][0], z: FIELDS[1][1], a: FIELDS[1][2], len: 1450, wide: 48, y: FIELDS[1][4], side: 1, field: 1, about: 'An air base under the mountains. Everybody here walks quickly, even to lunch.' },
  { id: 'storm', name: 'Stormhold', x: FIELDS[2][0], z: FIELDS[2][1], a: FIELDS[2][2], len: 680, wide: 34, y: FIELDS[2][4], side: 1, field: 2, about: 'A shelf in the Stormwall, with a hut on it. The goats have right of way.' },
];
/** The carrier, lying far out in the eastern sea. It is not one of the airports: nobody sends cargo here. */
/** How far past the start of the runway to aim: hardly at all on a ship, which has wires. */
export const aimIn = (p: Port): number => (p.ship ? 34 : 90) - p.len / 2;
export const DECK: Port = { id: 'deck', name: 'The Albatross', x: 7300, z: 2500, a: 0.5, len: 330, wide: 44, y: 19, side: -1, way: 1, ship: true, about: 'An aircraft carrier. Four thousand people, one very small runway, and it moves up and down.' };
const EVERY = [...PORTS, DECK];
export const port = (id: PortId): Port => EVERY.find((p) => p.id === id)!;
interface Isle { id: PortId; x: number; z: number; r: number; seed: number; base: number; /** x, z, how wide, how high, and whether it has a hole in the top. */ peaks: [number, number, number, number, number?][]; /** Flat ground for a town: x, z, how far, how high. */ flat?: [number, number, number, number] }
export const ISLES: Isle[] = [
  { id: 'gull', x: 2690, z: 1740, r: 430, seed: 1.3, base: 7, peaks: [[2880, 1950, 130, 26]], flat: [2560, 1880, 60, 8] },
  { id: 'cinder', x: -1960, z: 2440, r: 960, seed: 4.1, base: 10, peaks: [[-2200, 2180, 610, 360, 1], [-1560, 2080, 240, 70]], flat: [-1700, 2440, 110, 12] },
  { id: 'brine', x: 4380, z: -380, r: 1180, seed: 2.2, base: 11, peaks: [[5100, 150, 420, 150], [4950, -950, 380, 120], [3900, 330, 260, 60]], flat: [4600, -330, 330, 10] },
  { id: 'frost', x: 820, z: -4260, r: 1330, seed: 5.6, base: 34, peaks: [[420, -4860, 560, 420], [1080, -4960, 600, 510], [1640, -4700, 420, 260], [900, -3560, 460, 230], [260, -3640, 340, 170]], flat: [980, -4010, 130, 43] },
];
/** Where a spot is, seen from a runway: how far along it, and how far to the left. */
export const along = (p: Port, x: number, z: number): [number, number] => { const s = Math.sin(p.a), c = Math.cos(p.a), dx = x - p.x, dz = z - p.z; return [dx * s + dz * c, dx * c - dz * s]; };
export const from = (p: Port, u: number, v: number): { x: number; z: number } => { const s = Math.sin(p.a), c = Math.cos(p.a); return { x: p.x + s * u + c * v, z: p.z + c * u - s * v }; };
/** Where a plane is loaded: beside the runway, looking at it. */
export const stand = (p: Port): { x: number; z: number; h: number } => (p.ship ? { ...from(p, -40, 13), h: p.a - 0.5 } : p.id === 'skerry' ? { x: 1072, z: -35, h: Math.PI / 2 } : { ...from(p, 0, p.side * (p.wide / 2 + 30)), h: p.a - p.side * Math.PI / 2 });
/** Level ground round a runway, and a clear way in and out at both ends. */
function level(p: Port, h: number, x: number, z: number): number { const [u, v] = along(p, x, z), end = Math.abs(u) - p.len / 2 - 50, e = Math.hypot(Math.max(0, end), Math.max(0, Math.abs(v) - 78)), n = p.y + (h - p.y) * smooth(0, 120, e), du = Math.max(0, end); return Math.min(n, p.y + du * 0.025 + Math.max(0, Math.abs(v) - 78 - du * 0.1) * 0.75); }
const wave = (x: number, z: number, s: number): number => Math.sin(x * 0.013 + z * 0.009 + s) + Math.sin(z * 0.017 - x * 0.008 + s * 2) + 0.6 * Math.sin(x * 0.037 + s) * Math.sin(z * 0.033) + 0.3 * Math.sin(x * 0.083 - z * 0.07 + s);
function isle(i: Isle, x: number, z: number): number {
  const dx = x - i.x, dz = z - i.z, d = Math.hypot(dx, dz); if (d > i.r * 1.35) return -8; const t = Math.atan2(dx, dz), r = d / i.r * (1 + 0.1 * Math.sin(t * 3 + i.seed) + 0.06 * Math.sin(t * 5 + i.seed * 2) + 0.03 * Math.sin(t * 11 + i.seed)), n = wave(x, z, i.seed), inner = smooth(1.02, 0.84, r), up = smooth(0.94, 0.62, r); let h = -8 + inner * 8.6 + up * i.base * (1 + n * 0.16);
  for (const [px, pz, w, high, hole] of i.peaks) { const q = Math.hypot(x - px, z - pz), a = Math.atan2(x - px, z - pz), k = clamp(1 - q / w * (1 + 0.09 * Math.sin(a * 5 + i.seed) + 0.05 * Math.sin(a * 9 + 1)), 0, 1); if (!k) continue; let u = hole ? k ** 1.7 : k * k * (1.55 - 0.55 * k); if (!hole) u *= 1 + n * 0.13 * (1 - k * 0.5); u *= high; if (hole) { const rim = high * 0.79; if (u > rim) u = rim - (u - rim) * 1.1; } h += u * inner; }
  if (i.flat) { const [fx, fz, w, y] = i.flat; h += (y - h) * smooth(w * 1.5, w, Math.hypot(x - fx, z - fz)); } return level(PORTS.find((p) => p.id === i.id)!, h, x, z);
}
/** The land the city stands on, with the hills behind it and the far side of the bay. It runs out into the sea all round. */
export function mainland(x: number, z: number): number {
  const n = Math.sin(x * 0.011 + z * 0.007) + Math.sin(z * 0.013 - x * 0.006 + 2) + 0.5 * Math.sin(x * 0.031 + 1) * Math.sin(z * 0.027), gapTo = (x0: number, z0: number, x1: number) => Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, 0)), out = Math.min(gapTo(TOWN.x0, -312, 790), gapTo(834, -450, TOWN.x1)), river = smooth(92, 30, Math.abs(x - 812)), far = Math.max(0, z - 1020), side = z > SHORE ? smooth(0, 160, z - SHORE) : 0;
  let h = Math.abs(x - 812) < 34 && z < SHORE + 40 ? -7 : z > SHORE - 24 ? Math.max(-7, -7 * Math.min(1, side * 2 + 0.6) + smooth(0, 240, far) * (34 + n * 15) + smooth(100, 420, out) * (1 - side * 0.7) * (30 + n * 12)) : out > 0 ? smooth(0, 330, out) * (62 + n * 24) * (1 - river) - 0.4 : -0.4;
  /* West of the old town the hills stop, and streets begin. */ if (x < TOWN.x0 && h > -1.1) h += (-1.1 - h) * smooth(TOWN.x0, westOf(z), x); const rim = Math.min(x - MAIN.x0 - 640 * smooth(560, 900, z), MAIN.x1 - x - 420 * smooth(500, 900, z), z + 1220, 1580 - z) + n * 22; if (rim < 330) h = -8 + (h + 8) * smooth(20, 330, rim); if (z < RUNWAY.z0) { const du = RUNWAY.z0 - z; h = Math.min(h, du * 0.025 + Math.max(0, Math.abs(x - PORTS[0].x) - 70 - du * 0.1) * 0.75); } return h;
}
/** How far the mainland reaches, to the west and to the east. */
export const MAIN = { x0: -1700, x1: 2560 };
const inside = (x: number, z: number): boolean => x > MAIN.x0 && x < MAIN.x1 && z > -1220 && z < 1580;
/** The height of the land or the sea bed. */
export function land(x: number, z: number): number { let h = inside(x, z) ? mainland(x, z) : -8; for (const i of ISLES) if (Math.abs(x - i.x) < i.r * 1.4 && Math.abs(z - i.z) < i.r * 1.4) h = Math.max(h, isle(i, x, z)); return Math.max(h, wide(x, z)); }
/** What a wheel would touch. Below WET it is water. */
export function floor(x: number, z: number): number { if (x < -960 && (streets(x, z, 8) || (x > -1121 && z > -262 && z < SHORE))) return 0.14; if (x > TOWN.x0 && x < TOWN.x1 && z > -312 && z < SHORE && (x < 776 || x > 848)) return x > RUNWAY.x0 && x < RUNWAY.x1 && z < RUNWAY.z1 ? 0.18 : 0.14; const p = near(x, z), [u, v] = along(p, x, z); if (Math.abs(u) <= p.len / 2 + 0.01 && Math.abs(v) <= p.wide / 2 + 0.01) return p.y; return Math.max(land(x, z), WET - 0.01); }
export const wet = (x: number, z: number): boolean => floor(x, z) < WET;
export const near = (x: number, z: number): Port => EVERY.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
/** On a runway, and which one. */
export function runway(x: number, z: number): Port | null { const p = near(x, z), [u, v] = along(p, x, z); return Math.abs(u) < p.len / 2 + 4 && Math.abs(v) < p.wide / 2 + 3 ? p : null; }
/** Whose land this is, or nobody's out at sea. */
export function place(x: number, z: number): string { for (const i of ISLES) if (Math.hypot(x - i.x, z - i.z) < i.r * 1.05) return port(i.id).name; if (Math.abs(x - DECK.x) < 400 && Math.abs(z - DECK.z) < 400) return DECK.name; if (SHEETS.some((s) => s.has(x, z)) && wide(x, z) > WET && x < -1070 || x > REEF.x - REEF.r * 1.2 && wide(x, z) > WET) return district(x, z); return inside(x, z) && land(x, z) > WET ? 'Night Harbor' : 'Open water'; }

// ── What stands on the islands ───────────────────────────────────
export interface Block { kind: 'house' | 'tower' | 'terminal' | 'hangar' | 'light' | 'church' | 'cabin'; x: number; y: number; z: number; a: number; w: number; d: number; h: number; tint: number }
export interface Tree { kind: 'pine' | 'snow' | 'palm' | 'round'; x: number; y: number; z: number; s: number; a: number }
export interface Stuff { blocks: Block[]; trees: Tree[] }
const HOUSE = [0xd8cdb8, 0xb8c6cc, 0xd0a890, 0xc8b070, 0x9fb09a, 0xe4ded2], TALL = [0x9aa4ac, 0xb4a890, 0x7f929c, 0xa89a88, 0x8c8f94], WARMS = [0xe8c8a0, 0xe0a890, 0xf0e6d0, 0x9fc4c0, 0xe8d088];
const made = new Map<PortId, Stuff>();
export function stuff(id: PortId): Stuff {
  const had = made.get(id); if (had) return had; const o: Stuff = { blocks: [], trees: [] }, i = ISLES.find((q) => q.id === id), p = port(id); made.set(id, o); if (p.field !== undefined) { base(p, o); return o; } if (!i) return o; const r = dice(Math.round(i.seed * 1000)), clear = (x: number, z: number, m: number) => { const [u, v] = along(p, x, z); return Math.abs(v) > p.wide / 2 + m && !(Math.abs(u) > p.len / 2 && Math.abs(v) < 95 + (Math.abs(u) - p.len / 2) * 0.1); };
  const put = (kind: Block['kind'], x: number, z: number, a: number, w: number, d: number, h: number, tint: number) => { o.blocks.push({ kind, x, y: land(x, z), z, a, w, d, h, tint }); }, side = (u: number, v: number) => from(p, u, p.side * (p.wide / 2 + v)), face = p.a - p.side * Math.PI / 2, wide = id === 'gull' ? 0.6 : id === 'brine' ? 1.7 : 1;
  { const t = side(0, 64), q = side(-62 * Math.max(1, wide), 58); put('terminal', t.x, t.z, face, 44 * wide, 15, id === 'brine' ? 12 : 7, id === 'frost' ? 0x9a5a3c : 0xe4e0d6); if (id !== 'gull') put('hangar', q.x, q.z, face, 30, 26, 11, 0x8a98a0); }
  const [fx, fz, fw] = i.flat!, taken = (x: number, z: number, m: number) => o.blocks.some((b) => Math.hypot(b.x - x, b.z - z) < (b.w + b.d) / 4 + m);
  if (id === 'brine') { for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) { const x = fx + a * 40 + (r() - 0.5) * 4, z = fz + b * 40 + (r() - 0.5) * 4, d = Math.hypot(x - fx, z - fz); if (d > fw * 0.95 || a % 4 === 0 && b % 4 === 0 || !clear(x, z, 105)) continue; const mid = Math.max(0, 1 - d / (fw * 0.6)); if (r() < 0.25 + mid) put('tower', x, z, 0, 18 + r() * 9, 18 + r() * 9, 12 + mid * mid * (40 + r() * 70) + r() * 12, TALL[Math.floor(r() * 5)]); else put('house', x, z, Math.floor(r() * 4) * Math.PI / 2, 11 + r() * 4, 9 + r() * 3, 6, HOUSE[Math.floor(r() * 6)]); } }
  else { const N = id === 'gull' ? 9 : id === 'cinder' ? 34 : 26; for (let n = 0, k = 0; n < N && k < 400; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * fw, x = fx + Math.sin(a) * d, z = fz + Math.cos(a) * d; if (!clear(x, z, 95) || taken(x, z, 9) || land(x, z) < 2) continue; n++; put(id === 'frost' ? 'cabin' : 'house', x, z, r() * 6.283, 9 + r() * 4, 8 + r() * 2, 5, (id === 'cinder' ? WARMS : id === 'frost' ? [0x7a4a30, 0x8a3a2c, 0x5e4634] : HOUSE)[Math.floor(r() * (id === 'cinder' ? 5 : id === 'frost' ? 3 : 6))]); } if (id !== 'gull') put('church', fx, fz, r() * 6, 9, 15, 9, 0xf0ece0); }
  if (id === 'gull') put('light', 2880, 1950, 0, 7, 7, 26, 0xf2f0ea); if (id === 'cinder') { let q = 0; for (let k = 0; k < 60; k++) { const a = p.a + Math.PI / 2 + (r() - 0.5) * 2, x = p.x + Math.sin(a) * k * 9, z = p.z + Math.cos(a) * k * 9; if (land(x, z) > 1.5 && land(x, z) < 6) q = k; } const x = i.x + 700, z = i.z - 330; if (q >= 0 && land(x, z) > 0) put('light', x, z, 0, 7, 7, 22, 0xe8b0a0); }
  const want = { gull: 90, cinder: 520, brine: 420, frost: 700 }[id as 'gull']; for (let n = 0, k = 0; n < want && k < want * 14; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * i.r, x = i.x + Math.sin(a) * d, z = i.z + Math.cos(a) * d, h = land(x, z), steep = Math.abs(land(x + 5, z) - h) + Math.abs(land(x, z + 5) - h), beach = h < 5; if (h < 0.6 || h > (id === 'frost' ? 230 : id === 'cinder' ? 150 : 110) || steep > 7 || !clear(x, z, 88) || taken(x, z, 7) || (id !== 'cinder' && beach) || wave(x, z, 9) < -0.5) continue; n++; o.trees.push({ kind: id === 'frost' ? (h > 60 || r() < 0.5 ? 'snow' : 'pine') : id === 'cinder' ? (beach || r() < 0.5 ? 'palm' : 'round') : r() < 0.4 ? 'pine' : 'round', x, y: h - 0.2, z, s: 0.8 + r() * 0.7, a: r() * 6.283 }); }
  return o;
}
/** What stands round an airport on the mainland: terminals, hangars in a row, and a tower. */
function base(p: Port, o: Stuff): void {
  const put = (kind: Block['kind'], u: number, v: number, w: number, d: number, h: number, tint: number, turn = 0) => { const q = from(p, u, p.side * (p.wide / 2 + v)); o.blocks.push({ kind, x: q.x, y: land(q.x, q.z), z: q.z, a: p.a - p.side * Math.PI / 2 + turn, w, d, h, tint }); };
  if (p.id === 'merid') { put('terminal', 0, 84, 190, 26, 14, 0xdfe4e8); for (const u of [-130, 130]) put('terminal', u, 76, 24, 60, 11, 0xdfe4e8); put('tower', 60, 122, 11, 11, 46, 0xc8ccd0); for (const u of [-420, -330, -240, 260, 350, 440]) put('hangar', u, 72, 30, 26, 11, 0x8a98a0); for (let k = 0; k < 7; k++) put('house', -260 + k * 90, 150, 40, 22, 9, 0xb8b4aa); }
  else if (p.id === 'kestrel') { for (let k = 0; k < 9; k++) put('hangar', -300 + k * 62, 74, 30, 26, 11, k % 2 ? 0x5a6650 : 0x6a705c); put('terminal', 330, 70, 52, 18, 9, 0x8a8f80); put('tower', 400, 74, 10, 10, 34, 0xa8ac9c); for (let k = 0; k < 10; k++) put('house', -280 + (k % 5) * 66, 128 + Math.floor(k / 5) * 34, 38, 12, 7, 0x8c9080); }
  else { put('terminal', 0, 62, 40, 15, 7, 0x8a5a3c); put('hangar', -64, 60, 30, 26, 11, 0x6a4a3a); for (let k = 0; k < 7; k++) put('cabin', 50 + (k % 4) * 26, 70 + (k % 3) * 24, 10, 8, 5, [0x7a4a30, 0x8a3a2c, 0x5e4634][k % 3]); }
}
/** The top of a building on an island or the mainland, if there is one right here. */
/** Inside the walls of a building, or this close to them. */
function within(b: Block, x: number, z: number, m: number): boolean { const dx = x - b.x, dz = z - b.z, s = Math.sin(b.a), c = Math.cos(b.a); return Math.abs(dx * c - dz * s) < b.w / 2 + m && Math.abs(dx * s + dz * c) < b.d / 2 + m; }
export function roofAt(x: number, z: number, m = 0): number { let top = Math.max(-99, lotTop(x, z, m)); for (const p of PORTS) if (p.field !== undefined && Math.abs(x - p.x) < 800 && Math.abs(z - p.z) < 800) for (const b of stuff(p.id).blocks) if (within(b, x, z, m)) top = Math.max(top, b.y + b.h); /* The bridge of the ship, and its mast. */ if (Math.abs(x - DECK.x) < 200 && Math.abs(z - DECK.z) < 200) { const [u, v] = along(DECK, x, z); if (Math.abs(u - 30) < 24 + m && Math.abs(v + 27) < 6 + m) top = Math.max(top, 44); } for (const i of ISLES) if (Math.hypot(x - i.x, z - i.z) < i.r) for (const b of stuff(i.id).blocks) if (within(b, x, z, m)) top = Math.max(top, b.y + b.h); return top; }
/** The highest thing along a line, for flying over it all. With `roofs`, the skyscrapers of Meridian count too. */
export function highest(x: number, z: number, h: number, far: number, roofs = false): number { let top = 0; for (let d = 0; d <= far; d += 60) for (const o of [-70, 0, 70]) { const X = x + Math.sin(h) * d + Math.cos(h) * o, Z = z + Math.cos(h) * d - Math.sin(h) * o; top = Math.max(top, land(X, Z) + (roofs && !o ? tall(X, Z) : 0)); } return top; }
